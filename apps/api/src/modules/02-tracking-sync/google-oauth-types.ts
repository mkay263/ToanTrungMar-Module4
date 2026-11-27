import { prisma } from '@toantrung/database';
import type { GoogleAccessibleResourceItem } from '@toantrung/contracts';

export interface StoredGoogleConnection {
  connected: boolean;
  connectedEmail: string | null;
  connectedName: string | null;
  connectedPicture: string | null;
  connectedAt: string | null;
  scopes: string[];
  accessToken: string | null;
  refreshToken: string | null;
  expiresAt: string | null;
  isSandboxDemo?: boolean;
  lastSyncAt: string | null;
  detectedGa4PropertyId?: string | null;
  detectedGadsCustomerId?: string | null;
  selectedGa4PropertyId?: string | null;
  selectedGadsCustomerId?: string | null;
  selectedGscSiteUrl?: string | null;
  lastSuccessfulSyncAt?: string | null;
  lastAttemptAt?: string | null;
  lastErrorCode?: string | null;
  lastErrorMessage?: string | null;
  lastRequestId?: string | null;
  connectionStatus?: 'CONNECTED' | 'EXPIRED' | 'PERMISSION_ERROR' | 'SYNC_ERROR' | 'DISCONNECTED';
  accessibleResources?: GoogleAccessibleResourceItem[];
  ga4LastSyncAt?: string | null;
  ga4LastStatus?: 'success' | 'partial' | 'failed' | null;
  ga4LastError?: string | null;
  scLastSyncAt?: string | null;
  scLastStatus?: 'success' | 'partial' | 'failed' | null;
  scLastError?: string | null;
}

export interface StoredGoogleAdsApiConfig {
  developerToken: string | null;
  customerId: string | null;
  loginCustomerId: string | null;
}

export interface GoogleAdsApiConfigDto {
  hasDeveloperToken: boolean;
  developerTokenMasked: string | null;
  customerId: string | null;
  loginCustomerId: string | null;
  oauthDirectSupported?: boolean;
}

export const ALLOWED_COMPANY_GA4_PROPERTY_IDS = [
  '512879968', // toantrung.com.vn
  '509190194', // manhinhled.net.vn
  '538179128', // bangled.vn
  '508951192', // Toàn Trung - Bảng điện tử
];

export const ALLOWED_COMPANY_GSC_SITES = [
  'https://toantrung.com.vn/',
  'sc-domain:toantrung.com.vn',
  'https://manhinhled.net.vn/',
  'sc-domain:manhinhled.net.vn',
  'https://bangled.vn/',
  'sc-domain:bangled.vn',
];

export const SETTING_KEY_GADS_FINAL_URLS = 'google_ads_campaign_final_urls_v1';

export interface StoredCampaignFinalUrlsPayload {
  updatedAt: string;
  byCampaignId: Record<string, string[]>;
}

export const globalGadsFinalUrls = globalThis as unknown as {
  __toantrungGadsFinalUrlsCache?: {
    hydrated: boolean;
    updatedAtMs: number;
    byCampaignId: Record<string, string[]>;
  };
  __toantrungGadsFinalUrlsInFlight?: Promise<Record<string, string[]>> | null;
};

export function getFinalUrlsMemCache() {
  if (!globalGadsFinalUrls.__toantrungGadsFinalUrlsCache) {
    globalGadsFinalUrls.__toantrungGadsFinalUrlsCache = {
      hydrated: false,
      updatedAtMs: 0,
      byCampaignId: {},
    };
  }
  return globalGadsFinalUrls.__toantrungGadsFinalUrlsCache;
}

export async function mergeAndPersistCampaignFinalUrls(
  freshMap: Map<string, string[]> | Record<string, string[]>,
): Promise<Record<string, string[]>> {
  const mem = getFinalUrlsMemCache();
  let existing: Record<string, string[]> = { ...mem.byCampaignId };
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: SETTING_KEY_GADS_FINAL_URLS },
    });
    if (row?.value) {
      const parsed = JSON.parse(row.value) as StoredCampaignFinalUrlsPayload;
      if (parsed?.byCampaignId && typeof parsed.byCampaignId === 'object') {
        existing = { ...parsed.byCampaignId, ...existing };
      }
    }
  } catch {
    // ignore corrupt setting
  }

  const entries =
    freshMap instanceof Map ? Array.from(freshMap.entries()) : Object.entries(freshMap);
  const merged: Record<string, string[]> = { ...existing };
  for (const [cid, urls] of entries) {
    if (!cid || !Array.isArray(urls) || urls.length === 0) continue;
    const clean = urls.map((u) => String(u).trim()).filter(Boolean);
    if (clean.length > 0) {
      merged[cid] = Array.from(new Set(clean)).slice(0, 12);
    }
  }

  const nowIso = new Date().toISOString();
  const payload: StoredCampaignFinalUrlsPayload = {
    updatedAt: nowIso,
    byCampaignId: merged,
  };
  mem.hydrated = true;
  mem.updatedAtMs = Date.now();
  mem.byCampaignId = merged;

  await prisma.systemSetting
    .upsert({
      where: { key: SETTING_KEY_GADS_FINAL_URLS },
      update: { value: JSON.stringify(payload) },
      create: { key: SETTING_KEY_GADS_FINAL_URLS, value: JSON.stringify(payload) },
    })
    .catch(() => null);

  return merged;
}

export function normalizeDigitsId(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '').trim();
  return digits.length > 0 ? digits : null;
}
