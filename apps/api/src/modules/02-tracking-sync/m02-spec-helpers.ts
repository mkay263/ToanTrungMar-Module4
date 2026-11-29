import {
  sanitizeLandingPageUrl,
  type DataFreshnessState,
  type M02AdsSectionDto,
  type M02CampaignRowDto,
  type M02LandingPageCategoryKey,
} from '@toantrung/contracts';
import { paginateArray } from '../../core/website-catalog';

export function mapGa4ChannelGroup(rawChannelGroup: string): {
  key: string;
  label: string;
  source: string;
  medium: string;
} {
  const s = (rawChannelGroup || '').trim().toLowerCase();
  if (!s || s === '(not set)' || s === 'unassigned' || s === 'chưa xác định') {
    return { key: 'unknown', label: 'Chưa xác định', source: 'Chưa xác định', medium: 'Chưa phân loại' };
  }
  if (s.includes('organic search') || s.includes('tìm kiếm tự nhiên')) {
    return { key: 'organic', label: 'Tìm kiếm tự nhiên', source: 'Google / Search', medium: 'organic' };
  }
  if (s.includes('paid search') || s.includes('cpc') || s.includes('ppc') || s.includes('cross-network') || s.includes('display')) {
    return { key: 'paid_ads', label: 'Google Ads', source: 'google', medium: 'cpc' };
  }
  if (s.includes('paid social')) {
    return { key: 'paid_social', label: 'Quảng cáo mạng xã hội', source: 'social', medium: 'paid_social' };
  }
  if (s.includes('social') || s.includes('facebook') || s.includes('zalo') || s.includes('tiktok')) {
    return { key: 'social', label: 'Mạng xã hội', source: 'social', medium: 'social' };
  }
  if (s.includes('direct') || s === '(none)') {
    return { key: 'direct', label: 'Truy cập trực tiếp', source: '(direct)', medium: '(none)' };
  }
  if (s.includes('referral')) {
    return { key: 'referral', label: 'Website giới thiệu', source: 'referral', medium: 'referral' };
  }
  return { key: 'other', label: rawChannelGroup.trim() || 'Khác', source: rawChannelGroup.trim(), medium: 'other' };
}

export function mapCrmChannelKey(channelLabel: string): string {
  const l = channelLabel.toLowerCase();
  if (l === 'google ads') return 'paid_ads';
  if (l === 'quảng cáo facebook') return 'paid_social';
  if (l === 'tìm kiếm tự nhiên') return 'organic';
  if (l === 'mạng xã hội') return 'social';
  if (l === 'website giới thiệu') return 'referral';
  if (l === 'truy cập trực tiếp') return 'direct';
  return 'unknown';
}

export function microsToUnitNumber(micros: bigint | null | undefined): number {
  if (!micros) return 0;
  return Number((Number(micros) / 1_000_000).toFixed(2));
}

export function conversionsMicrosToNumber(micros: bigint | null | undefined): number {
  if (!micros) return 0;
  // Giữ phần thập phân từ phân bổ Data-Driven / Fractional Conversions (không ép thành số nguyên)
  return Number((Number(micros) / 1_000_000).toFixed(2));
}

export function cleanLandingPagePath(rawUrl: string): string {
  const sanitized = sanitizeLandingPageUrl(rawUrl);
  if (!sanitized || sanitized === '(not set)') return sanitized || '/';
  try {
    const isFull = /^https?:\/\//i.test(sanitized);
    const parsed = new URL(isFull ? sanitized : `https://example.local${sanitized.startsWith('/') ? '' : '/'}${sanitized}`);
    const noiseKeys = new Set([
      'gtm_latency',
      'gtm_debug',
      'gclid',
      'fbclid',
      'wbraid',
      'gbraid',
      'gad_source',
      '_gl',
      'srsltid',
    ]);
    for (const k of Array.from(parsed.searchParams.keys())) {
      const kl = k.toLowerCase();
      if (noiseKeys.has(kl) || kl.startsWith('utm_')) {
        parsed.searchParams.delete(k);
      }
    }
    const qs = parsed.searchParams.toString();
    const pathPart = parsed.pathname || '/';
    if (isFull) {
      return `${parsed.origin}${pathPart}${qs ? `?${qs}` : ''}`;
    }
    return `${pathPart}${qs ? `?${qs}` : ''}`;
  } catch {
    return sanitized;
  }
}

export function classifyLandingPageCategory(pathStr: string): {
  categoryKey: M02LandingPageCategoryKey;
  categoryLabel: string;
} {
  const lower = (pathStr || '').trim().toLowerCase();
  if (
    !lower ||
    lower === '(not set)' ||
    lower.includes('/wp-admin') ||
    lower.includes('/wp-login') ||
    lower.includes('/admin') ||
    lower.includes('gtm_latency') ||
    lower.includes('/preview') ||
    lower.includes('/cart') ||
    lower.includes('/checkout') ||
    /[?&]p=\d+/.test(lower)
  ) {
    return { categoryKey: 'technical_noise', categoryLabel: 'Trang kỹ thuật / (not set)' };
  }

  let pathnameOnly = lower;
  try {
    if (/^https?:\/\//i.test(lower)) {
      pathnameOnly = new URL(lower).pathname.toLowerCase();
    } else {
      pathnameOnly = lower.split('?')[0];
    }
  } catch {
    // ignore
  }

  if (pathnameOnly === '/' || pathnameOnly === '' || pathnameOnly === '/trang-chu/' || pathnameOnly === '/home/') {
    return { categoryKey: 'homepage', categoryLabel: 'Trang chủ' };
  }
  if (/bao-gia|bang-gia|lien-he|tu-van|contact|quote/.test(pathnameOnly)) {
    return { categoryKey: 'quote_contact', categoryLabel: 'Báo giá & Liên hệ' };
  }
  if (/du-an|cong-trinh|project|case-study/.test(pathnameOnly)) {
    return { categoryKey: 'project', categoryLabel: 'Dự án thực tế' };
  }
  if (/san-pham|man-hinh-led|bang-led|bang-dien-tu|module-led|led-|cabin|bo-xu-ly|product/.test(pathnameOnly)) {
    return { categoryKey: 'product', categoryLabel: 'Sản phẩm LED' };
  }
  if (/tin-tuc|blog|kien-thuc|huong-dan|kich-thuoc|bai-viet|news|chia-se/.test(pathnameOnly)) {
    return { categoryKey: 'content_seo', categoryLabel: 'Tin tức & Kiến thức' };
  }
  return { categoryKey: 'other', categoryLabel: 'Trang khác' };
}


export function buildM02AdsSectionDto(params: {
  hasConnectedAdsData: boolean;
  isGoogleOAuthError: boolean;
  connectionStatus?: string | null;
  effectiveAdsAllWebsites: boolean;
  unattributedAccountCampaignCount: number;
  selectedWebsiteDomain?: string | null;
  adsTotalCost: number | null;
  adsTotalImpr: number | null;
  adsTotalClicks: number | null;
  adsCtrPct: number | null;
  adsAvgCpc: number | null;
  adsTotalConv: number | null;
  adsCostPerConv: number | null;
  activeCampaignsCount: number;
  campaignList: M02CampaignRowDto[];
  allScopedAdLeadsCount: number;
  validScopedAdLeadsCount: number;
  wonScopedAdLeadsCount: number;
  crmCpl: number | null;
  adsSeries: M02AdsSectionDto['series'];
  adsPreviousSeries: M02AdsSectionDto['previousSeries'];
  adsPage: number;
  adsPageSize: number;
  liveOrDbAdGroups: M02AdsSectionDto['breakdowns']['adGroups'];
  liveOrDbKeywords: M02AdsSectionDto['breakdowns']['keywords'];
  scopedSearchTerms: M02AdsSectionDto['breakdowns']['searchTerms'];
  scopedLandingPages: M02AdsSectionDto['breakdowns']['landingPages'];
  timeSchedule: M02AdsSectionDto['breakdowns']['timeSchedule'];
  devices: M02AdsSectionDto['breakdowns']['devices'];
  breakdownsDataState: M02AdsSectionDto['breakdowns']['dataState'];
  gadsLiveSnapFetchedAt: string | null;
  hasGadsLiveSnap: boolean;
  periodRangeLabel: string;
  websiteSuffix: string;
  todayHint: string;
}): M02AdsSectionDto {
  const {
    hasConnectedAdsData,
    isGoogleOAuthError,
    connectionStatus,
    effectiveAdsAllWebsites,
    unattributedAccountCampaignCount,
    selectedWebsiteDomain,
    adsTotalCost,
    adsTotalImpr,
    adsTotalClicks,
    adsCtrPct,
    adsAvgCpc,
    adsTotalConv,
    adsCostPerConv,
    activeCampaignsCount,
    campaignList,
    allScopedAdLeadsCount,
    validScopedAdLeadsCount,
    wonScopedAdLeadsCount,
    crmCpl,
    adsSeries,
    adsPreviousSeries,
    adsPage,
    adsPageSize,
    liveOrDbAdGroups,
    liveOrDbKeywords,
    scopedSearchTerms,
    scopedLandingPages,
    timeSchedule,
    devices,
    breakdownsDataState,
    gadsLiveSnapFetchedAt,
    hasGadsLiveSnap,
    periodRangeLabel,
    websiteSuffix,
    todayHint,
  } = params;

  const buildBreakdownNote = (entityLabel: string, rowCount: number): string | null => {
    if (rowCount > 0) return null;
    if (!hasConnectedAdsData) {
      return `Chưa kết nối tài khoản Google Ads nên chưa tải được dữ liệu ${entityLabel}.`;
    }
    if (isGoogleOAuthError) {
      return `Phiên OAuth Google Ads đang gặp sự cố (${connectionStatus}). Vui lòng vào Cài đặt → Tích hợp Google để kết nối lại.`;
    }
    if (!hasGadsLiveSnap) {
      return `Đang đồng bộ dữ liệu ${entityLabel} từ Google Ads API cho ${periodRangeLabel}. Vui lòng bấm "Tải lại dữ liệu" sau vài giây.`;
    }
    return `Chưa phát sinh dữ liệu ${entityLabel} trong ${periodRangeLabel}${websiteSuffix}${todayHint}. Kết nối Google Ads vẫn đang hoạt động bình thường.`;
  };

  return {
    status: !hasConnectedAdsData ? 'UNCONFIGURED' : isGoogleOAuthError ? 'ERROR' : 'CONNECTED',
    statusMessage: !hasConnectedAdsData
      ? 'Chưa kết nối tài khoản Google OAuth có quyền Google Ads. Vào Cài đặt → Tích hợp Google để kết nối trực tiếp qua OAuth.'
      : isGoogleOAuthError
        ? `Kết nối OAuth Google Ads đang báo lỗi (${connectionStatus}). Vào Cài đặt → Tích hợp Google để kết nối lại.`
        : !effectiveAdsAllWebsites && unattributedAccountCampaignCount > 0 && selectedWebsiteDomain
          ? `Có ${unattributedAccountCampaignCount} chiến dịch cấp tài khoản chưa gắn riêng cho ${selectedWebsiteDomain}; chọn "Tất cả website" để xem tổng chi phí cấp tài khoản.`
          : adsTotalCost === 0
            ? `Đã kết nối tài khoản Google Ads v26 (${campaignList.length} chiến dịch trong phạm vi; hiện đang tạm dừng hoặc phát sinh 0 ₫ chi tiêu trong kỳ chọn).`
            : effectiveAdsAllWebsites
              ? `Đang tổng hợp ${activeCampaignsCount} chiến dịch đang chạy (trên tổng ${campaignList.length} chiến dịch) của toàn bộ website kèm link đích.`
              : 'Đã đồng bộ chỉ số chiến dịch Google Ads v26 và đối soát Lead CRM.',
    currencyCode: 'VND',
    adsScopeMode: effectiveAdsAllWebsites ? 'ALL_WEBSITES' : 'SELECTED_WEBSITE',
    activeCampaignsCount,
    totalCampaignsCount: campaignList.length,
    metrics: {
      cost: adsTotalCost,
      impressions: adsTotalImpr,
      clicks: adsTotalClicks,
      ctrPct: adsCtrPct,
      avgCpc: adsAvgCpc,
      conversions: adsTotalConv,
      costPerConversion: adsCostPerConv,
      attributedLeadCount: allScopedAdLeadsCount,
      validAttributedLeadCount: validScopedAdLeadsCount,
      wonAttributedLeadCount: wonScopedAdLeadsCount,
      costPerValidLead: crmCpl,
      reconciliationNote: !hasConnectedAdsData
        ? `Ghi nhận ${validScopedAdLeadsCount} Lead hợp lệ có bằng chứng quảng cáo (GCLID/UTM) trong CRM; cần kết nối Google Ads API để tính CPL thực tế.`
        : unattributedAccountCampaignCount > 0 && selectedWebsiteDomain
          ? `Không chia đều chi phí của ${unattributedAccountCampaignCount} chiến dịch chưa phân bổ website.`
          : 'CPL tính trên chi phí quảng cáo thực tế đối soát cùng phạm vi với Lead hợp lệ từ quảng cáo.',
    },
    series: adsSeries,
    previousSeries: adsPreviousSeries,
    campaigns: paginateArray(campaignList, adsPage, adsPageSize),
    breakdowns: {
      adGroups: liveOrDbAdGroups,
      keywords: liveOrDbKeywords,
      searchTerms: scopedSearchTerms,
      landingPages: scopedLandingPages,
      timeSchedule,
      dataState: breakdownsDataState,
      fetchedAt: gadsLiveSnapFetchedAt,
      adGroupAvailabilityNote: buildBreakdownNote('nhóm quảng cáo', liveOrDbAdGroups.length),
      landingPageAvailabilityNote: buildBreakdownNote('trang đích Google Ads', (scopedLandingPages ?? []).length),
      searchTermAvailabilityNote: buildBreakdownNote('cụm từ tìm kiếm Google Ads', (scopedSearchTerms ?? []).length),
      keywordAvailabilityNote: buildBreakdownNote('từ khóa quảng cáo', liveOrDbKeywords.length),
      devices,
      regions: [],
    },
  };
}

export function resolveM02LatestFreshnessDates(params: {
  ga4LiveSnaps: Array<{ fetchedAt?: string | null; daily: Array<{ date: string; sessions: number; pageViews: number; users: number }> }>;
  accountRows: Array<{ metricDate: string }>;
  lastSuccessCompletedAt?: Date | null;
}) {
  const { ga4LiveSnaps, accountRows, lastSuccessCompletedAt } = params;
  const lastSuccessLog = lastSuccessCompletedAt ? { completedAt: lastSuccessCompletedAt } : null;
  // Determine truthful latest source data date from actual daily rows (never blind endDateStr)
  let latestGa4LiveDailyDate: string | null = null;
  let latestGa4FetchedAt: string | null = null;
  for (const snap of ga4LiveSnaps) {
    if (snap.fetchedAt && (!latestGa4FetchedAt || snap.fetchedAt > latestGa4FetchedAt)) {
      latestGa4FetchedAt = snap.fetchedAt;
    }
    for (const d of snap.daily) {
      if ((d.sessions > 0 || d.pageViews > 0 || d.users > 0) && (!latestGa4LiveDailyDate || d.date > latestGa4LiveDailyDate)) {
        latestGa4LiveDailyDate = d.date;
      }
    }
  }
  const latestDbDate = accountRows[accountRows.length - 1]?.metricDate || null;
  const latestDataThrough =
    latestGa4LiveDailyDate && latestDbDate
      ? (latestGa4LiveDailyDate > latestDbDate ? latestGa4LiveDailyDate : latestDbDate)
      : latestGa4LiveDailyDate || latestDbDate;
  const realLastSuccessAt = latestGa4FetchedAt || lastSuccessLog?.completedAt?.toISOString() || null;

  return { latestDataThrough, realLastSuccessAt };
}

export function buildM02ScopeFreshnessCoverage(params: {
  scope: {
    websiteId: string;
    websiteLabel: string;
    domain: string | null;
    startDateStr: string;
    endDateStr: string;
    timezone: string;
    isTodayIncluded: boolean;
    prevStartDateStr: string;
    prevEndDateStr: string;
    selectedWebsite: { domain: string } | null;
    availableWebsites: Array<{ domain: string; ga4PropertyId?: string | null }>;
  };
  checkedAt: string;
  realLastSuccessAt: string | null;
  latestDataThrough: string | null;
  isError: boolean;
  hasTrafficData: boolean;
  propIdsCount: number;
}) {
  const { scope, checkedAt, realLastSuccessAt, latestDataThrough, isError, hasTrafficData, propIdsCount } = params;
  const propIds = { length: propIdsCount };
  return {
    scope: {
      websiteId: scope.websiteId,
      websiteLabel: scope.websiteLabel,
      domain: scope.domain,
      startDate: scope.startDateStr,
      endDate: scope.endDateStr,
      timezone: scope.timezone,
      isTodayIncluded: scope.isTodayIncluded,
      cohortDefinition: 'Truy cập website, chiến dịch quảng cáo và Lead CRM phát sinh trong kỳ đang chọn',
      previousStartDate: scope.prevStartDateStr,
      previousEndDate: scope.prevEndDateStr,
    },
    freshness: {
      lastCheckedAt: checkedAt,
      checkedAt,
      lastSuccessAt: realLastSuccessAt,
      lastSyncedAt: realLastSuccessAt,
      dataThrough: latestDataThrough,
      latestSourceDataAt: latestDataThrough,
      fromCache: false,
      state: (isError
        ? 'ERROR'
        : !hasTrafficData
          ? 'NO_DATA'
          : scope.isTodayIncluded
            ? 'PRELIMINARY'
            : 'FINALIZED') as DataFreshnessState,
      statusMessage: isError
        ? 'Không tải được dữ liệu mới từ GA4; vui lòng kiểm tra kết nối.'
        : !hasTrafficData
          ? 'Đang đồng bộ dữ liệu GA4 nền cho khoảng thời gian này.'
          : scope.isTodayIncluded
            ? 'Số liệu trong ngày đang tạm tính (GA4 cập nhật đầy đủ sau 24–48 giờ).'
            : latestDataThrough
              ? `Dữ liệu đến ${latestDataThrough}`
              : 'Đã đồng bộ dữ liệu.',
    },
    coverage: {
      availableWebsites: scope.availableWebsites,
      includedWebsites: scope.selectedWebsite
        ? [scope.selectedWebsite.domain]
        : scope.availableWebsites.map((w) => w.domain),
      missingWebsites: scope.availableWebsites
        .filter((w) => !w.ga4PropertyId)
        .map((w) => w.domain),
      note:
        !scope.selectedWebsite && propIds.length > 1
          ? 'Khi chọn "Tất cả website", chỉ số "Người dùng" và "Thời gian tương tác/người dùng hoạt động" cần xem theo từng website để không cộng trùng người dùng giữa các GA4 property.'
          : null,
    },
  };
}

export function buildM02ProductInterestRows(
  products: Array<{ id: number; productName: string }>,
  validLeads: Array<{ leadProducts: Array<{ productId: number }> }>,
) {
  // Product interest rows
  const productInterestRows = products
    .map((prod) => {
      const leadCnt = validLeads.filter((l) =>
        l.leadProducts.some((lp: { productId: number }) => lp.productId === prod.id),
      ).length;
      return {
        productId: prod.id,
        productName: prod.productName,
        productUrl: null,
        pageViews: null,
        users: null,
        phoneClicks: null,
        zaloClicks: null,
        validLeadCount: leadCnt,
      };
    })
    .filter((p) => p.validLeadCount > 0)
    .sort((a, b) => b.validLeadCount - a.validLeadCount);

  return productInterestRows;
}

export function buildM02TrafficMetrics(p: {
  periodUsers: number | null;
  periodNewUsers: number | null;
  totalSessions: number | null;
  totalPageViews: number | null;
  periodEngagementRatePct: number | null;
  periodEngagedSessions: number | null;
  periodAvgEngagementSec: number | null;
  validFormLeadsCount: number;
  formEventTotal: number | null;
  activeUsers30m: number | null;
  activeWindowCheckedAt: string | null;
  prevSessionsTotal: number | null;
  prevPageViewsTotal: number | null;
  prevValidFormLeadsCount: number;
}) {
  return {
    users: p.periodUsers,
    newUsers: p.periodNewUsers,
    sessions: p.totalSessions,
    pageViews: p.totalPageViews,
    engagementRatePct: p.periodEngagementRatePct,
    engagedSessions: p.periodEngagedSessions,
    averageEngagementSeconds: p.periodAvgEngagementSec,
    validFormLeadCount: p.validFormLeadsCount,
    formEventCount: p.formEventTotal,
    activeUsers30m: p.activeUsers30m,
    activeWindowCheckedAt: p.activeWindowCheckedAt,
    previousSessions: p.prevSessionsTotal,
    previousUsers: null,
    previousPageViews: p.prevPageViewsTotal,
    previousFormLeadCount: p.prevValidFormLeadsCount,
  };
}

export function unwrapCachedM02Spec<T extends { freshness: object }>(cached: { fromCache: boolean; data: T }): T {
  if (!cached.fromCache) return cached.data;
  const now = new Date().toISOString();
  return { ...cached.data, freshness: { ...cached.data.freshness, lastCheckedAt: now, checkedAt: now, fromCache: true } };
}
