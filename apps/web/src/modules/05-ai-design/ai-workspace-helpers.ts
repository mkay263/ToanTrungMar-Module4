import type {
  AiModelRegistrySnapshotDto,
  AiProviderCatalogItemDto,
  AiProviderId,
  DesignType,
} from '@toantrung/contracts';

export interface LeadOpt {
  id: number;
  leadCode: string;
  label: string;
}

export interface ProductOpt {
  id: number;
  code: string;
  name: string;
  categoryGroup: string;
}

export interface ProviderStatusInfo {
  provider: AiProviderId;
  providerName: string;
  isConfigured: boolean;
  statusLabel: string;
  activeModel: string;
  costPerImageUsd: number;
  supportsInpainting: boolean;
  notes: string;
  defaultProviderId?: AiProviderId;
  defaultModelId?: string;
  autoFallbackToLocal?: boolean;
  availableProviders?: AiProviderCatalogItemDto[];
  modelRegistry?: AiModelRegistrySnapshotDto;
}

export type UniversalUseCaseCategory =
  | 'general_photo'
  | 'marketing_poster'
  | 'space_architecture'
  | 'led_screen'
  | 'custom_other';

export interface ProjectParameterFormState {
  projectName: string;
  designType: DesignType;
  useCaseCategory: UniversalUseCaseCategory;
  customSubjectName: string;
  editActionMode: 'inpaint_keep_bg' | 'enhance_retouch' | 'region_composite' | 'creative_redesign';
  visualStylePreset: 'photorealistic' | 'modern_clean' | 'vivid_marketing' | 'luxury_arch' | 'custom';
  dimensionUnit: 'auto_photo' | 'm' | 'cm' | 'mm' | 'px';
  targetScopeMode: 'full_image' | 'touch_points';
  leadId: string;
  contactName: string;
  installationInfo: string;
  notes: string;
  productId: number;
  pixelPitch: string;
  screenStyle: 'flat' | 'curved' | 'corner_90';
  screenWidthM: number;
  screenHeightM: number;
  aspectRatio: string;
  aspectLocked: boolean;
  bannerWidthPx: number;
  bannerHeightPx: number;
}

export interface CustomAiModelRegistryEntry {
  id: string;
  name: string;
  role: 'consultant' | 'image_gen' | 'both';
  providerId: AiProviderId;
  modelId: string;
  apiEndpoint?: string;
  badge: string;
  createdAt: string;
}

export interface DiscoveredModelOption {
  id: string;
  name: string;
  badge: string;
  providerId: AiProviderId;
  providerLabel: string;
  category: 'image' | 'chat';
}

export const STORAGE_SELECTED_PROJECT_KEY = 'tt_studio_selected_project_id';
export const STORAGE_UNIVERSAL_PARAMS_KEY = 'tt_studio_universal_params_v1';

export function parseAspectRatioValue(ratioStr: string): number | null {
  const m = ratioStr.match(/^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const w = Number(m[1]);
  const h = Number(m[2]);
  if (!w || !h || h <= 0) return null;
  return w / h;
}

export function resolveAssetUrl(urlOrKey: string | null | undefined): string {
  if (!urlOrKey) return '/brand/showroom-toan-trung.webp';
  if (urlOrKey.startsWith('/') || urlOrKey.startsWith('http://') || urlOrKey.startsWith('https://')) {
    return urlOrKey;
  }
  return `/api/v1/design/asset-file?key=${encodeURIComponent(urlOrKey)}`;
}

export function buildAutoDiscoveredModels(params: {
  availableProviders?: AiProviderCatalogItemDto[];
  testResultModels?: Array<{ id: string; name: string; badge: string }>;
  testResultProviderId?: AiProviderId;
  customAiModels?: CustomAiModelRegistryEntry[];
}): DiscoveredModelOption[] {
  const map = new Map<string, DiscoveredModelOption>();

  const cleanShortName = (rawName: string) =>
    rawName
      .replace(/\s*\([^)]*\)\s*/g, ' ')
      .replace(/\s*—\s*\[[^\]]*\]\s*/g, '')
      .trim();

  const getProviderLabel = (pid: AiProviderId): string => {
    if (pid === 'google_imagen') return 'Google API';
    if (pid === 'openai_dalle') return 'OpenAI API';
    if (pid === 'flux_bfl') return 'FLUX API';
    if (pid === 'stability_ai') return 'Stability API';
    if (pid === 'custom_endpoint') return 'Custom API';
    return 'Nội bộ';
  };

  const classifyModel = (id: string, badge: string): 'image' | 'chat' => {
    const lowerId = id.toLowerCase();
    const lowerBadge = badge.toLowerCase();
    if (
      lowerId.includes('image') ||
      lowerId.includes('imagen') ||
      lowerId.includes('dall-e') ||
      lowerId.includes('flux') ||
      lowerId.includes('sd3') ||
      lowerId.includes('sdxl') ||
      lowerId.includes('studio-v3') ||
      lowerBadge.includes('tạo & ghép ảnh') ||
      lowerBadge.includes('@taoanh')
    ) {
      return 'image';
    }
    return 'chat';
  };

  const addModel = (id: string, name: string, badge: string, providerId: AiProviderId) => {
    if (!id || map.has(id)) return;
    const category = classifyModel(id, badge);
    map.set(id, {
      id,
      name: cleanShortName(name) || id,
      badge: category === 'image' ? '🎨 Tạo & Ghép ảnh' : '💬 Chat & Phân tích ảnh',
      providerId,
      providerLabel: getProviderLabel(providerId),
      category,
    });
  };

  if (params.testResultModels && params.testResultModels.length > 0) {
    for (const m of params.testResultModels) {
      addModel(m.id, m.name, m.badge, params.testResultProviderId || 'google_imagen');
    }
  }

  const connectedProviders = (params.availableProviders || []).filter(
    (p) => p.providerId !== 'local_sandbox' && p.hasApiKey && p.isConfigured
  );
  for (const prov of connectedProviders) {
    for (const m of prov.models || []) {
      addModel(m.id, m.name, m.badge, prov.providerId);
    }
  }

  for (const cm of params.customAiModels || []) {
    addModel(cm.modelId, cm.name, cm.badge || 'Custom', cm.providerId);
  }

  if (map.size === 0) {
    addModel(
      'gemini-3.5-flash-lite',
      'Gemini 3.5 Flash (Chờ gắn API Key)',
      '💬 Chat & Phân tích ảnh',
      'google_imagen'
    );
  }

  return Array.from(map.values());
}

export const EXPLICIT_POSTER_CMD_RE =
  /^\s*@(?:banner|baneer|tao[\s_-]*banner|tạo[\s_-]*banner|tao[\s_-]*anh[\s_-]*banner|tao[\s_-]*anh[\s_-]*poster|tạo[\s_-]*ảnh[\s_-]*poster|tao[\s_-]*poster|tạo[\s_-]*poster|poster)(?=$|[\s:,\-–—])\s*[:\-–—]?\s*/i;

export const EXPLICIT_SCENE_CMD_RE =
  /^\s*@(?:sua[\s_-]*anh|sửa[\s_-]*ảnh|chinh[\s_-]*anh|chỉnh[\s_-]*ảnh|edit[\s_-]*image|tao[\s_-]*anh|tạo[\s_-]*ảnh|taoj[\s_-]*anh|draw|render)(?=$|[\s:,\-–—])\s*[:\-–—]?\s*/i;

const META_COMMAND_QUESTION_CLIENT_RE =
  /(?:\?\s*$|\b(?:là\s+gì|dùng\s+để|cách\s+dùng|hướng\s+dẫn|giải\s+thích|cho\s+(?:tôi\s+|mình\s+)?hỏi|hỏi\s+(?:về|thêm)|có\s+(?:cần|thể|tốn|nên|khác|hỗ\s+trợ|dùng\s+được)|bao\s+nhiêu|khác\s+nhau|khi\s+nào|như\s+thế\s+nào|tư\s+vấn|nghĩa\s+là\s+gì)\b)/i;

export function isExplicitPosterCommand(raw: string): boolean {
  const trimmed = raw.trim();
  if (META_COMMAND_QUESTION_CLIENT_RE.test(trimmed)) return false;
  return EXPLICIT_POSTER_CMD_RE.test(trimmed);
}

export function isExplicitImageCommand(raw: string): boolean {
  const trimmed = raw.trim();
  if (META_COMMAND_QUESTION_CLIENT_RE.test(trimmed)) return false;
  return EXPLICIT_POSTER_CMD_RE.test(trimmed) || EXPLICIT_SCENE_CMD_RE.test(trimmed);
}

export function isPureConsultQuestion(raw: string): boolean {
  const trimmed = raw.trim();
  return (
    !isExplicitImageCommand(trimmed) &&
    /^(?:phân\s*tích|tư\s*vấn|cho\s*(?:tôi|mình)\s*hỏi|hỏi\s*thêm|giải\s*thích)/i.test(trimmed)
  );
}

export function isImageOnlyModelId(id: string): boolean {
  return /image|imagen|dall-e|nano-banana|flux|sd3|sdxl/i.test(id);
}

export function parseSmartPastedAiInput(rawText: string): { key: string; url?: string } {
  const text = rawText.trim();
  if (!text) return { key: '' };
  const urlMatch = text.match(/https?:\/\/[^\s"'`,;]+/i);
  const keyMatch = text.match(
    /\b(?:AIza[0-9A-Za-z\-_]{20,}|AQ\.[0-9A-Za-z\-_.]{20,}|sk-(?:proj-|svcacct-|or-|ant-)?[0-9A-Za-z\-_]{16,}|gsk_[0-9A-Za-z\-_]{16,}|xai-[0-9A-Za-z\-_]{16,})\b/
  );
  if (urlMatch && keyMatch) {
    return {
      key: keyMatch[0],
      url: urlMatch[0].replace(/[),.;'"]+$/, ''),
    };
  }
  return { key: text };
}
