/**
 * Server-Side AI Model Discovery & Capability Registry (MK03)
 * - Strictly separates connection discovery, model listing (paginated), capability classification,
 *   and single-model budget-guarded live probing.
 * - Never infers provider or capabilities from API key prefixes alone.
 * - Never exposes raw API keys/tokens to clients or disk cache.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AiCapabilityEvidence,
  AiConnectionKind,
  AiDiscoveredModelRegistryItemDto,
  AiModelOptionDto,
  AiModelRegistrySnapshotDto,
  AiProviderId,
  AiProviderRegistryConnectionDto,
  AiSupportedOperation,
  AiTaskValidationStatus,
  DesignTaskCode,
} from '@toantrung/contracts';
import { bumpDomainRevisions } from '../../../core/cache/server-data-cache';
import { APP_CONFIG } from '../../../core/config';

export interface StoredProviderCredentialEntry {
  apiKey?: string | null;
  apiEndpoint?: string | null;
  activeModel?: string | null;
  discoveredModels?: AiModelOptionDto[];
}

export interface StoredMultiAiConfigShape {
  defaultProviderId: AiProviderId;
  defaultModelId?: string;
  autoFallbackToLocal: boolean;
  providers: Partial<Record<AiProviderId, StoredProviderCredentialEntry>>;
}

interface PersistedRegistryCache {
  generatedAt: string;
  cacheTtlMinutes: number;
  credentialFingerprint: string;
  probeBudgetMaxUsd: number;
  probeBudgetSpentUsd: number;
  connections: AiProviderRegistryConnectionDto[];
  models: AiDiscoveredModelRegistryItemDto[];
}


export function maskSecretValue(key: string | null | undefined): string | null {
  if (!key || key.trim().length < 4) return null;
  const trimmed = key.trim();
  if (trimmed.length <= 8) return `${trimmed.slice(0, 2)}••••${trimmed.slice(-2)}`;
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function validateSafeHttpUrl(rawUrl: string): { valid: boolean; normalizedBaseUrl?: string; error?: string } {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') {
      return { valid: false, error: 'Endpoint chỉ hỗ trợ giao thức http/https.' };
    }
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    const isPrivateOrLocal =
      host === 'localhost' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.startsWith('fe80:') ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('::ffff:') ||
      host.endsWith('.local') ||
      host.endsWith('.internal');

    if (isPrivateOrLocal) {
      return {
        valid: false,
        error: `Endpoint "${host}" trỏ tới địa chỉ nội bộ/metadata nên bị chặn theo chính sách SSRF.`,
      };
    }

    if (u.protocol === 'http:') {
      return { valid: false, error: 'Endpoint bên ngoài bắt buộc dùng HTTPS.' };
    }

    const cleanPath = u.pathname
      .replace(/\/+$/, '')
      .replace(/\/(images\/generations|images\/edits|chat\/completions|models(?:\/.*)?|predict|generateContent)$/i, '');
    return {
      valid: true,
      normalizedBaseUrl: `${u.origin}${cleanPath}`,
    };
  } catch {
    return { valid: false, error: 'URL endpoint không hợp lệ.' };
  }
}

export function normalizeOpenAiBaseUrl(rawEndpoint: string | null | undefined, defaultBaseUrl: string): string {
  const candidate = (rawEndpoint || '').trim() || defaultBaseUrl;
  const checked = validateSafeHttpUrl(candidate);
  if (!checked.valid || !checked.normalizedBaseUrl) {
    throw new Error(checked.error || 'Endpoint AI không hợp lệ.');
  }
  return checked.normalizedBaseUrl;
}

export function classifyUpstreamAiHttpError(
  status: number,
  responseBody: string
): {
  statusKind: AiTaskValidationStatus;
  shortReason: string;
} {
  const lower = (responseBody || '').toLowerCase();
  if (status === 401 || status === 403 || /invalid api key|unauthorized|permission denied|forbidden/.test(lower)) {
    return {
      statusKind: 'blocked_permission',
      shortReason: `Bị từ chối quyền / Key không hợp lệ (HTTP ${status}).`,
    };
  }
  if (
    status === 429 ||
    status === 402 ||
    /resource_exhausted|quota|insufficient_quota|billing|limit:\s*0|rate limit/.test(lower)
  ) {
    return {
      statusKind: 'blocked_quota_billing',
      shortReason: `Hết hạn mức / chưa bật Billing hoặc Free Tier limit 0 (HTTP ${status}).`,
    };
  }
  if (
    status === 404 ||
    /no longer available|deprecated|not found for api version|does not exist|model_not_found/.test(lower)
  ) {
    return {
      statusKind: 'deprecated',
      shortReason: `Model không tồn tại hoặc đã ngừng hỗ trợ (HTTP ${status}).`,
    };
  }
  if (
    status === 400 &&
    /unsupported|does not support|not supported|not a chat model|does not allow image/.test(lower)
  ) {
    return {
      statusKind: 'unsupported',
      shortReason: `Model không hỗ trợ tác vụ này (HTTP ${status}).`,
    };
  }
  return {
    statusKind: 'failed_error',
    shortReason: `Lỗi từ upstream (HTTP ${status}): ${responseBody.replace(/<[^>]+>/g, ' ').trim().slice(0, 140)}`,
  };
}

export function getCacheFilePath(): string {
  const dir = path.join(APP_CONFIG.getStorageRoot(), 'config');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'ai-model-registry-cache.json');
}

export function resolveEffectiveProviderCredential(
  providerId: AiProviderId,
  stored: StoredMultiAiConfigShape
): {
  apiKey: string | null;
  apiEndpoint: string | null;
  activeModel: string | null;
} {
  const entry = stored.providers?.[providerId];
  switch (providerId) {
    case 'google_imagen':
      return {
        apiKey: entry?.apiKey || process.env.IMAGEN_API_KEY || process.env.GEMINI_API_KEY || null,
        apiEndpoint:
          entry?.apiEndpoint ||
          process.env.VERTEX_AI_ENDPOINT ||
          'https://generativelanguage.googleapis.com/v1beta',
        activeModel: entry?.activeModel || null,
      };
    case 'openai_dalle':
      return {
        apiKey: entry?.apiKey || process.env.OPENAI_API_KEY || null,
        apiEndpoint: entry?.apiEndpoint || 'https://api.openai.com/v1',
        activeModel: entry?.activeModel || null,
      };
    case 'flux_bfl':
      return {
        apiKey: entry?.apiKey || process.env.FLUX_API_KEY || process.env.BFL_API_KEY || null,
        apiEndpoint: entry?.apiEndpoint || 'https://api.bfl.ml/v1/flux-pro-1.1-ultra',
        activeModel: entry?.activeModel || 'flux-1.1-pro-ultra',
      };
    case 'stability_ai':
      return {
        apiKey: entry?.apiKey || process.env.STABILITY_API_KEY || null,
        apiEndpoint: entry?.apiEndpoint || 'https://api.stability.ai/v2beta/stable-image/generate/sd3',
        activeModel: entry?.activeModel || 'sd3.5-large',
      };
    case 'custom_endpoint':
      return {
        apiKey: entry?.apiKey || process.env.CUSTOM_AI_API_KEY || null,
        apiEndpoint: entry?.apiEndpoint || process.env.CUSTOM_AI_ENDPOINT || null,
        activeModel: entry?.activeModel || null,
      };
    case 'local_sandbox':
    default:
      return {
        apiKey: null,
        apiEndpoint: 'internal://toantrung-studio-v3',
        activeModel: 'toantrung-studio-v3',
      };
  }
}

export function buildCredentialFingerprint(stored: StoredMultiAiConfigShape): string {
  const hash = crypto.createHash('sha256');
  const ids: AiProviderId[] = [
    'google_imagen',
    'openai_dalle',
    'flux_bfl',
    'stability_ai',
    'custom_endpoint',
    'local_sandbox',
  ];
  for (const id of ids) {
    const cred = resolveEffectiveProviderCredential(id, stored);
    hash.update(id);
    hash.update('|');
    hash.update(cred.apiEndpoint || '');
    hash.update('|');
    hash.update(cred.apiKey ? crypto.createHash('sha256').update(cred.apiKey).digest('hex').slice(0, 12) : 'none');
    hash.update('\n');
  }
  return hash.digest('hex').slice(0, 24);
}

export function inferOperationsFromCatalogMetadata(
  providerId: AiProviderId,
  modelId: string,
  supportedMethods?: string[]
): {
  ops: AiSupportedOperation[];
  evidence: AiCapabilityEvidence;
  note: string;
} {
  const lower = modelId.toLowerCase();

  // Audio/embedding/video/moderation models do not belong in design generation tasks
  if (/embedding|whisper|tts|moderation|transcribe|realtime|veo|lyria|aqa|robotics|computer-use/.test(lower)) {
    return {
      ops: [],
      evidence: 'metadata',
      note: 'Model chuyên dụng audio/embedding/video, không hỗ trợ tác vụ thiết kế ảnh.',
    };
  }

  if (providerId === 'local_sandbox') {
    return {
      ops: ['image_generation', 'image_editing_ref', 'inpainting_mask'],
      evidence: 'documentation',
      note: 'Studio Engine nội bộ (Canvas/Sharp) dựng bố cục & phối cảnh khi cần chế độ cục bộ.',
    };
  }

  if (providerId === 'google_imagen') {
    if (lower.startsWith('imagen-')) {
      const supportsPredict = !supportedMethods || supportedMethods.includes('predict');
      return {
        ops: supportsPredict ? ['image_generation'] : [],
        evidence: supportedMethods ? 'metadata' : 'documentation',
        note: 'Google Imagen: chuyên sinh ảnh mới; không chạy text chat thông thường.',
      };
    }
    if (/gemini-.*-image|image-generation|banana/.test(lower)) {
      return {
        ops: ['text_analysis', 'vision_understanding', 'image_generation', 'image_editing_ref', 'multi_image_ref'],
        evidence: supportedMethods ? 'metadata' : 'documentation',
        note: 'Gemini Multimodal Image: sinh ảnh mới và chỉnh sửa kèm ảnh tham chiếu.',
      };
    }
    if (lower.includes('gemini') && (!supportedMethods || supportedMethods.includes('generateContent'))) {
      return {
        ops: ['text_analysis', 'vision_understanding'],
        evidence: supportedMethods ? 'metadata' : 'documentation',
        note: 'Model Gemini Text/Vision: chỉ phân tích ảnh & tư vấn brief, không xuất trực tiếp file ảnh.',
      };
    }
  }

  // OpenAI & OpenAI-compatible gateways (including APIVN, OpenRouter, OneAPI/NewAPI)
  if (/gpt-image|gpt-2\.5-image|gpt-4o-image/.test(lower)) {
    return {
      ops: ['image_generation', 'image_editing_ref', 'inpainting_mask', 'multi_image_ref', 'transparent_bg'],
      evidence: 'documentation',
      note: 'Hỗ trợ /images/generations và /images/edits kèm ảnh tham chiếu.',
    };
  }
  if (/gemini-.*-image|image-generation|banana/.test(lower)) {
    return {
      ops: ['text_analysis', 'vision_understanding', 'image_generation', 'image_editing_ref', 'multi_image_ref'],
      evidence: 'documentation',
      note: 'Gemini Multimodal Image qua Gateway: sinh ảnh mới và chỉnh sửa kèm ảnh tham chiếu.',
    };
  }
  if (lower.startsWith('imagen-') || /midjourney|ideogram|recraft/.test(lower)) {
    return {
      ops: ['image_generation', 'image_editing_ref'],
      evidence: 'documentation',
      note: 'Model chuyên sinh & thiết kế ảnh qua Gateway.',
    };
  }
  if (/dall-e-3/.test(lower)) {
    return {
      ops: ['image_generation'],
      evidence: 'documentation',
      note: 'Chỉ hỗ trợ sinh ảnh mới (/images/generations), không chỉnh sửa trực tiếp từ ảnh gốc.',
    };
  }
  if (/dall-e-2/.test(lower)) {
    return {
      ops: ['image_generation', 'image_editing_ref', 'inpainting_mask'],
      evidence: 'documentation',
      note: 'Hỗ trợ sinh ảnh & inpaint cơ bản.',
    };
  }
  if (/flux.*fill|inpaint|sdxl-inpaint/.test(lower)) {
    return {
      ops: ['image_editing_ref', 'inpainting_mask'],
      evidence: 'documentation',
      note: 'Chuyên dụng inpaint / ghép vùng lắp đặt.',
    };
  }
  if (/flux|sd3\.5|stable-diffusion|sdxl/.test(lower)) {
    return {
      ops: ['image_generation', 'image_editing_ref'],
      evidence: 'documentation',
      note: 'Model sinh ảnh kiến trúc / banner.',
    };
  }
  if (/^(gpt-4|gpt-5|gpt-6|o1|o3|o4|claude|gemini|deepseek|qwen|llama)/.test(lower)) {
    return {
      ops: ['text_analysis', 'vision_understanding'],
      evidence: 'documentation',
      note: 'Model chat/vision: dùng cho phân tích brief & ảnh, không tạo file ảnh trực tiếp.',
    };
  }

  return {
    ops: [],
    evidence: 'metadata',
    note: 'Chưa xác minh năng lực tạo ảnh/chat từ metadata catalog.',
  };
}

export function buildInitialTaskStatuses(
  ops: AiSupportedOperation[],
  providerId: AiProviderId
): Record<DesignTaskCode, AiTaskValidationStatus> {
  if (providerId === 'local_sandbox') {
    return {
      banner_generate: 'verified',
      design_edit: 'unsupported',
      perspective_compose: 'verified',
      brief_analyze: 'unsupported',
    };
  }
  const hasImgGen = ops.includes('image_generation');
  const hasImgEdit = ops.includes('image_editing_ref');
  const hasBriefVision = ops.includes('text_analysis') || ops.includes('vision_understanding');

  return {
    banner_generate: hasImgGen ? 'listed_unverified' : 'unsupported',
    design_edit: hasImgEdit ? 'listed_unverified' : 'unsupported',
    perspective_compose: hasImgEdit || hasImgGen ? 'listed_unverified' : 'unsupported',
    brief_analyze: hasBriefVision ? 'listed_unverified' : 'unsupported',
  };
}

export function recommendTasksForOperations(ops: AiSupportedOperation[]): DesignTaskCode[] {
  const list: DesignTaskCode[] = [];
  if (ops.includes('image_generation')) list.push('banner_generate');
  if (ops.includes('image_editing_ref')) {
    list.push('design_edit');
    list.push('perspective_compose');
  }
  if (ops.includes('text_analysis') || ops.includes('vision_understanding')) {
    list.push('brief_analyze');
  }
  return list;
}

