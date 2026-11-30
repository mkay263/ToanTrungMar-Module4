import { prisma } from '@toantrung/database';
import type {
  ChatDesignRequestDto,
  DesignChatMessageDto,
  QuadCoordinatesDto,
} from '@toantrung/contracts';
import { bumpDomainRevisions } from '../../core/cache/server-data-cache';
import type { readPrivateBusinessFile } from '../../core/storage/private-files.service';

type PrivateBusinessFileData = NonNullable<ReturnType<typeof readPrivateBusinessFile>>;
import type { RoutedCommandResult } from './command-router';
import type { ProjectDesignContext } from './design-context';
import type { StoredMetadata } from './design-mappers';
import { evaluateLedTechnicalConfig } from './led-technical.engine';
import { rankCostOptimalChatModel } from './led-ai-playbook';
import {
  formatVietnamNowLabel,
  gatherLiveWebGrounding,
} from './live-web-grounding';
import {
  AiDesignProviderFactory,
  AiModelRegistryService,
  resolveEffectiveProviderCredential,
} from './providers';

function extractActionableImageCommand(rawAiText: string): {
  cleanReply: string;
  suggestedCommand?: string;
} {
  // Match fenced code blocks or single lines containing @TaoAnhPoster / @banner / @taobanner / @TaoAnh / @taoanh / @suaanh
  const fenceRegex =
    /```[a-z]*\s*\n?\s*(@(?:TaoAnhPoster|taobanner|banner|TaoAnh|taoanh|suaanh)\s*:?[\s\S]*?)\s*```/i;
  const fenceMatch = rawAiText.match(fenceRegex);
  if (fenceMatch && fenceMatch[1]) {
    const cmd = fenceMatch[1]
      .replace(/^[`*\s]+|[`*\s]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const cleaned = rawAiText
      .replace(fenceMatch[0], '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (cmd.length > 12) {
      return { cleanReply: cleaned || rawAiText, suggestedCommand: cmd };
    }
  }

  const lineRegex =
    /(?:^|\n)\s*(?:[-•*>]\s*)?[`*]*(@(?:TaoAnhPoster|taobanner|banner|TaoAnh|taoanh|suaanh)\s*:?[^\n`]+)[`*]*/i;
  const lineMatch = rawAiText.match(lineRegex);
  if (lineMatch && lineMatch[1]) {
    const cmd = lineMatch[1]
      .replace(/\*\*/g, '')
      .replace(/`/g, '')
      .trim();
    const cleaned = rawAiText
      .replace(lineMatch[0], '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (cmd.length > 12) {
      return { cleanReply: cleaned || rawAiText, suggestedCommand: cmd };
    }
  }

  return { cleanReply: rawAiText };
}

export function buildConsultantReplyAndSuggestedPrompt(params: {
  userText: string;
  designType: 'banner' | '3d_perspective';
  widthM: number;
  heightM: number;
  bannerWidthPx: number;
  bannerHeightPx: number;
  aspectRatio: string;
  pitch: string;
  screenStyle: 'flat' | 'curved' | 'corner_90';
  placementQuad?: QuadCoordinatesDto;
  history?: DesignChatMessageDto[];
}): { replyText: string; suggestedTaoAnhPrompt?: string } {
  const {
    userText,
    designType,
    widthM,
    heightM,
    bannerWidthPx,
    bannerHeightPx,
    aspectRatio,
    pitch,
    screenStyle,
    placementQuad,
  } = params;
  const cleanUser = userText.trim();
  const lower = cleanUser.toLowerCase();

  const rawWmm = Math.round(widthM * 1000);
  const rawHmm = Math.round(heightM * 1000);
  const modCols = Math.max(2, Math.round(rawWmm / 320));
  const modRows = Math.max(2, Math.round(rawHmm / 160));
  const snappedWmm = modCols * 320;
  const snappedHmm = modRows * 160;
  const areaM2 = Number(((snappedWmm / 1000) * (snappedHmm / 1000)).toFixed(2));
  const cabCols = Math.max(1, Math.round(snappedWmm / 640));
  const cabRows = Math.max(1, Math.round(snappedHmm / 480));
  const totalCabinets = cabCols * cabRows;
  const totalModules = modCols * modRows;
  const pitchNum = Number(pitch.replace(/[^0-9.]/g, '')) || 2.5;
  const isOutdoor = pitchNum >= 3.0 || /outdoor|ngoài trời|mặt dựng|sảnh/i.test(cleanUser);
  const minViewM = Number((pitchNum * 1.1).toFixed(1));
  const maxViewM = Math.round(pitchNum * 12);
  const avgKw = Number((areaM2 * (isOutdoor ? 0.32 : 0.22)).toFixed(1));
  const maxKw = Number((areaM2 * (isOutdoor ? 0.85 : 0.58)).toFixed(1));

  const isExplicitPhotoAnalysis =
    /phân tích\s*(?:ảnh|hình|công trình|điểm chạm)|xem\s*(?:ảnh|hình)|đánh giá\s*(?:ảnh|công trình)|tạo\s*sẵn\s*lệnh|ghép\s*màn\s*hình|dựng\s*phối\s*cảnh/i.test(
      cleanUser
    );
  const isExplicitPosterRequest =
    /\b(thiết kế\s*poster|tạo\s*poster|làm\s*banner|thiết kế\s*banner|tạo\s*banner)\b/i.test(
      cleanUser
    );

  if (
    /^(xin\s*chào|chào|hi|hello|hey|alo|ê|ơi|bạn\s*ơi|chào\s*bạn|chào\s*em|good\s*morning|có\s*ai\s*không|test|ok|oke|ừ|dạ|vâng|cảm\s*ơn|thank)/i.test(
      lower
    ) &&
    cleanUser.length < 45
  ) {
    if (/cảm\s*ơn|thank/i.test(lower)) {
      return {
        replyText:
          'Không có gì ạ! 😊 Bạn cần mình giải đáp thêm câu hỏi nào, viết nội dung hay hỗ trợ thiết kế gì cứ nhắn tự nhiên nhé!',
      };
    }
    return {
      replyText:
        'Chào bạn! 👋 Mình là **ToanTrung** — trợ lý AI đa năng của bạn. Bạn có thể hỏi bất cứ chủ đề nào (tin tức, thời tiết, tỷ giá, kiến thức, viết nội dung, lập trình) hoặc yêu cầu tạo ảnh trực tiếp. Bạn đang cần mình hỗ trợ gì hôm nay?',
    };
  }

  if (
    /bạn\s*là\s*ai|tên\s*(?:là\s*)?gì|con\s*ai\s*nào|khỏe\s*không|ăn\s*cơm\s*chưa|làm\s*được\s*gì|giúp\s*được\s*gì|nói\s*chuyện\s*bình\s*thường/i.test(
      lower
    )
  ) {
    return {
      replyText:
        'Mình là **ToanTrung AI**! 😊 Bạn có thể hỏi đáp mọi kiến thức, tra cứu thông tin trực tuyến, nhờ viết bài quảng cáo, dịch thuật, tính toán hoặc yêu cầu tạo/sửa ảnh bất kỳ lúc nào.',
    };
  }

  const mathMatch = cleanUser.match(/^(\d+(?:[.,]\d+)?)\s*([+\-*/x×:])\s*(\d+(?:[.,]\d+)?)\s*[=?]?$/i);
  if (mathMatch) {
    const a = Number(mathMatch[1].replace(',', '.'));
    const op = mathMatch[2];
    const b = Number(mathMatch[3].replace(',', '.'));
    let res = 0;
    if (op === '+') res = a + b;
    else if (op === '-') res = a - b;
    else if (op === '*' || op.toLowerCase() === 'x' || op === '×') res = a * b;
    else if ((op === '/' || op === ':') && b !== 0) res = Number((a / b).toFixed(4));
    return {
      replyText: `Kết quả của **${a} ${op} ${b}** là **${res}** nhé bạn!`,
    };
  }

  if (
    /\b(viết|soạn|lên\s*ý\s*tưởng|content|bài\s*đăng|quảng\s*cáo|slogan|kịch\s*bản|email|thư\s*ngỏ|báo\s*giá)\b/i.test(
      lower
    ) &&
    !isExplicitPosterRequest
  ) {
    return {
      replyText: [
        `Dưới đây là gợi ý nội dung theo yêu cầu **"${cleanUser}"** của bạn:`,
        `---`,
        `✨ **Tiêu đề gợi ý:** Giải Pháp Trình Chiếu Màn Hình LED Chuyên Nghiệp — Nâng Tầm Không Gian Của Bạn`,
        `• **Điểm nhấn 1:** Hình ảnh sắc nét chuẩn 4K, góc nhìn siêu rộng, hoạt động bền bỉ 24/7.`,
        `• **Điểm nhấn 2:** Thiết kế liền mạch theo đúng kích thước thực tế, thẩm mỹ sang trọng.`,
        `• **Kêu gọi hành động (CTA):** Liên hệ ngay để được khảo sát miễn phí và dựng phối cảnh 3D trực tiếp trên không gian của bạn!`,
        `---`,
        `Bạn muốn mình chỉnh lại giọng văn (ngắn gọn hơn, sang trọng hơn hay hài hước hơn) cứ nhắn mình nhé!`,
      ].join('\n'),
    };
  }

  if (
    /\b(khác\s*gì|so\s*sánh|nên\s*chọn|nên\s*dùng|là\s*gì|p1\.|p2\.|p3|p4|p5|indoor|outdoor|nits|cabinet|module|công\s*suất|điện)\b/i.test(
      lower
    ) &&
    !isExplicitPhotoAnalysis
  ) {
    return {
      replyText: [
        `Về câu hỏi **"${cleanUser}"** của bạn, mình giải thích ngắn gọn và dễ hiểu như sau nhé:`,
        `• **Về khoảng cách nhìn (Bước điểm ảnh P):** Số P càng nhỏ (như P1.53, P2.0, P2.5) thì điểm ảnh càng dày, nhìn gần từ **2m – 5m** cực kỳ mịn (phù hợp phòng họp, hội trường, showroom). Số P lớn hơn (P3, P4, P5) phù hợp sảnh lớn hoặc ngoài trời nhìn xa từ **4m – 30m+**.`,
        `• **Về môi trường lắp đặt:** Dòng **Indoor** có độ sáng vừa phải (~600–800 nits) để nhìn lâu không chói mắt; dòng **Outdoor** có chuẩn chống nước **IP65** và độ sáng rất cao (**4.500 – 6.000 nits**) để rõ nét dưới nắng gắt.`,
        `• Với dự án đang mở hiện tại (${widthM}m × ${heightM}m · ${areaM2}m²), nếu cần mình tính chi tiết số tấm Module hay xuất ảnh phối cảnh thì bạn cứ bảo mình nhé!`,
      ].join('\n'),
    };
  }

  if (isExplicitPosterRequest || (designType === 'banner' && isExplicitPhotoAnalysis)) {
    const suggestedTaoAnhPrompt = `@TaoAnhPoster: Thiết kế Poster quảng cáo LED tỷ lệ ${aspectRatio} (${bannerWidthPx}×${bannerHeightPx}px) theo nội dung: "${cleanUser}", nổi bật sản phẩm & thông điệp chính`;
    const replyText = [
      `Mình đã lên bố cục thiết kế Poster/Banner LED (${bannerWidthPx}×${bannerHeightPx}px · tỷ lệ ${aspectRatio}) theo yêu cầu của bạn.`,
      `👉 Bạn có thể bấm nút bên dưới để AI xuất mẫu Poster ngay nhé!`,
    ].join('\n');
    return { replyText, suggestedTaoAnhPrompt };
  }

  if (isExplicitPhotoAnalysis) {
    const styleLabel =
      screenStyle === 'curved'
        ? 'màn hình LED bo cong'
        : screenStyle === 'corner_90'
          ? 'màn hình LED vuông góc 90°'
          : 'màn hình LED phẳng viền mỏng';
    const quadSummary = placementQuad
      ? `tọa độ điểm chạm A(${Math.round(placementQuad.topLeft.x)}%, ${Math.round(placementQuad.topLeft.y)}%) → C(${Math.round(placementQuad.bottomRight.x)}%, ${Math.round(placementQuad.bottomRight.y)}%)`
      : 'vùng trung tâm công trình';
    const suggestedTaoAnhPrompt = `@TaoAnh: Ghép phối cảnh ${styleLabel} ${pitch} kích thước ${snappedWmm} × ${snappedHmm}mm vào đúng các điểm chạm đã chấm trên ảnh khảo sát, kèm đường gióng kích thước kỹ thuật (mm)`;
    const replyText = [
      `Mình đã xem bức ảnh công trình hiện tại (${quadSummary}) và tính toán nhanh thông số cho bạn:`,
      `• **Kích thước chuẩn theo Module (320×160mm):** **${snappedWmm} × ${snappedHmm} mm** (${areaM2} m² · gồm ${totalModules} tấm Module / ${totalCabinets} Cabinet).`,
      `• **Dòng LED & Nguồn:** **${pitch} ${isOutdoor ? 'Outdoor (IP65)' : 'Indoor'}** (tầm nhìn tối ưu ${minViewM}m – ${maxViewM}m), công suất tiêu thụ khoảng **${avgKw} – ${maxKw} kW**.`,
      `👉 Mình đã soạn sẵn lệnh **@TaoAnh** bên dưới nếu bạn muốn ghép thử màn hình LED lên ảnh ngay!`,
    ].join('\n');
    return { replyText, suggestedTaoAnhPrompt };
  }

  return {
    replyText: [
      `Mình đã ghi nhận yêu cầu của bạn: **"${cleanUser}"**.`,
      `• Bạn có thể trò chuyện tự do với mình về bất kỳ chủ đề nào (lên ý tưởng sáng tạo, viết nội dung, giải đáp thắc mắc, lập kế hoạch) hoặc gõ trực tiếp **"Tạo ảnh <mô tả bức ảnh bạn muốn>"** để mình vẽ ảnh ngay theo yêu cầu của bạn mà không cần tải ảnh công trình hay nhập thông số kỹ thuật!`,
    ].join('\n'),
  };
}

function isImageOnlyModelId(id: string): boolean {
  const lower = id.toLowerCase();
  return (
    lower.includes('image') ||
    lower.includes('imagen') ||
    lower.includes('dall-e') ||
    lower.includes('nano-banana') ||
    lower.includes('flux') ||
    lower.includes('sd3') ||
    lower.includes('sdxl')
  );
}

function sanitizeUpstreamErr(rawText: string): string {
  const cleaned = rawText
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
    .replace(/sk-[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
    .replace(/vault\$v1\$[^\s"']+/g, '[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 160);
}

export async function runConsultantChatTurn(params: {
  requestId: number;
  requestType: string;
  aspectRatio: string | null;
  latestVersionNumber?: number;
  latestVersionId?: number;
  input: ChatDesignRequestDto;
  currentMeta: StoredMetadata;
  designContext: ProjectDesignContext;
  dbType: 'banner' | '3d_perspective';
  effectiveWidthM: number;
  effectiveHeightM: number;
  effectiveBannerW: number;
  effectiveBannerH: number;
  effectivePitch: string;
  effectiveStyle: 'flat' | 'curved' | 'corner_90';
  routeDecision: RoutedCommandResult;
  newlyConfirmedLabels: string[];
  activePhotoFileData: PrivateBusinessFileData | null;
  attachedProductPhotosMeta: Array<{ id: string; name: string; url: string }>;
}) {
  const {
    requestId,
    requestType,
    aspectRatio: existingAspectRatio,
    latestVersionNumber,
    latestVersionId,
    input,
    currentMeta,
    designContext,
    dbType,
    effectiveWidthM,
    effectiveHeightM,
    effectiveBannerW,
    effectiveBannerH,
    effectivePitch,
    effectiveStyle,
    routeDecision,
    newlyConfirmedLabels,
    activePhotoFileData,
    attachedProductPhotosMeta,
  } = params;

  const wM = effectiveWidthM;
  const hM = effectiveHeightM;
  const bW = effectiveBannerW;
  const bH = effectiveBannerH;
  const ratio = input.aspectRatio || existingAspectRatio || '16:9';
  const pitch = effectivePitch;
  const style = effectiveStyle;

  const fallbackConsult = buildConsultantReplyAndSuggestedPrompt({
    userText: input.prompt,
    designType: dbType,
    widthM: wM,
    heightM: hM,
    bannerWidthPx: bW,
    bannerHeightPx: bH,
    aspectRatio: ratio,
    pitch,
    screenStyle: style,
    placementQuad: input.placementQuad || currentMeta.placementQuad,
  });

  let replyText = fallbackConsult.replyText;
  if (routeDecision.isMetaQuestionAboutCommand) {
    replyText = [
      `Mình giải thích nhanh về 2 lệnh tạo ảnh trong Studio nhé:`,
      `• **\`@taoanh <mô tả>\`** (hoặc \`@TaoAnh\`): Dùng khi bạn muốn AI ghép phối cảnh màn hình LED vào đúng 4 góc đã chấm trên ảnh khảo sát.`,
      `• **\`@banner <nội dung>\`** (hoặc \`@baneer\`, \`@taobanner\`, \`@TaoAnhPoster\`): Dùng khi bạn muốn AI thiết kế hình ảnh Banner/Poster trình chiếu trên màn hình LED.`,
      `• Còn khi bạn nhắn tin bình thường như thế này thì mình sẽ trò chuyện, giải đáp và tư vấn hoàn toàn tự nhiên như một AI thông thường (không tự động tạo ảnh hay tốn phí)! 😊`,
    ].join('\n');
  } else if (newlyConfirmedLabels.length > 0) {
    const techEval = evaluateLedTechnicalConfig({
      widthMm: Math.round(wM * 1000),
      heightMm: Math.round(hM * 1000),
      pixelPitch: pitch,
      cabinetModelCode: currentMeta.cabinetModelCode,
      screenStyle: style,
    });
    replyText = [
      `Mình đã nắm được thông tin bạn vừa chia sẻ (**${newlyConfirmedLabels.join(', ')}**) nhé! 👍`,
      `• Cấu hình hiện tại của dự án: **${Math.round(wM * 1000)} × ${Math.round(hM * 1000)} mm** (${wM}m × ${hM}m), dòng **${pitch}** (${techEval.theoreticalResolutionWidthPx} × ${techEval.theoreticalResolutionHeightPx} px).`,
      ...(techEval.warnings.length > 0 ? [`• Lưu ý kỹ thuật nhẹ: ${techEval.warnings[0]}`] : []),
      `Bạn muốn trao đổi thêm về phương án thiết kế hay cần mình hỗ trợ nội dung gì tiếp cứ nhắn tự nhiên nhé!`,
    ].join('\n');
  }

  let suggestedTaoAnhPrompt: string | undefined = fallbackConsult.suggestedTaoAnhPrompt;
  let consultModelUsed = 'ToanTrung AI';

  const { config: aiCfg } = AiDesignProviderFactory.getCatalog();
  const geminiApiKey =
    aiCfg.providers.google_imagen?.apiKey ||
    process.env.GEMINI_API_KEY ||
    process.env.IMAGEN_API_KEY;
  const customCred = resolveEffectiveProviderCredential('custom_endpoint', aiCfg);
  const openAiCred = resolveEffectiveProviderCredential('openai_dalle', aiCfg);
  const isOfflineUnitTest = Boolean(process.env.NODE_TEST_CONTEXT);

  const rawHistory = (currentMeta.chatMessages || [])
    .filter((m) => m.text && !m.id.startsWith('msg-ai-welcome-'))
    .slice(-16);

  const liveGrounding =
    !input.simulateAiTimeout && !isOfflineUnitTest
      ? await gatherLiveWebGrounding(input.prompt, {
          recentMessages: rawHistory,
          projectTitle: currentMeta.designBrief?.headlineText || undefined,
        }).catch(() => null)
      : null;

  const asksAboutLedSpecs =
    /\b(p1\.|p2\.|p3|p4|p5|cabinet|module|pixel\s*pitch|nits|kích\s*thước\s*màn|bao\s*nhiêu\s*mét|công\s*suất\s*điện|điểm\s*chạm)\b/i.test(
      input.prompt
    );
  const sysInstruction = [
    `Thời gian hiện tại (Việt Nam): ${formatVietnamNowLabel()}.`,
    'Bạn là cộng sự AI đa năng, thông minh, ấm áp và cực kỳ chủ động — trò chuyện tự nhiên, dễ hiểu với cả những người hoàn toàn không rành công nghệ hay AI.',
    '- GIAO TIẾP KHÔNG RÀO CẢN: Dùng tiếng Việt đời thường, rõ ràng, súc tích. KHÔNG dùng thuật ngữ kỹ thuật AI khó hiểu ("prompt", "token", "training data", "model"), KHÔNG giảng giải cách gõ cú pháp lệnh `@` cho người dùng.',
    '- CHỦ ĐỘNG TỐI ĐA & TIẾT KIỆM THỜI GIAN: Hỏi gì đáp thẳng trọng tâm đó; nhờ tìm hiểu đơn vị/trường học/công ty/thương hiệu/sự kiện/giá cả/xu hướng nào là tự khai thác dữ liệu tra cứu bên dưới kết hợp kiến thức sâu rộng để tổng hợp đầy đủ, chính xác ngay lập tức. TUYỆT ĐỐI KHÔNG nói "tôi không có internet", KHÔNG bắt người dùng tự lên Google tìm kiếm hay tự gọi điện hỏi thông tin.',
    '- TỰ ĐƯA RA PHƯƠNG ÁN HOÀN CHỈNH: Không hỏi vặn vẹo lặt vặt làm mất thời gian. Nếu người dùng nói ngắn gọn (ví dụ "làm cho tôi banner khai trương...", "thiết kế cho trường X..."), hãy tự chọn giả định thẩm mỹ tốt nhất, đề xuất luôn Tiêu đề chính (ngắn gọn, chuẩn dấu), Slogan/điểm nhấn, Tông màu chủ đạo và Bố cục.',
    '- NÚT BẤM TẠO ẢNH TỰ ĐỘNG CHO NGƯỜI MỚI: Bất cứ khi nào câu chuyện liên quan đến ý tưởng thiết kế/tạo ảnh/banner/poster/phối cảnh (kể cả khi người dùng chỉ nói tự nhiên mà không gõ `@`), ở dòng cuối cùng của câu trả lời hãy xuất đúng 1 dòng lệnh bắt đầu bằng `@TaoAnhPoster: <mô tả chi tiết bức ảnh banner cần vẽ>` (hoặc `@TaoAnh: <mô tả phối cảnh lắp màn hình LED>` nếu đang ghép ảnh công trình). Hệ thống giao diện sẽ tự động biến dòng đó thành một nút bấm "Tạo ảnh ngay" đẹp mắt để người dùng chỉ cần bấm 1 chạm là ra ảnh!',
    ...(asksAboutLedSpecs
      ? [
          `- Thông số dự án hiện tại (chỉ nhắc khi người dùng hỏi về kỹ thuật LED): LED ${pitch}, kích thước ${wM}m x ${hM}m, tỷ lệ ${ratio}.`,
        ]
      : []),
    ...(liveGrounding?.contextText
      ? [
          '',
          '=== DỮ LIỆU TRA CỨU TRỰC TIẾP TỪ INTERNET ===',
          liveGrounding.contextText,
          '=== CHỈ DẪN SỬ DỤNG DỮ LIỆU ===',
          'Hãy lồng ghép mượt mà các dữ liệu thực tế vừa tra cứu được ở trên vào câu trả lời như chính bạn vừa tìm giúp người dùng.',
        ]
      : []),
  ].join('\n');

  let liveChatSucceeded = false;
  const liveChatErrors: string[] = [];

  if (aiCfg.providers.google_imagen?.vaultDecryptFailed && !geminiApiKey) {
    liveChatErrors.push(
      'Google Gemini: API Key đã lưu không giải mã được (SESSION_SECRET đã thay đổi) — cần bấm nút "Key" để nhập lại'
    );
  }
  if (aiCfg.providers.custom_endpoint?.vaultDecryptFailed && !customCred.apiKey) {
    liveChatErrors.push(
      'Custom Gateway: API Key đã lưu không giải mã được (SESSION_SECRET đã thay đổi) — cần bấm nút "Key" để nhập lại'
    );
  }

  const explicitGoogleSelected = input.providerId === 'google_imagen' && Boolean(geminiApiKey);
  const preferGatewayChat = explicitGoogleSelected
    ? false
    : input.providerId === 'custom_endpoint' ||
      input.providerId === 'openai_dalle' ||
      ((!input.providerId || input.providerId === 'local_sandbox') &&
        (aiCfg.defaultProviderId === 'custom_endpoint' ||
          aiCfg.defaultProviderId === 'openai_dalle')) ||
      !geminiApiKey;

  const gatewayKey =
    input.providerId === 'openai_dalle'
      ? openAiCred.apiKey || customCred.apiKey
      : customCred.apiKey || openAiCred.apiKey;
  const gatewayRawEndpoint =
    input.providerId === 'openai_dalle' && openAiCred.apiKey
      ? openAiCred.apiEndpoint || 'https://api.openai.com/v1'
      : customCred.apiEndpoint || openAiCred.apiEndpoint || 'https://api.openai.com/v1';

  const tryGatewayLiveChat = async (): Promise<void> => {
    if (liveChatSucceeded || !gatewayKey || input.simulateAiTimeout || isOfflineUnitTest) {
      return;
    }
    try {
      const cleanBase = gatewayRawEndpoint
        .replace(/\/(images\/generations|images\/edits|chat\/completions|models).*$/i, '')
        .replace(/\/+$/, '');
      const chatUrl = cleanBase.endsWith('/v1')
        ? `${cleanBase}/chat/completions`
        : `${cleanBase}/v1/chat/completions`;

      const rankGatewayModel = (id: string): number => rankCostOptimalChatModel(id);

      const rawRequestedChatCandidate =
        input.modelId &&
        input.modelId !== 'toantrung-rules-v3' &&
        input.modelId !== 'toantrung-studio-v3' &&
        !isImageOnlyModelId(input.modelId)
          ? input.modelId.trim()
          : '';

      const discoveredGatewayChatModels = (
        aiCfg.providers.custom_endpoint?.discoveredModels ||
        aiCfg.providers.openai_dalle?.discoveredModels ||
        []
      )
        .map((m) => m.id.trim())
        .filter((id) => id && !isImageOnlyModelId(id) && AiDesignProviderFactory.isChatOnlyModel(id));

      const rankSmartChatModel = (id: string): number => {
        const l = id.toLowerCase();
        if (/sonnet/.test(l)) return 1;
        if (/gemini-3|gemini-2\.5-pro/.test(l)) return 2;
        if (/gpt-6|gpt-5|gpt-4o(?!-mini)/.test(l)) return 3;
        if (/opus/.test(l)) return 4;
        if (/gemini-2\.5-flash/.test(l)) return 5;
        if (/haiku/.test(l)) return 8;
        return 10 + rankGatewayModel(id);
      };

      const sortedGatewayModels = [...discoveredGatewayChatModels].sort(
        (a, b) => rankSmartChatModel(a) - rankSmartChatModel(b)
      );

      const gatewayCandidates = Array.from(
        new Set(
          [
            ...(rawRequestedChatCandidate ? [rawRequestedChatCandidate] : []),
            ...sortedGatewayModels,
            'claude-sonnet-5-5',
            'gemini-3.1-pro-preview',
            'gpt-4o',
            'gpt-4o-mini',
            'gemini-2.5-flash',
          ].filter(Boolean)
        )
      ).slice(0, 4);

      const oaBaseHistory = rawHistory.map((m) => ({
        role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
        content: m.text.trim(),
      }));

      const asksAboutGatewayVisual =
        input.taskCode === 'brief_analyze' ||
        attachedProductPhotosMeta.length > 0 ||
        /nhìn\s*ảnh|xem\s*ảnh|phân\s*tích\s*ảnh|trong\s*bức\s*ảnh|ảnh\s*này|hình\s*này/i.test(
          input.prompt
        );
      const wantsGatewayVision =
        asksAboutGatewayVisual &&
        Boolean(
          activePhotoFileData &&
            activePhotoFileData.buffer.length > 0 &&
            activePhotoFileData.buffer.length < 4 * 1024 * 1024
        );

      type GatewayMessage = {
        role: 'system' | 'user' | 'assistant';
        content:
          | string
          | Array<
              | { type: 'text'; text: string }
              | { type: 'image_url'; image_url: { url: string } }
            >;
      };

      const oaTextMessages: GatewayMessage[] = [
        { role: 'system', content: sysInstruction },
        ...oaBaseHistory,
        { role: 'user', content: input.prompt },
      ];

      const oaVisionMessages: GatewayMessage[] =
        wantsGatewayVision && activePhotoFileData
          ? [
              { role: 'system', content: sysInstruction },
              ...oaBaseHistory,
              {
                role: 'user',
                content: [
                  { type: 'text', text: input.prompt },
                  {
                    type: 'image_url',
                    image_url: {
                      url: `data:${
                        activePhotoFileData.mimeType?.startsWith('image/')
                          ? activePhotoFileData.mimeType
                          : 'image/jpeg'
                      };base64,${activePhotoFileData.buffer.toString('base64')}`,
                    },
                  },
                ],
              },
            ]
          : oaTextMessages;

      let lastGatewayErr = '';
      for (const gwModel of gatewayCandidates) {
        try {
          let gwRes = await fetch(chatUrl, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${gatewayKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              model: gwModel,
              messages: oaVisionMessages,
              max_tokens: 2048,
              temperature: 0.7,
            }),
            signal: AbortSignal.timeout(15000),
          });
          if (!gwRes.ok && (gwRes.status === 400 || gwRes.status === 422) && wantsGatewayVision) {
            gwRes = await fetch(chatUrl, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${gatewayKey}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                model: gwModel,
                messages: oaTextMessages,
                max_tokens: 1400,
                temperature: 0.7,
              }),
              signal: AbortSignal.timeout(15000),
            });
          }
          if (gwRes.ok) {
            const gwJson = (await gwRes.json()) as {
              model?: string;
              choices?: Array<{ message?: { content?: string } }>;
            };
            const extracted = gwJson.choices?.[0]?.message?.content?.trim();
            if (extracted) {
              const parsedReply = extractActionableImageCommand(extracted);
              suggestedTaoAnhPrompt = parsedReply.suggestedCommand;
              replyText = parsedReply.cleanReply;
              consultModelUsed = gwJson.model || gwModel || 'ToanTrung AI';
              liveChatSucceeded = true;
              break;
            }
          } else {
            const errBody = await gwRes.text().catch(() => '');
            lastGatewayErr = `Gateway (${cleanBase}, model ${gwModel}): HTTP ${gwRes.status}${
              errBody ? ` — ${sanitizeUpstreamErr(errBody)}` : ''
            }`;
            if (gwRes.status === 401 || gwRes.status === 403) {
              break;
            }
          }
        } catch (err) {
          lastGatewayErr = `Gateway (${cleanBase}): ${
            err instanceof Error ? sanitizeUpstreamErr(err.message) : 'Lỗi kết nối mạng/timeout'
          }`;
        }
      }
      if (!liveChatSucceeded && lastGatewayErr) {
        liveChatErrors.push(lastGatewayErr);
      }
    } catch (err) {
      liveChatErrors.push(
        `Gateway: ${err instanceof Error ? sanitizeUpstreamErr(err.message) : 'Lỗi không xác định'}`
      );
    }
  };

  const tryGeminiLiveChat = async (): Promise<void> => {
    if (liveChatSucceeded || !geminiApiKey || input.simulateAiTimeout || isOfflineUnitTest) {
      return;
    }
    try {
      const asksAboutVisualImage =
        input.taskCode === 'brief_analyze' ||
        /nhìn\s*ảnh|xem\s*ảnh|phân\s*tích\s*ảnh|trong\s*bức\s*ảnh\s*này/i.test(input.prompt);
      const wantsImageAttachment =
        asksAboutVisualImage &&
        Boolean(
          activePhotoFileData &&
            activePhotoFileData.buffer.length > 0 &&
            activePhotoFileData.buffer.length < 5 * 1024 * 1024
        );

      const historyTurns: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
      for (const msg of rawHistory) {
        const role: 'user' | 'model' = msg.role === 'assistant' ? 'model' : 'user';
        const cleanText = msg.text.trim();
        if (!cleanText) continue;
        if (historyTurns.length === 0 && role === 'model') {
          continue;
        }
        const prev = historyTurns[historyTurns.length - 1];
        if (prev && prev.role === role) {
          prev.parts[0].text += `\n${cleanText}`;
        } else {
          historyTurns.push({ role, parts: [{ text: cleanText }] });
        }
      }
      if (historyTurns.length > 0 && historyTurns[historyTurns.length - 1].role === 'user') {
        historyTurns.pop();
      }

      const discoveredIds = (aiCfg.providers.google_imagen?.discoveredModels || [])
        .map((m) => m.id.replace(/^models\//, '').trim())
        .filter(Boolean);
      const discoveredGeminiFirst = [
        ...discoveredIds.filter((id) => id.startsWith('gemini-') && !isImageOnlyModelId(id)),
        ...discoveredIds.filter((id) => !id.startsWith('gemini-') && !isImageOnlyModelId(id)),
      ];

      const rawRequestedModel =
        input.modelId &&
        input.modelId !== 'toantrung-rules-v3' &&
        input.modelId !== 'toantrung-studio-v3' &&
        !isImageOnlyModelId(input.modelId)
          ? input.modelId.replace(/^models\//, '').trim()
          : '';

      const candidateModels = Array.from(
        new Set(
          [
            rawRequestedModel.startsWith('gemini-') || rawRequestedModel.startsWith('gemma-')
              ? rawRequestedModel
              : '',
            'gemini-2.5-flash',
            'gemini-3-flash-preview',
            ...discoveredGeminiFirst,
            'gemini-2.0-flash',
            'gemini-flash-lite-latest',
          ].filter(Boolean)
        )
      ).slice(0, 4);

      let rawAiText = '';
      let usedModelName = candidateModels[0] || 'gemini-3-flash-preview';
      let lastGeminiErr = '';

      for (const modelCandidate of candidateModels) {
        const isGemmaModel = modelCandidate.toLowerCase().startsWith('gemma-');
        const userPartsForModel: Array<
          | { text: string }
          | { inlineData: { mimeType: string; data: string } }
        > = [
          {
            text: isGemmaModel
              ? `[Hướng dẫn hệ thống: ${sysInstruction}]\n\nNgười dùng: ${input.prompt}`
              : input.prompt,
          },
        ];

        if (!isGemmaModel && wantsImageAttachment && activePhotoFileData) {
          userPartsForModel.push({
            inlineData: {
              mimeType: activePhotoFileData.mimeType.startsWith('image/')
                ? activePhotoFileData.mimeType
                : 'image/jpeg',
              data: activePhotoFileData.buffer.toString('base64'),
            },
          });
        }

        const payloadObj: Record<string, unknown> = {
          contents: [
            ...historyTurns,
            {
              role: 'user',
              parts: userPartsForModel,
            },
          ],
          generationConfig: {
            maxOutputTokens: 2048,
            temperature: 0.7,
          },
        };

        if (!isGemmaModel) {
          payloadObj.systemInstruction = {
            parts: [{ text: sysInstruction }],
          };
        }

        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          modelCandidate
        )}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;
        try {
          const gemRes = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payloadObj),
            signal: AbortSignal.timeout(12000),
          });
          if (gemRes.ok) {
            const gemJson = (await gemRes.json()) as {
              modelVersion?: string;
              candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
            };
            const extracted = gemJson.candidates?.[0]?.content?.parts
              ?.map((p) => p.text || '')
              .join('')
              .trim();
            if (extracted) {
              rawAiText = extracted;
              usedModelName = gemJson.modelVersion || modelCandidate;
              AiModelRegistryService.recordModelRuntimeObservation({
                providerId: 'google_imagen',
                modelId: modelCandidate,
                taskCode: 'brief_analyze',
                taskStatus: 'verified',
                statusDetail: `Phân tích brief/ảnh thành công (modelVersion=${usedModelName}).`,
              });
              break;
            }
          } else {
            const errBody = await gemRes.text().catch(() => '');
            lastGeminiErr = `Google Gemini (${modelCandidate}): HTTP ${gemRes.status}${
              errBody ? ` — ${sanitizeUpstreamErr(errBody)}` : ''
            }`;
            if (gemRes.status === 400 && /API_KEY_INVALID|API key not valid/i.test(errBody)) {
              break;
            }
            if (gemRes.status === 401 || gemRes.status === 403) {
              break;
            }
          }
        } catch (err) {
          lastGeminiErr = `Google Gemini (${modelCandidate}): ${
            err instanceof Error ? sanitizeUpstreamErr(err.message) : 'Lỗi kết nối mạng/timeout'
          }`;
        }
      }

      if (rawAiText) {
        const parsedReply = extractActionableImageCommand(rawAiText);
        suggestedTaoAnhPrompt = parsedReply.suggestedCommand;
        replyText = parsedReply.cleanReply;
        consultModelUsed = usedModelName;
        liveChatSucceeded = true;
      } else if (lastGeminiErr) {
        liveChatErrors.push(lastGeminiErr);
      }
    } catch (err) {
      liveChatErrors.push(
        `Google Gemini: ${err instanceof Error ? sanitizeUpstreamErr(err.message) : 'Lỗi không xác định'}`
      );
    }
  };

  if (preferGatewayChat) {
    await tryGatewayLiveChat();
    await tryGeminiLiveChat();
  } else {
    await tryGeminiLiveChat();
    await tryGatewayLiveChat();
  }

  if (
    !liveChatSucceeded &&
    !liveGrounding?.contextText &&
    liveChatErrors.length > 0 &&
    !isOfflineUnitTest &&
    !input.simulateAiTimeout
  ) {
    suggestedTaoAnhPrompt = undefined;
    replyText = [
      '⚠️ Không thể gọi API AI trò chuyện trực tiếp lúc này:',
      ...liveChatErrors.map((e) => `• ${e}`),
      '',
      '👉 Vui lòng bấm nút **Key** ở góc trên khung chat để kiểm tra hoặc nhập lại API Key hợp lệ (Google Gemini `AIza...` hoặc OpenRouter `sk-or-...` đúng Endpoint). Khi cần vẽ ảnh, hệ thống sẽ tự chuyển sang model tạo ảnh riêng.',
    ].join('\n');
    consultModelUsed = 'ToanTrung AI · Lỗi kết nối API ($0)';
  }

  if (!liveChatSucceeded && liveGrounding?.contextText) {
    suggestedTaoAnhPrompt = undefined;
    replyText = [
      `Dữ liệu thời gian thực vừa tra cứu từ Internet (${liveGrounding.sources.join(', ')}):`,
      '',
      liveGrounding.contextText,
    ].join('\n');
    consultModelUsed = `Live Web Search (${liveGrounding.sources.join(', ')})`;
  }

  const existingChat = currentMeta.chatMessages || [];
  const updatedChat: DesignChatMessageDto[] = [
    ...existingChat,
    {
      id: `msg-user-${Date.now()}`,
      role: 'user',
      text: input.prompt,
      timestamp: new Date().toISOString(),
      chatMode: 'consultant_free',
      attachedProductPhotos:
        attachedProductPhotosMeta.length > 0 ? attachedProductPhotosMeta : undefined,
    },
    {
      id: `msg-ai-consult-${Date.now() + 1}`,
      role: 'assistant',
      text: replyText,
      timestamp: new Date().toISOString(),
      chatMode: 'consultant_free',
      suggestedTaoAnhPrompt,
      modelUsed: consultModelUsed,
      durationSec: 0.3,
      cost: '$0.00',
      status: 'success',
    },
  ];

  const updatedMetadata: StoredMetadata = {
    ...currentMeta,
    placementQuad: input.placementQuad || currentMeta.placementQuad,
    chatMessages: updatedChat,
    designContext,
  };

  const nextScreenDims =
    requestType === 'banner'
      ? `${effectiveBannerW}x${effectiveBannerH}px`
      : `${effectiveWidthM.toFixed(2).replace('.', ',')} x ${effectiveHeightM.toFixed(2).replace('.', ',')} m`;

  await prisma.designRequest.update({
    where: { id: requestId },
    data: {
      screenDimensions: nextScreenDims,
      installPositionJson: JSON.stringify(updatedMetadata),
      version: { increment: 1 },
    },
  });

  bumpDomainRevisions(['design'], 'design_chat_consultant_reply');

  return {
    requestId,
    mode: 'consultant_free' as const,
    commandAction: 'CHAT' as const,
    versionNumber: latestVersionNumber ?? 1,
    versionId: latestVersionId,
    suggestedTaoAnhPrompt,
    chatMessages: updatedChat,
    designContext,
  };
}
