import { prisma, upsertPlatformMetricIdempotent } from '@toantrung/database';
import { getCanonicalDateRange } from '../../core/reporting-dates';
import { ALLOWED_COMPANY_GA4_PROPERTY_IDS, type StoredGoogleConnection } from './google-oauth-types';

const GA4_PROPERTY_DOMAIN_MAP: Record<string, string> = {
  '512879968': 'toantrung.com.vn',
  '509190194': 'manhinhled.net.vn',
  '538179128': 'bangled.vn',
  '508951192': 'bangdientu.com.vn',
};

function resolveGa4PropertyHostname(propId: string, displayName: string): string {
  const mapped = GA4_PROPERTY_DOMAIN_MAP[propId];
  if (mapped) return mapped;
  const domainMatch = displayName.toLowerCase().match(/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/);
  if (domainMatch?.[1]) return domainMatch[1];
  return `ga4-${propId}.toantrung.local`;
}

export async function syncRealGoogleAnalytics(
  token: string,
  conn: StoredGoogleConnection | null,
  windowDays = 30,
): Promise<{ success: boolean; synced: number; isPartial?: boolean; isEmpty?: boolean; error?: string }> {
  let synced = 0;
  const dateRange = getCanonicalDateRange(windowDays);
  const startStr = dateRange.startDateStr;
  const todayStr = dateRange.endDateStr;

  const resAdmin = await fetch('https://analyticsadmin.googleapis.com/v1beta/accountSummaries', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resAdmin.ok) {
    const errText = await resAdmin.text();
    return {
      success: false,
      synced: 0,
      error: `GA4 Admin API (${resAdmin.status}): ${errText.slice(0, 200)}`,
    };
  }

  const adminData = (await resAdmin.json()) as {
    accountSummaries?: Array<{
      displayName?: string;
      propertySummaries?: Array<{
        property: string;
        displayName: string;
      }>;
    }>;
  };

  const allProps = adminData.accountSummaries?.flatMap((a) => a.propertySummaries || []) || [];

  // Scope enforcement: Synchronize ONLY explicitly authorized company properties
  let targetProps: Array<{ property: string; displayName: string }> = [];

  if (conn?.selectedGa4PropertyId) {
    const matched = allProps.find((p) => p.property.replace('properties/', '') === conn.selectedGa4PropertyId);
    if (!matched) {
      return {
        success: false,
        synced: 0,
        error: `Thuộc tính GA4 được chọn (ID: ${conn.selectedGa4PropertyId}) không tìm thấy trong tài khoản Google được cấp quyền.`,
      };
    }
    targetProps = [matched];
  } else {
    targetProps = allProps.filter((p) => {
      const propId = p.property.replace('properties/', '');
      return ALLOWED_COMPANY_GA4_PROPERTY_IDS.includes(propId);
    });

    if (targetProps.length === 0) {
      return {
        success: false,
        synced: 0,
        error: 'Không tìm thấy thuộc tính GA4 nào thuộc danh sách cho phép của công ty Toàn Trung trong tài khoản này.',
      };
    }
  }

  const propOutcomes: Array<{ propId: string; ok: boolean; count: number; error?: string; secondaryError?: string }> = [];

  for (const prop of targetProps) {
    const propId = prop.property.replace('properties/', '');
    let propSynced = 0;
    let propError: string | undefined;
    const propSecondaryErrors: string[] = [];

    // 1. Query daily account metrics with dimension "date" so daily facts represent their actual date
    try {
      const reportResp = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${propId}:runReport`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          dateRanges: [{ startDate: startStr, endDate: todayStr }],
          dimensions: [{ name: 'date' }],
          metrics: [
            { name: 'activeUsers' },
            { name: 'screenPageViews' },
            { name: 'eventCount' },
            { name: 'userEngagementDuration' },
          ],
        }),
      });

      if (!reportResp.ok) {
        const errText = await reportResp.text();
        propError = `HTTP ${reportResp.status}: ${errText.slice(0, 150)}`;
      } else {
        const repData = (await reportResp.json()) as {
          rows?: Array<{
            dimensionValues: Array<{ value: string }>;
            metricValues: Array<{ value: string }>;
          }>;
        };

        for (const row of repData.rows || []) {
          const dateVal = row.dimensionValues?.[0]?.value || '';
          if (!dateVal || dateVal.length !== 8) continue;
          const metricDate = `${dateVal.slice(0, 4)}-${dateVal.slice(4, 6)}-${dateVal.slice(6, 8)}`;
          const activeUsers = parseInt(row.metricValues?.[0]?.value || '0', 10);
          const pageViews = parseInt(row.metricValues?.[1]?.value || '0', 10);
          const eventCount = parseInt(row.metricValues?.[2]?.value || '0', 10);
          const totalDuration = parseFloat(row.metricValues?.[3]?.value || '0');
          const avgTime = activeUsers > 0 ? totalDuration / activeUsers : 0;

          await upsertPlatformMetricIdempotent(prisma, {
            platform: 'ga4',
            accountPropertyId: propId,
            metricDate,
            grain: 'account',
            clicks: activeUsers,
            impressions: eventCount,
            pageViews,
            avgTimeOnPageSec: Math.round(avgTime * 10) / 10,
            isFinalized: false,
          });
          propSynced++;
          synced++;
        }

        if (conn && (!conn.detectedGa4PropertyId || prop.displayName.toLowerCase().includes('toantrung'))) {
          conn.detectedGa4PropertyId = propId;
        }
      }
    } catch (err) {
      propError = err instanceof Error ? err.message : 'Lỗi kết nối GA4 Data API';
    }

    // 2. Query period-level deduplicated unique users (no date dimension) for standard windows (windowDays, 7d, 30d)
    if (!propError) {
      const targetWindows = Array.from(new Set([windowDays, 7, 30]));
      for (const sDays of targetWindows) {
        const sRange = getCanonicalDateRange(sDays);
        try {
          const periodResp = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${propId}:runReport`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              dateRanges: [{ startDate: sRange.startDateStr, endDate: sRange.endDateStr }],
              metrics: [
                { name: 'activeUsers' },
                { name: 'screenPageViews' },
                { name: 'eventCount' },
              ],
            }),
          });

          if (periodResp.ok) {
            const pData = (await periodResp.json()) as {
              rows?: Array<{
                metricValues: Array<{ value: string }>;
              }>;
            };
            const periodRow = pData.rows?.[0];
            if (periodRow) {
              const periodUsers = parseInt(periodRow.metricValues?.[0]?.value || '0', 10);
              const periodViews = parseInt(periodRow.metricValues?.[1]?.value || '0', 10);
              const periodEvents = parseInt(periodRow.metricValues?.[2]?.value || '0', 10);

              // Store period-level deduplicated snapshot safely with exact period metadata encoded
              const snapshotKey = `PERIOD_SNAPSHOT:${sDays}D:${sRange.startDateStr}_${sRange.endDateStr}`;
              await upsertPlatformMetricIdempotent(prisma, {
                platform: 'ga4',
                accountPropertyId: propId,
                metricDate: todayStr,
                grain: 'account',
                campaignExternalId: snapshotKey,
                clicks: periodUsers, // Deduplicated unique users for this period
                impressions: periodEvents,
                pageViews: periodViews,
                isFinalized: false,
              });
              propSynced++;
              synced++;
            }
          } else if (sDays === windowDays) {
            const errText = await periodResp.text();
            propSecondaryErrors.push(`Snapshot toàn kỳ lỗi HTTP ${periodResp.status}: ${errText.slice(0, 100)}`);
          }
        } catch (err) {
          if (sDays === windowDays) {
            propSecondaryErrors.push(`Snapshot toàn kỳ lỗi kết nối: ${err instanceof Error ? err.message : 'Unknown'}`);
          }
        }
      }
    }

    // 3. Query daily page-level report for top landing pages
    if (!propError) {
      try {
        const pageResp = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${propId}:runReport`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            dateRanges: [{ startDate: startStr, endDate: todayStr }],
            dimensions: [{ name: 'date' }, { name: 'pagePath' }],
            metrics: [
              { name: 'screenPageViews' },
              { name: 'userEngagementDuration' },
            ],
            limit: 100,
          }),
        });

        if (pageResp.ok) {
          const pageData = (await pageResp.json()) as {
            rows?: Array<{
              dimensionValues: Array<{ value: string }>;
              metricValues: Array<{ value: string }>;
            }>;
          };
          for (const pRow of pageData.rows || []) {
            const dateVal = pRow.dimensionValues?.[0]?.value || '';
            if (!dateVal || dateVal.length !== 8) continue;
            const metricDate = `${dateVal.slice(0, 4)}-${dateVal.slice(4, 6)}-${dateVal.slice(6, 8)}`;
            const path = pRow.dimensionValues?.[1]?.value || '/';
            const views = parseInt(pRow.metricValues?.[0]?.value || '0', 10);
            const dur = parseFloat(pRow.metricValues?.[1]?.value || '0');

            const normalizedPath = path.startsWith('/') ? path : `/${path}`;
            await upsertPlatformMetricIdempotent(prisma, {
              platform: 'ga4',
              accountPropertyId: propId,
              metricDate,
              grain: 'page',
              pageUrlRaw: `https://${resolveGa4PropertyHostname(propId, prop.displayName)}${normalizedPath}`,
              pageViews: views,
              avgTimeOnPageSec: views > 0 ? Math.round((dur / views) * 10) / 10 : 0,
              isFinalized: false,
            });
            propSynced++;
            synced++;
          }
        } else {
          const errText = await pageResp.text();
          propSecondaryErrors.push(`Top trang lỗi HTTP ${pageResp.status}: ${errText.slice(0, 100)}`);
        }
      } catch (err) {
        propSecondaryErrors.push(`Top trang lỗi kết nối: ${err instanceof Error ? err.message : 'Unknown'}`);
      }
    }

    propOutcomes.push({
      propId,
      ok: !propError,
      count: propSynced,
      error: propError,
      secondaryError: propSecondaryErrors.length > 0 ? propSecondaryErrors.join('; ') : undefined,
    });
  }

  const failedProps = propOutcomes.filter((p) => !p.ok);
  const successProps = propOutcomes.filter((p) => p.ok);
  const secondaryErrorProps = propOutcomes.filter((p) => p.ok && p.secondaryError);

  // If ALL properties failed primary report requests, return failure! Never swallow and return success!
  if (successProps.length === 0) {
    const errDetails = failedProps.map((p) => `${p.propId}: ${p.error}`).join('; ');
    return {
      success: false,
      synced: 0,
      error: `Tất cả thuộc tính GA4 đều bị lỗi truy vấn báo cáo (${errDetails})`,
    };
  }

  // Partial success when some properties failed or secondary queries failed
  if (failedProps.length > 0 || secondaryErrorProps.length > 0) {
    const msgParts: string[] = [];
    if (failedProps.length > 0) {
      msgParts.push(`${failedProps.length} thuộc tính bị lỗi chính (${failedProps.map((p) => p.propId).join(', ')})`);
    }
    if (secondaryErrorProps.length > 0) {
      msgParts.push(`Báo cáo phụ bị gián đoạn: ${secondaryErrorProps.map((p) => `${p.propId}: ${p.secondaryError}`).join('; ')}`);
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
