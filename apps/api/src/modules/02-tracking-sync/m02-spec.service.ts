import { prisma } from '@toantrung/database';
import {
  isL2Valid,
  normalizeMarketingChannelDisplay,
  type M02AdsSectionDto,
  type M02CampaignDailyRowDto,
  type M02CampaignRowDto,
  type M02ChannelRowDto,
  type M02Ga4EventItemDto,
  type M02InteractionRowDto,
  type M02LandingPageCategoryKey,
  type M02LandingPageCategorySummaryDto,
  type M02LandingPageRowDto,
  type M02SourceMediumRowDto,
  type M02TrafficInteractionDto,
  type M02TrafficSeriesPointDto,
} from '@toantrung/contracts';
import {
  matchesWebsiteDomain,
  paginateArray,
  resolveDashboardScope,
  sanitizeLandingPageUrl,
} from '../../core/website-catalog';
import { getOrComputeScopedCache } from '../../core/cache/server-data-cache';
import {
  getGa4LiveSnapshotsForProperties,
  getGa4RealtimeSnapshotNonBlocking,
} from './ga4-live-cache.service';
import { getGoogleAdsLiveSnapshotNonBlocking } from './gads-live-cache.service';
import {
  classifyCampaignWebsiteAttribution,
  getCampaignFinalUrlsMapNonBlocking,
  getGoogleAdsApiConfig,
  getGoogleConnection,
} from './google-oauth.service';
import { mergeCanonicalAdsCampaignDailyMetrics } from '../../core/unified-ads-metrics';
import { computeCostPerValidAdLead } from '../03-keywords-ads/m03-spec.service';
import { getStoredTouchpoints } from './service';

function mapGa4ChannelGroup(rawChannelGroup: string): {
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

function mapCrmChannelKey(channelLabel: string): string {
  const l = channelLabel.toLowerCase();
  if (l === 'google ads') return 'paid_ads';
  if (l === 'quảng cáo facebook') return 'paid_social';
  if (l === 'tìm kiếm tự nhiên') return 'organic';
  if (l === 'mạng xã hội') return 'social';
  if (l === 'website giới thiệu') return 'referral';
  if (l === 'truy cập trực tiếp') return 'direct';
  return 'unknown';
}

function microsToUnitNumber(micros: bigint | null | undefined): number {
  if (!micros) return 0;
  return Number((Number(micros) / 1_000_000).toFixed(2));
}

function conversionsMicrosToNumber(micros: bigint | null | undefined): number {
  if (!micros) return 0;
  // Giữ phần thập phân từ phân bổ Data-Driven / Fractional Conversions (không ép thành số nguyên)
  return Number((Number(micros) / 1_000_000).toFixed(2));
}

function cleanLandingPagePath(rawUrl: string): string {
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

function classifyLandingPageCategory(pathStr: string): {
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

export async function getM02TrafficInteractionSpec(params?: {
  websiteId?: string | null;
  preset?: string | null;
  from?: string | null;
  to?: string | null;
  page?: number;
  pageSize?: number;
  adsPage?: number;
  adsPageSize?: number;
  adsScope?: 'all' | 'website';
  compare?: boolean;
  bypassCache?: boolean;
}): Promise<M02TrafficInteractionDto> {
  const scope = await resolveDashboardScope(params);
  const propIds = scope.ga4PropertyIds;
  const cacheKey = `m02-spec:${scope.websiteId}:${scope.preset}:${scope.startDateStr}:${scope.endDateStr}:${params?.page || 1}:${params?.pageSize || 20}:${params?.adsPage || 1}:${params?.adsPageSize || 20}:${params?.adsScope || 'default'}:${params?.compare ? 'cmp' : 'nocmp'}`;

  const cached = await getOrComputeScopedCache<M02TrafficInteractionDto>({
    key: cacheKey,
    domains: ['tracking', 'ads', 'leads', 'websites'],
    ttlMs: 120_000,
    bypassCache: params?.bypassCache,
    compute: async () => {
      const checkedAt = new Date().toISOString();
      const adsCfg = await getGoogleAdsApiConfig();

  const [
    accountRows,
    prevAccountRows,
    pageRows,
    adsMetricRows,
    prevAdsMetricRows,
    realAdsCatalog,
    googleOAuthConn,
    leads,
    prevLeads,
    products,
    touchpoints,
    syncLogs,
    realtime,
    ga4LiveSnaps,
    prevGa4LiveSnaps,
    gadsLiveSnap,
    prevGadsLiveSnap,
    finalUrlsMap,
  ] = await Promise.all([
    propIds.length > 0
      ? prisma.platformDailyMetric.findMany({
          where: {
            platform: 'ga4',
            grain: 'account',
            accountPropertyId: { in: propIds },
            metricDate: { gte: scope.startDateStr, lte: scope.endDateStr },
            NOT: { campaignExternalId: { startsWith: 'PERIOD_SNAPSHOT:' } },
          },
          orderBy: { metricDate: 'asc' },
        })
      : Promise.resolve([]),
    propIds.length > 0
      ? prisma.platformDailyMetric.findMany({
          where: {
            platform: 'ga4',
            grain: 'account',
            accountPropertyId: { in: propIds },
            metricDate: { gte: scope.prevStartDateStr, lte: scope.prevEndDateStr },
            NOT: { campaignExternalId: { startsWith: 'PERIOD_SNAPSHOT:' } },
          },
        })
      : Promise.resolve([]),
    propIds.length > 0
      ? prisma.platformDailyMetric.findMany({
          where: {
            platform: 'ga4',
            grain: 'page',
            accountPropertyId: { in: propIds },
            metricDate: { gte: scope.startDateStr, lte: scope.endDateStr },
          },
        })
      : Promise.resolve([]),
    prisma.platformDailyMetric.findMany({
      where: {
        platform: { in: ['google_ads', 'facebook_ads', 'facebook'] },
        grain: { in: ['campaign', 'ad_group', 'keyword'] },
        metricDate: { gte: scope.startDateStr, lte: scope.endDateStr },
        NOT: [
          { accountPropertyId: { startsWith: 'GA4-' } },
          { campaignExternalId: { startsWith: 'ga4_' } },
        ],
      },
      include: {
        campaign: {
          select: {
            id: true,
            campaignCode: true,
            campaignName: true,
            utmCampaignSlug: true,
            isActive: true,
            platform: true,
          },
        },
      },
      orderBy: { metricDate: 'asc' },
    }),
    params?.compare
      ? prisma.platformDailyMetric.findMany({
          where: {
            platform: { in: ['google_ads', 'facebook_ads', 'facebook'] },
            grain: 'campaign',
            metricDate: { gte: scope.prevStartDateStr, lte: scope.prevEndDateStr },
            NOT: [
              { accountPropertyId: { startsWith: 'GA4-' } },
              { campaignExternalId: { startsWith: 'ga4_' } },
            ],
          },
          include: {
            campaign: {
              select: {
                id: true,
                campaignCode: true,
                campaignName: true,
                utmCampaignSlug: true,
                isActive: true,
                platform: true,
              },
            },
          },
        })
      : Promise.resolve([]),
    prisma.campaign.findMany({
      where: {
        platform: 'google_ads',
        NOT: [{ accountExternalId: 'default' }, { accountExternalId: { startsWith: 'GA4-' } }],
      },
      orderBy: { id: 'asc' },
    }),
    getGoogleConnection(),
    prisma.lead.findMany({
      where: {
        createdAt: { gte: scope.startDateTime, lte: scope.endDateTime },
      },
      include: {
        tracking: true,
        leadProducts: { select: { productId: true } },
      },
    }),
    prisma.lead.findMany({
      where: {
        createdAt: { gte: scope.prevStartDateTime, lte: scope.prevEndDateTime },
      },
      select: {
        id: true,
        isSpam: true,
        sourceWebsite: true,
        contactChannel: true,
      },
    }),
    prisma.product.findMany({
      where: { isActive: true },
      orderBy: { id: 'asc' },
    }),
    getStoredTouchpoints(),
    prisma.platformSyncLog.findMany({
      where: { platform: { in: ['ga4', 'google_ads'] } },
      orderBy: { id: 'desc' },
      take: 15,
    }),
    getGa4RealtimeSnapshotNonBlocking(propIds),
    getGa4LiveSnapshotsForProperties(propIds, scope.startDateStr, scope.endDateStr, false),
    params?.compare
      ? getGa4LiveSnapshotsForProperties(propIds, scope.prevStartDateStr, scope.prevEndDateStr, false)
      : Promise.resolve([]),
    getGoogleAdsLiveSnapshotNonBlocking(scope.startDateStr, scope.endDateStr, Boolean(params?.bypassCache), 5500),
    params?.compare
      ? getGoogleAdsLiveSnapshotNonBlocking(scope.prevStartDateStr, scope.prevEndDateStr, false, 2500)
      : Promise.resolve(null),
    getCampaignFinalUrlsMapNonBlocking(),
  ]);

  const scopedLeads = leads.filter((l) => matchesWebsiteDomain(l.sourceWebsite, scope.selectedWebsite));
  const validLeads = scopedLeads.filter((l) => isL2Valid(l));
  const validFormLeads = validLeads.filter((l) => l.contactChannel === 'form_web');

  const prevScopedLeads = prevLeads.filter(
    (l) => matchesWebsiteDomain(l.sourceWebsite, scope.selectedWebsite) && isL2Valid(l),
  );
  const prevValidFormLeadsCount = prevScopedLeads.filter((l) => l.contactChannel === 'form_web').length;
  const prevSessionsTotal =
    prevGa4LiveSnaps.length > 0
      ? prevGa4LiveSnaps.reduce((s, snap) => s + snap.totals.sessions, 0)
      : null;
  const prevPageViewsTotal =
    prevGa4LiveSnaps.length > 0
      ? prevGa4LiveSnaps.reduce((s, snap) => s + snap.totals.screenPageViews, 0)
      : prevAccountRows.length > 0
        ? prevAccountRows.reduce((s, r) => s + r.pageViews, 0)
        : null;

  // Chuỗi ngày liên tục (C07): ưu tiên dữ liệu chi tiết GA4 đã cache, fallback sang accountRows trong DB
  // Không thay thế sessions bằng activeUsers/pageViews khi thiếu cache GA4 live (trả null cho sessions)
  const dailyMap = new Map<
    string,
    { sessions: number | null; pageViews: number; users: number | null; newUsers: number | null; hasRow: boolean }
  >();
  if (ga4LiveSnaps.length > 0) {
    const canShowDailyUsers = propIds.length === 1 && ga4LiveSnaps.length === 1;
    for (const snap of ga4LiveSnaps) {
      for (const d of snap.daily) {
        const cur = dailyMap.get(d.date) || {
          sessions: 0,
          pageViews: 0,
          users: canShowDailyUsers ? 0 : null,
          newUsers: 0,
          hasRow: false,
        };
        cur.sessions = (cur.sessions ?? 0) + d.sessions;
        cur.pageViews += d.pageViews;
        if (typeof d.newUsers === 'number') {
          cur.newUsers = (cur.newUsers ?? 0) + d.newUsers;
        }
        if (canShowDailyUsers) {
          cur.users = (cur.users ?? 0) + d.users;
        }
        cur.hasRow = true;
        dailyMap.set(d.date, cur);
      }
    }
  } else {
    for (const r of accountRows) {
      const cur = dailyMap.get(r.metricDate) || {
        sessions: null,
        pageViews: 0,
        users: null,
        newUsers: null,
        hasRow: false,
      };
      cur.pageViews += r.pageViews;
      cur.hasRow = true;
      dailyMap.set(r.metricDate, cur);
    }
  }

  const trafficSeries: M02TrafficSeriesPointDto[] = [];
  const startNoon = new Date(`${scope.startDateStr}T12:00:00+07:00`);
  for (let i = 0; i < scope.totalCalendarDays; i += 1) {
    const d = new Date(startNoon.getTime() + i * 24 * 60 * 60 * 1000);
    const dateStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
    const hit = dailyMap.get(dateStr);
    trafficSeries.push({
      date: dateStr,
      sessions: hit ? hit.sessions : null,
      pageViews: hit ? hit.pageViews : null,
      users: hit ? hit.users : null,
      newUsers: hit ? hit.newUsers : null,
      isMissingData: !hit,
    });
  }

  // Chuỗi ngày kỳ trước khi bật So sánh (GA4)
  let previousTrafficSeries: M02TrafficSeriesPointDto[] | undefined;
  if (params?.compare) {
    const prevDailyMap = new Map<
      string,
      { sessions: number | null; pageViews: number; users: number | null; newUsers: number | null }
    >();
    if (prevGa4LiveSnaps.length > 0) {
      for (const snap of prevGa4LiveSnaps) {
        for (const d of snap.daily) {
          const cur = prevDailyMap.get(d.date) || {
            sessions: 0,
            pageViews: 0,
            users: null,
            newUsers: 0,
          };
          cur.sessions = (cur.sessions ?? 0) + d.sessions;
          cur.pageViews += d.pageViews;
          if (typeof d.newUsers === 'number') {
            cur.newUsers = (cur.newUsers ?? 0) + d.newUsers;
          }
          prevDailyMap.set(d.date, cur);
        }
      }
    } else {
      for (const r of prevAccountRows) {
        const cur = prevDailyMap.get(r.metricDate) || {
          sessions: null,
          pageViews: 0,
          users: null,
          newUsers: null,
        };
        cur.pageViews += r.pageViews;
        prevDailyMap.set(r.metricDate, cur);
      }
    }
    previousTrafficSeries = [];
    const prevStartNoon = new Date(`${scope.prevStartDateStr}T12:00:00+07:00`);
    for (let i = 0; i < scope.totalCalendarDays; i += 1) {
      const d = new Date(prevStartNoon.getTime() + i * 24 * 60 * 60 * 1000);
      const dateStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(d);
      const hit = prevDailyMap.get(dateStr);
      previousTrafficSeries.push({
        date: dateStr,
        sessions: hit ? hit.sessions : null,
        pageViews: hit ? hit.pageViews : null,
        users: hit ? hit.users : null,
        newUsers: hit ? hit.newUsers : null,
        isMissingData: !hit,
      });
    }
  }

  // Nguồn / Phương thức chi tiết (sessionSourceMedium từ GA4)
  const srcMedMap = new Map<
    string,
    { sourceMedium: string; sessions: number; newUsers: number; engagedSessions: number }
  >();
  for (const snap of ga4LiveSnaps) {
    for (const sm of snap.sourceMediums || []) {
      const cur = srcMedMap.get(sm.sourceMedium) || {
        sourceMedium: sm.sourceMedium,
        sessions: 0,
        newUsers: 0,
        engagedSessions: 0,
      };
      cur.sessions += sm.sessions;
      cur.newUsers += sm.newUsers;
      cur.engagedSessions += sm.engagedSessions;
      srcMedMap.set(sm.sourceMedium, cur);
    }
  }
  const sourceMediumRows: M02SourceMediumRowDto[] = Array.from(srcMedMap.values())
    .sort((a, b) => b.sessions - a.sessions || b.newUsers - a.newUsers)
    .slice(0, 40)
    .map((r) => ({
      ...r,
      engagementRatePct:
        r.sessions > 0 ? Number(((r.engagedSessions / r.sessions) * 100).toFixed(2)) : null,
    }));

  const hasLiveGa4 = ga4LiveSnaps.length > 0;
  const hasTrafficData = hasLiveGa4 || accountRows.length > 0;
  const liveSessionsSum = hasLiveGa4
    ? ga4LiveSnaps.reduce((acc, s) => acc + s.totals.sessions, 0)
    : null;
  const livePageViewsSum = hasLiveGa4
    ? ga4LiveSnaps.reduce((acc, s) => acc + s.totals.screenPageViews, 0)
    : null;

  // Không thay thế sessions bằng activeUsers/pageViews từ DB khi thiếu cache GA4 live
  const totalSessions = liveSessionsSum;
  const totalPageViews =
    livePageViewsSum !== null
      ? livePageViewsSum
      : accountRows.length > 0
        ? accountRows.reduce((acc, r) => acc + r.pageViews, 0)
        : null;

  let periodUsers: number | null = null;
  let periodNewUsers: number | null = null;
  let periodEngagedSessions: number | null = null;
  let periodEngagementRatePct: number | null = null;
  let periodAvgEngagementSec: number | null = null;

  if (hasLiveGa4) {
    periodUsers = ga4LiveSnaps.reduce((acc, s) => acc + s.totals.totalUsers, 0);
    periodNewUsers = ga4LiveSnaps.reduce((acc, s) => acc + s.totals.newUsers, 0);
    const totalActiveUsers = ga4LiveSnaps.reduce((acc, s) => acc + s.totals.activeUsers, 0);
    const totalDur = ga4LiveSnaps.reduce((acc, s) => acc + s.totals.userEngagementDurationSec, 0);
    periodAvgEngagementSec =
      totalActiveUsers > 0 ? Number((totalDur / totalActiveUsers).toFixed(1)) : null;

    const es = ga4LiveSnaps.reduce((acc, s) => acc + s.totals.engagedSessions, 0);
    periodEngagedSessions = es;
    periodEngagementRatePct =
      totalSessions && totalSessions > 0 ? Number(((es / totalSessions) * 100).toFixed(2)) : null;
  }

  // Device, Geo & GA4 Event aggregations
  const deviceMap = new Map<string, number>();
  const geoMap = new Map<string, { country: string; region: string; city: string; sessions: number }>();
  const ga4EventMap = new Map<string, { count: number; users: number }>();

  for (const snap of ga4LiveSnaps) {
    for (const dev of snap.devices) {
      deviceMap.set(dev.deviceCategory, (deviceMap.get(dev.deviceCategory) || 0) + dev.sessions);
    }
    for (const loc of snap.locations) {
      const k = `${loc.country}|${loc.region}|${loc.city}`;
      const cur = geoMap.get(k) || {
        country: loc.country,
        region: loc.region,
        city: loc.city,
        sessions: 0,
      };
      cur.sessions += loc.sessions;
      geoMap.set(k, cur);
    }
    for (const ev of snap.events) {
      const cur = ga4EventMap.get(ev.eventName) || { count: 0, users: 0 };
      cur.count += ev.eventCount;
      cur.users += ev.totalUsers;
      ga4EventMap.set(ev.eventName, cur);
    }
  }

  // Touchpoint interactions (chỉ lấy sự kiện tracking thực sự thu thập được — C07 & C10)
  const scopedTouchpoints = touchpoints.filter((t) => {
    const ms = new Date(t.occurredAt).getTime();
    if (ms < scope.startDateTime.getTime() || ms > scope.endDateTime.getTime()) return false;
    return matchesWebsiteDomain(t.sourceWebsite, scope.selectedWebsite);
  });
  const phoneClicksTp = scopedTouchpoints.filter((t) => t.eventType === 'contact_click').length;
  const formSubmitTp = scopedTouchpoints.filter((t) => t.eventType === 'form_submit_success').length;

  const ga4FormEventEntry = Array.from(ga4EventMap.entries()).filter(([k]) => {
    const l = k.toLowerCase();
    return (
      l === 'form_submit' ||
      l === 'generate_lead' ||
      l === 'contact_form_submit' ||
      l === 'ga4_form' ||
      (l.includes('form') && !l.includes('start') && !l.includes('view'))
    );
  });
  const ga4PhoneEventEntry = Array.from(ga4EventMap.entries()).filter(([k]) => {
    const l = k.toLowerCase();
    return (
      l.includes('click_call') ||
      l.includes('phone') ||
      l.includes('tel_click') ||
      l.includes('call_click')
    );
  });
  const ga4ZaloEventEntry = Array.from(ga4EventMap.entries()).filter(([k]) => {
    const l = k.toLowerCase();
    return l.includes('zalo');
  });

  const allGa4Events: M02Ga4EventItemDto[] = Array.from(ga4EventMap.entries())
    .map(([eventName, v]) => ({
      eventName,
      eventCount: v.count,
      totalUsers: v.users,
    }))
    .sort((a, b) => b.eventCount - a.eventCount);

  const hasFormTracking = ga4FormEventEntry.length > 0 || formSubmitTp > 0;
  const formEventTotal = hasFormTracking
    ? ga4FormEventEntry.reduce((s, [, v]) => s + v.count, 0) + formSubmitTp
    : null;

  const hasPhoneTracking = ga4PhoneEventEntry.length > 0 || phoneClicksTp > 0;
  const phoneEventTotal = hasPhoneTracking
    ? ga4PhoneEventEntry.reduce((s, [, v]) => s + v.count, 0) + phoneClicksTp
    : null;

  const hasZaloTracking = ga4ZaloEventEntry.length > 0;
  const zaloEventTotal = hasZaloTracking
    ? ga4ZaloEventEntry.reduce((s, [, v]) => s + v.count, 0)
    : null;

  // Channel breakdown (C04 & C07: không gán thiếu UTM / Zalo / Email thành Organic/Direct)
  const channelMap = new Map<
    string,
    {
      channelKey: string;
      channelLabel: string;
      source: string;
      medium: string;
      sessions: number;
      engagedSessions: number;
      hasGa4: boolean;
      formEvents: number | null;
      validLeadCount: number;
    }
  >();

  for (const snap of ga4LiveSnaps) {
    for (const ch of snap.channels) {
      const mapped = mapGa4ChannelGroup(ch.channelGroup);
      const cur = channelMap.get(mapped.key) || {
        channelKey: mapped.key,
        channelLabel: mapped.label,
        source: mapped.source,
        medium: mapped.medium,
        sessions: 0,
        engagedSessions: 0,
        hasGa4: false,
        formEvents: null,
        validLeadCount: 0,
      };
      cur.sessions += ch.sessions;
      cur.engagedSessions += ch.engagedSessions;
      cur.hasGa4 = true;
      channelMap.set(mapped.key, cur);
    }
  }

  for (const l of validLeads) {
    const normalizedLabel = normalizeMarketingChannelDisplay({
      marketingSource: l.tracking?.marketingSource,
      utmSource: l.tracking?.utmSource,
      utmMedium: l.tracking?.utmMedium,
      gclid: l.tracking?.gclid,
      contactChannel: l.contactChannel,
    });
    const key = mapCrmChannelKey(normalizedLabel);
    const cur = channelMap.get(key) || {
      channelKey: key,
      channelLabel: normalizedLabel,
      source: l.tracking?.utmSource || 'Chưa xác định',
      medium: l.tracking?.utmMedium || 'Chưa phân loại',
      sessions: 0,
      engagedSessions: 0,
      hasGa4: false,
      formEvents: null,
      validLeadCount: 0,
    };
    cur.validLeadCount += 1;
    channelMap.set(key, cur);
  }

  const channelRows: M02ChannelRowDto[] = Array.from(channelMap.values())
    .sort((a, b) => b.sessions - a.sessions || b.validLeadCount - a.validLeadCount)
    .slice(0, 10)
    .map((c) => ({
      channelKey: c.channelKey,
      channelLabel: c.channelLabel,
      source: c.source,
      medium: c.medium,
      sessions: c.sessions,
      engagedSessions: c.hasGa4 ? c.engagedSessions : null,
      engagementRatePct:
        c.hasGa4 && c.sessions > 0
          ? Number(((c.engagedSessions / c.sessions) * 100).toFixed(2))
          : null,
      formEvents: c.formEvents,
      validLeadCount: c.validLeadCount,
    }));

  const deviceRows = Array.from(deviceMap.entries())
    .map(([deviceCategory, sessions]) => ({ deviceCategory, sessions }))
    .sort((a, b) => b.sessions - a.sessions);

  const geoRows = Array.from(geoMap.values())
    .sort((a, b) => b.sessions - a.sessions)
    .slice(0, 15)
    .map((g) => ({
      locationLabel:
        [g.city, g.region, g.country].filter((x) => x && x !== '(not set)').join(', ') ||
        'Chưa xác định',
      sessions: g.sessions,
    }));

  // Landing pages table (Cleaned URL + newUsers focus + category classification)
  const lpMap = new Map<
    string,
    {
      landingPage: string;
      sessions: number;
      engagedSessions: number | null;
      conversions: number | null;
      validLeadCount: number;
      newUsers: number | null;
      totalUsers: number | null;
      categoryKey: M02LandingPageCategoryKey;
      categoryLabel: string;
    }
  >();

  const hasLiveLandingPages = ga4LiveSnaps.some((s) => (s.landingPages?.length || 0) > 0);
  if (hasLiveLandingPages) {
    for (const snap of ga4LiveSnaps) {
      for (const lp of snap.landingPages || []) {
        const cleanUrl = cleanLandingPagePath(lp.landingPage);
        const cat = classifyLandingPageCategory(cleanUrl);
        const cur = lpMap.get(cleanUrl) || {
          landingPage: cleanUrl,
          sessions: 0,
          engagedSessions: 0,
          conversions: hasFormTracking ? 0 : null,
          validLeadCount: 0,
          newUsers: null,
          totalUsers: null,
          categoryKey: cat.categoryKey,
          categoryLabel: cat.categoryLabel,
        };
        cur.sessions += lp.sessions;
        cur.engagedSessions = (cur.engagedSessions ?? 0) + lp.engagedSessions;
        if (cur.conversions !== null) {
          cur.conversions += lp.conversions;
        }
        if (typeof lp.newUsers === 'number') {
          cur.newUsers = (cur.newUsers ?? 0) + lp.newUsers;
        }
        if (typeof lp.totalUsers === 'number') {
          cur.totalUsers = (cur.totalUsers ?? 0) + lp.totalUsers;
        }
        lpMap.set(cleanUrl, cur);
      }
    }
  } else {
    for (const p of pageRows) {
      const cleanUrl = cleanLandingPagePath(p.pageUrlRaw || p.pagePathNorm || p.campaignExternalId);
      const cat = classifyLandingPageCategory(cleanUrl);
      const cur = lpMap.get(cleanUrl) || {
        landingPage: cleanUrl,
        sessions: 0,
        engagedSessions: null,
        conversions: null,
        validLeadCount: 0,
        newUsers: null,
        totalUsers: null,
        categoryKey: cat.categoryKey,
        categoryLabel: cat.categoryLabel,
      };
      cur.sessions += p.clicks || p.pageViews;
      lpMap.set(cleanUrl, cur);
    }
  }

  for (const l of validLeads) {
    if (l.tracking?.landingPageUrl) {
      const cleanUrl = cleanLandingPagePath(l.tracking.landingPageUrl);
      const cat = classifyLandingPageCategory(cleanUrl);
      const cur = lpMap.get(cleanUrl) || {
        landingPage: cleanUrl,
        sessions: 0,
        engagedSessions: hasLiveLandingPages ? 0 : null,
        conversions: null,
        validLeadCount: 0,
        newUsers: null,
        totalUsers: null,
        categoryKey: cat.categoryKey,
        categoryLabel: cat.categoryLabel,
      };
      cur.validLeadCount += 1;
      lpMap.set(cleanUrl, cur);
    }
  }

  const allLandingRows: M02LandingPageRowDto[] = Array.from(lpMap.values())
    .sort((a, b) => (b.newUsers ?? b.sessions) - (a.newUsers ?? a.sessions) || b.validLeadCount - a.validLeadCount)
    .map((r) => ({
      landingPage: r.landingPage,
      sessions: r.sessions,
      engagedSessions: r.engagedSessions,
      engagementRatePct:
        r.engagedSessions !== null && r.sessions > 0
          ? Number(((r.engagedSessions / r.sessions) * 100).toFixed(2))
          : null,
      successfulFormCount: r.conversions,
      validLeadCount: r.validLeadCount,
      newUsers: r.newUsers,
      totalUsers: r.totalUsers,
      newUserRatePct:
        r.newUsers !== null && r.totalUsers !== null && r.totalUsers > 0
          ? Number(((r.newUsers / r.totalUsers) * 100).toFixed(1))
          : null,
      categoryKey: r.categoryKey,
      categoryLabel: r.categoryLabel,
    }));

  // Aggregate landing page categories (e.g. Sản phẩm LED, Dự án thực tế, Báo giá & Liên hệ...)
  const lpCatMap = new Map<
    string,
    {
      categoryKey: string;
      categoryLabel: string;
      pageCount: number;
      newUsers: number | null;
      totalUsers: number | null;
      sessions: number;
      engagedSessions: number | null;
      validLeadCount: number;
    }
  >();
  for (const row of allLandingRows) {
    const key = row.categoryKey || 'other';
    const label = row.categoryLabel || 'Trang khác';
    const cur = lpCatMap.get(key) || {
      categoryKey: key,
      categoryLabel: label,
      pageCount: 0,
      newUsers: null,
      totalUsers: null,
      sessions: 0,
      engagedSessions: null,
      validLeadCount: 0,
    };
    cur.pageCount += 1;
    cur.sessions += row.sessions;
    cur.validLeadCount += row.validLeadCount;
    if (typeof row.newUsers === 'number') {
      cur.newUsers = (cur.newUsers ?? 0) + row.newUsers;
    }
    if (typeof row.totalUsers === 'number') {
      cur.totalUsers = (cur.totalUsers ?? 0) + row.totalUsers;
    }
    if (typeof row.engagedSessions === 'number') {
      cur.engagedSessions = (cur.engagedSessions ?? 0) + row.engagedSessions;
    }
    lpCatMap.set(key, cur);
  }
  const landingPageCategories: M02LandingPageCategorySummaryDto[] = Array.from(lpCatMap.values())
    .map((c) => ({
      ...c,
      engagementRatePct:
        c.engagedSessions !== null && c.sessions > 0
          ? Number(((c.engagedSessions / c.sessions) * 100).toFixed(1))
          : null,
    }))
    .sort((a, b) => (b.newUsers ?? b.sessions) - (a.newUsers ?? a.sessions));

  const interactionRows: M02InteractionRowDto[] = [
    {
      actionKey: 'successfulFormEvent',
      actionLabel: 'Sự kiện gửi biểu mẫu (Tracking)',
      count: formEventTotal,
      users: ga4FormEventEntry.length > 0 ? ga4FormEventEntry.reduce((s, [, v]) => s + v.users, 0) : null,
      meaning: hasFormTracking
        ? 'Lượt gửi biểu mẫu được mã theo dõi website/GA4 ghi nhận (tách biệt với hồ sơ Lead CRM)'
        : 'Chưa cài sự kiện tracking form_submit / generate_lead trên website',
      mappedEventName: ga4FormEventEntry[0]?.[0] || (formSubmitTp > 0 ? 'form_submit_success' : null),
      trackingConfigured: hasFormTracking,
    },
    {
      actionKey: 'phoneClickEvent',
      actionLabel: 'Bấm nút Gọi điện',
      count: phoneEventTotal,
      users: ga4PhoneEventEntry.length > 0 ? ga4PhoneEventEntry.reduce((s, [, v]) => s + v.users, 0) : null,
      meaning: hasPhoneTracking
        ? 'Lượt bấm số điện thoại trên website (không đồng nhất với cuộc gọi thành công hay Lead)'
        : 'Chưa cài sự kiện tracking bấm nút gọi (tel_click / contact_click)',
      mappedEventName: ga4PhoneEventEntry[0]?.[0] || (phoneClicksTp > 0 ? 'contact_click' : null),
      trackingConfigured: hasPhoneTracking,
    },
    {
      actionKey: 'zaloClickEvent',
      actionLabel: 'Bấm nút mở Zalo',
      count: zaloEventTotal,
      users: ga4ZaloEventEntry.length > 0 ? ga4ZaloEventEntry.reduce((s, [, v]) => s + v.users, 0) : null,
      meaning: hasZaloTracking
        ? 'Lượt bấm mở liên kết Zalo trên website (không đồng nhất với tin nhắn Lead)'
        : 'Chưa cài sự kiện tracking bấm Zalo (zalo_click)',
      mappedEventName: ga4ZaloEventEntry[0]?.[0] || null,
      trackingConfigured: hasZaloTracking,
    },
    {
      actionKey: 'validFormLead',
      actionLabel: 'Lead biểu mẫu hợp lệ (CRM đối soát)',
      count: validFormLeads.length,
      users: null,
      meaning: 'Hồ sơ Lead biểu mẫu thực tế đã tiếp nhận và sàng lọc không spam trong CRM',
      mappedEventName: 'leads.contactChannel=form_web',
      trackingConfigured: true,
    },
  ];

  // ==========================================================================
  // C07 — KHỐI QUẢNG CÁO (ADS CAMPAIGNS & CRM ATTRIBUTION)
  // ==========================================================================
  const campaignRowsFromDb = adsMetricRows.filter((m) => m.grain === 'campaign');
  const adGroupRowsFromDb = adsMetricRows.filter((m) => m.grain === 'ad_group');
  const keywordRowsFromDb = adsMetricRows.filter((m) => m.grain === 'keyword');

  // CRM Leads có bằng chứng quảng cáo (gclid, google_lead_form, hoặc utm_medium=cpc/paid)
  const isPaidAdLead = (l: (typeof leads)[number]) => {
    const med = (l.tracking?.utmMedium || '').toLowerCase();
    const src = (l.tracking?.marketingSource || '').toLowerCase();
    return (
      Boolean(l.tracking?.gclid) ||
      l.contactChannel === 'google_lead_form' ||
      med === 'cpc' ||
      med === 'ppc' ||
      med === 'paid' ||
      src.includes('google ads') ||
      src.includes('facebook ads')
    );
  };

  const effectiveAdsAllWebsites = params?.adsScope === 'all' || !scope.selectedWebsite;
  const adsLeadsBase = effectiveAdsAllWebsites ? leads : scopedLeads;
  const allScopedAdLeads = adsLeadsBase.filter(isPaidAdLead);
  const validScopedAdLeads = allScopedAdLeads.filter((l) => isL2Valid(l));
  const wonScopedAdLeads = validScopedAdLeads.filter((l) => l.pipelineStatus === 'won');

  // Tổng hợp chiến dịch quảng cáo từ nguồn sự thật duy nhất (mergeCanonicalAdsCampaignDailyMetrics)
  // khớp 100% từng đồng với M03, M04 và Tổng quan trên cả "Tất cả website" lẫn lọc từng website.
  const mergedAdsFacts = mergeCanonicalAdsCampaignDailyMetrics({
    dbRows: campaignRowsFromDb,
    gadsLiveSnap,
    realAdsCatalog,
    finalUrlsMap,
    startDateStr: scope.startDateStr,
    endDateStr: scope.endDateStr,
  });

  const campAggMap = new Map<
    string,
    {
      campaignId: string;
      campaignName: string;
      status: string;
      channelType: string | null;
      costMicros: bigint;
      impressions: number;
      clicks: number;
      conversionsMicros: bigint;
      mappedWebsite: string | null;
      utmSlug: string | null;
      urlHints: Set<string>;
      dailyMap: Map<
        string,
        { costMicros: bigint; impressions: number; clicks: number; conversionsMicros: bigint }
      >;
    }
  >();

  for (const f of mergedAdsFacts) {
    const cid = f.campaignExternalId;
    const cur = campAggMap.get(cid) || {
      campaignId: cid,
      campaignName: f.campaign.campaignName,
      status: f.status,
      channelType: f.platform,
      costMicros: 0n,
      impressions: 0,
      clicks: 0,
      conversionsMicros: 0n,
      mappedWebsite: null,
      utmSlug: f.campaign.utmCampaignSlug,
      urlHints: new Set<string>(finalUrlsMap[cid] || []),
      dailyMap: new Map(),
    };
    cur.costMicros += f.spendMicros;
    cur.impressions += f.impressions;
    cur.clicks += f.clicks;
    cur.conversionsMicros += f.conversionsMicros;
    if (f.pageUrlRaw) cur.urlHints.add(f.pageUrlRaw);
    const dHit = cur.dailyMap.get(f.metricDate) || {
      costMicros: 0n,
      impressions: 0,
      clicks: 0,
      conversionsMicros: 0n,
    };
    dHit.costMicros += f.spendMicros;
    dHit.impressions += f.impressions;
    dHit.clicks += f.clicks;
    dHit.conversionsMicros += f.conversionsMicros;
    cur.dailyMap.set(f.metricDate, dHit);
    campAggMap.set(cid, cur);
  }

  for (const camp of realAdsCatalog) {
    const cid = camp.campaignCode.replace(/^GADS_/, '') || String(camp.id);
    if (!campAggMap.has(cid)) {
      campAggMap.set(cid, {
        campaignId: cid,
        campaignName: camp.campaignName,
        status: camp.isActive ? 'ENABLED' : 'PAUSED',
        channelType: camp.platform,
        costMicros: 0n,
        impressions: 0,
        clicks: 0,
        conversionsMicros: 0n,
        mappedWebsite: null,
        utmSlug: camp.utmCampaignSlug,
        urlHints: new Set<string>(finalUrlsMap[cid] || []),
        dailyMap: new Map(),
      });
    }
  }

  for (const cur of campAggMap.values()) {
    const attr = classifyCampaignWebsiteAttribution(
      cur.campaignName,
      Array.from(cur.urlHints),
      cur.utmSlug,
    );
    cur.mappedWebsite = attr.status === 'SINGLE_WEBSITE' ? attr.domain : null;
  }

  // Đối soát Lead CRM theo tên chiến dịch / utmCampaign / campaignId
  const crmByCampKey = new Map<
    string,
    { total: number; valid: number; won: number; websites: Set<string> }
  >();
  for (const l of allScopedAdLeads) {
    const campKey = (
      l.tracking?.utmCampaign ||
      l.tracking?.campaignName ||
      '__UNMAPPED_AD_CAMPAIGN__'
    )
      .trim()
      .toLowerCase();
    const entry = crmByCampKey.get(campKey) || {
      total: 0,
      valid: 0,
      won: 0,
      websites: new Set<string>(),
    };
    entry.total += 1;
    if (isL2Valid(l)) {
      entry.valid += 1;
      if (l.pipelineStatus === 'won') entry.won += 1;
    }
    if (l.sourceWebsite) entry.websites.add(l.sourceWebsite.toLowerCase());
    crmByCampKey.set(campKey, entry);
  }

  let unattributedAccountCampaignCount = 0;
  const campaignList: M02CampaignRowDto[] = [];

  for (const c of campAggMap.values()) {
    const matchCrm =
      crmByCampKey.get(c.campaignName.trim().toLowerCase()) ||
      crmByCampKey.get(c.campaignId.trim().toLowerCase()) ||
      null;
    const resolvedWebsite =
      c.mappedWebsite ||
      (matchCrm && matchCrm.websites.size === 1 ? Array.from(matchCrm.websites)[0] : null);

    // Nếu đang lọc 1 website cụ thể (và không bật chế độ xem tất cả Ads) thì bỏ qua chiến dịch của website khác / chưa gán website
    if (
      !effectiveAdsAllWebsites &&
      scope.selectedWebsite &&
      (!resolvedWebsite || !matchesWebsiteDomain(resolvedWebsite, scope.selectedWebsite))
    ) {
      if (!resolvedWebsite) unattributedAccountCampaignCount += 1;
      continue;
    }

    const finalUrls = finalUrlsMap[c.campaignId] || [];
    const primaryDestinationUrl =
      finalUrls[0] || (resolvedWebsite ? `https://${resolvedWebsite}` : null);
    const dailyRows: M02CampaignDailyRowDto[] = Array.from(c.dailyMap.entries())
      .map(([date, dm]) => {
        const dCost = microsToUnitNumber(dm.costMicros);
        return {
          date,
          cost: dCost,
          impressions: dm.impressions,
          clicks: dm.clicks,
          ctrPct: dm.impressions > 0 ? Number(((dm.clicks / dm.impressions) * 100).toFixed(2)) : null,
          avgCpc: dm.clicks > 0 ? Number((dCost / dm.clicks).toFixed(0)) : null,
          conversions: conversionsMicrosToNumber(dm.conversionsMicros),
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const cost = microsToUnitNumber(c.costMicros);
    const conversions = conversionsMicrosToNumber(c.conversionsMicros);
    const attrTotal = matchCrm?.total || 0;
    const attrValid = matchCrm?.valid || 0;
    const attrWon = matchCrm?.won || 0;

    campaignList.push({
      campaignId: c.campaignId,
      campaignName: c.campaignName,
      status: c.status,
      channelType: c.channelType,
      currency: 'VND',
      cost,
      impressions: c.impressions,
      clicks: c.clicks,
      ctrPct: c.impressions > 0 ? Number(((c.clicks / c.impressions) * 100).toFixed(2)) : null,
      avgCpc: c.clicks > 0 ? Number((cost / c.clicks).toFixed(0)) : null,
      conversions,
      costPerConversion: conversions > 0 ? Number((cost / conversions).toFixed(0)) : null,
      attributedLeadCount: attrTotal,
      validAttributedLeadCount: attrValid,
      wonAttributedLeadCount: wonScopedAdLeads.length ? attrWon : attrWon,
      costPerValidLead: computeCostPerValidAdLead(cost, attrValid),
      attributionStatus: !resolvedWebsite
        ? 'UNATTRIBUTED_WEBSITE'
        : attrValid > 0
          ? 'RECONCILED'
          : 'NO_CRM_MATCH',
      attributionNote: !resolvedWebsite
        ? 'Chiến dịch cấp tài khoản chưa gắn website đích cụ thể'
        : attrValid > 0
          ? 'Đã đối soát bằng UTM / GCLID với CRM'
          : 'Chưa phát sinh Lead CRM khớp khóa chiến dịch trong kỳ',
      targetWebsiteDomain: resolvedWebsite,
      finalUrls,
      primaryDestinationUrl,
      dailyRows,
    });
  }

  campaignList.sort((a, b) => b.cost - a.cost || b.validAttributedLeadCount - a.validAttributedLeadCount);

  const includedCampaignIds = new Set(campaignList.map((c) => c.campaignId));
  const isGoogleOAuthActive = Boolean(
    googleOAuthConn?.connected && !googleOAuthConn.isSandboxDemo,
  );
  const hasOAuthAdsConnected = Boolean(
    isGoogleOAuthActive &&
      googleOAuthConn?.scopes?.some((s) => s.includes('adwords')),
  );
  const hasConnectedAdsData = Boolean(
    isGoogleOAuthActive &&
      (Boolean(adsCfg?.developerToken) ||
        hasOAuthAdsConnected ||
        realAdsCatalog.length > 0 ||
        campaignRowsFromDb.length > 0),
  );
  const scopedCostMicrosTotal = campaignList.reduce(
    (s, c) => s + (campAggMap.get(c.campaignId)?.costMicros ?? 0n),
    0n,
  );
  const scopedConvMicrosTotal = campaignList.reduce(
    (s, c) => s + (campAggMap.get(c.campaignId)?.conversionsMicros ?? 0n),
    0n,
  );
  // Preserve synced/seeded DB Ads metrics across M02/M03/M04/Overview even when OAuth is currently disconnected,
  // while keeping status='UNCONFIGURED' and returning null (never fake 0) when neither live OAuth nor DB facts exist.
  const hasPersistedAdsMetrics = campaignList.some(
    (c) => (c.dailyRows?.length || 0) > 0 || c.cost > 0 || c.impressions > 0 || c.clicks > 0,
  );
  const hasScopedAdsMetrics = hasPersistedAdsMetrics
    ? true
    : effectiveAdsAllWebsites || !scope.selectedWebsite
      ? hasConnectedAdsData
      : hasConnectedAdsData && campaignList.length > 0;
  const adsTotalCost = hasScopedAdsMetrics
    ? Number((Number(scopedCostMicrosTotal) / 1_000_000).toFixed(0))
    : null;
  const adsTotalImpr = hasScopedAdsMetrics
    ? campaignList.reduce((s, c) => s + c.impressions, 0)
    : null;
  const adsTotalClicks = hasScopedAdsMetrics
    ? campaignList.reduce((s, c) => s + c.clicks, 0)
    : null;
  const adsTotalConv = hasScopedAdsMetrics
    ? Number((Number(scopedConvMicrosTotal) / 1_000_000).toFixed(2))
    : null;
  const adsCtrPct =
    adsTotalClicks !== null && adsTotalImpr !== null && adsTotalImpr > 0
      ? Number(((adsTotalClicks / adsTotalImpr) * 100).toFixed(2))
      : null;
  const adsAvgCpc =
    adsTotalCost !== null && adsTotalClicks !== null && adsTotalClicks > 0
      ? Number((adsTotalCost / adsTotalClicks).toFixed(0))
      : null;
  const adsCostPerConv =
    adsTotalCost !== null && adsTotalConv !== null && adsTotalConv > 0
      ? Number((adsTotalCost / adsTotalConv).toFixed(0))
      : null;
  const crmCpl = computeCostPerValidAdLead(adsTotalCost, validScopedAdLeads.length);

  // Chuỗi ngày cho Quảng cáo (lấy từ dailyRows đã hợp nhất live+DB của đúng các chiến dịch thuộc phạm vi đang xem)
  const adsDayMap = new Map<
    string,
    { cost: number; conversions: number; clicks: number; impressions: number }
  >();
  if (hasConnectedAdsData || hasPersistedAdsMetrics) {
    for (const c of campaignList) {
      for (const d of c.dailyRows || []) {
        const cur = adsDayMap.get(d.date) || {
          cost: 0,
          conversions: 0,
          clicks: 0,
          impressions: 0,
        };
        cur.cost += d.cost;
        cur.conversions += d.conversions;
        cur.clicks += d.clicks;
        cur.impressions += d.impressions;
        adsDayMap.set(d.date, cur);
      }
    }
  }

  const canBuildZeroSeries =
    hasConnectedAdsData && (effectiveAdsAllWebsites || !scope.selectedWebsite || campaignList.length > 0);
  const adsSeries = trafficSeries.map((pt) => {
    const hit = adsDayMap.get(pt.date);
    if (!hit) {
      return {
        date: pt.date,
        cost: canBuildZeroSeries ? 0 : null,
        conversions: canBuildZeroSeries ? 0 : null,
        clicks: canBuildZeroSeries ? 0 : null,
        impressions: canBuildZeroSeries ? 0 : null,
        ctrPct: canBuildZeroSeries ? 0 : null,
        avgCpc: canBuildZeroSeries ? 0 : null,
      };
    }
    const costVal = Number(hit.cost.toFixed(0));
    return {
      date: pt.date,
      cost: costVal,
      conversions: Number(hit.conversions.toFixed(2)),
      clicks: hit.clicks,
      impressions: hit.impressions,
      ctrPct: hit.impressions > 0 ? Number(((hit.clicks / hit.impressions) * 100).toFixed(2)) : 0,
      avgCpc: hit.clicks > 0 ? Math.round(costVal / hit.clicks) : 0,
    };
  });

  // Chuỗi ngày kỳ trước cho Google Ads khi bật So sánh
  let adsPreviousSeries: M02AdsSectionDto['previousSeries'];
  if (params?.compare && hasConnectedAdsData) {
    const prevAdsDayMap = new Map<
      string,
      { cost: number; conversions: number; clicks: number; impressions: number }
    >();
    if (prevGadsLiveSnap && prevGadsLiveSnap.campaignDaily.length > 0) {
      for (const d of prevGadsLiveSnap.campaignDaily) {
        if (!effectiveAdsAllWebsites && scope.selectedWebsite && !includedCampaignIds.has(d.campaignId)) {
          continue;
        }
        const cur = prevAdsDayMap.get(d.date) || {
          cost: 0,
          conversions: 0,
          clicks: 0,
          impressions: 0,
        };
        cur.cost += d.cost;
        cur.conversions += d.conversions;
        cur.clicks += d.clicks;
        cur.impressions += d.impressions;
        prevAdsDayMap.set(d.date, cur);
      }
    } else {
      for (const m of prevAdsMetricRows) {
        const cid = m.campaignExternalId || String(m.campaignId || 'unmapped');
        if (!effectiveAdsAllWebsites && scope.selectedWebsite && !includedCampaignIds.has(cid)) {
          continue;
        }
        const cur = prevAdsDayMap.get(m.metricDate) || {
          cost: 0,
          conversions: 0,
          clicks: 0,
          impressions: 0,
        };
        cur.cost += microsToUnitNumber(m.spendMicros);
        cur.conversions += conversionsMicrosToNumber(m.conversionsMicros);
        cur.clicks += m.clicks || 0;
        cur.impressions += m.impressions || 0;
        prevAdsDayMap.set(m.metricDate, cur);
      }
    }
    adsPreviousSeries = [];
    const prevStartNoon = new Date(`${scope.prevStartDateStr}T12:00:00+07:00`);
    for (let i = 0; i < scope.totalCalendarDays; i += 1) {
      const d = new Date(prevStartNoon.getTime() + i * 24 * 60 * 60 * 1000);
      const dateStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(d);
      const hit = prevAdsDayMap.get(dateStr);
      if (!hit) {
        adsPreviousSeries.push({
          date: dateStr,
          cost: canBuildZeroSeries ? 0 : null,
          conversions: canBuildZeroSeries ? 0 : null,
          clicks: canBuildZeroSeries ? 0 : null,
          impressions: canBuildZeroSeries ? 0 : null,
          ctrPct: canBuildZeroSeries ? 0 : null,
          avgCpc: canBuildZeroSeries ? 0 : null,
        });
      } else {
        const costVal = Number(hit.cost.toFixed(0));
        adsPreviousSeries.push({
          date: dateStr,
          cost: costVal,
          conversions: Number(hit.conversions.toFixed(2)),
          clicks: hit.clicks,
          impressions: hit.impressions,
          ctrPct: hit.impressions > 0 ? Number(((hit.clicks / hit.impressions) * 100).toFixed(2)) : 0,
          avgCpc: hit.clicks > 0 ? Math.round(costVal / hit.clicks) : 0,
        });
      }
    }
  }

  const activeCampaignsCount = campaignList.filter((c) => c.status === 'ENABLED').length;
  const isGoogleOAuthError = Boolean(
    googleOAuthConn?.connected &&
      !googleOAuthConn.isSandboxDemo &&
      (googleOAuthConn.connectionStatus === 'EXPIRED' ||
        googleOAuthConn.connectionStatus === 'PERMISSION_ERROR' ||
        googleOAuthConn.connectionStatus === 'SYNC_ERROR'),
  );
  const includedCampaignNames = new Set(
    campaignList.map((c) => c.campaignName.trim().toLowerCase()),
  );
  const filterByScopedCampaign = (campaignName: string) =>
    effectiveAdsAllWebsites ||
    !scope.selectedWebsite ||
    includedCampaignNames.has(campaignName.trim().toLowerCase());

  const aggregatedDbAdGroups = (() => {
    const map = new Map<
      string,
      {
        adGroupId: string;
        adGroupName: string;
        campaignName: string;
        cost: number;
        impressions: number;
        clicks: number;
        conversions: number;
      }
    >();
    for (const r of adGroupRowsFromDb) {
      const agName = r.keywordRaw || r.campaignExternalId || 'Nhóm quảng cáo';
      const campName = r.campaign?.campaignName || r.campaignName || r.campaignExternalId || 'Chiến dịch';
      const agKey = `${campName.toLowerCase()}::${(r.pagePathNorm || agName).toLowerCase()}`;
      const cur = map.get(agKey) || {
        adGroupId: r.pageUrlRaw || `ag-${r.id}`,
        adGroupName: agName,
        campaignName: campName,
        cost: 0,
        impressions: 0,
        clicks: 0,
        conversions: 0,
      };
      cur.cost += microsToUnitNumber(r.spendMicros);
      cur.impressions += r.impressions || 0;
      cur.clicks += r.clicks || 0;
      cur.conversions += conversionsMicrosToNumber(r.conversionsMicros);
      map.set(agKey, cur);
    }
    return Array.from(map.values())
      .map((item) => ({
        ...item,
        cost: Math.round(item.cost),
        conversions: Number(item.conversions.toFixed(2)),
        cpa: item.conversions > 0 ? Number((item.cost / item.conversions).toFixed(0)) : null,
      }))
      .sort((a, b) => b.cost - a.cost || b.clicks - a.clicks)
      .slice(0, 60);
  })();

  const aggregatedDbKeywords = (() => {
    const map = new Map<
      string,
      {
        keywordText: string;
        matchType: string;
        adGroupName: string;
        campaignName: string;
        impressions: number;
        clicks: number;
        cost: number;
        conversions: number;
      }
    >();
    for (const r of keywordRowsFromDb) {
      const kwText = r.keywordRaw || r.keywordTextNorm || 'Từ khóa quảng cáo';
      const matchType = r.keywordMatchType || 'BROAD';
      const agName = r.pageUrlRaw || r.campaignExternalId || 'Nhóm quảng cáo';
      const campName = r.campaign?.campaignName || r.campaignName || r.campaignExternalId || 'Chiến dịch';
      const key = `${campName.toLowerCase()}::${agName.toLowerCase()}::${kwText.toLowerCase()}::${matchType}`;
      const cur = map.get(key) || {
        keywordText: kwText,
        matchType,
        adGroupName: agName,
        campaignName: campName,
        impressions: 0,
        clicks: 0,
        cost: 0,
        conversions: 0,
      };
      cur.impressions += r.impressions || 0;
      cur.clicks += r.clicks || 0;
      cur.cost += microsToUnitNumber(r.spendMicros);
      cur.conversions += conversionsMicrosToNumber(r.conversionsMicros);
      map.set(key, cur);
    }
    return Array.from(map.values())
      .map((item) => ({
        ...item,
        cost: Math.round(item.cost),
        conversions: Number(item.conversions.toFixed(2)),
        ctrPct:
          item.impressions > 0
            ? Number(((item.clicks / item.impressions) * 100).toFixed(2))
            : null,
      }))
      .sort((a, b) => b.cost - a.cost || b.clicks - a.clicks)
      .slice(0, 100);
  })();

  const liveOrDbAdGroups = (
    gadsLiveSnap && gadsLiveSnap.adGroups.length > 0
      ? gadsLiveSnap.adGroups
      : aggregatedDbAdGroups
  ).filter((ag) => filterByScopedCampaign(ag.campaignName));

  const liveOrDbKeywords = (
    gadsLiveSnap && gadsLiveSnap.keywords.length > 0
      ? gadsLiveSnap.keywords
      : aggregatedDbKeywords
  ).filter((kw) => filterByScopedCampaign(kw.campaignName));

  const scopedSearchTerms = (gadsLiveSnap?.searchTerms || []).filter((st) =>
    filterByScopedCampaign(st.campaignName),
  );
  const scopedLandingPages = (gadsLiveSnap?.landingPages || []).filter((lp) => {
    if (effectiveAdsAllWebsites || !scope.selectedWebsite) return true;
    return (
      matchesWebsiteDomain(lp.url, scope.selectedWebsite) ||
      includedCampaignNames.has(lp.campaignName.trim().toLowerCase())
    );
  });

  const periodRangeLabel =
    scope.startDateStr === scope.endDateStr
      ? `ngày ${scope.startDateStr}`
      : `kỳ ${scope.startDateStr} → ${scope.endDateStr}`;
  const isSingleTodayRange = scope.isTodayIncluded && scope.totalCalendarDays === 1;
  const websiteSuffix =
    !effectiveAdsAllWebsites && scope.selectedWebsite
      ? ` cho website ${scope.selectedWebsite.domain}`
      : '';
  const todayHint = isSingleTodayRange
    ? ' (hôm nay chưa phát sinh lượt nhấp/chi tiêu Ads — bạn có thể chọn Hôm qua, 7 ngày hoặc 30 ngày để xem dữ liệu đã chạy)'
    : '';

  const breakdownsDataState: NonNullable<M02AdsSectionDto['breakdowns']['dataState']> =
    !hasConnectedAdsData
      ? 'UNCONFIGURED'
      : isGoogleOAuthError
        ? 'AUTH_ERROR'
        : !gadsLiveSnap
          ? 'SYNCING'
          : scopedLandingPages.length === 0 &&
              scopedSearchTerms.length === 0 &&
              (adsTotalClicks ?? 0) === 0
            ? 'NO_ACTIVITY_IN_PERIOD'
            : 'READY';

  const buildBreakdownNote = (
    entityLabel: string,
    rowCount: number,
  ): string | null => {
    if (rowCount > 0) return null;
    if (!hasConnectedAdsData) {
      return `Chưa kết nối tài khoản Google Ads nên chưa tải được dữ liệu ${entityLabel}.`;
    }
    if (isGoogleOAuthError) {
      return `Phiên OAuth Google Ads đang gặp sự cố (${googleOAuthConn?.connectionStatus}). Vui lòng vào Cài đặt → Tích hợp Google để kết nối lại.`;
    }
    if (!gadsLiveSnap) {
      return `Đang đồng bộ dữ liệu ${entityLabel} từ Google Ads API cho ${periodRangeLabel}. Vui lòng bấm "Tải lại dữ liệu" sau vài giây.`;
    }
    return `Chưa phát sinh dữ liệu ${entityLabel} trong ${periodRangeLabel}${websiteSuffix}${todayHint}. Kết nối Google Ads vẫn đang hoạt động bình thường.`;
  };

  const adsSection: M02AdsSectionDto = {
    status: !hasConnectedAdsData
      ? 'UNCONFIGURED'
      : isGoogleOAuthError
        ? 'ERROR'
        : 'CONNECTED',
    statusMessage: !hasConnectedAdsData
      ? 'Chưa kết nối tài khoản Google OAuth có quyền Google Ads. Vào Cài đặt → Tích hợp Google để kết nối trực tiếp qua OAuth.'
      : isGoogleOAuthError
        ? `Kết nối OAuth Google Ads đang báo lỗi (${googleOAuthConn?.connectionStatus}). Vào Cài đặt → Tích hợp Google để kết nối lại.`
        : !effectiveAdsAllWebsites && unattributedAccountCampaignCount > 0 && scope.selectedWebsite
          ? `Có ${unattributedAccountCampaignCount} chiến dịch cấp tài khoản chưa gắn riêng cho ${scope.selectedWebsite.domain}; chọn "Tất cả website" để xem tổng chi phí cấp tài khoản.`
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
      attributedLeadCount: allScopedAdLeads.length,
      validAttributedLeadCount: validScopedAdLeads.length,
      wonAttributedLeadCount: wonScopedAdLeads.length,
      costPerValidLead: crmCpl,
      reconciliationNote: !hasConnectedAdsData
        ? `Ghi nhận ${validScopedAdLeads.length} Lead hợp lệ có bằng chứng quảng cáo (GCLID/UTM) trong CRM; cần kết nối Google Ads API để tính CPL thực tế.`
        : unattributedAccountCampaignCount > 0 && scope.selectedWebsite
          ? `Không chia đều chi phí của ${unattributedAccountCampaignCount} chiến dịch chưa phân bổ website.`
          : 'CPL tính trên chi phí quảng cáo thực tế đối soát cùng phạm vi với Lead hợp lệ từ quảng cáo.',
    },
    series: adsSeries,
    previousSeries: adsPreviousSeries,
    campaigns: paginateArray(campaignList, params?.adsPage || 1, params?.adsPageSize || 20),
    breakdowns: {
      adGroups: liveOrDbAdGroups,
      keywords: liveOrDbKeywords,
      searchTerms: scopedSearchTerms,
      landingPages: scopedLandingPages,
      timeSchedule: gadsLiveSnap?.timeSchedule || [],
      dataState: breakdownsDataState,
      fetchedAt: gadsLiveSnap?.fetchedAt || null,
      adGroupAvailabilityNote: buildBreakdownNote('nhóm quảng cáo', liveOrDbAdGroups.length),
      landingPageAvailabilityNote: buildBreakdownNote('trang đích Google Ads', scopedLandingPages.length),
      searchTermAvailabilityNote: buildBreakdownNote('cụm từ tìm kiếm Google Ads', scopedSearchTerms.length),
      keywordAvailabilityNote: buildBreakdownNote('từ khóa quảng cáo', liveOrDbKeywords.length),
      devices: gadsLiveSnap?.devices || [],
      regions: [],
    },
  };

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

  const ga4Logs = syncLogs.filter((s) => s.platform === 'ga4');
  const lastLog = ga4Logs[0] || null;
  const lastSuccessLog = ga4Logs.find((s) => s.status === 'success' || s.status === 'partial') || null;
  const isError = lastLog?.status === 'failed' && !hasTrafficData;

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
      state: isError
        ? 'ERROR'
        : !hasTrafficData
          ? 'NO_DATA'
          : scope.isTodayIncluded
            ? 'PRELIMINARY'
            : 'FINALIZED',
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
    version: `m02-${scope.websiteId}-${scope.startDateStr}-${scope.endDateStr}-${validFormLeads.length}-${totalSessions ?? 'null'}`,
    metrics: {
      users: periodUsers,
      newUsers: periodNewUsers,
      sessions: totalSessions,
      pageViews: totalPageViews,
      engagementRatePct: periodEngagementRatePct,
      engagedSessions: periodEngagedSessions,
      averageEngagementSeconds: periodAvgEngagementSec,
      validFormLeadCount: validFormLeads.length,
      formEventCount: formEventTotal,
      activeUsers30m: realtime.activeUsers30m,
      activeWindowCheckedAt: realtime.checkedAt,
      previousSessions: prevSessionsTotal,
      previousUsers: null,
      previousPageViews: prevPageViewsTotal,
      previousFormLeadCount: prevValidFormLeadsCount,
    },
    realtimeMinutesSeries: realtime.minutesSeries,
    realtimeEvents: realtime.realtimeEvents,
    realtimeActivePages: realtime.realtimeActivePages,
    allGa4Events,
    charts: {
      trafficSeries,
      previousTrafficSeries,
      channelRows,
      sourceMediumRows,
      deviceRows,
      geoRows,
    },
    tables: {
      landingPageRows: paginateArray(allLandingRows, params?.page || 1, params?.pageSize || 20),
      landingPageCategories,
      interactionRows,
      formSessionRatePct:
        totalSessions && totalSessions > 0 && formEventTotal !== null
          ? Number(((formEventTotal / totalSessions) * 100).toFixed(2))
          : null,
      productInterestRows,
      journeySteps: [],
      journeyAvailable: false,
      journeyNote:
        'Các chỉ số Phiên truy cập, Sự kiện biểu mẫu và Lead CRM có đơn vị thống kê khác nhau nên không ghép chung một phễu phiên.',
    },
    ads: adsSection,
  };
    },
  });

  if (cached.fromCache) {
    return {
      ...cached.data,
      freshness: {
        ...cached.data.freshness,
        lastCheckedAt: new Date().toISOString(),
        checkedAt: new Date().toISOString(),
        fromCache: true,
      },
    };
  }
  return cached.data;
}
