import { prisma, upsertPlatformMetricIdempotent } from '@toantrung/database';
import { countInclusiveCalendarDays, getCanonicalDateRange } from '../../core/reporting-dates';
import { ALLOWED_COMPANY_GSC_SITES, type StoredGoogleConnection } from './google-oauth-types';

export type GscDataCompletenessState = 'FINALIZED' | 'PRELIMINARY' | 'UNKNOWN' | 'QUERY_ERROR';

export interface GscSiteDataStateMetadata {
  siteUrl: string;
  queriedStartDate: string | null;
  queriedEndDate: string | null;
  queriedInclusiveDays: number;
  finalizedDates: string[];
  preliminaryDates: string[];
  lastQueryStatus: 'OK' | 'QUERY_ERROR';
  lastQueryError: string | null;
  updatedAt: string;
}

export const SETTING_KEY_GSC_DATA_STATE_METADATA = 'gsc_data_state_metadata_v1';

export async function getGscDataStateMetadataMap(): Promise<Record<string, GscSiteDataStateMetadata>> {
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: SETTING_KEY_GSC_DATA_STATE_METADATA },
    });
    if (!row?.value) return {};
    const parsed = JSON.parse(row.value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function saveGscSiteDataStateMetadata(meta: GscSiteDataStateMetadata): Promise<void> {
  const current = await getGscDataStateMetadataMap();
  current[meta.siteUrl] = meta;
  await prisma.systemSetting.upsert({
    where: { key: SETTING_KEY_GSC_DATA_STATE_METADATA },
    update: { value: JSON.stringify(current) },
    create: { key: SETTING_KEY_GSC_DATA_STATE_METADATA, value: JSON.stringify(current) },
  });
}

/**
 * R01: Không tự suy diễn dữ liệu đã hoàn chỉnh chỉ vì cách hiện tại >= 3 ngày.
 * Chỉ đánh dấu FINALIZED khi ngày đó có mặt trong tập kết quả truy vấn `dataState: 'final'` từ GSC API,
 * PRELIMINARY khi có trong `dataState: 'all'` nhưng chưa có trong `dataState: 'final'`,
 * QUERY_ERROR khi truy vấn GSC trả lỗi, và UNKNOWN khi thiếu metadata nguồn đối chứng.
 */
export function classifyGscDateBySourceMetadata(
  metricDateStr: string,
  siteMeta?: GscSiteDataStateMetadata | null,
): GscDataCompletenessState {
  if (!siteMeta) return 'UNKNOWN';
  if (siteMeta.finalizedDates?.includes(metricDateStr)) {
    return 'FINALIZED';
  }
  if (siteMeta.preliminaryDates?.includes(metricDateStr)) {
    return 'PRELIMINARY';
  }
  if (siteMeta.lastQueryStatus === 'QUERY_ERROR') {
    return 'QUERY_ERROR';
  }
  return 'UNKNOWN';
}

export function isGscDateFinalized(
  metricDateStr: string,
  sourceFinalizedDatesOrMeta?: Set<string> | GscSiteDataStateMetadata | string | null,
): boolean {
  if (!metricDateStr || !sourceFinalizedDatesOrMeta) return false;
  if (sourceFinalizedDatesOrMeta instanceof Set) {
    return sourceFinalizedDatesOrMeta.has(metricDateStr);
  }
  if (typeof sourceFinalizedDatesOrMeta === 'object') {
    return classifyGscDateBySourceMetadata(metricDateStr, sourceFinalizedDatesOrMeta) === 'FINALIZED';
  }
  // R01: Khi chỉ truyền chuỗi ngày tham chiếu mà không có metadata `dataState: 'final'` từ GSC, tuyệt đối không tự khẳng định đã chốt theo khoảng cách >= 3 ngày.
  return false;
}

export async function syncRealSearchConsole(
  token: string,
  conn: StoredGoogleConnection | null,
  windowDays = 30,
): Promise<{ success: boolean; synced: number; isPartial?: boolean; isEmpty?: boolean; error?: string }> {
  let synced = 0;
  const dateRange = getCanonicalDateRange(windowDays);
  const startStr = dateRange.startDateStr;
  const todayStr = dateRange.endDateStr;

  const resSC = await fetch('https://www.googleapis.com/webmasters/v3/sites', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resSC.ok) {
    const errText = await resSC.text();
    return {
      success: false,
      synced: 0,
      error: `Search Console API (${resSC.status}): ${errText.slice(0, 200)}`,
    };
  }

  const scData = (await resSC.json()) as {
    siteEntry?: Array<{ siteUrl: string }>;
  };

  const allSites = scData.siteEntry || [];

  // Scope enforcement: Synchronize ONLY explicitly authorized company sites
  let targetSites: Array<{ siteUrl: string }> = [];

  if (conn?.selectedGscSiteUrl) {
    const matched = allSites.find((s) => s.siteUrl === conn.selectedGscSiteUrl);
    if (!matched) {
      return {
        success: false,
        synced: 0,
        error: `Website Search Console được chọn (${conn.selectedGscSiteUrl}) không tìm thấy trong tài khoản Google được cấp quyền.`,
      };
    }
    targetSites = [matched];
  } else {
    targetSites = allSites.filter((s) => ALLOWED_COMPANY_GSC_SITES.includes(s.siteUrl));

    if (targetSites.length === 0) {
      return {
        success: false,
        synced: 0,
        error: 'Không tìm thấy website nào thuộc danh sách Search Console cho phép của công ty Toàn Trung trong tài khoản này.',
      };
    }
  }

  const siteOutcomes: Array<{ siteUrl: string; ok: boolean; count: number; error?: string; secondaryError?: string }> = [];

  for (const site of targetSites) {
    let siteSynced = 0;
    let siteError: string | undefined;
    const siteSecondaryErrors: string[] = [];
    const finalizedDateSet = new Set<string>();
    const allDateSet = new Set<string>();

    // 1. Query daily site performance with `dataState: 'final'` AND `dataState: 'all'` to distinguish FINALIZED vs PRELIMINARY from source metadata
    try {
      const [finalResp, dailyResp] = await Promise.all([
        fetch(
          `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site.siteUrl)}/searchAnalytics/query`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              startDate: startStr,
              endDate: todayStr,
              dimensions: ['date'],
              dataState: 'final',
              rowLimit: 100,
            }),
          },
        ),
        fetch(
          `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site.siteUrl)}/searchAnalytics/query`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              startDate: startStr,
              endDate: todayStr,
              dimensions: ['date'],
              dataState: 'all',
              rowLimit: 100,
            }),
          },
        ),
      ]);

      if (finalResp.ok) {
        const finalData = (await finalResp.json()) as {
          rows?: Array<{ keys: string[] }>;
        };
        for (const r of finalData.rows || []) {
          const d = r.keys?.[0];
          if (d) finalizedDateSet.add(d);
        }
      }

      if (!dailyResp.ok) {
        const errText = await dailyResp.text();
        siteError = `Daily HTTP ${dailyResp.status}: ${errText.slice(0, 150)}`;
        await saveGscSiteDataStateMetadata({
          siteUrl: site.siteUrl,
          queriedStartDate: startStr,
          queriedEndDate: todayStr,
          queriedInclusiveDays: countInclusiveCalendarDays(startStr, todayStr),
          finalizedDates: [],
          preliminaryDates: [],
          lastQueryStatus: 'QUERY_ERROR',
          lastQueryError: siteError,
          updatedAt: new Date().toISOString(),
        });
      } else {
        const dailyData = (await dailyResp.json()) as {
          rows?: Array<{
            keys: string[];
            clicks: number;
            impressions: number;
            ctr: number;
            position: number;
          }>;
        };

        for (const row of dailyData.rows || []) {
          const rowDate = row.keys?.[0];
          if (!rowDate) continue;
          allDateSet.add(rowDate);
          await upsertPlatformMetricIdempotent(prisma, {
            platform: 'search_console',
            accountPropertyId: site.siteUrl,
            metricDate: rowDate,
            grain: 'account',
            clicks: row.clicks,
            impressions: row.impressions,
            avgPosition: Math.round(row.position * 10) / 10,
            isFinalized: isGscDateFinalized(rowDate, finalizedDateSet),
          });
          siteSynced++;
          synced++;
        }

        const preliminaryDates = Array.from(allDateSet).filter((d) => !finalizedDateSet.has(d)).sort();
        await saveGscSiteDataStateMetadata({
          siteUrl: site.siteUrl,
          queriedStartDate: startStr,
          queriedEndDate: todayStr,
          queriedInclusiveDays: countInclusiveCalendarDays(startStr, todayStr),
          finalizedDates: Array.from(finalizedDateSet).sort(),
          preliminaryDates,
          lastQueryStatus: 'OK',
          lastQueryError: null,
          updatedAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      siteError = err instanceof Error ? err.message : 'Lỗi kết nối Search Console Daily';
      await saveGscSiteDataStateMetadata({
        siteUrl: site.siteUrl,
        queriedStartDate: startStr,
        queriedEndDate: todayStr,
        queriedInclusiveDays: countInclusiveCalendarDays(startStr, todayStr),
        finalizedDates: [],
        preliminaryDates: [],
        lastQueryStatus: 'QUERY_ERROR',
        lastQueryError: siteError,
        updatedAt: new Date().toISOString(),
      });
    }

    // 2. Query daily keyword facts with dimensions ["date", "query"] so keywords retain their TRUE source date
    if (!siteError) {
      try {
        const qResp = await fetch(
          `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site.siteUrl)}/searchAnalytics/query`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              startDate: startStr,
              endDate: todayStr,
              dimensions: ['date', 'query'], // Both date and query dimensions
              dataState: 'all',
              rowLimit: 1500,
            }),
          },
        );

        if (qResp.ok) {
          const qData = (await qResp.json()) as {
            rows?: Array<{
              keys: string[];
              clicks: number;
              impressions: number;
              ctr: number;
              position: number;
            }>;
          };

          const kwAggMap = new Map<string, { keyword: string; clicks: number; impressions: number; totalPos: number; count: number }>();

          for (const row of qData.rows || []) {
            const rowDate = row.keys?.[0];
            const kw = row.keys?.[1];
            if (!rowDate || !kw) continue;

            // Store daily keyword fact under actual source date!
            await upsertPlatformMetricIdempotent(prisma, {
              platform: 'search_console',
              accountPropertyId: site.siteUrl,
              metricDate: rowDate, // Actual source date
              grain: 'keyword',
              keywordRaw: kw,
              clicks: row.clicks,
              impressions: row.impressions,
              avgPosition: Math.round(row.position * 10) / 10,
              isFinalized: isGscDateFinalized(rowDate, finalizedDateSet),
            });
            siteSynced++;
            synced++;

            // Aggregate keyword across dates for 30-day SeoKeyword cache snapshot
            const norm = kw.toLowerCase().trim();
            const existing = kwAggMap.get(norm) || { keyword: kw, clicks: 0, impressions: 0, totalPos: 0, count: 0 };
            existing.clicks += row.clicks;
            existing.impressions += row.impressions;
            existing.totalPos += row.position;
            existing.count += 1;
            kwAggMap.set(norm, existing);
          }

          // Populate SeoKeyword cache with aggregated totals across the window
          for (const [norm, agg] of kwAggMap.entries()) {
            const avgPos = agg.count > 0 ? Math.round((agg.totalPos / agg.count) * 10) / 10 : 0;
            try {
              await prisma.seoKeyword.upsert({
                where: { keywordNorm: norm },
                update: {
                  cachedSearchVolume: agg.impressions,
                  cachedOrganicClicks: agg.clicks,
                  cachedAvgPosition: avgPos,
                  cacheSourceAccountKey: site.siteUrl,
                  cacheWindowStartDate: startStr,
                  cacheWindowEndDate: todayStr,
                  cacheRefreshedAt: new Date(),
                  trendDirection: agg.clicks > 0 ? 'rising' : 'stable',
                },
                create: {
                  keyword: agg.keyword,
                  keywordNorm: norm,
                  cachedSearchVolume: agg.impressions,
                  cachedOrganicClicks: agg.clicks,
                  cachedAvgPosition: avgPos,
                  cacheSourceAccountKey: site.siteUrl,
                  cacheWindowStartDate: startStr,
                  cacheWindowEndDate: todayStr,
                  cacheRefreshedAt: new Date(),
                  trendDirection: agg.clicks > 0 ? 'rising' : 'stable',
                },
              });
            } catch {
              // non-fatal cache refresh
            }
          }
        } else {
          const errText = await qResp.text();
          siteSecondaryErrors.push(`Từ khóa lỗi HTTP ${qResp.status}: ${errText.slice(0, 100)}`);
        }
      } catch (err) {
        siteSecondaryErrors.push(`Từ khóa lỗi kết nối: ${err instanceof Error ? err.message : 'Unknown'}`);
      }

      // 3. Query daily page facts with dimensions ["date", "page"] (M02-03)
      try {
        const pResp = await fetch(
          `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site.siteUrl)}/searchAnalytics/query`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              startDate: startStr,
              endDate: todayStr,
              dimensions: ['date', 'page'],
              dataState: 'all',
              rowLimit: 1000,
            }),
          },
        );
        if (pResp.ok) {
          const pData = (await pResp.json()) as {
            rows?: Array<{
              keys: string[];
              clicks: number;
              impressions: number;
              ctr: number;
              position: number;
            }>;
          };
          for (const row of pData.rows || []) {
            const rowDate = row.keys?.[0];
            const pageUrl = row.keys?.[1];
            if (!rowDate || !pageUrl) continue;
            await upsertPlatformMetricIdempotent(prisma, {
              platform: 'search_console',
              accountPropertyId: site.siteUrl,
              metricDate: rowDate,
              grain: 'page',
              pageUrlRaw: pageUrl,
              clicks: row.clicks,
              impressions: row.impressions,
              avgPosition: Math.round(row.position * 10) / 10,
              isFinalized: isGscDateFinalized(rowDate, finalizedDateSet),
            });
            siteSynced++;
            synced++;
          }
        } else {
          const errText = await pResp.text();
          siteSecondaryErrors.push(`Trang đích lỗi HTTP ${pResp.status}: ${errText.slice(0, 100)}`);
        }
      } catch (err) {
        siteSecondaryErrors.push(`Trang đích lỗi kết nối: ${err instanceof Error ? err.message : 'Unknown'}`);
      }
    }

    siteOutcomes.push({
      siteUrl: site.siteUrl,
      ok: !siteError,
      count: siteSynced,
      error: siteError,
      secondaryError: siteSecondaryErrors.length > 0 ? siteSecondaryErrors.join('; ') : undefined,
    });
  }

  const failedSites = siteOutcomes.filter((s) => !s.ok);
  const successSites = siteOutcomes.filter((s) => s.ok);
  const secondaryErrorSites = siteOutcomes.filter((s) => s.ok && s.secondaryError);

  // If ALL sites failed report requests, return failure!
  if (successSites.length === 0) {
    const errDetails = failedSites.map((s) => `${s.siteUrl}: ${s.error}`).join('; ');
    return {
      success: false,
      synced: 0,
      error: `Tất cả website Search Console đều bị lỗi truy vấn báo cáo (${errDetails})`,
    };
  }

  if (failedSites.length > 0 || secondaryErrorSites.length > 0) {
    const msgParts: string[] = [];
    if (failedSites.length > 0) {
      msgParts.push(`${failedSites.length} website bị lỗi chính (${failedSites.map((s) => s.siteUrl).join(', ')})`);
    }
    if (secondaryErrorSites.length > 0) {
      msgParts.push(`Báo cáo từ khóa bị gián đoạn: ${secondaryErrorSites.map((s) => `${s.siteUrl}: ${s.secondaryError}`).join('; ')}`);
    }
    return {
      success: true,
      synced,
      isPartial: true,
      error: `Đồng bộ một phần: ${msgParts.join(' | ')}`,
    };
  }

  return { success: true, synced, isEmpty: synced === 0 };
}
