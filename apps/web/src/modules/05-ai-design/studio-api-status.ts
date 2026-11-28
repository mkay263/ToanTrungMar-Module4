export type StudioApiConnectionHealth = 'connected' | 'error' | 'unconfigured';

export interface StudioApiStatusProviderLike {
  providerId: string;
  providerName?: string;
  shortName?: string;
  isConfigured: boolean;
  isDefault?: boolean;
  activeModel?: string;
  apiEndpoint?: string;
  hasApiKey?: boolean;
  maskedApiKey?: string | null;
  statusLabel?: string;
}

export interface StudioApiStatusProviderSnapshot {
  defaultProviderId?: string;
  defaultModelId?: string;
  activeModel?: string;
  autoFallbackToLocal?: boolean;
  availableProviders?: StudioApiStatusProviderLike[];
}

export interface StudioApiLiveTestSnapshot {
  connected: boolean;
  message?: string;
  replyText?: string;
  latencyMs?: number;
  providerId?: string;
  modelTested?: string;
}

export interface ResolvedStudioApiConnectionState {
  health: StudioApiConnectionHealth;
  headline: string;
  detail: string;
  activeProvider: StudioApiStatusProviderLike | null;
  activeProviderId: string | null;
  activeProviderName: string;
  activeModel: string;
  cloudProviders: StudioApiStatusProviderLike[];
  configuredCount: number;
}

const ERROR_STATUS_LABEL_REGEX =
  /không giải mã được|session_secret|lỗi|error|401|403|unauthorized|invalid|expired|hết hạn/i;

export function hasProviderStatusError(statusLabel?: string | null): boolean {
  if (!statusLabel) return false;
  return ERROR_STATUS_LABEL_REGEX.test(statusLabel);
}

/**
 * Resolves the real Cloud AI connection health for M05 Studio.
 * Explicitly excludes `local_sandbox` and ignores `autoFallbackToLocal`
 * so a missing or undecryptable Cloud API key is never shown as connected.
 */
export function resolveStudioApiConnectionState(params: {
  providerStatus: StudioApiStatusProviderSnapshot | null | undefined;
  selectedProviderId?: string;
  selectedModelId?: string;
  testAiResult?: StudioApiLiveTestSnapshot | null;
}): ResolvedStudioApiConnectionState {
  const { providerStatus, selectedProviderId, selectedModelId, testAiResult } = params;
  const cloudProviders = (providerStatus?.availableProviders || []).filter(
    (p) => p.providerId !== 'local_sandbox',
  );

  const selectedCloud =
    selectedProviderId && selectedProviderId !== 'local_sandbox'
      ? cloudProviders.find((p) => p.providerId === selectedProviderId)
      : undefined;
  const defaultCloud =
    providerStatus?.defaultProviderId && providerStatus.defaultProviderId !== 'local_sandbox'
      ? cloudProviders.find((p) => p.providerId === providerStatus.defaultProviderId)
      : undefined;
  const configuredCloudProviders = cloudProviders.filter((p) => p.isConfigured);
  const errorCloudProvider = cloudProviders.find((p) => hasProviderStatusError(p.statusLabel));

  const preferredCloud =
    (selectedCloud && (selectedCloud.isConfigured || hasProviderStatusError(selectedCloud.statusLabel))
      ? selectedCloud
      : undefined) ||
    (defaultCloud && (defaultCloud.isConfigured || hasProviderStatusError(defaultCloud.statusLabel))
      ? defaultCloud
      : undefined) ||
    configuredCloudProviders[0] ||
    errorCloudProvider ||
    selectedCloud ||
    defaultCloud ||
    cloudProviders[0] ||
    null;

  const activeProviderName =
    preferredCloud?.providerName || preferredCloud?.shortName || preferredCloud?.providerId || 'Cloud AI';
  const activeModel =
    selectedModelId ||
    preferredCloud?.activeModel ||
    providerStatus?.defaultModelId ||
    providerStatus?.activeModel ||
    'Chưa chọn Model';

  if (testAiResult && testAiResult.connected === false) {
    return {
      health: 'error',
      headline: 'Lỗi kết nối API',
      detail:
        testAiResult.message ||
        testAiResult.replyText ||
        'Kiểm tra kết nối trực tiếp tới Cloud AI thất bại.',
      activeProvider: preferredCloud,
      activeProviderId: preferredCloud?.providerId || null,
      activeProviderName,
      activeModel: testAiResult.modelTested || activeModel,
      cloudProviders,
      configuredCount: configuredCloudProviders.length,
    };
  }

  if (preferredCloud && hasProviderStatusError(preferredCloud.statusLabel)) {
    return {
      health: 'error',
      headline: 'Lỗi kết nối API',
      detail: preferredCloud.statusLabel || 'Khóa API đang gặp sự cố (cần nhập lại).',
      activeProvider: preferredCloud,
      activeProviderId: preferredCloud.providerId,
      activeProviderName,
      activeModel,
      cloudProviders,
      configuredCount: configuredCloudProviders.length,
    };
  }

  if (configuredCloudProviders.length === 0 && errorCloudProvider) {
    return {
      health: 'error',
      headline: 'Lỗi kết nối API',
      detail: errorCloudProvider.statusLabel || 'Khóa API đã lưu không sử dụng được.',
      activeProvider: errorCloudProvider,
      activeProviderId: errorCloudProvider.providerId,
      activeProviderName:
        errorCloudProvider.providerName || errorCloudProvider.shortName || errorCloudProvider.providerId,
      activeModel: errorCloudProvider.activeModel || activeModel,
      cloudProviders,
      configuredCount: 0,
    };
  }

  if (configuredCloudProviders.length > 0) {
    const healthyProvider =
      preferredCloud && preferredCloud.isConfigured ? preferredCloud : configuredCloudProviders[0];
    const pingDetail =
      testAiResult?.connected && typeof testAiResult.latencyMs === 'number'
        ? `Ping trực tiếp thành công (${testAiResult.latencyMs}ms · ${testAiResult.modelTested || activeModel}).`
        : healthyProvider.statusLabel || 'Khóa Cloud AI đã sẵn sàng hoạt động.';
    return {
      health: 'connected',
      headline: 'Đã kết nối API',
      detail: pingDetail,
      activeProvider: healthyProvider,
      activeProviderId: healthyProvider.providerId,
      activeProviderName:
        healthyProvider.providerName || healthyProvider.shortName || healthyProvider.providerId,
      activeModel: healthyProvider.activeModel || activeModel,
      cloudProviders,
      configuredCount: configuredCloudProviders.length,
    };
  }

  return {
    health: 'unconfigured',
    headline: 'Chưa gắn API Key',
    detail: 'Chưa có khóa API Cloud AI nào được kích hoạt. Bấm để gắn Key và kết nối.',
    activeProvider: preferredCloud,
    activeProviderId: preferredCloud?.providerId || null,
    activeProviderName,
    activeModel,
    cloudProviders,
    configuredCount: 0,
  };
}
