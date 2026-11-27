'use client';

import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AiProviderId } from '@toantrung/contracts';
import { apiRequest } from '@/core/http/client';
import {
  buildAutoDiscoveredModels,
  isImageOnlyModelId,
  parseSmartPastedAiInput,
  type CustomAiModelRegistryEntry,
  type ProviderStatusInfo,
} from '../ai-workspace-helpers';

export interface TestAiConnectionResult {
  ok: boolean;
  connected: boolean;
  providerId: AiProviderId;
  modelTested: string;
  latencyMs: number;
  replyText: string;
  maskedKey: string | null;
  discoveredModels?: Array<{ id: string; name: string; badge: string; description: string }>;
  providerStatus?: ProviderStatusInfo;
}

/**
 * Manages M05 AI provider & model configuration, keeping Chat Consultant model state
 * strictly separate from Image Generation model state.
 */
export function useAiProviderConfig(params: {
  csrfToken?: string;
  setError: (msg: string | null) => void;
  setSuccessToast: (msg: string | null) => void;
}) {
  const { csrfToken, setError, setSuccessToast } = params;

  const [providerStatus, setProviderStatus] = useState<ProviderStatusInfo | null>(null);

  // Dual-AI Chat Consultant Model State (kept separate from Image Generation provider/model)
  const [consultantModelName, setConsultantModelName] = useState<string>(
    'Chưa kết nối khóa AI (Dựng nội bộ)'
  );
  const [consultantProviderId, setConsultantProviderId] = useState<AiProviderId>('google_imagen');
  const [consultantModelId, setConsultantModelId] = useState<string>('gemini-2.5-flash');

  // Image Generation & Multi-AI Hub States
  const [selectedProviderId, setSelectedProviderId] = useState<AiProviderId>('google_imagen');
  const [selectedModelId, setSelectedModelId] = useState<string>(
    'gemini-2.0-flash-exp-image-generation'
  );
  const [taoAnhExecStrategy, setTaoAnhExecStrategy] = useState<'smart_hybrid' | 'cloud_direct'>(
    'smart_hybrid'
  );
  const [showAiConfigModal, setShowAiConfigModal] = useState(false);
  const [aiModalTab, setAiModalTab] = useState<'select_ai' | 'setting_ai'>('select_ai');
  const [configModalProviderId, setConfigModalProviderId] =
    useState<AiProviderId>('google_imagen');
  const [configApiKeyInput, setConfigApiKeyInput] = useState('');
  const [configEndpointInput, setConfigEndpointInput] = useState('');
  const [configCustomModelInput, setConfigCustomModelInput] = useState('');
  const [autoFallbackToLocal, setAutoFallbackToLocal] = useState(true);
  const [savingAiConfig, setSavingAiConfig] = useState(false);

  // Quick Connection & Live Test States
  const [gmailGeminiKeyInput, setGmailGeminiKeyInput] = useState('');
  const [quickCustomEndpoint, setQuickCustomEndpoint] = useState('');
  const [gmailGeminiModelId, setGmailGeminiModelId] = useState('gemini-3.5-flash-lite');
  const [showGmailKeyPlain, setShowGmailKeyPlain] = useState(false);
  const [testingAiConnection, setTestingAiConnection] = useState(false);
  const [testAiResult, setTestAiResult] = useState<TestAiConnectionResult | null>(null);

  // Custom Employee-Added AI Models Registry
  const [customAiModels, setCustomAiModels] = useState<CustomAiModelRegistryEntry[]>([]);
  const [newCustomAiName, setNewCustomAiName] = useState('');
  const [newCustomAiRole, setNewCustomAiRole] = useState<'consultant' | 'image_gen' | 'both'>(
    'both'
  );
  const [newCustomAiProvider, setNewCustomAiProvider] = useState<AiProviderId>('google_imagen');
  const [newCustomAiModelId, setNewCustomAiModelId] = useState('');
  const [newCustomAiKey, setNewCustomAiKey] = useState('');
  const [newCustomAiEndpoint, setNewCustomAiEndpoint] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedCustom = window.localStorage.getItem('toantrung_custom_ai_models_v1');
      if (savedCustom) {
        const parsed = JSON.parse(savedCustom);
        if (Array.isArray(parsed)) {
          // Security hygiene: never persist raw API keys in client localStorage
          const scrubbed = parsed.map((item: Record<string, unknown>) => {
            const { apiKey: _droppedKey, ...safeItem } = item;
            void _droppedKey;
            return safeItem;
          }) as unknown as CustomAiModelRegistryEntry[];
          setCustomAiModels(scrubbed);
          window.localStorage.setItem('toantrung_custom_ai_models_v1', JSON.stringify(scrubbed));
        }
      }
      const savedStrat = window.localStorage.getItem('toantrung_taoanh_strategy_v1');
      if (savedStrat === 'smart_hybrid' || savedStrat === 'cloud_direct') {
        setTaoAnhExecStrategy(savedStrat);
      }
    } catch {
      // ignore client storage errors
    }
  }, []);

  const autoDiscoveredModels = useMemo(
    () =>
      buildAutoDiscoveredModels({
        availableProviders: providerStatus?.availableProviders,
        testResultModels: testAiResult?.discoveredModels,
        testResultProviderId: testAiResult?.providerId,
        customAiModels,
      }),
    [
      providerStatus?.availableProviders,
      testAiResult?.discoveredModels,
      testAiResult?.providerId,
      customAiModels,
    ]
  );

  const hydrateFromProviderStatus = useCallback(
    (status: ProviderStatusInfo | null | undefined, silent?: boolean) => {
      setProviderStatus(status || null);
      if (!status || silent) return;
      const defPid = status.defaultProviderId || status.provider || 'google_imagen';
      setSelectedProviderId(defPid);
      setConfigModalProviderId(defPid);
      const defModel = status.defaultModelId || status.activeModel || 'imagen-3.0-generate-002';
      setSelectedModelId(defModel);

      const googleProv = status.availableProviders?.find(
        (p) => p.providerId === 'google_imagen' && p.hasApiKey
      );
      const customProv = status.availableProviders?.find(
        (p) => (p.providerId === 'custom_endpoint' || p.providerId === 'openai_dalle') && p.hasApiKey
      );

      if (!status.isConfigured && !googleProv && !customProv) {
        setConsultantModelName('Chưa kết nối khóa AI (Dựng nội bộ)');
      } else if (googleProv) {
        const googleChatModel =
          googleProv.models?.find((m) => !isImageOnlyModelId(m.id))?.id ||
          (googleProv.activeModel && !isImageOnlyModelId(googleProv.activeModel)
            ? googleProv.activeModel
            : 'gemini-2.5-flash');
        setConsultantProviderId('google_imagen');
        setConsultantModelId(googleChatModel);
        setConsultantModelName(`Google ${googleChatModel}`);
      } else if (customProv) {
        const customChatModel =
          customProv.models?.find((m) => !isImageOnlyModelId(m.id))?.id || 'gpt-4o-mini';
        setConsultantProviderId(customProv.providerId);
        setConsultantModelId(customChatModel);
        setConsultantModelName(customProv.providerName || customChatModel);
      } else if (!isImageOnlyModelId(defModel)) {
        setConsultantProviderId(defPid);
        setConsultantModelId(defModel);
        setConsultantModelName(status.providerName || defModel);
      } else {
        setConsultantProviderId(defPid);
        setConsultantModelName(status.providerName || defModel);
      }

      setAutoFallbackToLocal(status.autoFallbackToLocal ?? true);
      const activeCat = status.availableProviders?.find((p) => p.providerId === defPid);
      if (activeCat) {
        setConfigEndpointInput(activeCat.apiEndpoint || '');
        setConfigCustomModelInput(activeCat.activeModel || '');
      }
    },
    []
  );

  const handleSaveAiProviderConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAiConfig(true);
    setError(null);
    try {
      const targetCat = providerStatus?.availableProviders?.find(
        (p) => p.providerId === configModalProviderId
      );
      const effectiveModel =
        configCustomModelInput.trim() ||
        targetCat?.activeModel ||
        targetCat?.models[0]?.id ||
        'imagen-3.0-generate-002';

      const res = await apiRequest<{ ok: boolean; providerStatus: ProviderStatusInfo }>(
        '/api/v1/design',
        {
          method: 'POST',
          csrfToken,
          body: {
            action: 'configure_ai_providers',
            defaultProviderId: configModalProviderId,
            defaultModelId: effectiveModel,
            autoFallbackToLocal,
            providerConfig: {
              providerId: configModalProviderId,
              apiKey: configApiKeyInput.trim() ? configApiKeyInput.trim() : undefined,
              apiEndpoint: configEndpointInput.trim() ? configEndpointInput.trim() : undefined,
              activeModel: effectiveModel,
            },
          },
        }
      );

      if (res.providerStatus) {
        setProviderStatus(res.providerStatus);
        setSelectedProviderId(configModalProviderId);
        setSelectedModelId(effectiveModel);
      }
      setConfigApiKeyInput('');
      setShowAiConfigModal(false);
      setSuccessToast(
        `Đã chuyển đổi & lưu cấu hình AI Engine sang "${targetCat?.providerName || configModalProviderId}" (${effectiveModel}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu cấu hình Đa AI.');
    } finally {
      setSavingAiConfig(false);
    }
  };

  const handleQuickConnectGmailGemini = async () => {
    const parsedSmart = parseSmartPastedAiInput(gmailGeminiKeyInput);
    const trimmedKey = parsedSmart.key.trim();
    let cleanEndpoint = (quickCustomEndpoint.trim() || parsedSmart.url || '').trim();
    if (cleanEndpoint) {
      cleanEndpoint = cleanEndpoint
        .replace(/\.+$/, '')
        .replace(/\/images\/generations\/?$/i, '')
        .replace(/\/chat\/completions\/?$/i, '')
        .replace(/\/models\/?$/i, '')
        .replace(/\/$/, '');
    }

    let detectedPid: AiProviderId = selectedProviderId || 'google_imagen';
    if (trimmedKey) {
      if (trimmedKey.startsWith('AIza') || trimmedKey.startsWith('AQ.')) {
        detectedPid = 'google_imagen';
      } else if (
        trimmedKey.startsWith('sk-or-') ||
        trimmedKey.startsWith('gsk_') ||
        trimmedKey.startsWith('xai-') ||
        Boolean(cleanEndpoint)
      ) {
        detectedPid =
          cleanEndpoint && /generativelanguage\.googleapis\.com/i.test(cleanEndpoint)
            ? 'google_imagen'
            : cleanEndpoint && /^https:\/\/api\.openai\.com/i.test(cleanEndpoint)
              ? 'openai_dalle'
              : 'custom_endpoint';
      } else if (trimmedKey.startsWith('sk-')) {
        detectedPid = 'openai_dalle';
      }
    }

    const anyConnectedCat = providerStatus?.availableProviders?.find(
      (p) => p.providerId !== 'local_sandbox' && p.hasApiKey
    );
    if (!trimmedKey && !anyConnectedCat?.hasApiKey) {
      setError(
        'Vui lòng dán mã API Key (Google AIza..., OpenAI sk-..., OpenRouter sk-or-... hoặc Key Proxy/Relay) vào ô bên dưới để hệ thống tự nhận diện!'
      );
      return;
    }

    setTestingAiConnection(true);
    setTestAiResult(null);
    setError(null);
    try {
      const testRes = await apiRequest<TestAiConnectionResult>('/api/v1/design', {
        method: 'POST',
        csrfToken,
        body: {
          action: 'test_ai_connection',
          providerId: detectedPid,
          apiKey: trimmedKey || undefined,
          apiEndpoint: cleanEndpoint || undefined,
          modelId: consultantModelId || gmailGeminiModelId,
        },
      });

      setTestAiResult(testRes);

      if (testRes.connected) {
        const finalPid = testRes.providerId || detectedPid;
        const verifiedModel =
          testRes.modelTested || consultantModelId || 'gemini-3.5-flash-lite';
        if (testRes.providerStatus) {
          setProviderStatus(testRes.providerStatus);
        } else {
          const saveRes = await apiRequest<{ ok: boolean; providerStatus: ProviderStatusInfo }>(
            '/api/v1/design',
            {
              method: 'POST',
              csrfToken,
              body: {
                action: 'configure_ai_providers',
                defaultProviderId: finalPid,
                defaultModelId: verifiedModel,
                autoFallbackToLocal: true,
                providerConfig: {
                  providerId: finalPid,
                  apiKey: trimmedKey || undefined,
                  activeModel: verifiedModel,
                },
              },
            }
          );
          if (saveRes.providerStatus) {
            setProviderStatus(saveRes.providerStatus);
          }
        }
        const discoveredCount = testRes.discoveredModels?.length || 0;
        const foundModelObj = testRes.discoveredModels?.find((m) => m.id === verifiedModel);
        setSelectedProviderId(finalPid);
        setConfigModalProviderId(finalPid);
        setSelectedModelId(verifiedModel);
        setConsultantProviderId(finalPid);
        setConsultantModelId(verifiedModel);
        setConsultantModelName(foundModelObj?.name || verifiedModel);
        setGmailGeminiKeyInput('');
        setSuccessToast(
          discoveredCount > 0
            ? `Đã tự động nhận diện API & phân loại ${discoveredCount} Model! Đang dùng: ${foundModelObj?.name || verifiedModel}.`
            : `Đã kết nối thành công API (${verifiedModel} · ${testRes.latencyMs}ms)!`
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Lỗi kiểm tra kết nối & đọc danh sách Model AI.'
      );
    } finally {
      setTestingAiConnection(false);
    }
  };

  const handleTestProviderKey = async (
    targetPid: AiProviderId,
    rawKey: string,
    rawEndpoint: string,
    rawModel: string
  ) => {
    setTestingAiConnection(true);
    setTestAiResult(null);
    setError(null);
    try {
      const testRes = await apiRequest<TestAiConnectionResult>('/api/v1/design', {
        method: 'POST',
        csrfToken,
        body: {
          action: 'test_ai_connection',
          providerId: targetPid,
          apiKey: rawKey.trim() || undefined,
          apiEndpoint: rawEndpoint.trim() || undefined,
          modelId: rawModel.trim() || undefined,
        },
      });
      setTestAiResult(testRes);
      if (testRes.providerStatus) {
        setProviderStatus(testRes.providerStatus);
      }
      if (testRes.discoveredModels && testRes.discoveredModels.length > 0) {
        const firstId = testRes.modelTested || testRes.discoveredModels[0].id;
        setNewCustomAiModelId(firstId);
        if (!newCustomAiName.trim()) {
          setNewCustomAiName(testRes.discoveredModels[0].name);
        }
        setSuccessToast(
          `Đã tự động đọc ${testRes.discoveredModels.length} Model từ con AI (${targetPid})!`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đọc danh sách Model từ AI.');
    } finally {
      setTestingAiConnection(false);
    }
  };

  const handleAddCustomAiModel = async () => {
    if (!newCustomAiName.trim() || !newCustomAiModelId.trim()) {
      setError('Vui lòng nhập Tên hiển thị Con AI và Mã Model ID (VD: gemini-2.5-pro-exp).');
      return;
    }
    const rawKeyOnce = newCustomAiKey.trim();
    const newItem: CustomAiModelRegistryEntry = {
      id: `staff-ai-${Date.now()}`,
      name: newCustomAiName.trim(),
      role: newCustomAiRole,
      providerId: newCustomAiProvider,
      modelId: newCustomAiModelId.trim(),
      apiEndpoint: newCustomAiEndpoint.trim() || undefined,
      badge:
        newCustomAiRole === 'consultant'
          ? 'Tư vấn $0'
          : newCustomAiRole === 'image_gen'
            ? '@TaoAnh'
            : 'Đa năng 2-in-1',
      createdAt: new Date().toLocaleDateString('vi-VN'),
    };
    const nextList = [newItem, ...customAiModels];
    setCustomAiModels(nextList);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('toantrung_custom_ai_models_v1', JSON.stringify(nextList));
    }

    if (rawKeyOnce || newItem.apiEndpoint) {
      try {
        const res = await apiRequest<{ ok: boolean; providerStatus: ProviderStatusInfo }>(
          '/api/v1/design',
          {
            method: 'POST',
            csrfToken,
            body: {
              action: 'configure_ai_providers',
              defaultProviderId: newItem.providerId,
              defaultModelId: newItem.modelId,
              autoFallbackToLocal: true,
              providerConfig: {
                providerId: newItem.providerId,
                apiKey: rawKeyOnce || undefined,
                apiEndpoint: newItem.apiEndpoint,
                activeModel: newItem.modelId,
              },
            },
          }
        );
        if (res.providerStatus) setProviderStatus(res.providerStatus);
      } catch {
        // non-fatal
      }
    }

    if (newItem.role === 'consultant' || newItem.role === 'both') {
      setConsultantModelName(`${newItem.name} (${newItem.modelId})`);
      setConsultantProviderId(newItem.providerId);
      setConsultantModelId(newItem.modelId);
    }
    if (newItem.role === 'image_gen' || newItem.role === 'both') {
      setSelectedProviderId(newItem.providerId);
      setSelectedModelId(newItem.modelId);
    }

    setNewCustomAiName('');
    setNewCustomAiModelId('');
    setNewCustomAiKey('');
    setNewCustomAiEndpoint('');
    setSuccessToast(
      `Đã thêm Con AI mới "${newItem.name}" (${newItem.modelId}) và kích hoạt vào danh sách chọn AI của nhân viên!`
    );
  };

  const handleDeleteCustomAiModel = (id: string) => {
    const nextList = customAiModels.filter((m) => m.id !== id);
    setCustomAiModels(nextList);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('toantrung_custom_ai_models_v1', JSON.stringify(nextList));
    }
    setSuccessToast('Đã xoá Model AI tùy chỉnh khỏi danh sách.');
  };

  return {
    providerStatus,
    setProviderStatus,
    consultantModelName,
    setConsultantModelName,
    consultantProviderId,
    setConsultantProviderId,
    consultantModelId,
    setConsultantModelId,
    selectedProviderId,
    setSelectedProviderId,
    selectedModelId,
    setSelectedModelId,
    taoAnhExecStrategy,
    setTaoAnhExecStrategy,
    showAiConfigModal,
    setShowAiConfigModal,
    aiModalTab,
    setAiModalTab,
    configModalProviderId,
    setConfigModalProviderId,
    configApiKeyInput,
    setConfigApiKeyInput,
    configEndpointInput,
    setConfigEndpointInput,
    configCustomModelInput,
    setConfigCustomModelInput,
    autoFallbackToLocal,
    setAutoFallbackToLocal,
    savingAiConfig,
    gmailGeminiKeyInput,
    setGmailGeminiKeyInput,
    quickCustomEndpoint,
    setQuickCustomEndpoint,
    gmailGeminiModelId,
    setGmailGeminiModelId,
    showGmailKeyPlain,
    setShowGmailKeyPlain,
    testingAiConnection,
    testAiResult,
    setTestAiResult,
    customAiModels,
    autoDiscoveredModels,
    newCustomAiName,
    setNewCustomAiName,
    newCustomAiRole,
    setNewCustomAiRole,
    newCustomAiProvider,
    setNewCustomAiProvider,
    newCustomAiModelId,
    setNewCustomAiModelId,
    newCustomAiKey,
    setNewCustomAiKey,
    newCustomAiEndpoint,
    setNewCustomAiEndpoint,
    hydrateFromProviderStatus,
    handleSaveAiProviderConfig,
    handleQuickConnectGmailGemini,
    handleTestProviderKey,
    handleAddCustomAiModel,
    handleDeleteCustomAiModel,
  };
}
