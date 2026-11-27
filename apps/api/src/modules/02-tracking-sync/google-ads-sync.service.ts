import { prisma, upsertPlatformMetricIdempotent } from '@toantrung/database';
import { getCanonicalDateRange } from '../../core/reporting-dates';
import {
  mergeAndPersistCampaignFinalUrls,
  normalizeDigitsId,
  type StoredGoogleAdsApiConfig,
  type StoredGoogleConnection,
} from './google-oauth-types';

export type CampaignAttributionStatus =
  | 'SINGLE_WEBSITE'
  | 'MULTI_WEBSITE_UNSPLIT'
  | 'UNATTRIBUTED';

export interface CampaignWebsiteAttributionResult {
  status: CampaignAttributionStatus;
  domain: string | null;
  detectedDomains: string[];
}

export function classifyCampaignWebsiteAttribution(
  campaignName: string,
  finalUrls?: string[],
  existingSlug?: string | null,
): CampaignWebsiteAttributionResult {
  const uniqueHosts = new Set<string>();
  for (const rawUrl of finalUrls || []) {
    try {
      const host = new URL(rawUrl).hostname.replace(/^www\./i, '').toLowerCase();
      if (host) uniqueHosts.add(host);
    } catch {
      // ignore invalid url
    }
  }

  const detectedFromUrls = Array.from(uniqueHosts).sort();
  if (detectedFromUrls.length > 1) {
    return {
      status: 'MULTI_WEBSITE_UNSPLIT',
      domain: null,
      detectedDomains: detectedFromUrls,
    };
  }
  if (detectedFromUrls.length === 1) {
    return {
      status: 'SINGLE_WEBSITE',
      domain: detectedFromUrls[0],
      detectedDomains: detectedFromUrls,
    };
  }

  if (existingSlug === 'multi_website_unsplit') {
    return {
      status: 'MULTI_WEBSITE_UNSPLIT',
      domain: null,
      detectedDomains: [],
    };
  }
  if (existingSlug && existingSlug.startsWith('domain:')) {
    const dom = existingSlug.slice('domain:'.length).trim().toLowerCase();
    if (dom) {
      return {
        status: 'SINGLE_WEBSITE',
        domain: dom,
        detectedDomains: [dom],
      };
    }
  }

  const lower = (campaignName || '').toLowerCase();
  const matchedByName = new Set<string>();
  if (lower.includes('bangdientu')) matchedByName.add('bangdientu.com.vn');
  if (lower.includes('bangled')) matchedByName.add('bangled.vn');
  if (lower.includes('manhinhled')) matchedByName.add('manhinhled.net.vn');
  if (lower.includes('toantrung') || lower.includes('tđtt') || lower.includes('tdtt') || lower.endsWith('_tt')) {
    matchedByName.add('toantrung.com.vn');
  }

  const nameDomains = Array.from(matchedByName);
  if (nameDomains.length > 1) {
    return {
      status: 'MULTI_WEBSITE_UNSPLIT',
      domain: null,
      detectedDomains: nameDomains,
    };
  }
  if (nameDomains.length === 1) {
    return {
      status: 'SINGLE_WEBSITE',
      domain: nameDomains[0],
      detectedDomains: nameDomains,
    };
  }

  return {
    status: 'UNATTRIBUTED',
    domain: null,
    detectedDomains: [],
  };
}

function inferDomainFromCampaignMetadata(campaignName: string, finalUrls?: string[]): string | null {
  const classified = classifyCampaignWebsiteAttribution(campaignName, finalUrls);
  return classified.status === 'SINGLE_WEBSITE' ? classified.domain : null;
}

export async function fetchGoogleAdsWithFallback(
  relativePath: string,
  init: RequestInit,
): Promise<Response> {
  let lastRes: Response | null = null;
  for (const apiVer of ['v26', 'v25', 'v24']) {
    const res = await fetch(`https://googleads.googleapis.com/${apiVer}/${relativePath}`, init);
    lastRes = res;
    if (res.status !== 404) return res;
  }
  return lastRes!;
}

export async function syncRealGoogleAds(
  token: string,
  conn: StoredGoogleConnection | null,
  adsCfg: StoredGoogleAdsApiConfig | null,
  windowDays = 30,
  onSaveConnection?: (conn: StoredGoogleConnection) => Promise<void>,
): Promise<{ success: boolean; synced: number; error?: string }> {
  const dateRange = getCanonicalDateRange(windowDays);
  const startStr = dateRange.startDateStr;
  const endStr = dateRange.endDateStr;

  const baseHeaders: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
  if (adsCfg?.developerToken) {
    baseHeaders['developer-token'] = adsCfg.developerToken;
  }
  if (adsCfg?.loginCustomerId) {
    baseHeaders['login-customer-id'] = adsCfg.loginCustomerId;
  }

  let targetCustomerId =
    adsCfg?.customerId ||
    normalizeDigitsId(conn?.selectedGadsCustomerId) ||
    normalizeDigitsId(conn?.detectedGadsCustomerId);

  if (!targetCustomerId) {
    const listRes = await fetchGoogleAdsWithFallback('customers:listAccessibleCustomers', {
      headers: baseHeaders,
    });
    if (!listRes.ok) {
      const errTxt = await listRes.text();
      return {
        success: false,
        synced: 0,
        error: `Google Ads listAccessibleCustomers (${listRes.status}): ${errTxt.slice(0, 200)}`,
      };
    }
    const listJson = (await listRes.json()) as { resourceNames?: string[] };
    const first = listJson.resourceNames?.[0]?.replace('customers/', '').replace(/\D/g, '');
    if (!first) {
      return {
        success: false,
        synced: 0,
        error: 'Tài khoản Google này chưa có quyền truy cập vào tài khoản Google Ads nào.',
      };
    }
    targetCustomerId = first;
    if (conn) {
      conn.detectedGadsCustomerId = first;
      if (!conn.selectedGadsCustomerId) {
        conn.selectedGadsCustomerId = first;
      }
      const hasCustResource = conn.accessibleResources?.some(
        (r) => r.type === 'GOOGLE_ADS_CUSTOMER' && r.id === first,
      );
      if (!hasCustResource) {
        conn.accessibleResources = [
          ...(conn.accessibleResources || []),
          {
            id: first,
            name: `Khách hàng Google Ads ${first}`,
            type: 'GOOGLE_ADS_CUSTOMER',
            permissionLevel: 'Viewer (Read-Only)',
            isAccessible: true,
          },
        ];
      }
      if (onSaveConnection) await onSaveConnection(conn).catch(() => null);
    }
  }

  // Step A: Sync campaign catalog + ad landing final_urls (captures PAUSED campaigns with 0 daily metrics)
  const finalUrlsByCampaign = new Map<string, string[]>();
  const urlsGaql =
    `SELECT campaign.id, ad_group_ad.ad.final_urls FROM ad_group_ad WHERE campaign.status != 'REMOVED' AND ad_group_ad.status != 'REMOVED'`;
  const urlsRes = await fetchGoogleAdsWithFallback(`customers/${targetCustomerId}/googleAds:search`, {
    method: 'POST',
    headers: baseHeaders,
    body: JSON.stringify({ query: urlsGaql }),
  });
  if (urlsRes.ok) {
    const urlsJson = (await urlsRes.json()) as {
      results?: Array<{
        campaign?: { id?: string };
        adGroupAd?: { ad?: { finalUrls?: string[] } };
      }>;
    };
    for (const row of urlsJson.results || []) {
      const cid = String(row.campaign?.id || '').trim();
      const urls = row.adGroupAd?.ad?.finalUrls || [];
      if (!cid || urls.length === 0) continue;
      const existing = finalUrlsByCampaign.get(cid) || [];
      for (const u of urls) {
        if (!existing.includes(u)) existing.push(u);
      }
      finalUrlsByCampaign.set(cid, existing);
    }
  }

  // Fallback for PMax/DemandGen/Video campaigns lacking ad_group_ad.ad.final_urls
  try {
    const lpViewGaql = `SELECT campaign.id, landing_page_view.unexpanded_final_url FROM landing_page_view WHERE segments.date DURING LAST_30_DAYS`;
    const lpViewRes = await fetchGoogleAdsWithFallback(
      `customers/${targetCustomerId}/googleAds:search`,
      {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({ query: lpViewGaql }),
      },
    );
    if (lpViewRes.ok) {
      const lpJson = (await lpViewRes.json()) as {
        results?: Array<{
          campaign?: { id?: string };
          landingPageView?: { unexpandedFinalUrl?: string };
        }>;
      };
      for (const row of lpJson.results || []) {
        const cid = String(row.campaign?.id || '').trim();
        const url = String(row.landingPageView?.unexpandedFinalUrl || '').trim();
        if (!cid || !url) continue;
        const existing = finalUrlsByCampaign.get(cid) || [];
        if (!existing.includes(url)) existing.push(url);
        finalUrlsByCampaign.set(cid, existing);
      }
    }
  } catch {
    // non-fatal
  }

  if (finalUrlsByCampaign.size > 0) {
    await mergeAndPersistCampaignFinalUrls(finalUrlsByCampaign);
  }

  const catalogGaql =
    `SELECT campaign.id, campaign.name, campaign.status, campaign_budget.amount_micros FROM campaign WHERE campaign.status != 'REMOVED'`;
  const catalogRes = await fetchGoogleAdsWithFallback(`customers/${targetCustomerId}/googleAds:search`, {
    method: 'POST',
    headers: baseHeaders,
    body: JSON.stringify({ query: catalogGaql }),
  });
  if (!catalogRes.ok) {
    const errTxt = await catalogRes.text();
    return {
      success: false,
      synced: 0,
      error: `Google Ads API (${catalogRes.status}) cho Customer ${targetCustomerId}: ${errTxt.slice(0, 220)}`,
    };
  }

  const catalogData = (await catalogRes.json()) as {
    results?: Array<{
      campaign?: { id?: string; name?: string; status?: string };
      campaignBudget?: { amountMicros?: string | number };
    }>;
  };

  let synced = 0;
  const domainByCampaignId = new Map<string, string | null>();
  const campaignDbIdByExtId = new Map<string, number>();
  for (const row of catalogData.results || []) {
    const extId = String(row.campaign?.id || '').trim();
    const campName = String(row.campaign?.name || `Chiến dịch #${extId}`).trim();
    if (!extId) continue;

    const attribution = classifyCampaignWebsiteAttribution(
      campName,
      finalUrlsByCampaign.get(extId),
    );
    const resolvedDomain = attribution.status === 'SINGLE_WEBSITE' ? attribution.domain : null;
    const slugToPersist =
      attribution.status === 'MULTI_WEBSITE_UNSPLIT'
        ? 'multi_website_unsplit'
        : resolvedDomain
          ? `domain:${resolvedDomain}`
          : null;
    domainByCampaignId.set(extId, resolvedDomain);

    const campCode = `GADS_${extId}`;
    const isActive = row.campaign?.status === 'ENABLED';
    const budgetMicros = row.campaignBudget?.amountMicros
      ? BigInt(String(row.campaignBudget.amountMicros))
      : null;

    const upsertedCamp = await prisma.campaign.upsert({
      where: {
        uq_campaign_platform_account_code: {
          platform: 'google_ads',
          accountExternalId: targetCustomerId,
          campaignCode: campCode,
        },
      },
      update: {
        campaignName: campName,
        isActive,
        ...(budgetMicros !== null ? { dailyBudgetMicros: budgetMicros } : {}),
        ...(slugToPersist ? { utmCampaignSlug: slugToPersist } : {}),
      },
      create: {
        campaignCode: campCode,
        campaignName: campName,
        platform: 'google_ads',
        accountExternalId: targetCustomerId,
        isActive,
        dailyBudgetMicros: budgetMicros,
        utmCampaignSlug: slugToPersist,
      },
    });
    campaignDbIdByExtId.set(extId, upsertedCamp.id);
    synced += 1;
  }

  // Step B: Sync daily campaign performance metrics within window
  const gaql = `SELECT campaign.id, campaign.name, campaign.status, segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM campaign WHERE segments.date BETWEEN '${startStr}' AND '${endStr}'`;
  const searchRes = await fetchGoogleAdsWithFallback(`customers/${targetCustomerId}/googleAds:search`, {
    method: 'POST',
    headers: baseHeaders,
    body: JSON.stringify({ query: gaql }),
  });

  if (!searchRes.ok) {
    const errTxt = await searchRes.text();
    return {
      success: false,
      synced,
      error: `Google Ads metrics (${searchRes.status}) cho Customer ${targetCustomerId}: ${errTxt.slice(0, 220)}`,
    };
  }

  const data = (await searchRes.json()) as {
    results?: Array<{
      campaign?: { id?: string; name?: string; status?: string };
      segments?: { date?: string };
      metrics?: {
        impressions?: string | number;
        clicks?: string | number;
        costMicros?: string | number;
        conversions?: number;
      };
    }>;
  };

  // Remove legacy domain-suffixed fingerprints on campaign grain to enforce strict 1-to-1 idempotency per (campaign, date)
  await prisma.platformDailyMetric.deleteMany({
    where: {
      platform: 'google_ads',
      accountPropertyId: targetCustomerId,
      grain: 'campaign',
      metricDate: { gte: startStr, lte: endStr },
      NOT: { pagePathNorm: '' },
    },
  });

  for (const row of data.results || []) {
    const extId = String(row.campaign?.id || '').trim();
    const campName = String(row.campaign?.name || `Chiến dịch #${extId}`).trim();
    const metricDate = String(row.segments?.date || '').trim();
    if (!extId || !metricDate) continue;

    let campaignDbId = campaignDbIdByExtId.get(extId);
    if (!campaignDbId) {
      const resolvedDomain =
        domainByCampaignId.get(extId) ?? inferDomainFromCampaignMetadata(campName);
      const campCode = `GADS_${extId}`;
      const isActive = row.campaign?.status === 'ENABLED';
      const campRecord = await prisma.campaign.upsert({
        where: {
          uq_campaign_platform_account_code: {
            platform: 'google_ads',
            accountExternalId: targetCustomerId,
            campaignCode: campCode,
          },
        },
        update: {
          campaignName: campName,
          isActive,
        },
        create: {
          campaignCode: campCode,
          campaignName: campName,
          platform: 'google_ads',
          accountExternalId: targetCustomerId,
          isActive,
          utmCampaignSlug: resolvedDomain ? `domain:${resolvedDomain}` : null,
        },
      });
      campaignDbId = campRecord.id;
      campaignDbIdByExtId.set(extId, campaignDbId);
    }

    const impressions = Number(row.metrics?.impressions || 0);
    const clicks = Number(row.metrics?.clicks || 0);
    const spendMicros = BigInt(String(row.metrics?.costMicros || '0'));
    const conversionsVal = Number(row.metrics?.conversions || 0);
    const conversionsMicros = BigInt(Math.round(conversionsVal * 1_000_000));

    await upsertPlatformMetricIdempotent(prisma, {
      platform: 'google_ads',
      accountPropertyId: targetCustomerId,
      metricDate,
      grain: 'campaign',
      campaignId: campaignDbId,
      campaignExternalId: extId,
      campaignName: campName,
      impressions,
      clicks,
      spendMicros,
      conversionsMicros,
      isFinalized: false,
    });
    synced += 1;
  }

  // Step C: Sync daily Ad Group performance metrics (grain = 'ad_group') for durable DB fallback in M02
  try {
    const agGaql = `SELECT campaign.id, campaign.name, ad_group.id, ad_group.name, segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM ad_group WHERE segments.date BETWEEN '${startStr}' AND '${endStr}' AND metrics.impressions > 0 ORDER BY metrics.cost_micros DESC LIMIT 2000`;
    const agRes = await fetchGoogleAdsWithFallback(`customers/${targetCustomerId}/googleAds:search`, {
      method: 'POST',
      headers: baseHeaders,
      body: JSON.stringify({ query: agGaql }),
    });
    if (agRes.ok) {
      const agData = (await agRes.json()) as {
        results?: Array<{
          campaign?: { id?: string; name?: string };
          adGroup?: { id?: string; name?: string };
          segments?: { date?: string };
          metrics?: {
            impressions?: string | number;
            clicks?: string | number;
            costMicros?: string | number;
            conversions?: number;
          };
        }>;
      };
      for (const row of agData.results || []) {
        const extId = String(row.campaign?.id || '').trim();
        const campName = String(row.campaign?.name || `Chiến dịch #${extId}`).trim();
        const agId = String(row.adGroup?.id || '').trim();
        const agName = String(row.adGroup?.name || `Nhóm QC #${agId}`).trim();
        const metricDate = String(row.segments?.date || '').trim();
        if (!extId || !agName || !metricDate) continue;

        const impressions = Number(row.metrics?.impressions || 0);
        const clicks = Number(row.metrics?.clicks || 0);
        const spendMicros = BigInt(String(row.metrics?.costMicros || '0'));
        const conversionsMicros = BigInt(Math.round(Number(row.metrics?.conversions || 0) * 1_000_000));

        await upsertPlatformMetricIdempotent(prisma, {
          platform: 'google_ads',
          accountPropertyId: targetCustomerId,
          metricDate,
          grain: 'ad_group',
          campaignId: campaignDbIdByExtId.get(extId) ?? null,
          campaignExternalId: extId,
          campaignName: campName,
          keywordMatchType: 'AD_GROUP',
          keywordRaw: agName,
          pageUrlRaw: agId || agName,
          impressions,
          clicks,
          spendMicros,
          conversionsMicros,
          isFinalized: false,
        });
        synced += 1;
      }
    }
  } catch {
    // Non-fatal: campaign metrics already persisted
  }

  // Step D: Sync daily Keyword performance metrics (grain = 'keyword') -> platform_daily_metrics + seo_keywords.cachedAdsClicks
  try {
    const kwGaql = `SELECT campaign.id, campaign.name, ad_group.id, ad_group.name, ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM keyword_view WHERE segments.date BETWEEN '${startStr}' AND '${endStr}' AND metrics.impressions > 0 ORDER BY metrics.clicks DESC, metrics.impressions DESC LIMIT 2500`;
    const kwRes = await fetchGoogleAdsWithFallback(`customers/${targetCustomerId}/googleAds:search`, {
      method: 'POST',
      headers: baseHeaders,
      body: JSON.stringify({ query: kwGaql }),
    });
    if (kwRes.ok) {
      const kwData = (await kwRes.json()) as {
        results?: Array<{
          campaign?: { id?: string; name?: string };
          adGroup?: { id?: string; name?: string };
          adGroupCriterion?: { keyword?: { text?: string; matchType?: string } };
          segments?: { date?: string };
          metrics?: {
            impressions?: string | number;
            clicks?: string | number;
            costMicros?: string | number;
            conversions?: number;
          };
        }>;
      };

      const aggByKeywordNorm = new Map<
        string,
        { keyword: string; clicks: number; impressions: number }
      >();

      for (const row of kwData.results || []) {
        const extId = String(row.campaign?.id || '').trim();
        const campName = String(row.campaign?.name || `Chiến dịch #${extId}`).trim();
        const agName = String(row.adGroup?.name || row.adGroup?.id || 'Nhóm quảng cáo').trim();
        const kwText = String(row.adGroupCriterion?.keyword?.text || '').trim();
        const matchType = String(row.adGroupCriterion?.keyword?.matchType || 'BROAD')
          .trim()
          .toUpperCase();
        const metricDate = String(row.segments?.date || '').trim();
        if (!extId || !kwText || !metricDate) continue;

        const impressions = Number(row.metrics?.impressions || 0);
        const clicks = Number(row.metrics?.clicks || 0);
        const spendMicros = BigInt(String(row.metrics?.costMicros || '0'));
        const conversionsMicros = BigInt(Math.round(Number(row.metrics?.conversions || 0) * 1_000_000));

        await upsertPlatformMetricIdempotent(prisma, {
          platform: 'google_ads',
          accountPropertyId: targetCustomerId,
          metricDate,
          grain: 'keyword',
          campaignId: campaignDbIdByExtId.get(extId) ?? null,
          campaignExternalId: extId,
          campaignName: campName,
          keywordMatchType: matchType,
          keywordRaw: kwText,
          pageUrlRaw: agName,
          impressions,
          clicks,
          spendMicros,
          conversionsMicros,
          isFinalized: false,
        });
        synced += 1;

        const norm = kwText.toLowerCase().replace(/\s+/g, ' ');
        const cur = aggByKeywordNorm.get(norm) || { keyword: kwText, clicks: 0, impressions: 0 };
        cur.clicks += clicks;
        cur.impressions += impressions;
        aggByKeywordNorm.set(norm, cur);
      }

      // Đưa các từ khóa Google Ads có click thực tế vào bảng seo_keywords để M03 hiển thị song song Ads + SEO
      const now = new Date();
      for (const [norm, agg] of aggByKeywordNorm.entries()) {
        if (agg.clicks <= 0) continue;
        try {
          await prisma.seoKeyword.upsert({
            where: { keywordNorm: norm },
            update: {
              cachedAdsClicks: agg.clicks,
              cacheWindowStartDate: startStr,
              cacheWindowEndDate: endStr,
              cacheRefreshedAt: now,
            },
            create: {
              keyword: agg.keyword,
              keywordNorm: norm,
              cachedSearchVolume: agg.impressions,
              cachedAdsClicks: agg.clicks,
              cachedOrganicClicks: 0,
              cachedAvgPosition: null,
              cacheSourceAccountKey: `google_ads:${targetCustomerId}`,
              cacheWindowStartDate: startStr,
              cacheWindowEndDate: endStr,
              cacheRefreshedAt: now,
              trendDirection: agg.clicks >= 10 ? 'rising' : 'stable',
            },
          });
        } catch {
          // non-fatal keyword upsert
        }
      }
    }
  } catch {
    // Non-fatal: campaign metrics already persisted
  }

  return { success: true, synced };
}
