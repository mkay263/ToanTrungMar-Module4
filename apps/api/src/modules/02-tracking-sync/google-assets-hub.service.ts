import { prisma } from '@toantrung/database';
import type { GoogleAssetsHubDto } from '@toantrung/contracts';
import { countInclusiveCalendarDays, getCanonicalDateRange } from '../../core/reporting-dates';
import {
  ALLOWED_COMPANY_GA4_PROPERTY_IDS,
  ALLOWED_COMPANY_GSC_SITES,
  classifyGscDateBySourceMetadata,
  getGscDataStateMetadataMap,
  type StoredGoogleConnection,
} from './google-oauth.service';
import { getGmailLeadSyncStatus } from '../01-leads/gmail-sync.service';

export async function buildGoogleAssetsHub(
  periodDays: number = 30,
  preloadedConn?: StoredGoogleConnection | null
): Promise<GoogleAssetsHubDto> {
  let conn: StoredGoogleConnection | null = preloadedConn ?? null;
  if (!preloadedConn) {
    try {
      const setting = await prisma.systemSetting.findUnique({
        where: { key: 'google_oauth_connection' },
      });
      if (setting?.value) {
        conn = JSON.parse(setting.value) as StoredGoogleConnection;
      }
    } catch {
      // ignore
    }
  }

  const dateRange = getCanonicalDateRange(periodDays);
  const windowStartDate = dateRange.startDateStr;
  const todayStr = dateRange.endDateStr;
  const fallback30Range = getCanonicalDateRange(30);

  const minStartDate =
    windowStartDate < fallback30Range.startDateStr
      ? windowStartDate
      : fallback30Range.startDateStr;

  // Retrieve sync logs, GA4/GSC/Ads daily metrics, active Ads campaigns, and GSC metadata in parallel
  const [ga4Logs, scLogs, combinedMetrics, gscMetadataMap, realAdsCampaigns, realAdsMetrics] = await Promise.all([
    prisma.platformSyncLog.findMany({
      where: { platform: 'ga4' },
      orderBy: { startedAt: 'desc' },
      take: 10,
    }),
    prisma.platformSyncLog.findMany({
      where: { platform: 'search_console' },
      orderBy: { startedAt: 'desc' },
      take: 10,
    }),
    prisma.platformDailyMetric.findMany({
      where: {
        platform: { in: ['ga4', 'search_console'] },
        metricDate: {
          gte: minStartDate,
          lte: todayStr,
        },
      },
      orderBy: { metricDate: 'desc' },
    }),
    getGscDataStateMetadataMap(),
    prisma.campaign.findMany({
      where: {
        platform: 'google_ads',
        isActive: true,
        NOT: [
          { accountExternalId: { startsWith: 'GA4-' } },
          { campaignCode: { startsWith: 'ga4_' } },
        ],
      },
    }),
    prisma.platformDailyMetric.findMany({
      where: {
        platform: 'google_ads',
        grain: 'campaign',
        metricDate: {
          gte: windowStartDate,
          lte: todayStr,
        },
        NOT: [
          { accountPropertyId: { startsWith: 'GA4-' } },
          { campaignExternalId: { startsWith: 'ga4_' } },
        ],
      },
    }),
  ]);

  const rawGa4Metrics = combinedMetrics.filter(
    (m) => m.platform === 'ga4' && m.metricDate >= windowStartDate,
  );
  const rawScMetrics = combinedMetrics.filter(
    (m) => m.platform === 'search_console' && m.metricDate >= windowStartDate,
  );
  const fallbackGa4Metrics = combinedMetrics.filter(
    (m) => m.platform === 'ga4' && m.metricDate >= fallback30Range.startDateStr,
  );
  const fallbackScMetrics = combinedMetrics.filter(
    (m) => m.platform === 'search_console' && m.metricDate >= fallback30Range.startDateStr,
  );

  const ga4Metrics = rawGa4Metrics.length > 0 ? rawGa4Metrics : fallbackGa4Metrics;
  const scMetrics = rawScMetrics.length > 0 ? rawScMetrics : fallbackScMetrics;
  const usingGa4FallbackWindow = rawGa4Metrics.length === 0 && fallbackGa4Metrics.length > 0;
  const usingScFallbackWindow = rawScMetrics.length === 0 && fallbackScMetrics.length > 0;

  const latestGa4Success = ga4Logs.find((l) => l.status === 'success');
  const latestGa4Log = ga4Logs[0];

  const latestScSuccess = scLogs.find((l) => l.status === 'success');
  const latestScLog = scLogs[0];

  // Discover properties strictly constrained to authorized company property IDs
  const defaultProps = [
    { id: '512879968', name: 'toantrung.com.vn', domain: 'toantrung.com.vn', url: 'https://toantrung.com.vn' },
    { id: '509190194', name: 'manhinhled.net.vn', domain: 'manhinhled.net.vn', url: 'https://manhinhled.net.vn' },
    { id: '538179128', name: 'bangled.vn', domain: 'bangled.vn', url: 'https://bangled.vn' },
    { id: '508951192', name: 'Toàn Trung - Bảng điện tử', domain: 'toantrung.com.vn', url: 'https://toantrung.com.vn' },
  ];

  const discoveredGa4Resources: Array<{ id: string; name: string }> = Array.isArray(conn?.accessibleResources)
    ? conn.accessibleResources.filter((r) => r.type === 'GA4_PROPERTY')
    : [];

  const ga4PropertiesDefs =
    discoveredGa4Resources.length > 0
      ? discoveredGa4Resources
          .filter((r) => ALLOWED_COMPANY_GA4_PROPERTY_IDS.includes(r.id))
          .map((r) => {
            const cleanName = r.name.replace(/^GA4:\s*/i, '').trim();
            const matchedDefault = defaultProps.find((d) => d.id === r.id);
            return {
              id: r.id,
              name: cleanName,
              domain: matchedDefault?.domain || cleanName,
              url: matchedDefault?.url || `https://${cleanName}`,
            };
          })
      : defaultProps;

  const ga4Properties = ga4PropertiesDefs.map((def) => {
    const propMetrics = ga4Metrics.filter((m) => m.accountPropertyId === def.id);
    const snapshotKey = `PERIOD_SNAPSHOT:${dateRange.totalCalendarDays}D:${dateRange.startDateStr}_${dateRange.endDateStr}`;
    const accountRows = propMetrics.filter((m) => m.grain === 'account' && !m.campaignExternalId?.startsWith('PERIOD_SNAPSHOT'));
    const pageRows = propMetrics.filter((m) => m.grain === 'page');
    const periodSnapshot = propMetrics.find((m) => m.grain === 'account' && m.campaignExternalId === snapshotKey && m.metricDate === todayStr);

    const hasAccountRows = accountRows.length > 0;
    const totalViews = hasAccountRows ? accountRows.reduce((sum, r) => sum + r.pageViews, 0) : null;
    const totalEvents = hasAccountRows ? accountRows.reduce((sum, r) => sum + r.impressions, 0) : null;

    // Multi-day deduplication handling:
    // 1. For 1 day (today), daily activeUsers is the exact unique active users.
    // 2. For multi-day periods, if periodSnapshot exists from provider matching exact period metadata, that is the true deduplicated count.
    // 3. If period snapshot is pending, fallback to sumDailyActiveUsers with isEstimatedPeriodUsers flag so UI is never blank.
    const sumDailyActiveUsers = hasAccountRows ? accountRows.reduce((sum, r) => sum + r.clicks, 0) : null;
    const deduplicatedPeriodUsers = periodSnapshot ? periodSnapshot.clicks : null;

    let activeUsers: number | null = null;
    let isEstimatedPeriodUsers = false;
    if (periodDays <= 1) {
      activeUsers = sumDailyActiveUsers;
    } else if (deduplicatedPeriodUsers !== null) {
      activeUsers = deduplicatedPeriodUsers;
    } else {
      activeUsers = sumDailyActiveUsers;
      isEstimatedPeriodUsers = true;
    }

    let status: 'HAS_DATA' | 'CONFIRMED_ZERO' | 'FAILED_SYNC' | 'STALE_DATA_WITH_ERROR' | 'LEGACY_UNVERIFIED' | 'NOT_SYNCED' | 'NOT_CONNECTED' = 'NOT_SYNCED';
    let statusMessage = 'Chưa có bản ghi đồng bộ cho khoảng thời gian này (Bấm Đồng bộ ngay)';

    const hasSuccessfulSyncLog = ga4Logs.some((l) => l.status === 'success' || l.status === 'partial');
    const isHistoricalSnapshotOnly = !hasSuccessfulSyncLog && accountRows.length > 0;

    if (!conn?.connected) {
      status = 'NOT_CONNECTED';
      statusMessage = 'Chưa liên kết tài khoản Google OAuth';
    } else if (latestGa4Log && latestGa4Log.status === 'failed') {
      status = hasAccountRows ? 'STALE_DATA_WITH_ERROR' : 'FAILED_SYNC';
      statusMessage = `Đồng bộ thất bại: ${latestGa4Log.errorMessage || 'Lỗi GA4 API'}`;
    } else if (hasAccountRows) {
      if (isHistoricalSnapshotOnly) {
        status = 'LEGACY_UNVERIFIED';
        statusMessage = 'Bản ghi lịch sử (Chưa đối soát qua phiên đồng bộ Google API chính thức)';
      } else if ((totalViews ?? 0) === 0 && (sumDailyActiveUsers ?? 0) === 0) {
        status = 'CONFIRMED_ZERO';
        statusMessage = 'Xác minh từ GA4 API: 0 lượt truy cập trong kỳ';
      } else {
        status = 'HAS_DATA';
        statusMessage = periodDays <= 1
          ? 'Xác minh từ GA4 API: Người dùng hoạt động thực tế trong ngày'
          : deduplicatedPeriodUsers !== null
            ? 'Xác minh từ GA4 API: Người dùng duy nhất đã khử trùng lặp toàn kỳ'
            : `Xác minh từ GA4 API: Đã có ${totalViews} lượt xem (Người dùng đa ngày cần snapshot khử trùng lặp khớp kỳ ${dateRange.startDateStr} đến ${dateRange.endDateStr})`;
      }
    }

    // Group top landing pages
    const pageMap = new Map<string, { views: number; totalDur: number }>();
    for (const p of pageRows) {
      const url = p.pageUrlRaw || '/';
      const cur = pageMap.get(url) || { views: 0, totalDur: 0 };
      cur.views += p.pageViews;
      cur.totalDur += (p.avgTimeOnPageSec || 0) * p.pageViews;
      pageMap.set(url, cur);
    }
    const topPages = Array.from(pageMap.entries())
      .sort((a, b) => b[1].views - a[1].views)
      .slice(0, 6)
      .map(([path, stats]) => ({
        path,
        views: stats.views,
        avgDurationSec: stats.views > 0 ? Math.round((stats.totalDur / stats.views) * 10) / 10 : 0,
      }));

    return {
      id: def.id,
      name: def.name,
      domain: def.domain,
      url: def.url,
      activeUsers,
      sumDailyActiveUsers,
      deduplicatedPeriodUsers,
      pageViews: totalViews,
      eventCount: totalEvents,
      status,
      statusMessage,
      source: `Google Analytics 4 API (property/${def.id})`,
      reportingPeriod: usingGa4FallbackWindow
        ? `${fallback30Range.startDateStr} đến ${todayStr} (Lũy kế gần nhất · Google trễ 24h cho ngày hôm nay)`
        : `${windowStartDate} đến ${todayStr}`,
      lastSyncAt: latestGa4Success?.completedAt?.toISOString() || conn?.ga4LastSyncAt || null,
      lastAttemptAt: latestGa4Log?.startedAt?.toISOString() || conn?.lastAttemptAt || null,
      consecutiveFailures: latestGa4Log?.consecutiveFailures ?? 0,
      isEstimatedPeriodUsers: periodDays > 1 && deduplicatedPeriodUsers === null,
      isPartialDay: periodDays <= 1,
      topPages,
    };
  });

  const discoveredScSites: Array<{ id: string; name: string }> = Array.isArray(conn?.accessibleResources)
    ? conn.accessibleResources.filter((r) => r.type === 'SEARCH_CONSOLE_SITE')
    : [];

  const sitesDefs =
    discoveredScSites.length > 0
      ? discoveredScSites
          .filter((s) => ALLOWED_COMPANY_GSC_SITES.includes(s.id))
          .map((s) => s.id)
      : ['https://toantrung.com.vn/', 'https://manhinhled.net.vn/', 'https://bangled.vn/'];

  const searchConsoleSites = sitesDefs.map((siteUrl) => {
    const siteMeta = gscMetadataMap[siteUrl] || null;
    const siteRows = scMetrics.filter((m) => m.accountPropertyId === siteUrl);
    const siteAccountRows = siteRows.filter((m) => m.grain === 'account');
    // Exclude the 75 legacy cumulative snapshot rows (id <= 1000) that were incorrectly stored as daily records on 2026-11-11
    const siteKeywordRows = siteRows.filter((m) => m.grain === 'keyword' && m.id > 1000);

    const hasAccountRows = siteAccountRows.length > 0;
    const totalClicks = hasAccountRows
      ? siteAccountRows.reduce((sum, r) => sum + r.clicks, 0)
      : null;
    const totalImpressions = hasAccountRows
      ? siteAccountRows.reduce((sum, r) => sum + r.impressions, 0)
      : null;

    let status: 'HAS_DATA' | 'CONFIRMED_ZERO' | 'KEYWORD_ONLY' | 'FAILED_SYNC' | 'STALE_DATA_WITH_ERROR' | 'NOT_SYNCED' | 'NOT_CONNECTED' = 'NOT_SYNCED';
    let statusMessage = 'Chưa có bản ghi đồng bộ tổng site trong khoảng thời gian này';

    if (!conn?.connected) {
      status = 'NOT_CONNECTED';
      statusMessage = 'Chưa liên kết tài khoản Google OAuth';
    } else if (siteMeta?.lastQueryStatus === 'QUERY_ERROR' || (latestScLog && latestScLog.status === 'failed')) {
      status = hasAccountRows ? 'STALE_DATA_WITH_ERROR' : 'FAILED_SYNC';
      statusMessage = `Truy vấn lỗi: ${siteMeta?.lastQueryError || latestScLog?.errorMessage || 'Lỗi Search Console'}`;
    } else if (hasAccountRows) {
      if ((totalClicks ?? 0) === 0 && (totalImpressions ?? 0) === 0) {
        status = 'CONFIRMED_ZERO';
        statusMessage = 'Xác nhận từ Search Console: 0 click & 0 hiển thị trong kỳ';
      } else {
        status = 'HAS_DATA';
        statusMessage = 'Dữ liệu xác minh từ Google Search Console';
      }
    } else if (siteKeywordRows.length > 0) {
      status = 'KEYWORD_ONLY';
      statusMessage = 'Đã có danh sách từ khóa theo ngày, chưa có bản ghi tổng hợp site';
    } else if (siteMeta?.lastQueryStatus === 'OK') {
      // R01: Không coi ngày không có dòng luôn là lỗi đồng bộ — nếu truy vấn thành công nhưng 0 dòng tức là 0 lượt hiển thị
      status = 'CONFIRMED_ZERO';
      statusMessage = 'Truy vấn GSC thành công: Không phát sinh dòng hiển thị/click trong kỳ';
    }

    // Group keywords
    const kwMap = new Map<string, { clicks: number; impressions: number }>();
    for (const r of siteKeywordRows) {
      const kw = (r.keywordRaw || '').trim();
      if (!kw || kw.toLowerCase() === 'null' || kw === '(not set)') continue;
      const cur = kwMap.get(kw) || { clicks: 0, impressions: 0 };
      cur.clicks += r.clicks;
      cur.impressions += r.impressions;
      kwMap.set(kw, cur);
    }

    const topQueries = Array.from(kwMap.entries())
      .sort((a, b) => b[1].clicks - a[1].clicks || b[1].impressions - a[1].impressions)
      .slice(0, 10)
      .map(([keyword, stats]) => ({
        keyword,
        clicks: stats.clicks,
        impressions: stats.impressions,
        ctrText: stats.impressions > 0 ? `${((stats.clicks / stats.impressions) * 100).toFixed(1)}%` : '0%',
      }));

    const sortedAccountDates = Array.from(new Set(siteAccountRows.map((r) => r.metricDate))).sort();
    const earliestMetricDate = sortedAccountDates[0] || null;
    const latestMetricDate = sortedAccountDates[sortedAccountDates.length - 1] || null;
    const observedInclusiveDays =
      earliestMetricDate && latestMetricDate
        ? countInclusiveCalendarDays(earliestMetricDate, latestMetricDate)
        : 0;

    // R01: Phân loại từng ngày theo metadata nguồn (`FINALIZED` | `PRELIMINARY` | `UNKNOWN` | `QUERY_ERROR`), không đoán theo >= 3 ngày
    let finalizedDaysCount = 0;
    let preliminaryDaysCount = 0;
    let unknownStateDaysCount = 0;

    for (const d of sortedAccountDates) {
      const dState = classifyGscDateBySourceMetadata(d, siteMeta);
      if (dState === 'FINALIZED') finalizedDaysCount++;
      else if (dState === 'PRELIMINARY') preliminaryDaysCount++;
      else unknownStateDaysCount++;
    }

    const zeroRowDaysCount =
      observedInclusiveDays > 0
        ? Math.max(0, observedInclusiveDays - sortedAccountDates.length)
        : 0;

    const dataCompletenessState: 'FINALIZED' | 'PRELIMINARY' | 'UNKNOWN' | 'QUERY_ERROR' =
      siteMeta?.lastQueryStatus === 'QUERY_ERROR' || (latestScLog && latestScLog.status === 'failed')
        ? 'QUERY_ERROR'
        : sortedAccountDates.length === 0
          ? siteMeta?.lastQueryStatus === 'OK'
            ? 'FINALIZED'
            : 'UNKNOWN'
          : unknownStateDaysCount > 0
            ? 'UNKNOWN'
            : preliminaryDaysCount > 0
              ? 'PRELIMINARY'
              : 'FINALIZED';

    return {
      siteUrl,
      domain: siteUrl.replace(/^https?:\/\//, '').replace(/\/$/, ''),
      totalQueries: kwMap.size,
      totalClicks,
      totalImpressions,
      daysWithDataCount: sortedAccountDates.length,
      observedInclusiveDays,
      zeroRowDaysCount,
      finalizedDaysCount,
      unfinalizedDaysCount: preliminaryDaysCount,
      preliminaryDaysCount,
      unknownStateDaysCount,
      dataCompletenessState,
      earliestMetricDate,
      latestMetricDate,
      hasIncompleteData: dataCompletenessState === 'PRELIMINARY' || dataCompletenessState === 'UNKNOWN',
      status,
      statusMessage,
      source: `Google Search Console API (${siteUrl})`,
      reportingPeriod: usingScFallbackWindow
        ? `${fallback30Range.startDateStr} đến ${todayStr} (Lũy kế gần nhất · GSC trễ 24-48h cho ngày hôm nay)`
        : `${windowStartDate} đến ${todayStr}`,
      lastSyncAt: latestScSuccess?.completedAt?.toISOString() || conn?.scLastSyncAt || null,
      lastAttemptAt: latestScLog?.startedAt?.toISOString() || conn?.lastAttemptAt || null,
      consecutiveFailures: latestScLog?.consecutiveFailures ?? 0,
      topQueries,
    };
  });

  // Aggregate Google Ads spend from parallel pre-fetched metrics
  const hasAdsMetrics = realAdsMetrics.length > 0;
  const totalAdsSpendMicros = realAdsMetrics.reduce((sum, m) => sum + (m.spendMicros || 0n), 0n);
  const totalAdsSpendVnd = hasAdsMetrics ? Number(totalAdsSpendMicros / 1_000_000n) : null;

  let adsStatus: 'ACTIVE_SPEND' | 'ZERO_SPEND_READY' | 'CONFIRMED_ZERO' | 'UNAVAILABLE' | 'UNCONFIGURED' = 'UNAVAILABLE';
  let adsMessage = '';

  if (!conn?.connected) {
    adsStatus = 'UNCONFIGURED';
    adsMessage = 'Chưa liên kết tài khoản Google OAuth';
  } else if (!conn?.selectedGadsCustomerId && !conn?.detectedGadsCustomerId) {
    adsStatus = 'UNCONFIGURED';
    adsMessage = 'Chưa chọn Customer ID Google Ads trong cấu hình kết nối';
  } else if (hasAdsMetrics) {
    if (totalAdsSpendVnd !== null && totalAdsSpendVnd > 0) {
      adsStatus = 'ACTIVE_SPEND';
      adsMessage = `Đang quản lý ${realAdsCampaigns.length} chiến dịch Google Ads với chi phí ${totalAdsSpendVnd.toLocaleString('vi-VN')} đ trong kỳ`;
    } else {
      adsStatus = 'CONFIRMED_ZERO';
      adsMessage = 'Xác minh từ Google Ads API: 0 đ chi phí trong kỳ';
    }
  } else {
    adsStatus = 'UNAVAILABLE';
    adsMessage = 'Chưa có bản ghi chi phí Google Ads cho kỳ này (Nhập từ file Excel/CSV hoặc kích hoạt Google Ads API)';
  }

  return {
    connectedEmail: conn?.connectedEmail || null,
    connectedName: conn?.connectedName || null,
    lastSyncAt: conn?.lastSyncAt || null,
    ga4: {
      totalProperties: ga4Properties.length,
      properties: ga4Properties,
    },
    searchConsole: {
      totalSites: searchConsoleSites.length,
      sites: searchConsoleSites,
    },
    googleAds: {
      connectedEmail: conn?.connectedEmail || null,
      customerId: conn?.selectedGadsCustomerId || conn?.detectedGadsCustomerId || 'Chưa liên kết Customer ID',
      status: adsStatus,
      activeCampaignsCount: realAdsCampaigns.length,
      totalSpendVnd: totalAdsSpendVnd,
      spendVndText: totalAdsSpendVnd !== null ? `${totalAdsSpendVnd.toLocaleString('vi-VN')} đ` : '—',
      source: 'Google Ads API / Nhập file Excel báo cáo Ads',
      statusMessage: adsMessage,
    },
    googleTrends: (() => {
      const mergedQueries = searchConsoleSites
        .flatMap((s) =>
          s.topQueries.map((q) => ({
            ...q,
            domain: s.domain,
          })),
        )
        .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
        .slice(0, 6);
      const maxImp = Math.max(...mergedQueries.map((q) => q.impressions), 100);
      const derivedTopics = mergedQueries.map((q) => ({
        topic: `${q.keyword} (${q.domain})`,
        interestScore: Math.min(100, Math.max(25, Math.round((q.impressions / maxImp) * 85 + (q.clicks > 5 ? 15 : 5)))),
        trend: (q.clicks >= 10 || q.impressions >= 200 ? 'rising' : 'stable') as 'rising' | 'stable',
        searchQuery: `${q.clicks} clicks · ${q.impressions.toLocaleString('vi-VN')} hiển thị (${q.ctrText} CTR)`,
      }));
      return {
        status: derivedTopics.length > 0 ? ('LIVE_SEARCH_DEMAND' as const) : ('RESTRICTED_ACCESS' as const),
        marketCluster:
          derivedTopics.length > 0
            ? 'Tổng hợp trực tiếp từ Xu hướng Tìm kiếm Thực tế trên Google Search Console (3 Website Toàn Trung)'
            : 'Chưa có dữ liệu từ khóa tìm kiếm thực tế trong kỳ.',
        topics: derivedTopics,
      };
    })(),
  };
}

