import fs from 'node:fs';
import path from 'node:path';
import { prisma } from '@toantrung/database';
import { logServerEvent, summarizeError } from '../../../../../core/logging/logger';
import { bumpDomainRevisions } from '../../../../../core/cache/server-data-cache';
import { decryptSecret } from '../../../../../core/security/vault';
import { refreshKeywordDerivedCacheFromCanonicalMetrics } from '../../../../../modules/03-keywords-ads/service';
import { parseNumericCell, slugifyCode } from './spreadsheet-parser';

export interface GoogleRealtimeStoredConfig {
  ga4PropertyId?: string;
  ga4AccessToken?: string;
  ga4ClientId?: string;
  ga4ClientSecret?: string;
  ga4RefreshToken?: string;
  gsheetUrl?: string;
  gadsCustomerId?: string;
  gadsDeveloperToken?: string;
  gadsLoginCustomerId?: string;
  autoRealtimeEnabled?: boolean;
  lastRealtimeSyncAt?: string;
  lastActiveUsers30m?: number;
  lastActivePages?: Array<{ page: string; users: number }>;
  lastActiveEvents?: Array<{ event: string; count: number }>;
  propertyCache?: Record<
    string,
    {
      lastRealtimeSyncAt?: string;
      lastActiveUsers30m?: number;
      activePages?: Array<{ page: string; users: number }>;
      activeEvents?: Array<{ event: string; count: number }>;
    }
  >;
}

function getRealtimeConfigPath(): string {
  const dir = path.join(process.cwd(), 'config');
  if (!fs.existsSync(dir)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch (err) {
      logServerEvent('warn', 'ads.export', 'Cannot create realtime config directory', summarizeError(err));
    }
  }
  return path.join(dir, 'google-realtime-config.json');
}

export function readRealtimeConfig(): GoogleRealtimeStoredConfig {
  try {
    const p = getRealtimeConfigPath();
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, 'utf8')) as GoogleRealtimeStoredConfig;
    }
  } catch (err) {
    logServerEvent('warn', 'ads.export', 'Failed to read google-realtime-config.json', summarizeError(err));
  }
  return {};
}

export function writeRealtimeConfig(patch: Partial<GoogleRealtimeStoredConfig>): GoogleRealtimeStoredConfig {
  const current = readRealtimeConfig();
  const next: GoogleRealtimeStoredConfig = { ...current, ...patch };
  try {
    fs.writeFileSync(getRealtimeConfigPath(), JSON.stringify(next, null, 2), 'utf8');
  } catch (err) {
    logServerEvent('warn', 'ads.export', 'Failed to write google-realtime-config.json', summarizeError(err));
  }
  return next;
}

export function resolveStoredBearerToken(storedToken?: string | null): string {
  if (!storedToken) return '';
  const trimmed = storedToken.trim();
  if (!trimmed || trimmed === 'VAULT_PROTECTED_TOKEN' || trimmed === 'DEMO_SANDBOX_TOKEN') {
    return '';
  }
  const decrypted = decryptSecret(trimmed);
  return (decrypted || trimmed).trim();
}


export async function ingestGridsIntoAdsDatabase(grids: string[][][]): Promise<{
  importedCampaigns: number;
  importedKeywords: number;
}> {
  let importedCampaigns = 0;
  let importedKeywords = 0;
  const todayStr = new Date().toISOString().slice(0, 10);

  for (const grid of grids) {
    if (grid.length < 2) continue;

    let headerIdx = -1;
    for (let i = 0; i < Math.min(grid.length, 25); i++) {
      const joined = grid[i].join(' | ').toLowerCase();
      if (
        (joined.includes('chiến dịch') ||
          joined.includes('campaign') ||
          joined.includes('session campaign') ||
          joined.includes('kênh mặc định') ||
          joined.includes('default channel') ||
          joined.includes('source / medium') ||
          joined.includes('nguồn / phương tiện') ||
          joined.includes('từ khóa') ||
          joined.includes('keyword') ||
          joined.includes('cụm từ tìm kiếm') ||
          joined.includes('search term') ||
          joined.includes('truy vấn')) &&
        (joined.includes('nhấp') ||
          joined.includes('click') ||
          joined.includes('hiển thị') ||
          joined.includes('impr') ||
          joined.includes('chi phí') ||
          joined.includes('cost') ||
          joined.includes('tìm kiếm') ||
          joined.includes('volume') ||
          joined.includes('phiên') ||
          joined.includes('sessions') ||
          joined.includes('người dùng') ||
          joined.includes('users'))
      ) {
        headerIdx = i;
        break;
      }
    }

    if (headerIdx < 0) continue;
    const headers = grid[headerIdx].map((h) => h.toLowerCase().trim());
    const findCol = (kws: string[]) => headers.findIndex((h) => kws.some((k) => h.includes(k)));

    const kwCol = findCol([
      'từ khóa mục tiêu',
      'từ khóa tìm kiếm',
      'từ khóa',
      'search keyword',
      'keyword',
      'cụm từ tìm kiếm',
      'search term',
      'organic google search query',
      'truy vấn tìm kiếm',
    ]);
    const campNameCol = findCol([
      'tên chiến dịch',
      'chiến dịch của phiên',
      'session campaign',
      'chiến dịch',
      'campaign',
      'nhóm kênh mặc định',
      'default channel group',
      'nguồn / phương tiện',
      'source / medium',
    ]);
    const campCodeCol = findCol(['mã chiến dịch', 'campaign id', 'campaign code']);
    const statusCol = findCol(['trạng thái chiến dịch', 'trạng thái', 'campaign status', 'status']);
    const budgetCol = findCol(['ngân sách', 'budget']);
    const imprCol = findCol([
      'lượt hiển thị',
      'hiển thị',
      'impr',
      'impressions',
      'lượt tìm kiếm',
      'volume',
      ' tổng số người dùng',
      'người dùng',
      'total users',
      'users',
    ]);
    const clicksCol = findCol([
      'click quảng cáo',
      'lượt nhấp',
      'nhấp',
      'clicks',
      'số phiên',
      'phiên',
      'sessions',
    ]);
    const orgClicksCol = findCol(['click tự nhiên', 'organic', 'engaged sessions', 'phiên tương tác']);
    const costCol = findCol(['chi phí thực chi', 'chi phí', 'cost', 'spend']);
    const posCol = findCol(['vị trí trung bình', 'vị trí tb', 'vị trí', 'position', 'avg. pos']);
    const siteCol = findCol(['website', 'trang đích', 'domain', 'final url', 'url cuối cùng']);
    const convCol = findCol([
      'chuyển đổi nền tảng',
      'lượt chuyển đổi',
      'chuyển đổi',
      'conversions',
      'conv.',
      'sự kiện chính',
      'key events',
    ]);

    if (kwCol >= 0) {
      const isSearchConsoleReport = posCol >= 0 && costCol < 0 && orgClicksCol < 0;
      for (let r = headerIdx + 1; r < grid.length; r++) {
        const row = grid[r];
        const kwRaw = (row[kwCol] || '').replace(/^\[|\]$|^"|"$/g, '').trim();
        if (!kwRaw) continue;
        const lowerKw = kwRaw.toLowerCase();
        if (
          lowerKw.includes('tổng cộng') ||
          lowerKw.startsWith('total') ||
          lowerKw.includes('ghi chú')
        ) {
          continue;
        }

        const norm = lowerKw.replace(/\s+/g, ' ');
        const rawClicks = clicksCol >= 0 ? Math.round(parseNumericCell(row[clicksCol])) : 0;
        const explicitOrgClicks =
          orgClicksCol >= 0 ? Math.round(parseNumericCell(row[orgClicksCol])) : 0;
        const adsClicks = isSearchConsoleReport ? 0 : rawClicks;
        const orgClicks = isSearchConsoleReport ? rawClicks : explicitOrgClicks;
        const imprOrVol =
          imprCol >= 0 ? Math.round(parseNumericCell(row[imprCol])) : Math.max(150, rawClicks * 12);
        const avgPos =
          posCol >= 0 && parseNumericCell(row[posCol]) > 0
            ? Number(parseNumericCell(row[posCol]).toFixed(1))
            : undefined;
        const rawSite = siteCol >= 0 ? (row[siteCol] || '').toLowerCase() : '';
        const targetSiteKey = rawSite.includes('bangled.vn')
          ? 'site:bangled.vn'
          : rawSite.includes('manhinhled.net.vn')
            ? 'site:manhinhled.net.vn'
            : rawSite.includes('toantrung.com.vn')
              ? 'site:toantrung.com.vn'
              : undefined;

        await prisma.seoKeyword.upsert({
          where: { keywordNorm: norm },
          update: {
            cachedAdsClicks: adsClicks > 0 ? adsClicks : undefined,
            cachedOrganicClicks: orgClicks > 0 ? orgClicks : undefined,
            cachedSearchVolume: imprOrVol > 0 ? imprOrVol : undefined,
            cachedAvgPosition: avgPos !== undefined ? avgPos : undefined,
            cacheSourceAccountKey: targetSiteKey ?? undefined,
            cacheWindowEndDate: todayStr,
            cacheRefreshedAt: new Date(),
          },
          create: {
            keyword: kwRaw,
            keywordNorm: norm,
            cachedSearchVolume: Math.max(100, imprOrVol),
            cachedAdsClicks: adsClicks,
            cachedOrganicClicks: orgClicks,
            cachedAvgPosition: avgPos ?? 4.5,
            cacheSourceAccountKey: targetSiteKey || 'site:toantrung.com.vn',
            cacheWindowStartDate: new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10),
            cacheWindowEndDate: todayStr,
            cacheRefreshedAt: new Date(),
            trendDirection: adsClicks + orgClicks >= 30 ? 'rising' : 'stable',
            recommendedPublishWindow: 'Thứ 3 & Thứ 5 (08:30 - 10:00)',
          },
        });
        importedKeywords++;
      }
      continue;
    }

    if (campNameCol >= 0) {
      for (let r = headerIdx + 1; r < grid.length; r++) {
        const row = grid[r];
        const campName = (row[campNameCol] || '').trim();
        if (!campName) continue;
        const lowerName = campName.toLowerCase();
        if (
          lowerName.includes('tổng') ||
          lowerName.startsWith('total') ||
          lowerName.includes('nguyên tắc đối chiếu') ||
          lowerName.includes('công thức')
        ) {
          continue;
        }

        const rawCode = campCodeCol >= 0 ? (row[campCodeCol] || '').trim() : '';
        if (rawCode.toLowerCase().includes('tổng')) continue;
        const campCode = rawCode || `gads_${slugifyCode(campName)}`;

        const statusText = statusCol >= 0 ? (row[statusCol] || '').toLowerCase() : 'đang chạy';
        const isActive =
          !statusText.includes('tạm dừng') &&
          !statusText.includes('paused') &&
          !statusText.includes('removed') &&
          !statusText.includes('đã xóa');

        const dailyBudgetVnd =
          budgetCol >= 0 ? Math.round(parseNumericCell(row[budgetCol])) : 500000;
        const impressions = imprCol >= 0 ? Math.round(parseNumericCell(row[imprCol])) : 0;
        const clicks = clicksCol >= 0 ? Math.round(parseNumericCell(row[clicksCol])) : 0;
        const spendVnd = costCol >= 0 ? Math.round(parseNumericCell(row[costCol])) : 0;
        const conversions = convCol >= 0 ? Math.round(parseNumericCell(row[convCol])) : 0;

        const upsertedCamp = await prisma.campaign.upsert({
          where: {
            uq_campaign_platform_account_code: {
              platform: 'google_ads',
              accountExternalId: 'default',
              campaignCode: campCode,
            },
          },
          update: {
            campaignName: campName,
            isActive,
            dailyBudgetMicros:
              dailyBudgetVnd > 0 ? BigInt(dailyBudgetVnd) * 1_000_000n : undefined,
          },
          create: {
            platform: 'google_ads',
            accountExternalId: 'default',
            campaignCode: campCode,
            campaignName: campName,
            utmCampaignSlug: campCode,
            dailyBudgetMicros: BigInt(Math.max(200000, dailyBudgetVnd)) * 1_000_000n,
            isActive,
          },
        });

        const dimFp = `google_ads|default|${todayStr}|campaign|${campCode}|||`;
        await prisma.platformDailyMetric.upsert({
          where: {
            uq_platform_metric_scope: {
              platform: 'google_ads',
              accountPropertyId: 'default',
              metricDate: todayStr,
              grain: 'campaign',
              campaignExternalId: campCode,
              keywordMatchType: '',
              keywordTextNorm: '',
              pagePathNorm: '',
            },
          },
          update: {
            campaignId: upsertedCamp.id,
            campaignName: campName,
            impressions,
            clicks,
            spendMicros: BigInt(spendVnd) * 1_000_000n,
            conversionsMicros: BigInt(conversions) * 1_000_000n,
            dailyBudgetMicros: BigInt(Math.max(200000, dailyBudgetVnd)) * 1_000_000n,
            syncedAt: new Date(),
          },
          create: {
            platform: 'google_ads',
            accountPropertyId: 'default',
            metricDate: todayStr,
            grain: 'campaign',
            campaignExternalId: campCode,
            keywordMatchType: '',
            keywordTextNorm: '',
            pagePathNorm: '',
            dimensionFingerprint: dimFp,
            campaignId: upsertedCamp.id,
            campaignName: campName,
            impressions,
            clicks,
            spendMicros: BigInt(spendVnd) * 1_000_000n,
            conversionsMicros: BigInt(conversions) * 1_000_000n,
            dailyBudgetMicros: BigInt(Math.max(200000, dailyBudgetVnd)) * 1_000_000n,
          },
        });

        importedCampaigns++;
      }
    }
  }

  if (importedCampaigns > 0 || importedKeywords > 0) {
    bumpDomainRevisions(['ads', 'seo_articles', 'tracking', 'reports'], 'ads_export_ingest');
    void refreshKeywordDerivedCacheFromCanonicalMetrics({ force: true }).catch(() => {});
  }
  return { importedCampaigns, importedKeywords };
}

