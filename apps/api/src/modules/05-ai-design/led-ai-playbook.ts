/**
 * Module 05 — Runtime AI Design Quality & Cost-Optimization Playbook
 * Directly executed by M05 backend (preparePromptPreviewForDesign & chat-consultant)
 * to maximize output quality for LED Banners & Site Photos with real technical specs
 * while minimizing API token & render spend across Official and 3rd-Party gateways.
 */

import { evaluateLedTechnicalConfig } from './led-technical.engine';

export interface PlaybookPromptInput {
  workflow: 'banner' | 'perspective_3d';
  cleanIdea: string;
  widthM: number;
  heightM: number;
  bannerWidthPx: number;
  bannerHeightPx: number;
  aspectRatio: string;
  pitch: string;
  screenStyle: 'flat' | 'curved' | 'corner_90';
  cabinetModelCode?: string | null;
  sourceLabel?: string | null;
  isBranchEdit?: boolean;
  includeSpecCallout?: boolean;
}

export interface ComputedLedSpecTag {
  widthMm: number;
  heightMm: number;
  areaM2: number;
  resolutionLabel: string;
  cabinetSummary: string;
  environmentLabel: string;
  nitsLabel: string;
  styleLabel: string;
  compactSummary: string;
}

export function computeCompactLedSpecTag(params: {
  widthM: number;
  heightM: number;
  pitch: string;
  screenStyle: 'flat' | 'curved' | 'corner_90';
  cabinetModelCode?: string | null;
}): ComputedLedSpecTag {
  const widthMm = Math.max(320, Math.round(params.widthM * 1000));
  const heightMm = Math.max(160, Math.round(params.heightM * 1000));
  const areaM2 = Number(((widthMm / 1000) * (heightMm / 1000)).toFixed(2));
  const tech = evaluateLedTechnicalConfig({
    widthMm,
    heightMm,
    pixelPitch: params.pitch,
    cabinetModelCode: params.cabinetModelCode ?? undefined,
    screenStyle: params.screenStyle,
  });
  const pitchNum = Number(params.pitch.replace(/[^0-9.]/g, '')) || 2.5;
  const isOutdoor = /outdoor|ngoài trời/i.test(params.pitch) || pitchNum >= 3.9;
  const styleLabel =
    params.screenStyle === 'curved'
      ? 'Màn hình cong liền mạch'
      : params.screenStyle === 'corner_90'
        ? 'Màn hình góc 90° 3D'
        : 'Màn hình phẳng viền mỏng';
  const resolutionLabel = `${tech.theoreticalResolutionWidthPx}×${tech.theoreticalResolutionHeightPx}px`;
  const cabinetSummary =
    tech.cabinetCount && tech.cabinetCount > 0
      ? `${tech.cabinetCount} cabinet (${tech.cabinetCols}×${tech.cabinetRows})`
      : `${tech.moduleCols}×${tech.moduleRows} module`;
  const environmentLabel = isOutdoor ? 'Outdoor IP65' : 'Indoor chống chói';
  const nitsLabel = isOutdoor ? '5000–6000 nits' : '800–1400 nits';

  return {
    widthMm,
    heightMm,
    areaM2,
    resolutionLabel,
    cabinetSummary,
    environmentLabel,
    nitsLabel,
    styleLabel,
    compactSummary: `LED ${params.pitch} (${environmentLabel}) · ${params.widthM}m × ${params.heightM}m (${areaM2}m²) · ${resolutionLabel} · ${cabinetSummary}`,
  };
}

/**
 * Deterministic $0 high-quality structured prompt builder (used as zero-cost default
 * and as baseline before optional cheap flash/mini text refinement).
 */
export function buildHighQualityStructuredPrompt(input: PlaybookPromptInput): string {
  const prefix = input.workflow === 'banner' ? '@TaoAnhPoster:' : '@TaoAnh:';
  const wantsSpecOverlay =
    input.includeSpecCallout ??
    /số\s*liệu|thông\s*số|kích\s*thước|bản\s*vẽ|chú\s*thích|callout|m2|m²|mm\b/i.test(
      input.cleanIdea,
    );

  if (input.isBranchEdit && input.sourceLabel) {
    return `${prefix} Giữ nguyên bố cục, ánh sáng và chất lượng cốt lõi của ${input.sourceLabel}; chỉ chỉnh sửa chính xác: ${input.cleanIdea}. Bảo toàn chữ tiếng Việt sắc nét và độ chân thực quang học.`;
  }

  if (input.workflow === 'banner') {
    return [
      `${prefix} Thiết kế Banner quảng cáo thương hiệu Toàn Trung LED chuẩn in ấn/trình chiếu (${input.bannerWidthPx}×${input.bannerHeightPx}px, tỷ lệ ${input.aspectRatio}).`,
      `Nội dung cốt lõi: ${input.cleanIdea}.`,
      `Chuẩn thẩm mỹ cao cấp: bố cục 3 vùng thoáng (30% khoảng thở), tiêu đề tiếng Việt ngắn rõ nét có dấu chuẩn không sai chính tả, không nhồi chữ nhỏ, màu nhận diện xanh navy #0B1D48 – xanh công nghệ – điểm nhấn sáng sang trọng, ánh sáng studio thương mại 8K sắc nét.`,
    ].join(' ');
  }

  const spec = computeCompactLedSpecTag({
    widthM: input.widthM,
    heightM: input.heightM,
    pitch: input.pitch,
    screenStyle: input.screenStyle,
    cabinetModelCode: input.cabinetModelCode,
  });

  const calloutInstruction = wantsSpecOverlay
    ? `Chèn thêm đường gióng kích thước kiến trúc mảnh gọn (Ngang ${input.widthM}m × Cao ${input.heightM}m) và 1 thẻ thông số kỹ thuật nhỏ gọn ở góc ("${spec.compactSummary}") rõ nét, không che màn hình.`
    : `Giữ ảnh phối cảnh sạch tự nhiên, không chèn chữ thừa.`;

  return [
    `${prefix} Phối cảnh lắp đặt thực tế ${spec.styleLabel} — ${spec.compactSummary}.`,
    `Yêu cầu: ${input.cleanIdea}.`,
    `Chuẩn chất lượng công trình: giữ nguyên 100% kiến trúc tường/trần/sàn/nội thất của ảnh khảo sát, tỷ lệ màn hình chính xác ${input.widthM}×${input.heightM}m, khung viền nhôm đen mỏng chuyên nghiệp, độ sáng LED ${spec.nitsLabel} hài hòa ánh sáng phòng kèm phản chiếu nhẹ chân thực trên mặt sàn/bàn.`,
    calloutInstruction,
  ].join(' ');
}

/**
 * Compact, token-lean refiner system prompt (~45% fewer tokens than verbose prompts)
 * shared across Gemini Flash AND 3rd-party OpenAI-compatible cheap chat models.
 */
export function buildCompactRefinerSystemPrompt(params: {
  workflow: 'banner' | 'perspective_3d';
  designSpecsSummary: string;
  sourceLabel?: string | null;
  isBranchEdit: boolean;
  includeSpecCallout?: boolean;
}): string {
  const prefix = params.workflow === 'banner' ? '@TaoAnhPoster:' : '@TaoAnh:';
  return [
    'Vai trò: Chuyên gia tối ưu Prompt thiết kế LED Toàn Trung (chất lượng cao, tiết kiệm token).',
    `Viết lại ý tưởng thành ĐÚNG 1 đoạn lệnh súc tích (<=85 từ tiếng Việt) bắt đầu bằng "${prefix}". Không giải thích, không bullet.`,
    `Thông số neo cố định: ${params.designSpecsSummary}. Cấm bịa PII (SĐT/Email/CCCD).`,
    params.isBranchEdit && params.sourceLabel
      ? `Đang sửa trực tiếp từ ${params.sourceLabel}: chỉ giữ đúng thay đổi mới, giữ nguyên phần còn lại.`
      : params.workflow === 'banner'
        ? 'Banner: bố cục 3 vùng thoáng, tiêu đề tiếng Việt ngắn chuẩn dấu (<=6 từ), ánh sáng studio sang trọng, không nhồi đoạn chữ nhỏ.'
        : `Ảnh công trình: giữ nguyên 100% kiến trúc & ánh sáng ảnh gốc, tỷ lệ màn LED chuẩn kỹ thuật, viền mảnh chân thực${params.includeSpecCallout ? ', thêm đường gióng & thẻ số liệu kích thước nhỏ gọn ở góc' : ''}.`,
  ].join('\n');
}

/**
 * Cost-optimal model ranking for conversational chat & Step-1 prompt refinement:
 * Prioritizes fast, ultra-low-cost models (flash / mini / haiku / lite / qwen-plus)
 * BEFORE expensive frontier reasoning models to cut chat token bills by 5x–10x.
 */
export function rankCostOptimalChatModel(modelId: string): number {
  const l = modelId.toLowerCase();
  if (l.includes('gemini-2.5-flash') || l.includes('gpt-4o-mini') || l.includes('gpt-4.1-mini')) {
    return 0;
  }
  if (l.includes('haiku') || l.includes('flash') || l.includes('mini') || l.includes('lite') || l.includes('nano')) {
    return 1;
  }
  if (l.includes('qwen') || l.includes('deepseek') || l.includes('gpt-4o') || l.includes('sonnet')) {
    return 2;
  }
  // Expensive frontier models ranked last for routine chat/prompt drafting
  if (l.includes('opus') || l.includes('gpt-5') || l.includes('gpt-6') || l.includes('pro')) {
    return 4;
  }
  return 3;
}
