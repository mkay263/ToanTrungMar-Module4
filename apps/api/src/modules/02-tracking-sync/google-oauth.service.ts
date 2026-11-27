import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { prisma, upsertPlatformMetricIdempotent } from '@toantrung/database';
import type {
  GoogleOAuthStatusDto,
  GoogleOAuthClientConfigDto,
  GoogleAccessibleResourceItem,
  GoogleTestConnectionResultDto,
  SelectGoogleResourcesDto,
} from '@toantrung/contracts';
import { encryptSecret, decryptSecret, maskSecret } from '../../core/security/vault';
import { APP_CONFIG, getSessionSecret } from '../../core/config';
import { safeSecretEquals } from '../../core/http';
import { getCanonicalDateRange, countInclusiveCalendarDays } from '../../core/reporting-dates';
import { bumpDomainRevisions } from '../../core/cache/server-data-cache';
import { invalidateConfiguredWebsitesCache } from '../../core/website-catalog';
import { invalidateGa4LiveCaches } from './ga4-live-cache.service';
import { retryUnresolvedGclids } from './service';
import { refreshKeywordDerivedCacheFromCanonicalMetrics } from '../03-keywords-ads/service';

import {
  ALLOWED_COMPANY_GA4_PROPERTY_IDS,
  ALLOWED_COMPANY_GSC_SITES,
  SETTING_KEY_GADS_FINAL_URLS,
  globalGadsFinalUrls,
  getFinalUrlsMemCache,
  mergeAndPersistCampaignFinalUrls,
  normalizeDigitsId,
  type GoogleAdsApiConfigDto,
  type StoredCampaignFinalUrlsPayload,
  type StoredGoogleAdsApiConfig,
  type StoredGoogleConnection,
} from './google-oauth-types';
import { syncRealGoogleAnalytics } from './google-ga4-sync.service';
import { syncRealSearchConsole } from './google-gsc-sync.service';
import { fetchGoogleAdsWithFallback, syncRealGoogleAds } from './google-ads-sync.service';

export {
  ALLOWED_COMPANY_GA4_PROPERTY_IDS,
  ALLOWED_COMPANY_GSC_SITES,
  type GoogleAdsApiConfigDto,
  type StoredGoogleAdsApiConfig,
  type StoredGoogleConnection,
} from './google-oauth-types';
export {
  SETTING_KEY_GSC_DATA_STATE_METADATA,
  classifyGscDateBySourceMetadata,
  getGscDataStateMetadataMap,
  isGscDateFinalized,
  saveGscSiteDataStateMetadata,
  type GscDataCompletenessState,
  type GscSiteDataStateMetadata,
} from './google-gsc-sync.service';
export {
  classifyCampaignWebsiteAttribution,
  type CampaignAttributionStatus,
  type CampaignWebsiteAttributionResult,
} from './google-ads-sync.service';


interface StoredClientConfig {
  clientId: string;
  clientSecret: string;
}


const SETTING_KEY_CONNECTION = 'google_oauth_connection';
const SETTING_KEY_CLIENT_CONFIG = 'google_oauth_client_config';
const SETTING_KEY_ADS_CONFIG = 'google_ads_api_config_v1';

function getRealtimeConfigPath(): string {
  const dir = path.join(APP_CONFIG.getStorageRoot(), 'config');
  if (!fs.existsSync(dir)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {
      // ignore
    }
  }
  return path.join(dir, 'google-realtime-config.json');
}

function syncToLegacyFile(conn: StoredGoogleConnection | null) {
  try {
    const p = getRealtimeConfigPath();
    let current: Record<string, unknown> = {};
    if (fs.existsSync(p)) {
      try {
        current = JSON.parse(fs.readFileSync(p, 'utf8'));
      } catch {
        // ignore
      }
    }
    if (conn && conn.connected) {
      // Never store real plaintext bearer tokens in plain json config file
      current.ga4AccessToken = conn.isSandboxDemo ? 'DEMO_SANDBOX_TOKEN' : 'VAULT_PROTECTED_TOKEN';
      current.ga4PropertyId = conn.selectedGa4PropertyId || conn.detectedGa4PropertyId || '';
      current.gadsCustomerId = conn.selectedGadsCustomerId || conn.detectedGadsCustomerId || '';
      current.autoRealtimeEnabled = true;
      current.lastRealtimeSyncAt = conn.lastSyncAt || new Date().toISOString();
      if (!conn.isSandboxDemo) {
        // Clear any residual sandbox fake realtime counters
        if (current.lastActiveUsers30m === 34) {
          current.lastActiveUsers30m = 0;
          current.lastActivePages = [];
          current.lastActiveEvents = [];
        }
      }
    } else {
      current.ga4AccessToken = '';
      current.lastActiveUsers30m = 0;
      current.lastActivePages = [];
      current.lastActiveEvents = [];
    }
    fs.writeFileSync(p, JSON.stringify(current, null, 2), 'utf8');
  } catch {
    // ignore
  }
}

const globalOAuthHelpers = globalThis as typeof globalThis & {
  __toantrungEnvClientCache?: StoredClientConfig | null;
  __toantrungEnvClientLoaded?: boolean;
  __toantrungTokenRefreshInFlight?: Promise<string | null> | null;
  __toantrungOAuthKeepAliveStarted?: boolean;
};

export async function getGoogleClientConfig(): Promise<StoredClientConfig | null> {
  // 1. Prioritize environment variables (.env) so user can paste privately in local file
  let envClientId = (process.env.GOOGLE_CLIENT_ID || process.env.GOOGLE_ADS_CLIENT_ID || '')
    .trim()
    .replace(/^["']+|["']+$/g, '');
  let envClientSecret = (process.env.GOOGLE_CLIENT_SECRET || process.env.GOOGLE_ADS_CLIENT_SECRET || '')
    .trim()
    .replace(/^["']+|["']+$/g, '');

  if (!envClientId || !envClientSecret) {
    if (!globalOAuthHelpers.__toantrungEnvClientLoaded) {
      globalOAuthHelpers.__toantrungEnvClientLoaded = true;
      const envCandidates = [
        path.resolve(process.cwd(), '.env'),
        path.resolve(process.cwd(), '..', '..', '.env'),
      ];
      for (const envPath of envCandidates) {
        try {
          if (fs.existsSync(envPath)) {
            const content = fs.readFileSync(envPath, 'utf8');
            for (const line of content.split(/\r?\n/)) {
              const trimmed = line.trim();
              if (!trimmed || trimmed.startsWith('#')) continue;
              const eqIdx = trimmed.indexOf('=');
              if (eqIdx <= 0) continue;
              const k = trimmed.slice(0, eqIdx).trim();
              const v = trimmed.slice(eqIdx + 1).trim().replace(/^["']+|["']+$/g, '');
              if ((k === 'GOOGLE_CLIENT_ID' || k === 'GOOGLE_ADS_CLIENT_ID') && v && !envClientId) {
                envClientId = v;
              }
              if ((k === 'GOOGLE_CLIENT_SECRET' || k === 'GOOGLE_ADS_CLIENT_SECRET') && v && !envClientSecret) {
                envClientSecret = v;
              }
            }
          }
        } catch {
          // ignore
        }
      }
      if (envClientId && envClientSecret) {
        globalOAuthHelpers.__toantrungEnvClientCache = { clientId: envClientId, clientSecret: envClientSecret };
      }
    } else if (globalOAuthHelpers.__toantrungEnvClientCache) {
      envClientId = globalOAuthHelpers.__toantrungEnvClientCache.clientId;
      envClientSecret = globalOAuthHelpers.__toantrungEnvClientCache.clientSecret;
    }
  }

  if (envClientId && envClientSecret) {
    return { clientId: envClientId, clientSecret: envClientSecret };
  }

  // 2. Check local encrypted database table
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: SETTING_KEY_CLIENT_CONFIG },
    });
    if (setting?.value) {
      const parsed = JSON.parse(setting.value) as StoredClientConfig;
      const plainId = decryptSecret(parsed.clientId);
      const plainSecret = decryptSecret(parsed.clientSecret);
      if (plainId && plainSecret) {
        return { clientId: plainId, clientSecret: plainSecret };
      }
    }
  } catch {
    // ignore
  }

  return null;
}

export async function saveGoogleClientConfig(input: { clientId: string; clientSecret: string }) {
  const cleanId = input.clientId.trim();
  const cleanSecret = input.clientSecret.trim();
  // Encrypt with AES-256-GCM before writing to database
  const cipherPayload = JSON.stringify({
    clientId: encryptSecret(cleanId),
    clientSecret: encryptSecret(cleanSecret),
  });
  await prisma.systemSetting.upsert({
    where: { key: SETTING_KEY_CLIENT_CONFIG },
    update: { value: cipherPayload },
    create: {
      key: SETTING_KEY_CLIENT_CONFIG,
      value: cipherPayload,
    },
  });
}

export async function getGoogleClientConfigDto(): Promise<GoogleOAuthClientConfigDto> {
  const cfg = await getGoogleClientConfig();
  if (!cfg) {
    return {
      hasClientId: false,
      clientIdMasked: null,
      hasClientSecret: false,
    };
  }
  return {
    hasClientId: true,
    clientIdMasked: maskSecret(cfg.clientId),
    hasClientSecret: Boolean(cfg.clientSecret),
  };
}


export async function getGoogleAdsApiConfig(): Promise<StoredGoogleAdsApiConfig | null> {
  // 1. Check encrypted DB setting first (so UI-saved config takes effect immediately without restart)
  let dbCustomerId: string | null = null;
  let dbLoginCustomerId: string | null = null;
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: SETTING_KEY_ADS_CONFIG },
    });
    if (row?.value) {
      const parsed = JSON.parse(row.value) as {
        developerToken?: string | null;
        customerId?: string | null;
        loginCustomerId?: string | null;
      };
      const plainToken = parsed.developerToken ? decryptSecret(parsed.developerToken).trim() : '';
      dbCustomerId = normalizeDigitsId(parsed.customerId) || normalizeDigitsId(process.env.GOOGLE_ADS_CUSTOMER_ID);
      dbLoginCustomerId =
        normalizeDigitsId(parsed.loginCustomerId) || normalizeDigitsId(process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID);

      if (plainToken || dbCustomerId || dbLoginCustomerId) {
        return {
          developerToken: plainToken || null,
          customerId: dbCustomerId,
          loginCustomerId: dbLoginCustomerId,
        };
      }
    }
  } catch {
    // ignore
  }

  // 2. Fallback to environment variables
  const envToken = (process.env.GOOGLE_ADS_DEVELOPER_TOKEN || '').trim().replace(/^["']+|["']+$/g, '');
  const envCust = normalizeDigitsId(process.env.GOOGLE_ADS_CUSTOMER_ID);
  const envMcc = normalizeDigitsId(process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID);
  if (envToken || envCust || envMcc) {
    return {
      developerToken: envToken || null,
      customerId: envCust,
      loginCustomerId: envMcc,
    };
  }

  return null;
}

export async function saveGoogleAdsApiConfig(input: {
  developerToken?: string | null;
  customerId?: string | null;
  loginCustomerId?: string | null;
}): Promise<void> {
  const existing = await getGoogleAdsApiConfig();
  const rawInputToken = typeof input.developerToken === 'string' ? input.developerToken.trim() : '';
  const finalToken = rawInputToken || existing?.developerToken || null;
  const cleanCust = normalizeDigitsId(input.customerId);
  const cleanMcc = normalizeDigitsId(input.loginCustomerId);

  const payload = JSON.stringify({
    developerToken: finalToken ? encryptSecret(finalToken) : null,
    customerId: cleanCust,
    loginCustomerId: cleanMcc,
  });

  await prisma.systemSetting.upsert({
    where: { key: SETTING_KEY_ADS_CONFIG },
    update: { value: payload },
    create: { key: SETTING_KEY_ADS_CONFIG, value: payload },
  });

  if (cleanCust) {
    const conn = await getGoogleConnection();
    if (conn) {
      conn.selectedGadsCustomerId = cleanCust;
      await saveGoogleConnection(conn);
    }
  }
}

export async function getGoogleAdsApiConfigDto(): Promise<GoogleAdsApiConfigDto> {
  const cfg = await getGoogleAdsApiConfig();
  const conn = await getGoogleConnection();
  const resolvedCustomerId =
    cfg?.customerId ||
    normalizeDigitsId(conn?.selectedGadsCustomerId) ||
    normalizeDigitsId(conn?.detectedGadsCustomerId) ||
    normalizeDigitsId(process.env.GOOGLE_ADS_CUSTOMER_ID);

  return {
    hasDeveloperToken: Boolean(cfg?.developerToken),
    developerTokenMasked: cfg?.developerToken ? maskSecret(cfg.developerToken) : null,
    customerId: resolvedCustomerId,
    loginCustomerId: cfg?.loginCustomerId || normalizeDigitsId(process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID),
    oauthDirectSupported: true,
  };
}

export async function getGoogleConnection(): Promise<StoredGoogleConnection | null> {
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: SETTING_KEY_CONNECTION },
    });
    if (setting?.value) {
      const parsed = JSON.parse(setting.value) as StoredGoogleConnection;
      return {
        ...parsed,
        accessToken: parsed.accessToken ? decryptSecret(parsed.accessToken) : null,
        refreshToken: parsed.refreshToken ? decryptSecret(parsed.refreshToken) : null,
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export async function saveGoogleConnection(conn: StoredGoogleConnection | null) {
  if (!conn) {
    await prisma.systemSetting.deleteMany({
      where: { key: SETTING_KEY_CONNECTION },
    });
    syncToLegacyFile(null);
    return;
  }

  // Encrypt all OAuth tokens at rest with AES-256-GCM before writing to database
  const cipherConn: StoredGoogleConnection = {
    ...conn,
    accessToken: conn.accessToken ? encryptSecret(conn.accessToken) : null,
    refreshToken: conn.refreshToken ? encryptSecret(conn.refreshToken) : null,
  };

  await prisma.systemSetting.upsert({
    where: { key: SETTING_KEY_CONNECTION },
    update: { value: JSON.stringify(cipherConn) },
    create: { key: SETTING_KEY_CONNECTION, value: JSON.stringify(cipherConn) },
  });
  syncToLegacyFile(conn);
}

export async function getGoogleOAuthStatusDto(): Promise<GoogleOAuthStatusDto> {
  const conn = await getGoogleConnection();
  if (!conn || !conn.connected) {
    return {
      connected: false,
      connectedEmail: null,
      connectedName: null,
      connectedPicture: null,
      connectedAt: null,
      scopes: [],
      hasRefreshToken: false,
      expiresAt: null,
      isSandboxDemo: false,
      autoSyncSlots: ['02:00', '11:00', '17:00'],
      lastSyncAt: null,
      lastSuccessfulSyncAt: null,
      lastAttemptAt: null,
      lastErrorCode: null,
      lastErrorMessage: null,
      lastRequestId: null,
      connectionStatus: 'DISCONNECTED',
      detectedGa4PropertyId: null,
      detectedGadsCustomerId: null,
      selectedGa4PropertyId: null,
      selectedGadsCustomerId: null,
      selectedGscSiteUrl: null,
      accessibleResources: [],
    };
  }

  // Check expiration
  let status = conn.connectionStatus || 'CONNECTED';
  const now = Date.now();
  const exp = conn.expiresAt ? new Date(conn.expiresAt).getTime() : 0;
  if (exp > 0 && exp <= now && !conn.refreshToken) {
    status = 'EXPIRED';
  }

  return {
    connected: true,
    connectedEmail: conn.connectedEmail,
    connectedName: conn.connectedName,
    connectedPicture: conn.connectedPicture,
    connectedAt: conn.connectedAt,
    scopes: conn.scopes || [],
    hasRefreshToken: Boolean(conn.refreshToken),
    expiresAt: conn.expiresAt,
    isSandboxDemo: Boolean(conn.isSandboxDemo),
    autoSyncSlots: ['02:00', '11:00', '17:00'],
    lastSyncAt: conn.lastSyncAt,
    lastSuccessfulSyncAt: conn.lastSuccessfulSyncAt || conn.lastSyncAt,
    lastAttemptAt: conn.lastAttemptAt || conn.lastSyncAt,
    lastErrorCode: conn.lastErrorCode || null,
    lastErrorMessage: conn.lastErrorMessage || null,
    lastRequestId: conn.lastRequestId || null,
    connectionStatus: status,
    detectedGa4PropertyId: conn.detectedGa4PropertyId || null,
    detectedGadsCustomerId: conn.detectedGadsCustomerId || null,
    selectedGa4PropertyId: conn.selectedGa4PropertyId || conn.detectedGa4PropertyId || null,
    selectedGadsCustomerId: conn.selectedGadsCustomerId || conn.detectedGadsCustomerId || null,
    selectedGscSiteUrl: conn.selectedGscSiteUrl || null,
    accessibleResources: conn.accessibleResources || [],
  };
}

export async function testGoogleConnection(): Promise<GoogleTestConnectionResultDto> {
  const token = await getValidAccessToken();
  const conn = await getGoogleConnection();
  const nowStr = new Date().toISOString();
  const requestId = crypto.randomUUID();

  if (!conn || !conn.connected || !token) {
    return {
      success: false,
      checkedAt: nowStr,
      connectionStatus: 'DISCONNECTED',
      userEmail: conn?.connectedEmail || 'Chưa kết nối',
      canAccessGa4: false,
      ga4PropertiesCount: 0,
      canAccessSearchConsole: false,
      gscSitesCount: 0,
      canAccessGoogleAds: false,
      adsAccessibleCustomersCount: 0,
      accessibleResources: [],
      message: 'Chưa có kết nối Google OAuth 2.0 hoặc mã truy cập đã hết hạn.',
    };
  }

  const accessibleResources: GoogleAccessibleResourceItem[] = [];
  let canAccessGa4 = false;
  let canAccessGsc = false;
  let canAccessAds = false;
  let ga4PropertiesCount = 0;
  let gscSitesCount = 0;
  let adsCustomersCount = 0;

  // 1. Probe GA4 Admin API
  try {
    const resAdmin = await fetch('https://analyticsadmin.googleapis.com/v1beta/accountSummaries', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (resAdmin.ok) {
      canAccessGa4 = true;
      const adminData = (await resAdmin.json()) as {
        accountSummaries?: Array<{
          displayName?: string;
          propertySummaries?: Array<{
            property: string;
            displayName: string;
          }>;
        }>;
      };
      for (const acc of adminData.accountSummaries || []) {
        for (const p of acc.propertySummaries || []) {
          const propId = p.property.replace('properties/', '');
          ga4PropertiesCount++;
          accessibleResources.push({
            id: propId,
            name: `${p.displayName} (${propId})`,
            type: 'GA4_PROPERTY',
            permissionLevel: 'Viewer (Read-Only)',
            isAccessible: true,
          });
        }
      }
    }
  } catch {
    // non-fatal
  }

  // 2. Probe Google Search Console Sites API
  try {
    const resSC = await fetch('https://www.googleapis.com/webmasters/v3/sites', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (resSC.ok) {
      canAccessGsc = true;
      const scData = (await resSC.json()) as {
        siteEntry?: Array<{ siteUrl: string; permissionLevel?: string }>;
      };
      for (const site of scData.siteEntry || []) {
        gscSitesCount++;
        accessibleResources.push({
          id: site.siteUrl,
          name: site.siteUrl,
          type: 'SEARCH_CONSOLE_SITE',
          permissionLevel: site.permissionLevel || 'siteRestrictedUser (Read-Only)',
          isAccessible: true,
        });
      }
    }
  } catch {
    // non-fatal
  }

  // 3. Probe Google Ads Accessible Customers (Google Ads v26 supports OAuth directly; developer-token optional)
  try {
    const adsCfg = await getGoogleAdsApiConfig();
    const adsHeaders: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };
    if (adsCfg?.developerToken) {
      adsHeaders['developer-token'] = adsCfg.developerToken;
    }
    if (adsCfg?.loginCustomerId) {
      adsHeaders['login-customer-id'] = adsCfg.loginCustomerId;
    }

    let resAds: Response | null = null;
    for (const apiVer of ['v26', 'v25', 'v24']) {
      resAds = await fetch(`https://googleads.googleapis.com/${apiVer}/customers:listAccessibleCustomers`, {
        headers: adsHeaders,
      });
      if (resAds.status !== 404) break;
    }

    if (resAds?.ok) {
      canAccessAds = true;
      const adsData = (await resAds.json()) as { resourceNames?: string[] };
      for (const resName of adsData.resourceNames || []) {
        const custId = resName.replace('customers/', '').replace(/\D/g, '');
        if (!custId) continue;
        adsCustomersCount++;
        if (!conn.detectedGadsCustomerId) {
          conn.detectedGadsCustomerId = custId;
        }
        if (!conn.selectedGadsCustomerId) {
          conn.selectedGadsCustomerId = custId;
        }
        let customerLabel = `Tài khoản Google Ads ${custId}`;
        try {
          const infoRes = await fetchGoogleAdsWithFallback(`customers/${custId}/googleAds:search`, {
            method: 'POST',
            headers: {
              ...adsHeaders,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              query:
                'SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.test_account FROM customer LIMIT 1',
            }),
          });
          if (infoRes.ok) {
            const infoJson = (await infoRes.json()) as {
              results?: Array<{
                customer?: { descriptiveName?: string; currencyCode?: string };
              }>;
            };
            const cInfo = infoJson.results?.[0]?.customer;
            const dName = (cInfo?.descriptiveName || '').trim();
            const cCode = (cInfo?.currencyCode || '').trim();
            if (dName) {
              customerLabel = `${dName} (${custId}${cCode ? ` · ${cCode}` : ''})`;
            } else if (cCode) {
              customerLabel = `Tài khoản Google Ads ${custId} · ${cCode}`;
            }
          }
        } catch {
          // non-fatal fallback to default customer label
        }
        accessibleResources.push({
          id: custId,
          name: customerLabel,
          type: 'GOOGLE_ADS_CUSTOMER',
          permissionLevel: 'Viewer (Read-Only)',
          isAccessible: true,
        });
      }
    }
  } catch {
    // non-fatal
  }

  // Update connection audit fields
  conn.lastAttemptAt = nowStr;
  conn.lastRequestId = requestId;
  conn.accessibleResources = accessibleResources.length > 0 ? accessibleResources : conn.accessibleResources;

  const isHealthy = canAccessGa4 && canAccessGsc;
  conn.connectionStatus = isHealthy ? 'CONNECTED' : canAccessGa4 || canAccessGsc ? 'CONNECTED' : 'PERMISSION_ERROR';
  if (isHealthy) {
    conn.lastErrorCode = null;
    conn.lastErrorMessage = null;
  }

  await saveGoogleConnection(conn);
  invalidateConfiguredWebsitesCache();
  invalidateGa4LiveCaches();
  bumpDomainRevisions(['websites', 'tracking', 'ads', 'reports'], 'google_test_connection');

  return {
    success: isHealthy,
    checkedAt: nowStr,
    connectionStatus: conn.connectionStatus,
    userEmail: conn.connectedEmail || 'connected-user@google.com',
    userName: conn.connectedName,
    canAccessGa4,
    ga4PropertiesCount,
    canAccessSearchConsole: canAccessGsc,
    gscSitesCount,
    canAccessGoogleAds: canAccessAds,
    adsAccessibleCustomersCount: adsCustomersCount,
    accessibleResources: conn.accessibleResources || accessibleResources,
    message: isHealthy
      ? `Kiểm tra kết nối thành công! Đã xác thực quyền xem (Viewer / Read-only) đối với ${ga4PropertiesCount} website GA4, ${gscSitesCount} website Search Console${canAccessAds ? ` và ${adsCustomersCount} tài khoản Google Ads (${conn.selectedGadsCustomerId || conn.detectedGadsCustomerId})` : ''}.`
      : `Đã kết nối tài khoản nhưng một số dịch vụ cần kiểm tra quyền truy cập.`,
  };
}

export async function saveSelectedResources(input: {
  selectedGa4PropertyId?: string | null;
  selectedGadsCustomerId?: string | null;
  selectedGscSiteUrl?: string | null;
}) {
  const conn = await getGoogleConnection();
  if (!conn) throw new Error('Chưa có kết nối Google.');

  if (input.selectedGa4PropertyId !== undefined) {
    conn.selectedGa4PropertyId = input.selectedGa4PropertyId;
  }
  if (input.selectedGadsCustomerId !== undefined) {
    conn.selectedGadsCustomerId = input.selectedGadsCustomerId;
  }
  if (input.selectedGscSiteUrl !== undefined) {
    conn.selectedGscSiteUrl = input.selectedGscSiteUrl;
  }

  await saveGoogleConnection(conn);
  invalidateConfiguredWebsitesCache();
  invalidateGa4LiveCaches();
  bumpDomainRevisions(['websites', 'tracking', 'ads', 'reports'], 'google_select_resources');
  return getGoogleOAuthStatusDto();
}

const OAUTH_STATE_MAX_AGE_MS = 15 * 60 * 1000;

function getOAuthStateHmacSecret(): string {
  return (process.env.VAULT_MASTER_KEY || '').trim() || getSessionSecret();
}

export function sanitizeOAuthReturnPath(rawPath?: string | null): string {
  if (!rawPath || typeof rawPath !== 'string') return '/tracking';
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || /[\r\n\0\\]/.test(trimmed)) {
    return '/tracking';
  }
  const pathOnly = trimmed.split('?')[0].split('#')[0];
  if (!/^\/[a-zA-Z0-9/_-]*$/.test(pathOnly)) {
    return '/tracking';
  }
  return pathOnly || '/tracking';
}

export function signOAuthStatePayload(returnPath: string): string {
  const safePath = sanitizeOAuthReturnPath(returnPath);
  const payloadB64 = Buffer.from(
    JSON.stringify({
      returnPath: safePath,
      nonce: crypto.randomBytes(12).toString('hex'),
      time: Date.now(),
    }),
  ).toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getOAuthStateHmacSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

export function verifySignedOAuthState(
  stateStr?: string | null,
): { valid: boolean; returnPath: string; reason?: string } {
  if (!stateStr || typeof stateStr !== 'string') {
    return { valid: false, returnPath: '/tracking', reason: 'MISSING_OAUTH_STATE' };
  }
  const parts = stateStr.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, returnPath: '/tracking', reason: 'UNSIGNED_OAUTH_STATE' };
  }
  const [payloadB64, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getOAuthStateHmacSecret())
    .update(payloadB64)
    .digest('base64url');
  if (!safeSecretEquals(providedSig, expectedSig)) {
    return { valid: false, returnPath: '/tracking', reason: 'INVALID_OAUTH_STATE_SIGNATURE' };
  }
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      returnPath?: string;
      time?: number;
    };
    const safeReturnPath = sanitizeOAuthReturnPath(parsed.returnPath);
    if (
      typeof parsed.time !== 'number' ||
      !Number.isFinite(parsed.time) ||
      Math.abs(Date.now() - parsed.time) > OAUTH_STATE_MAX_AGE_MS
    ) {
      return { valid: false, returnPath: safeReturnPath, reason: 'EXPIRED_OAUTH_STATE' };
    }
    return { valid: true, returnPath: safeReturnPath };
  } catch {
    return { valid: false, returnPath: '/tracking', reason: 'MALFORMED_OAUTH_STATE' };
  }
}

export function redactGoogleSecretsFromText(message: string): string {
  if (!message) return '';
  return message
    .replace(/ya29\.[a-zA-Z0-9_-]+/g, '[REDACTED_ACCESS_TOKEN]')
    .replace(/1\/\/[a-zA-Z0-9_-]+/g, '[REDACTED_REFRESH_TOKEN]')
    .replace(/GOCSPX-[a-zA-Z0-9_-]+/g, '[REDACTED_CLIENT_SECRET]')
    .replace(/(Bearer\s+)[a-zA-Z0-9._-]+/gi, '$1[REDACTED]')
    .replace(/((?:access_token|refresh_token|client_secret|developer_token)["'=:\s]+)[^\s"&,}]+/gi, '$1[REDACTED]');
}

export async function buildGoogleAuthorizeUrl(origin: string, returnPath = '/tracking') {
  const cfg = await getGoogleClientConfig();
  const safePath = sanitizeOAuthReturnPath(returnPath);
  if (!cfg) {
    return {
      needsConfig: true,
      authUrl: null,
      message: 'Chưa cấu hình Google Client ID & Client Secret. Bạn có thể nhập trong Cài đặt hoặc dùng Chế độ Kiểm thử Mẫu.',
    };
  }

  const redirectUri = `${origin}/api/v1/auth/google/callback`;
  const statePayload = signOAuthStatePayload(safePath);

  const scopes = [
    'openid',
    'https://www.googleapis.com/auth/userinfo.email',
    'https://www.googleapis.com/auth/userinfo.profile',
    'https://www.googleapis.com/auth/analytics.readonly',
    'https://www.googleapis.com/auth/adwords',
    'https://www.googleapis.com/auth/webmasters.readonly',
    'https://www.googleapis.com/auth/gmail.readonly',
  ].join(' ');

  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: scopes,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state: statePayload,
  });

  return {
    needsConfig: false,
    authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    message: null,
  };
}

export async function handleGoogleOAuthCallback(code: string, origin: string, stateStr?: string | null) {
  const verifiedState = verifySignedOAuthState(stateStr);
  if (!verifiedState.valid) {
    throw new Error(`Phiên ủy quyền Google OAuth không hợp lệ hoặc đã hết hạn (${verifiedState.reason}). Vui lòng thực hiện kết nối lại.`);
  }
  const cfg = await getGoogleClientConfig();
  if (!cfg) {
    throw new Error('Chưa cấu hình Google Client ID & Secret trên hệ thống.');
  }

  const redirectUri = `${origin}/api/v1/auth/google/callback`;

  // 1. Exchange code for tokens
  const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }).toString(),
  });

  if (!tokenResp.ok) {
    const errTxt = redactGoogleSecretsFromText(await tokenResp.text());
    throw new Error(`Google từ chối cấp mã truy cập: ${errTxt.slice(0, 200)}`);
  }

  const tokenData = (await tokenResp.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope?: string;
  };

  // 2. Fetch User Info
  let email = 'connected-user@google.com';
  let name = 'Tài khoản Google';
  let picture: string | null = null;
  try {
    const userResp = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (userResp.ok) {
      const uInfo = (await userResp.json()) as { email?: string; name?: string; picture?: string };
      if (uInfo.email) email = uInfo.email;
      if (uInfo.name) name = uInfo.name;
      if (uInfo.picture) picture = uInfo.picture;
    }
  } catch {
    // ignore
  }

  const existingConn = await getGoogleConnection();
  const expiresAt = new Date(Date.now() + (tokenData.expires_in || 3600) * 1000).toISOString();
  const scopes = (tokenData.scope || '').split(' ').filter(Boolean);

  const updatedConn: StoredGoogleConnection = {
    connected: true,
    connectedEmail: email,
    connectedName: name,
    connectedPicture: picture,
    connectedAt: new Date().toISOString(),
    scopes: scopes.length > 0 ? scopes : ['analytics.readonly', 'adwords', 'webmasters.readonly'],
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token || existingConn?.refreshToken || null,
    expiresAt,
    isSandboxDemo: false,
    connectionStatus: 'CONNECTED',
    lastErrorCode: null,
    lastErrorMessage: null,
    lastSyncAt: new Date().toISOString(),
    detectedGa4PropertyId: existingConn?.detectedGa4PropertyId && existingConn.detectedGa4PropertyId !== '213025502' ? existingConn.detectedGa4PropertyId : null,
    detectedGadsCustomerId: existingConn?.detectedGadsCustomerId && existingConn.detectedGadsCustomerId !== '889-102-4451' ? existingConn.detectedGadsCustomerId : null,
  };

  await saveGoogleConnection(updatedConn);

  // Reset any stale Gmail 401/expired-token error state immediately upon fresh OAuth connection
  try {
    const cpRow = await prisma.systemSetting.findUnique({ where: { key: 'gmail_sync_checkpoint' } });
    if (cpRow?.value) {
      const parsedCp = JSON.parse(cpRow.value) as Record<string, unknown>;
      parsedCp.accountKey = email.trim().toLowerCase();
      parsedCp.lastError = null;
      parsedCp.consecutiveFailures = 0;
      await prisma.systemSetting.update({
        where: { key: 'gmail_sync_checkpoint' },
        data: { value: JSON.stringify(parsedCp) },
      });
    }
  } catch {
    // non-fatal checkpoint reset
  }
  bumpDomainRevisions(['leads', 'websites', 'tracking', 'ads', 'reports'], 'google_oauth_connected');

  // Non-destructive initial connection test & initial sync
  try {
    await testGoogleConnection();
    await syncAllGoogleDataAcrossModules('FULL_0200');
  } catch {
    // non-fatal
  }

  const returnPath = verifiedState.returnPath;

  return { email, name, returnPath };
}

export async function connectSandboxDemo(email = 'toantrung.marketing@gmail.com') {
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const demoConn: StoredGoogleConnection = {
    connected: true,
    connectedEmail: email,
    connectedName: 'Toàn Trung Marketing (Google Ads & GA4 Quản trị)',
    connectedPicture: null,
    connectedAt: new Date().toISOString(),
    scopes: [
      'https://www.googleapis.com/auth/analytics.readonly',
      'https://www.googleapis.com/auth/adwords',
      'https://www.googleapis.com/auth/webmasters.readonly',
      'https://www.googleapis.com/auth/gmail.readonly',
      'openid',
      'email',
      'profile',
    ],
    accessToken: 'DEMO_SANDBOX_TOKEN',
    refreshToken: 'DEMO_SANDBOX_REFRESH_TOKEN',
    expiresAt,
    isSandboxDemo: true,
    lastSyncAt: new Date().toISOString(),
    detectedGa4PropertyId: '213025502',
    detectedGadsCustomerId: '889-102-4451',
  };

  await saveGoogleConnection(demoConn);
  await syncAllGoogleDataAcrossModules('FULL_0200');
  return demoConn;
}

export async function disconnectGoogleOAuth() {
  await saveGoogleConnection(null);
  invalidateConfiguredWebsitesCache();
  invalidateGa4LiveCaches();
  bumpDomainRevisions(['websites', 'tracking', 'ads', 'reports'], 'google_oauth_disconnected');
}

export async function getValidAccessToken(): Promise<string | null> {
  const conn = await getGoogleConnection();
  if (!conn || !conn.connected) return null;
  if (conn.isSandboxDemo || conn.accessToken === 'DEMO_SANDBOX_TOKEN') {
    return 'DEMO_SANDBOX_TOKEN';
  }

  const now = Date.now();
  const exp = conn.expiresAt ? new Date(conn.expiresAt).getTime() : 0;
  // If still valid for at least 2 minutes:
  if (conn.accessToken && exp - now > 120 * 1000) {
    return conn.accessToken;
  }

  // Needs refresh: coalesce concurrent refresh attempts across routes & warmers
  if (!conn.refreshToken) {
    return exp > 0 && exp <= now ? null : conn.accessToken;
  }

  if (globalOAuthHelpers.__toantrungTokenRefreshInFlight) {
    return globalOAuthHelpers.__toantrungTokenRefreshInFlight;
  }

  const refreshPromise = (async () => {
    try {
      const cfg = await getGoogleClientConfig();
      if (!cfg) return exp > 0 && exp <= now ? null : conn.accessToken;

      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              client_id: cfg.clientId,
              client_secret: cfg.clientSecret,
              refresh_token: conn.refreshToken || '',
              grant_type: 'refresh_token',
            }).toString(),
          });
          if (tokenResp.ok) {
            const data = (await tokenResp.json()) as {
              access_token?: string;
              expires_in?: number;
              refresh_token?: string;
            };
            if (data.access_token) {
              conn.accessToken = data.access_token;
              if (data.refresh_token) {
                conn.refreshToken = data.refresh_token;
              }
              conn.expiresAt = new Date(Date.now() + (data.expires_in || 3600) * 1000).toISOString();
              conn.connectionStatus = 'CONNECTED';
              conn.lastErrorCode = null;
              conn.lastErrorMessage = null;
              await saveGoogleConnection(conn);
              return data.access_token;
            }
          } else {
            const errBody = await tokenResp.text().catch(() => '');
            if (/invalid_grant|invalid_client|revoked/i.test(errBody)) {
              conn.connectionStatus = 'EXPIRED';
              conn.lastErrorCode = 'OAUTH_TOKEN_EXPIRED';
              conn.lastErrorMessage =
                'Phiên kết nối Google OAuth đã hết hạn hoặc bị thu hồi (Google OAuth chế độ Testing giới hạn 7 ngày). Vui lòng bấm Kết nối lại Google.';
              conn.lastAttemptAt = new Date().toISOString();
              await saveGoogleConnection(conn);
              bumpDomainRevisions(['leads', 'tracking', 'ads', 'reports'], 'google_oauth_expired');
              return null;
            }
            if (tokenResp.status >= 500 && attempt === 0) {
              await new Promise((resolve) => setTimeout(resolve, 800));
              continue;
            }
            break;
          }
        } catch {
          if (attempt === 0) {
            await new Promise((resolve) => setTimeout(resolve, 800));
            continue;
          }
        }
      }
    } finally {
      globalOAuthHelpers.__toantrungTokenRefreshInFlight = null;
    }
    return exp > 0 && exp <= now ? null : conn.accessToken;
  })();

  globalOAuthHelpers.__toantrungTokenRefreshInFlight = refreshPromise;
  return refreshPromise;
}

/**
 * Proactive OAuth Keep-Alive (independent of browser):
 * Checks every 30 minutes and preemptively refreshes the Google access token
 * when it is missing an expiry or within 20 minutes of expiring.
 */
export function ensureGoogleOAuthKeepAliveStarted(): void {
  if (process.env.NODE_TEST_CONTEXT) return;
  if (globalOAuthHelpers.__toantrungOAuthKeepAliveStarted) return;
  globalOAuthHelpers.__toantrungOAuthKeepAliveStarted = true;

  const runKeepAliveTick = async () => {
    try {
      const conn = await getGoogleConnection();
      if (!conn?.connected || conn.isSandboxDemo || !conn.refreshToken || conn.connectionStatus === 'EXPIRED') {
        return;
      }
      const exp = conn.expiresAt ? new Date(conn.expiresAt).getTime() : 0;
      if (!exp || exp - Date.now() <= 20 * 60_000) {
        await getValidAccessToken();
      }
    } catch {
      // Keep-alive tick must never crash background server
    }
  };

  const bootTimer = setTimeout(() => {
    void runKeepAliveTick();
  }, 15_000);
  if (typeof bootTimer.unref === 'function') {
    bootTimer.unref();
  }

  const interval = setInterval(() => {
    void runKeepAliveTick();
  }, 30 * 60 * 1000);
  if (typeof interval.unref === 'function') {
    interval.unref();
  }
}


const globalForTrackingSync = globalThis as typeof globalThis & {
  __googleTrackingAutoSyncInFlight?: Promise<unknown> | null;
  __googleTrackingLastAutoSyncAttemptMs?: number;
  __toantrungUnifiedSyncInFlight?: Promise<Awaited<ReturnType<typeof runSyncAllGoogleDataAcrossModulesInternal>>> | null;
};

/**
 * Tự động kích hoạt đồng bộ nền nhẹ (2 ngày gần nhất) khi dữ liệu đã cũ (>15 phút hoặc sang ngày mới)
 * để trang /tracking luôn có số liệu ngày mới mà không cần chờ ca 02:00 / 11:00 / 17:00.
 */
export function triggerBackgroundTrackingSyncIfStale(): void {
  if (globalForTrackingSync.__googleTrackingAutoSyncInFlight) return;
  const now = Date.now();
  const lastAttempt = globalForTrackingSync.__googleTrackingLastAutoSyncAttemptMs || 0;
  if (now - lastAttempt < 5 * 60_000) return;

  globalForTrackingSync.__googleTrackingLastAutoSyncAttemptMs = now;
  const run = (async () => {
    try {
      const conn = await getGoogleConnection();
      if (!conn?.connected || conn.isSandboxDemo) return;
      const lastIso = conn.lastSuccessfulSyncAt || conn.lastSyncAt;
      if (lastIso) {
        const lastMs = Date.parse(lastIso);
        const todayVn = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(now));
        const lastVn = Number.isFinite(lastMs)
          ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(lastMs))
          : '';
        if (lastVn === todayVn && Number.isFinite(lastMs) && now - lastMs < 15 * 60_000) {
          return;
        }
      }
      await syncAllGoogleDataAcrossModules('LIGHT_1100');
    } catch {
      // Never block or throw from background refresh
    } finally {
      globalForTrackingSync.__googleTrackingAutoSyncInFlight = null;
    }
  })();
  globalForTrackingSync.__googleTrackingAutoSyncInFlight = run;
}

/**
 * FULL SYNC ACROSS ALL MODULES (02, 03, 04)
 * Called during manual sync button, OAuth callback, or scheduled worker slots (02:00, 11:00, 17:00)
 */
export async function syncAllGoogleDataAcrossModules(slot: 'FULL_0200' | 'LIGHT_1100' | 'LIGHT_1700' | 'MANUAL_RETRY' = 'MANUAL_RETRY') {
  if (globalForTrackingSync.__toantrungUnifiedSyncInFlight) {
    return globalForTrackingSync.__toantrungUnifiedSyncInFlight;
  }
  const run = runSyncAllGoogleDataAcrossModulesInternal(slot).finally(() => {
    globalForTrackingSync.__toantrungUnifiedSyncInFlight = null;
  });
  globalForTrackingSync.__toantrungUnifiedSyncInFlight = run;
  return run;
}

async function runSyncAllGoogleDataAcrossModulesInternal(slot: 'FULL_0200' | 'LIGHT_1100' | 'LIGHT_1700' | 'MANUAL_RETRY' = 'MANUAL_RETRY') {
  const syncStartedAt = new Date();
  const token = await getValidAccessToken();
  const conn = await getGoogleConnection();
  const windowDays = slot === 'FULL_0200' ? 30 : 7;
  const dateRange = getCanonicalDateRange(windowDays);
  const startStr = dateRange.startDateStr;
  const todayStr = dateRange.endDateStr;

  let syncedRecords = 0;
  let realGa4Count = 0;
  let realScCount = 0;
  let realAdsCount = 0;

  let ga4Outcome: { success: boolean; synced: number; isPartial?: boolean; isEmpty?: boolean; error?: string } = {
    success: false,
    synced: 0,
    error: 'Chưa cấu hình hoặc thiếu token',
  };
  let scOutcome: { success: boolean; synced: number; isPartial?: boolean; isEmpty?: boolean; error?: string } = {
    success: false,
    synced: 0,
    error: 'Chưa cấu hình hoặc thiếu token',
  };
  let adsOutcome: { success: boolean; synced: number; error?: string } | null = null;

  // Attempt verified Google APIs sync if live token is available
  if (token && !conn?.isSandboxDemo && token !== 'DEMO_SANDBOX_TOKEN') {
    try {
      ga4Outcome = await syncRealGoogleAnalytics(token, conn, windowDays);
      realGa4Count = ga4Outcome.synced;
      syncedRecords += realGa4Count;
    } catch (err) {
      ga4Outcome = {
        success: false,
        synced: 0,
        error: err instanceof Error ? err.message : 'Lỗi đồng bộ GA4',
      };
      console.warn('Real GA4 sync error:', err);
    }

    try {
      scOutcome = await syncRealSearchConsole(token, conn, windowDays);
      realScCount = scOutcome.synced;
      syncedRecords += realScCount;
    } catch (err) {
      scOutcome = {
        success: false,
        synced: 0,
        error: err instanceof Error ? err.message : 'Lỗi đồng bộ Search Console',
      };
      console.warn('Real Search Console sync error:', err);
    }

    const adsCfg = await getGoogleAdsApiConfig();
    const hasAdsScope = Boolean(conn?.scopes?.some((s) => s.includes('adwords')));
    if (hasAdsScope || adsCfg?.developerToken) {
      try {
        adsOutcome = await syncRealGoogleAds(token, conn, adsCfg, Math.max(windowDays, 30), saveGoogleConnection);
        realAdsCount = adsOutcome.synced;
        syncedRecords += realAdsCount;
      } catch (err) {
        adsOutcome = {
          success: false,
          synced: 0,
          error: err instanceof Error ? err.message : 'Lỗi đồng bộ Google Ads API',
        };
      }

      const lastAdsLog = await prisma.platformSyncLog.findFirst({
        where: { platform: 'google_ads' },
        orderBy: { startedAt: 'desc' },
      });
      const adsConsecutive = adsOutcome.success ? 0 : ((lastAdsLog?.consecutiveFailures ?? 0) + 1);
      await prisma.platformSyncLog.create({
        data: {
          platform: 'google_ads',
          accountPropertyId:
            adsCfg?.customerId || conn?.selectedGadsCustomerId || conn?.detectedGadsCustomerId || 'GADS_ACCOUNT',
          runType: slot === 'FULL_0200' ? 'full' : 'light',
          windowStartDate: startStr,
          windowEndDate: todayStr,
          recordsSynced: realAdsCount,
          status: adsOutcome.success ? 'success' : 'failed',
          errorMessage: adsOutcome.success ? null : (adsOutcome.error?.slice(0, 500) || 'Lỗi Google Ads API'),
          consecutiveFailures: adsConsecutive,
          startedAt: syncStartedAt,
          completedAt: new Date(),
        },
      });
    }

    // Accumulate consecutive failures correctly from previous logs
    const lastGa4Log = await prisma.platformSyncLog.findFirst({
      where: { platform: 'ga4' },
      orderBy: { startedAt: 'desc' },
    });
    const ga4Consecutive = ga4Outcome.success ? 0 : ((lastGa4Log?.consecutiveFailures ?? 0) + 1);

    const lastScLog = await prisma.platformSyncLog.findFirst({
      where: { platform: 'search_console' },
      orderBy: { startedAt: 'desc' },
    });
    const scConsecutive = scOutcome.success ? 0 : ((lastScLog?.consecutiveFailures ?? 0) + 1);

    const ga4LogStatus = !ga4Outcome.success
      ? 'failed'
      : ga4Outcome.isPartial
        ? 'partial'
        : 'success';

    const scLogStatus = !scOutcome.success
      ? 'failed'
      : scOutcome.isPartial
        ? 'partial'
        : 'success';

    // Log sync execution separately per provider to maintain truthful status
    await prisma.platformSyncLog.create({
      data: {
        platform: 'ga4',
        accountPropertyId: conn?.detectedGa4PropertyId || conn?.selectedGa4PropertyId || 'GA4_MULTI_PROPERTY',
        runType: slot === 'FULL_0200' ? 'full' : 'light',
        windowStartDate: startStr,
        windowEndDate: todayStr,
        recordsSynced: realGa4Count,
        status: ga4LogStatus,
        errorMessage: ga4Outcome.success
          ? (ga4Outcome.isPartial ? ga4Outcome.error?.slice(0, 500) || null : null)
          : (ga4Outcome.error?.slice(0, 500) || 'Lỗi không xác định'),
        consecutiveFailures: ga4Consecutive,
        startedAt: syncStartedAt,
        completedAt: new Date(),
      },
    });

    await prisma.platformSyncLog.create({
      data: {
        platform: 'search_console',
        accountPropertyId: conn?.selectedGscSiteUrl || 'SC_MULTI_SITE',
        runType: slot === 'FULL_0200' ? 'full' : 'light',
        windowStartDate: startStr,
        windowEndDate: todayStr,
        recordsSynced: realScCount,
        status: scLogStatus,
        errorMessage: scOutcome.success
          ? (scOutcome.isPartial ? scOutcome.error?.slice(0, 500) || null : null)
          : (scOutcome.error?.slice(0, 500) || 'Lỗi không xác định'),
        consecutiveFailures: scConsecutive,
        startedAt: syncStartedAt,
        completedAt: new Date(),
      },
    });
  }

  // 6. GCLID Attribution & Matching
  const gclidResult = await retryUnresolvedGclids();

  // 7. Refresh Module 03 Keyword & Ads Derived Cache
  await refreshKeywordDerivedCacheFromCanonicalMetrics({ force: true });

  // 8. Update connection timestamps: record attempt time always, lastSyncAt ONLY per successful provider
  if (conn) {
    conn.lastAttemptAt = new Date().toISOString();
    if (ga4Outcome.success) {
      conn.ga4LastSyncAt = new Date().toISOString();
      conn.ga4LastStatus = ga4Outcome.isPartial ? 'partial' : 'success';
      conn.ga4LastError = null;
    } else {
      conn.ga4LastStatus = 'failed';
      conn.ga4LastError = ga4Outcome.error || 'Thất bại';
    }

    if (scOutcome.success) {
      conn.scLastSyncAt = new Date().toISOString();
      conn.scLastStatus = scOutcome.isPartial ? 'partial' : 'success';
      conn.scLastError = null;
    } else {
      conn.scLastStatus = 'failed';
      conn.scLastError = scOutcome.error || 'Thất bại';
    }

    if (ga4Outcome.success || scOutcome.success) {
      conn.lastSyncAt = new Date().toISOString();
    }
    await saveGoogleConnection(conn);
  }

  const overallSuccess = ga4Outcome.success || scOutcome.success;

  invalidateConfiguredWebsitesCache();
  invalidateGa4LiveCaches();
  bumpDomainRevisions(['tracking', 'ads', 'reports', 'leads', 'websites'], `google_sync_${slot}`);

  return {
    success: overallSuccess,
    slot,
    syncedRecords,
    realGa4Count,
    realScCount,
    ga4Status: ga4Outcome.success ? (ga4Outcome.isPartial ? 'partial' : 'success') : 'failed',
    scStatus: scOutcome.success ? (scOutcome.isPartial ? 'partial' : 'success') : 'failed',
    ga4Error: ga4Outcome.success ? null : ga4Outcome.error,
    scError: scOutcome.success ? null : scOutcome.error,
    gclidResolved: gclidResult.resolved,
    lastSyncAt: conn?.lastSyncAt || null,
    ga4LastSyncAt: conn?.ga4LastSyncAt || null,
    scLastSyncAt: conn?.scLastSyncAt || null,
    connectionEmail: conn?.connectedEmail || null,
    isSandboxDemo: Boolean(conn?.isSandboxDemo),
  };
}

/**
 * DEPRECATED: Non-destructive stub to protect business records.
 * Destructive deletion of leads, campaigns, designs, and keywords has been permanently disabled.
 */
export async function purgeDemoMetrics() {
  console.info('[DataSafety] purgeDemoMetrics is permanently disabled to preserve company business records.');
  return { success: true, message: 'Purge disabled for safety.' };
}


function triggerBackgroundFinalUrlsRefresh(): void {
  if (process.env.NODE_TEST_CONTEXT) return;
  if (globalGadsFinalUrls.__toantrungGadsFinalUrlsInFlight) return;

  const p = (async () => {
    try {
      const [token, conn, adsCfg] = await Promise.all([
        getValidAccessToken(),
        getGoogleConnection(),
        getGoogleAdsApiConfig(),
      ]);
      if (!token || token === 'DEMO_SANDBOX_TOKEN') return getFinalUrlsMemCache().byCampaignId;
      const targetCustomerId =
        adsCfg?.customerId ||
        normalizeDigitsId(conn?.selectedGadsCustomerId) ||
        normalizeDigitsId(conn?.detectedGadsCustomerId);
      if (!targetCustomerId) {
        return getFinalUrlsMemCache().byCampaignId;
      }

      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      };
      if (adsCfg?.developerToken) {
        headers['developer-token'] = adsCfg.developerToken;
      }
      if (adsCfg?.loginCustomerId) {
        headers['login-customer-id'] = adsCfg.loginCustomerId;
      }

      const map = new Map<string, string[]>();
      const urlsRes = await fetchGoogleAdsWithFallback(
        `customers/${targetCustomerId}/googleAds:search`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            query: `SELECT campaign.id, ad_group_ad.ad.final_urls FROM ad_group_ad WHERE campaign.status != 'REMOVED' AND ad_group_ad.status != 'REMOVED'`,
          }),
        },
      );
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
          const existing = map.get(cid) || [];
          for (const u of urls) {
            if (!existing.includes(u)) existing.push(u);
          }
          map.set(cid, existing);
        }
      }

      try {
        const lpRes = await fetchGoogleAdsWithFallback(
          `customers/${targetCustomerId}/googleAds:search`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              query: `SELECT campaign.id, landing_page_view.unexpanded_final_url FROM landing_page_view WHERE segments.date DURING LAST_30_DAYS`,
            }),
          },
        );
        if (lpRes.ok) {
          const lpJson = (await lpRes.json()) as {
            results?: Array<{
              campaign?: { id?: string };
              landingPageView?: { unexpandedFinalUrl?: string };
            }>;
          };
          for (const row of lpJson.results || []) {
            const cid = String(row.campaign?.id || '').trim();
            const url = String(row.landingPageView?.unexpandedFinalUrl || '').trim();
            if (!cid || !url) continue;
            const existing = map.get(cid) || [];
            if (!existing.includes(url)) existing.push(url);
            map.set(cid, existing);
          }
        }
      } catch {
        // non-fatal
      }

      if (map.size > 0) {
        const merged = await mergeAndPersistCampaignFinalUrls(map);
        bumpDomainRevisions(['tracking', 'ads'], 'google_ads_final_urls_synced');
        return merged;
      }
      getFinalUrlsMemCache().updatedAtMs = Date.now();
      return getFinalUrlsMemCache().byCampaignId;
    } catch {
      return getFinalUrlsMemCache().byCampaignId;
    } finally {
      globalGadsFinalUrls.__toantrungGadsFinalUrlsInFlight = null;
    }
  })();

  globalGadsFinalUrls.__toantrungGadsFinalUrlsInFlight = p;
}

export async function getCampaignFinalUrlsMapNonBlocking(): Promise<Record<string, string[]>> {
  const mem = getFinalUrlsMemCache();
  if (!mem.hydrated) {
    mem.hydrated = true;
    try {
      const row = await prisma.systemSetting.findUnique({
        where: { key: SETTING_KEY_GADS_FINAL_URLS },
      });
      if (row?.value) {
        const parsed = JSON.parse(row.value) as StoredCampaignFinalUrlsPayload;
        if (parsed?.byCampaignId && typeof parsed.byCampaignId === 'object') {
          mem.byCampaignId = parsed.byCampaignId;
          mem.updatedAtMs = parsed.updatedAt ? new Date(parsed.updatedAt).getTime() || 0 : 0;
        }
      }
    } catch {
      // ignore
    }
  }

  const sixHoursMs = 6 * 60 * 60 * 1000;
  if (
    Object.keys(mem.byCampaignId).length === 0 ||
    Date.now() - mem.updatedAtMs > sixHoursMs
  ) {
    triggerBackgroundFinalUrlsRefresh();
  }

  return mem.byCampaignId;
}
