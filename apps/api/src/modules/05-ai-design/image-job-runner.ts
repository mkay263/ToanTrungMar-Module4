import { prisma, recordAiUsageAttempt } from '@toantrung/database';
import type {
  AiProviderId,
  ChatDesignRequestDto,
  DesignActiveJobDto,
  DesignChatMessageDto,
  DesignTaskCode,
  ProjectPhotoItemDto,
  SessionUserDto,
} from '@toantrung/contracts';
import { bumpDomainRevisions } from '../../core/cache/server-data-cache';
import {
  acquireDurableJobLease,
  releaseDurableJobLease,
} from '../../core/jobs/durable-lease';
import { upsertActionableNotification } from '../../core/notifications/service';
import {
  savePrivateBusinessFile,
  type readPrivateBusinessFile,
} from '../../core/storage/private-files.service';

type PrivateBusinessFileData = NonNullable<ReturnType<typeof readPrivateBusinessFile>>;
import {
  validateCommandReadiness,
  type RoutedCommandResult,
} from './command-router';
import type {
  CompositingProtectionMode,
  ProjectDesignContext,
} from './design-context';
import {
  activeDesignJobLocks,
  createDesignAssetVersionSafe,
  DAO_TAO_ANH_REGEX,
  DEFAULT_PLACEMENT_QUAD,
  DEFAULT_SHOWROOM_PHOTO,
  parseProjectMetadata,
  type StoredMetadata,
} from './design-mappers';
import {
  processBannerToTargetResolution,
  renderBrandLayoutOverlayOnImage,
  validateGeneratedImageBuffer,
} from './perspective-compositor';
import { AiDesignProviderFactory } from './providers';

interface MinimalExistingAssetVersion {
  id: number;
  versionNumber: number;
}

interface ExistingDesignRequestSnapshot {
  id: number;
  version: number;
  requestType: string;
  designStatus: string;
  ledCategory: string | null;
  aspectRatio: string | null;
  sitePhotoUrl: string | null;
  processingTimeMs: number | null;
  tokenCost: number | null;
  totalCostMicros: bigint | null;
  assetVersions: MinimalExistingAssetVersion[];
}

export async function executeDesignImagePipeline(params: {
  actor: SessionUserDto;
  requestId: number;
  existing: ExistingDesignRequestSnapshot;
  input: ChatDesignRequestDto;
  currentMeta: StoredMetadata;
  designContext: ProjectDesignContext;
  dbType: 'banner' | '3d_perspective';
  routeDecision: RoutedCommandResult;
  photosList: ProjectPhotoItemDto[];
  activePhotoObj: ProjectPhotoItemDto | undefined;
  activePhotoFileData: PrivateBusinessFileData | null;
  productReferencePhotoObjs: ProjectPhotoItemDto[];
  productReferenceBuffers: Array<{ buffer: Buffer; mimeType: string; name: string }>;
  attachedProductPhotosMeta: Array<{ id: string; name: string; url: string }>;
  requestedParentVerId: number | null;
  sourceVersionObj: MinimalExistingAssetVersion | null;
  sourceImageOrigin: 'version' | 'survey_photo' | 'none';
  resolvedInputAssetIds: string[];
  effectiveWidthM: number;
  effectiveHeightM: number;
  effectiveBannerW: number;
  effectiveBannerH: number;
  effectivePitch: string;
  effectiveStyle: 'flat' | 'curved' | 'corner_90';
  nextVersionNumber: number;
}) {
  const {
    actor,
    requestId,
    existing,
    input,
    currentMeta,
    designContext,
    dbType,
    routeDecision,
    photosList,
    activePhotoObj,
    activePhotoFileData,
    productReferencePhotoObjs,
    productReferenceBuffers,
    attachedProductPhotosMeta,
    requestedParentVerId,
    sourceVersionObj,
    sourceImageOrigin,
    resolvedInputAssetIds,
    effectiveWidthM,
    effectiveHeightM,
    effectiveBannerW,
    effectiveBannerH,
    effectivePitch,
    effectiveStyle,
    nextVersionNumber,
  } = params;

  // 4. Validate Readiness before calling Image API:
  const hasSurveyPhoto = Boolean(
    photosList.length > 0 ||
      existing.sitePhotoUrl ||
      input.selectedPhotoUrl ||
      sourceVersionObj
  );
  const effectiveQuad =
    input.placementQuad ||
    currentMeta.placementQuad ||
    designContext.fields.placementQuad ||
    DEFAULT_PLACEMENT_QUAD;
  const hasPlacementQuad = Boolean(effectiveQuad?.topLeft && effectiveQuad?.bottomRight);

  // Never silently convert @TaoAnh / @SuaAnh missing a source image into GENERATE_BANNER;
  // validateCommandReadiness below will ask the user to upload/select a source image.
  const effectiveDbType: 'banner' | '3d_perspective' =
    routeDecision.action === 'GENERATE_BANNER' ? 'banner' : dbType;

  const readiness = validateCommandReadiness({
    routed: routeDecision,
    hasSurveyPhoto,
    hasPlacementQuad,
    placementQuad: effectiveQuad,
    widthMm: Math.round(effectiveWidthM * 1000),
    heightMm: Math.round(effectiveHeightM * 1000),
    pixelPitch: effectivePitch,
    bannerWidthPx: effectiveBannerW,
    bannerHeightPx: effectiveBannerH,
    bannerBriefFromContext: designContext.fields.bannerContent || input.prompt,
  });

  if (!readiness.canExecuteImmediately && readiness.clarificationReply) {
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
        id: `msg-ai-missing-${Date.now() + 1}`,
        role: 'assistant',
        text: readiness.clarificationReply,
        timestamp: new Date().toISOString(),
        chatMode: 'consultant_free',
        modelUsed: 'Command Router Validator',
        durationSec: 0.05,
        cost: '$0.00',
        status: 'success',
      },
    ];

    const updatedMetadata: StoredMetadata = {
      ...currentMeta,
      chatMessages: updatedChat,
      designContext,
    };

    await prisma.designRequest.update({
      where: { id: requestId },
      data: {
        installPositionJson: JSON.stringify(updatedMetadata),
        version: { increment: 1 },
      },
    });

    bumpDomainRevisions(['design'], 'design_chat_clarification');

    return {
      requestId,
      mode: 'consultant_free' as const,
      commandAction: routeDecision.action,
      missingFields: readiness.missingFields,
      versionNumber: existing.assetVersions[0]?.versionNumber ?? 1,
      versionId: existing.assetVersions[0]?.id,
      chatMessages: updatedChat,
      designContext,
    };
  }

  // 5. Resolve Image-Capable Model
  let effectiveImageModelId = input.modelId;
  if (effectiveImageModelId && AiDesignProviderFactory.isChatOnlyModel(effectiveImageModelId)) {
    if (input.chatMode === 'image_generator') {
      const { config: imgCfg } = AiDesignProviderFactory.getCatalog();
      const targetPid = (input.providerId || imgCfg.defaultProviderId || 'google_imagen') as AiProviderId;
      const imgModels = (imgCfg.providers[targetPid]?.discoveredModels || [])
        .map((m) => m.id)
        .filter((id) => id && !AiDesignProviderFactory.isChatOnlyModel(id));
      const rankImageModel = (id: string): number => {
        const l = id.toLowerCase();
        if (l.includes('gpt-image-2.5')) return 0;
        if (l.includes('gpt-image-2')) return 1;
        if (l.includes('gpt-image-1')) return 2;
        if (l.includes('gemini-2.5-flash-image') || l.includes('imagen')) return 3;
        return 4;
      };
      const bestDiscoveredImg = [...imgModels].sort((a, b) => rankImageModel(a) - rankImageModel(b))[0];
      effectiveImageModelId =
        bestDiscoveredImg ||
        (targetPid === 'google_imagen'
          ? 'gemini-2.5-flash-image'
          : targetPid === 'openai_dalle'
            ? 'gpt-image-1'
            : targetPid === 'custom_endpoint'
              ? 'gpt-image-2.5'
              : 'toantrung-studio-v3');
    } else {
      throw new Error(
        `MODEL_NOT_IMAGE_CAPABLE: Model "${effectiveImageModelId}" chỉ hỗ trợ Chat/Phân tích brief & ảnh, không hỗ trợ xuất file ảnh. Vui lòng chọn IMAGE MODEL phù hợp.`
      );
    }
  }

  const effectiveTaskCode: DesignTaskCode =
    input.taskCode === 'design_edit'
      ? 'design_edit'
      : effectiveDbType === 'banner'
        ? 'banner_generate'
        : input.taskCode || 'perspective_compose';

  if (
    input.bannerMode === 'with_product' &&
    effectiveTaskCode === 'banner_generate' &&
    productReferenceBuffers.length === 0
  ) {
    throw new Error(
      'MISSING_PRODUCT_REFERENCE_IMAGE: Luồng "Tạo Banner ghép SP" yêu cầu chọn ít nhất 1 ảnh sản phẩm từ Kho SP Cty. Nếu muốn tạo banner thuần chữ không dùng ảnh SP, hãy chuyển sang luồng "Banner thuần Prompt".'
    );
  }

  if (
    effectiveTaskCode === 'design_edit' &&
    (!activePhotoFileData || activePhotoFileData.buffer.length === 0) &&
    productReferenceBuffers.length === 0
  ) {
    throw new Error(
      'MISSING_REFERENCE_IMAGE_BUFFER: Tác vụ Chỉnh sửa thiết kế đang có yêu cầu chọn 1 phiên bản ảnh cũ hoặc đính kèm ảnh tham chiếu gốc để gửi vào /images/edits.'
    );
  }

  // MODE 2: IMAGE GENERATION (@taoanh -> GENERATE_SCENE | @taobanner -> GENERATE_BANNER)
  const existingLock = activeDesignJobLocks.get(requestId);
  if (existingLock) {
    throw new Error(
      `Dự án #${requestId} đang có tiến trình sinh ảnh AI chạy nền (${existingLock.jobId}). Vui lòng chờ hoàn tất trước khi gửi yêu cầu tiếp.`
    );
  }

  const durableLease = await acquireDurableJobLease({
    jobKey: `m05_design_${requestId}`,
    leaseTtlMs: 90_000,
    checkpointNote: input.idempotencyKey || 'image_gen',
  });
  if (!durableLease.acquired) {
    throw new Error(
      `Dự án #${requestId} đang có tiến trình sinh ảnh AI chạy trên worker khác (${durableLease.existingLease?.ownerId || 'worker'}). Vui lòng chờ hoàn tất.`
    );
  }

  const cleanImagePrompt =
    routeDecision.cleanInstruction ||
    input.prompt.replace(DAO_TAO_ANH_REGEX, '').trim() ||
    designContext.fields.bannerContent ||
    input.prompt;

  const normalizedProviderId = (
    input.providerId === 'flux_pro'
      ? 'flux_bfl'
      : input.providerId === 'custom_http'
        ? 'custom_endpoint'
        : input.providerId
  ) as
    | 'google_imagen'
    | 'openai_dalle'
    | 'flux_bfl'
    | 'stability_ai'
    | 'custom_endpoint'
    | 'local_sandbox'
    | undefined;

  const effectiveCompositingMode: CompositingProtectionMode =
    input.compositingMode ||
    designContext.fields.compositingMode ||
    currentMeta.compositingMode ||
    'STRICT';

  const runningJob: DesignActiveJobDto = {
    jobId: `job-${requestId}-v${nextVersionNumber}-${Date.now()}`,
    status: 'running',
    action: effectiveDbType === 'banner' ? 'GENERATE_BANNER' : 'GENERATE_SCENE',
    providerId: normalizedProviderId || 'google_imagen',
    modelId: effectiveImageModelId || 'auto',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    resultVersionNo: null,
    fallbackUsed: false,
    idempotencyKey: input.idempotencyKey ?? null,
    message: 'Đang chuẩn bị dữ liệu và gửi yêu cầu tới AI...',
  };

  activeDesignJobLocks.set(requestId, { jobId: runningJob.jobId, startedAt: Date.now() });

  await prisma.designRequest.update({
    where: { id: requestId },
    data: {
      designStatus: 'ai_drafting',
      installPositionJson: JSON.stringify({
        ...currentMeta,
        placementQuad: effectiveQuad,
        designContext,
        activeJob: runningJob,
      }),
    },
  });
  bumpDomainRevisions(['design'], 'design_job_started');

  const updateRunningJobStage = async (stageMessage: string) => {
    try {
      const latestRow = await prisma.designRequest.findUnique({
        where: { id: requestId },
        select: { installPositionJson: true },
      });
      const latestMeta = parseProjectMetadata(latestRow?.installPositionJson ?? null);
      if (latestMeta.activeJob?.jobId !== runningJob.jobId) return;
      latestMeta.activeJob = {
        ...latestMeta.activeJob,
        message: stageMessage,
      };
      await prisma.designRequest.update({
        where: { id: requestId },
        data: { installPositionJson: JSON.stringify(latestMeta) },
      });
    } catch {
      // non-fatal stage progress update
    }
  };

  let jobFailurePersisted = false;

  const markActiveJobFailed = async (errMessage: string, fallbackUsed = false) => {
    if (jobFailurePersisted) return;
    jobFailurePersisted = true;
    const failedJob: DesignActiveJobDto = {
      ...runningJob,
      status: 'failed',
      finishedAt: new Date().toISOString(),
      fallbackUsed,
      message: errMessage,
    };
    const latestRow = await prisma.designRequest.findUnique({
      where: { id: requestId },
      include: { assetVersions: { take: 1, select: { id: true } } },
    });
    const latestMeta = parseProjectMetadata(latestRow?.installPositionJson ?? null);
    const existingChat = latestMeta.chatMessages || currentMeta.chatMessages || [];
    const failMsgId = `msg-ai-fail-${runningJob.jobId}`;
    const alreadyLogged = existingChat.some((m) => m.id === failMsgId);
    const updatedChat: DesignChatMessageDto[] = alreadyLogged
      ? existingChat
      : [
          ...existingChat,
          {
            id: `msg-user-fail-${runningJob.jobId}`,
            role: 'user',
            text: input.prompt,
            timestamp: new Date().toISOString(),
            chatMode: 'image_generator',
            attachedProductPhotos:
              attachedProductPhotosMeta.length > 0 ? attachedProductPhotosMeta : undefined,
          },
          {
            id: failMsgId,
            role: 'assistant',
            text: `⚠️ Không thể tạo ảnh (${errMessage}). Hệ thống giữ nguyên phiên bản hiện tại và không tự tạo lại ảnh khi tác vụ gặp lỗi.`,
            timestamp: new Date().toISOString(),
            chatMode: 'image_generator',
            modelUsed: runningJob.modelId || 'Cloud AI',
            cost: '$0.00',
            status: 'failed',
          },
        ];
    await prisma.designRequest
      .update({
        where: { id: requestId },
        data: {
          designStatus: latestRow?.assetVersions?.length ? 'ai_drafted' : latestRow?.designStatus || 'pending',
          installPositionJson: JSON.stringify({
            ...latestMeta,
            chatMessages: updatedChat,
            activeJob: failedJob,
          }),
        },
      })
      .catch(() => null);
    await upsertActionableNotification({
      userId: actor.id,
      title: `Sinh ảnh thiết kế #${requestId} chưa thành công`,
      summary: errMessage,
      category: 'Thiết kế AI',
      actionLabel: 'Kiểm tra dự án',
      actionUrl: `/design?projectId=${requestId}`,
      requiredPermission: 'AI_DESIGN',
    }).catch(() => null);
    bumpDomainRevisions(['design', 'notifications'], 'design_job_failed');
  };

  const executeImageGenerationCore = async () => {
    await updateRunningJobStage(`Đang gọi nhà cung cấp AI (${runningJob.modelId})...`);

    let providerResult: Awaited<ReturnType<typeof AiDesignProviderFactory.executePerspectiveWithFallback>>;
    try {
      providerResult =
        effectiveDbType === '3d_perspective'
          ? await AiDesignProviderFactory.executePerspectiveWithFallback(
              {
                workflow: 'perspective_3d',
                prompt: cleanImagePrompt,
                referenceImageUrl:
                  input.selectedPhotoUrl ||
                  activePhotoObj?.url ||
                  existing.sitePhotoUrl ||
                  DEFAULT_SHOWROOM_PHOTO,
                referenceImageBuffer: activePhotoFileData?.buffer,
                referenceImageMimeType: activePhotoFileData?.mimeType,
                productReferenceBuffers:
                  productReferenceBuffers.length > 0 ? productReferenceBuffers : undefined,
                placementQuad: effectiveQuad,
                compositingMode: effectiveCompositingMode,
                productSpec: {
                  productCode: currentMeta.productSpec?.productCode || 'LED_INDOOR',
                  productName:
                    input.referenceProductName ||
                    productReferencePhotoObjs[0]?.name ||
                    existing.ledCategory ||
                    'Màn hình LED Indoor',
                  pitch: effectivePitch,
                  screenStyle: effectiveStyle,
                },
                dimensions: {
                  widthM: effectiveWidthM,
                  heightM: effectiveHeightM,
                  aspectRatio: input.aspectRatio || existing.aspectRatio || '16:9',
                },
                quality: input.quality || 'draft',
                modelId: effectiveImageModelId,
                idempotencyKey:
                  input.idempotencyKey ||
                  `chat-design-${requestId}-v${nextVersionNumber}-${Date.now()}`,
                simulateTimeout: input.simulateAiTimeout,
                disableLocalFallback:
                  input.disableLocalFallback || effectiveTaskCode === 'design_edit',
                requireReferenceEdit: effectiveTaskCode === 'design_edit',
              },
              normalizedProviderId
            )
          : await AiDesignProviderFactory.executeBannerWithFallback(
              {
                workflow: 'banner',
                prompt: cleanImagePrompt,
                referenceImageBuffer:
                  effectiveTaskCode === 'design_edit' ? activePhotoFileData?.buffer : undefined,
                referenceImageMimeType:
                  effectiveTaskCode === 'design_edit' ? activePhotoFileData?.mimeType : undefined,
                productReferenceBuffers:
                  productReferenceBuffers.length > 0 ? productReferenceBuffers : undefined,
                sourceVersionId: requestedParentVerId,
                dimensions: {
                  widthPx: effectiveBannerW,
                  heightPx: effectiveBannerH,
                  aspectRatio: input.aspectRatio || existing.aspectRatio || '16:9',
                },
                quality: input.quality || 'draft',
                modelId: effectiveImageModelId,
                idempotencyKey:
                  input.idempotencyKey ||
                  `chat-banner-${requestId}-v${nextVersionNumber}-${Date.now()}`,
                simulateTimeout: input.simulateAiTimeout,
                disableLocalFallback:
                  input.disableLocalFallback || effectiveTaskCode === 'design_edit',
                requireReferenceEdit: effectiveTaskCode === 'design_edit',
              },
              normalizedProviderId
            );
    } catch (execErr) {
      const msg = execErr instanceof Error ? execErr.message : 'Lỗi kết xuất hình ảnh AI.';
      await markActiveJobFailed(msg);
      throw execErr;
    }

    if (Array.isArray(providerResult.failedCloudAttempts)) {
      for (let idx = 0; idx < providerResult.failedCloudAttempts.length; idx++) {
        const attempt = providerResult.failedCloudAttempts[idx];
        await recordAiUsageAttempt(prisma, {
          idempotencyKey: `${runningJob.jobId}-cloud-fail-${idx}-${attempt.provider}`,
          attemptNumber: idx + 1,
          providerRequestId: `${attempt.provider}-${requestId}-v${nextVersionNumber}-fail`,
          moduleCode: '05-ai-design',
          taskType: effectiveDbType,
          userId: actor.id,
          designRequestId: requestId,
          modelName: attempt.modelUsed,
          promptTokens: null,
          completionTokens: null,
          totalTokens: null,
          costMicros: null,
          durationMs: attempt.durationMs ?? null,
          status: 'failed',
          errorMessage: attempt.errorMessage || attempt.errorCode || 'Cloud AI image generation failed',
        }).catch(() => null);
      }
    }

    if (providerResult.status === 'timeout' || input.simulateAiTimeout) {
      await recordAiUsageAttempt(prisma, {
        idempotencyKey: `chat-design-timeout-${requestId}-v${nextVersionNumber}-${Date.now()}`,
        attemptNumber: nextVersionNumber,
        moduleCode: '05-ai-design',
        taskType: effectiveDbType,
        userId: actor.id,
        designRequestId: requestId,
        modelName: providerResult.modelUsed || 'imagen-3.0-generate-002',
        promptTokens: null,
        completionTokens: null,
        totalTokens: null,
        costMicros: null,
        durationMs: providerResult.durationMs,
        status: 'timeout',
        errorMessage: 'Hệ thống AI dựng ảnh quá thời gian phản hồi (UC06 E1).',
      });
      await markActiveJobFailed('Kết nối AI quá thời gian phản hồi (UC06 E1).');
      throw new Error(
        'Kết nối hệ thống AI quá thời gian phản hồi (UC06 E1). Phiên bản hiện tại vẫn được bảo toàn an toàn.'
      );
    }

    let imageValidation = validateGeneratedImageBuffer(providerResult.imageBuffer);

    if (
      (providerResult.status === 'failed' || !imageValidation.isValid) &&
      input.clientRenderedBase64
    ) {
      try {
        const clientBuf = Buffer.from(input.clientRenderedBase64, 'base64');
        const clientCheck = validateGeneratedImageBuffer(clientBuf);
        if (clientCheck.isValid) {
          providerResult.imageBuffer = clientBuf;
          providerResult.mimeType = clientCheck.detectedMimeType || 'image/jpeg';
          providerResult.status = 'success';
          providerResult.fallbackNotice =
            providerResult.fallbackNotice ||
            'Đã kết xuất qua Studio Engine với bố cục & ảnh tham chiếu chất lượng cao.';
          imageValidation = clientCheck;
        }
      } catch {
        // keep original validation state
      }
    }

    if (providerResult.status === 'failed' || !imageValidation.isValid) {
      const latestRow = await prisma.designRequest.findUnique({
        where: { id: requestId },
        include: { assetVersions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
      });
      const latestMeta = parseProjectMetadata(latestRow?.installPositionJson ?? null);
      const existingChat = latestMeta.chatMessages || currentMeta.chatMessages || [];
      const explainText = providerResult.errorMessage?.startsWith('FREE_TIER_IMAGE_LIMIT_0')
        ? [
            `⚠️ **Giữ nguyên ảnh gốc của bạn (Không tự ý nhảy sang ảnh giả lập):**`,
            `• Mã **API Key Gmail Miễn phí ($0)** của Google AI Studio hiện được Google mở miễn phí cho **Chat & Nhìn ảnh (Vision)**, nhưng khóa hạn mức **\`limit: 0\`** đối với tính năng **Tạo/Sửa xuất ra file ảnh mới** (\`gemini-3.1-flash-image\` / \`imagen-3\`).`,
            `• Để AI tự động vẽ/chỉnh sửa trực tiếp ra file ảnh mới (thêm/bớt vật thể trong ảnh), bạn cần bật **Billing Tier 1** trên Google AI Studio hoặc gắn Key **OpenAI (\`gpt-image-1\`) / FLUX.1 Pro** trong mục **Setting**.`,
            `• Nếu bạn chỉ muốn **ghép khung màn hình LED 3D Toàn Trung** vào điểm chạm trên bức ảnh này, hãy gõ: \`@TaoAnh: Ghép màn hình LED vào điểm chạm\`.`,
          ].join('\n')
        : `Không thể xuất ảnh mới từ AI (${providerResult.errorMessage || imageValidation.errorMessage || 'AI chỉ trả về văn bản hoặc thiếu dữ liệu ảnh hợp lệ'}). Hệ thống không tạo phiên bản lỗi và giữ nguyên bức ảnh hiện tại của bạn trên màn hình.`;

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
          id: `msg-ai-limit-${Date.now() + 1}`,
          role: 'assistant',
          text: explainText,
          timestamp: new Date().toISOString(),
          chatMode: 'consultant_free',
          modelUsed: providerResult.modelUsed || 'Google Gemini API',
          durationSec: Number((providerResult.durationMs / 1000).toFixed(2)),
          cost: '$0.00',
          status: 'failed',
        },
      ];

      const errSummary =
        providerResult.errorMessage ||
        imageValidation.errorMessage ||
        'Không sinh được ảnh từ Cloud AI.';

      const updatedMetadata: StoredMetadata = {
        ...latestMeta,
        placementQuad: effectiveQuad,
        chatMessages: updatedChat,
        designContext,
        activeJob: {
          ...runningJob,
          status: 'failed',
          finishedAt: new Date().toISOString(),
          message: errSummary,
        },
      };

      await prisma.designRequest.update({
        where: { id: requestId },
        data: {
          designStatus: latestRow?.assetVersions?.length ? 'ai_drafted' : latestRow?.designStatus || 'pending',
          installPositionJson: JSON.stringify(updatedMetadata),
          version: { increment: 1 },
        },
      });
      await upsertActionableNotification({
        userId: actor.id,
        title: `Sinh ảnh thiết kế #${requestId} chưa thành công`,
        summary: errSummary,
        category: 'Thiết kế AI',
        actionLabel: 'Kiểm tra dự án',
        actionUrl: `/design?projectId=${requestId}`,
        requiredPermission: 'AI_DESIGN',
      }).catch(() => null);
      bumpDomainRevisions(['design', 'notifications'], 'design_job_failed_validation');

      return {
        requestId,
        mode: 'consultant_free' as const,
        freeTierImageBlocked: true,
        errorReason: providerResult.errorMessage || imageValidation.errorMessage,
        versionNumber: existing.assetVersions[0]?.versionNumber ?? 1,
        versionId: existing.assetVersions[0]?.id,
        chatMessages: updatedChat,
        designContext,
      };
    }

    await updateRunningJobStage('Đang kiểm định chất lượng ảnh & lưu phiên bản...');

    let finalBufferToSave = providerResult.imageBuffer;
    let finalMimeToSave =
      imageValidation.detectedMimeType || providerResult.mimeType || 'image/png';

    if (
      input.clientRenderedBase64 &&
      (normalizedProviderId === 'local_sandbox' || Boolean(providerResult.fallbackNotice))
    ) {
      try {
        const clientBuf = Buffer.from(input.clientRenderedBase64, 'base64');
        const clientCheck = validateGeneratedImageBuffer(clientBuf);
        if (clientCheck.isValid) {
          finalBufferToSave = clientBuf;
          finalMimeToSave = clientCheck.detectedMimeType || 'image/jpeg';
        }
      } catch {
        // keep providerResult.imageBuffer
      }
    }

    let bannerTypographyWarning: string | null = null;
    let bannerResizeExplanation: string | null = null;
    let curvedDistortionWarning: string | null = null;
    let layoutOverlayApplied = false;
    let layoutOverlayNote: string | null = null;

    if (effectiveDbType === 'banner') {
      if (providerResult.provider !== 'local_sandbox' && !input.applyLayoutOverlay) {
        bannerTypographyWarning =
          '⚠️ Lưu ý kiểm tra nội dung chữ trên Banner: Vui lòng kiểm tra kỹ chính tả tiếng Việt, font chữ và thông điệp trước khi bấm Phê duyệt.';
        bannerResizeExplanation = `Giữ nguyên ảnh độ phân giải gốc từ Cloud AI (${providerResult.modelUsed || 'Cloud AI'}) cho tỷ lệ ${input.aspectRatio || existing.aspectRatio || '16:9'}.`;
      } else {
        const bannerProcessed = processBannerToTargetResolution({
          sourceBuffer: finalBufferToSave,
          sourceMimeType: finalMimeToSave,
          targetWidthPx: effectiveBannerW,
          targetHeightPx: effectiveBannerH,
          prompt: cleanImagePrompt,
        });
        finalBufferToSave = bannerProcessed.imageBuffer;
        bannerTypographyWarning = bannerProcessed.typographyWarning;
        bannerResizeExplanation = bannerProcessed.resizeExplanation;
        if (input.applyLayoutOverlay) {
          const overlaid = renderBrandLayoutOverlayOnImage({
            sourceBuffer: finalBufferToSave,
            brandPrimaryColor: currentMeta.designBrief?.brandPrimaryColor || input.designBrief?.brandPrimaryColor,
            headlineText: currentMeta.designBrief?.headlineText || input.designBrief?.headlineText,
            ctaText: currentMeta.designBrief?.ctaText || input.designBrief?.ctaText,
            websiteDomain: currentMeta.websiteDomain || input.designBrief?.websiteDomain,
          });
          finalBufferToSave = overlaid.imageBuffer;
          layoutOverlayApplied = overlaid.applied;
          layoutOverlayNote = overlaid.overlayNote;
        }
      }
    } else if (effectiveStyle === 'curved') {
      curvedDistortionWarning =
        'Cấu hình màn hình LED cong (Curved): Phép biến đổi mặt phẳng 4 góc chỉ là xấp xỉ; cần kiểm tra biến dạng phi phẳng theo bán kính cong thực tế.';
    }

    const verifiedBeforeSave = validateGeneratedImageBuffer(finalBufferToSave);
    const safeMimeForSave = verifiedBeforeSave.detectedMimeType || finalMimeToSave || 'image/png';
    const safeExtForSave =
      safeMimeForSave === 'image/jpeg'
        ? '.jpg'
        : safeMimeForSave === 'image/webp'
          ? '.webp'
          : '.png';

    const savedFile = savePrivateBusinessFile({
      bucket: 'design',
      prefix: `ai-draft-req-${requestId}-v${nextVersionNumber}`,
      fileBuffer: finalBufferToSave,
      declaredMimeType: safeMimeForSave,
      originalFileName: `ai-draft-req-${requestId}-v${nextVersionNumber}${safeExtForSave}`,
    });

    const hasActualTokens = providerResult.tokensActual !== false && providerResult.totalTokens > 0;
    const aiLog = await recordAiUsageAttempt(prisma, {
      idempotencyKey:
        input.idempotencyKey || `chat-design-run-${requestId}-v${nextVersionNumber}-${Date.now()}`,
      attemptNumber: nextVersionNumber,
      providerRequestId: `${providerResult.provider}-${requestId}-v${nextVersionNumber}`,
      moduleCode: '05-ai-design',
      taskType: effectiveDbType,
      userId: actor.id,
      designRequestId: requestId,
      modelName: providerResult.modelUsed,
      promptTokens: hasActualTokens ? providerResult.promptTokens : null,
      completionTokens: hasActualTokens ? providerResult.completionTokens : null,
      totalTokens: hasActualTokens ? providerResult.totalTokens : null,
      costMicros: providerResult.costMicros > 0n ? providerResult.costMicros : null,
      costCurrency: providerResult.costCurrency,
      durationMs: providerResult.durationMs,
      status: 'success',
    });

    const savedFileMeta = validateGeneratedImageBuffer(finalBufferToSave);

    const isLocalStudioOutput =
      Boolean(providerResult.isLocalFallback) || providerResult.provider === 'local_sandbox';
    const generationOrigin: 'CLOUD_AI' | 'AI_PLUS_LAYOUT' | 'LOCAL_COMPOSITE_FALLBACK' =
      isLocalStudioOutput
        ? 'LOCAL_COMPOSITE_FALLBACK'
        : layoutOverlayApplied
          ? 'AI_PLUS_LAYOUT'
          : 'CLOUD_AI';

    const statelessBranchingEnabled = input.statelessBranching !== false;
    const omittedHistoryMessagesCount = statelessBranchingEnabled
      ? (currentMeta.chatMessages || []).length
      : 0;
    const omittedSiblingVersionsCount =
      statelessBranchingEnabled && sourceVersionObj
        ? existing.assetVersions.filter(
            (v) => v.versionNumber > sourceVersionObj.versionNumber
          ).length
        : 0;

    const createdVersion = await createDesignAssetVersionSafe(requestId, (versionNumber) => ({
      designRequestId: requestId,
      versionNumber,
      versionType: 'ai_draft',
      storageObjectKey: savedFile.storageObjectKey,
      mimeType: savedFile.mimeType,
      fileSizeBytes: savedFile.fileSizeBytes,
      promptUsed: input.prompt,
      parametersJson: JSON.stringify({
        regeneratedFromVersion: existing.version,
        sourceOrigin: sourceImageOrigin,
        generationOrigin,
        statelessBranching: statelessBranchingEnabled,
        promptApproved: Boolean(input.promptApproved),
        omittedHistoryMessagesCount,
        omittedSiblingVersionsCount,
        taskCode: effectiveTaskCode,
        taskId: runningJob.jobId,
        inputAssetIds: resolvedInputAssetIds,
        parentVersionId: requestedParentVerId,
        requestedModel: providerResult.requestedModel || input.modelId || providerResult.modelUsed,
        reportedModel: providerResult.reportedModel ?? null,
        reportedModelNote: providerResult.reportedModelNote ?? null,
        costState: providerResult.costState || 'unknown',
        tokensActual: Boolean(providerResult.tokensActual),
        isLocalFallback: Boolean(providerResult.isLocalFallback),
        sourcePhotoId: activePhotoObj?.id ?? null,
        referenceSitePhotoId: activePhotoObj?.id ?? null,
        referenceProductPhotoIds: productReferencePhotoObjs.map((p) => p.id),
        sourceVersionId: sourceVersionObj?.id ?? null,
        effectivePrompt: cleanImagePrompt,
        actualWidthPx: savedFileMeta.widthPx,
        actualHeightPx: savedFileMeta.heightPx,
        sha256: savedFile.sha256,
        compositingMode: effectiveCompositingMode,
        placementQuad: effectiveQuad,
        screenDimensionsMm:
          currentMeta.screenWidthM || effectiveDbType === '3d_perspective'
            ? {
                widthMm: Math.round(effectiveWidthM * 1000),
                heightMm: Math.round(effectiveHeightM * 1000),
              }
            : undefined,
        bannerResolutionPx:
          effectiveDbType === 'banner'
            ? { widthPx: effectiveBannerW, heightPx: effectiveBannerH }
            : undefined,
        curvedDistortionWarning,
        bannerResizeExplanation,
        bannerTypographyWarning,
        layoutOverlayNote,
        quality: input.quality,
        providerId: providerResult.provider,
        modelUsed: providerResult.modelUsed,
      }),
      aiUsageLogId: aiLog.log.id,
      uploadedByUserId: actor.id,
      isApprovedFinal: false,
    }));

    designContext.fields.activeVersionId = createdVersion.id;

    const extraNotices: string[] = [];
    if (providerResult.fallbackNotice) {
      extraNotices.push(`• ⚠️ ${providerResult.fallbackNotice}`);
    }
    if (statelessBranchingEnabled && sourceVersionObj) {
      const siblingPart =
        omittedSiblingVersionsCount > 0
          ? ` & ${omittedSiblingVersionsCount} bản nhánh sau`
          : '';
      extraNotices.push(
        `• 🌿 Rẽ nhánh sạch từ v${sourceVersionObj.versionNumber}: Chỉ gửi Ảnh v${sourceVersionObj.versionNumber} + Lệnh mới (đã bỏ qua ${omittedHistoryMessagesCount} tin nhắn cũ${siblingPart} để tiết kiệm token & tránh xung đột lệnh).`
      );
    }
    if (effectiveDbType === 'banner') {
      if (bannerResizeExplanation) extraNotices.push(`• 📐 ${bannerResizeExplanation}`);
      if (bannerTypographyWarning) extraNotices.push(`• ${bannerTypographyWarning}`);
    } else {
      extraNotices.push(
        `• 🛡️ Chế độ bảo vệ nền: **${effectiveCompositingMode}** (giữ nguyên toạ độ 4 góc & kích thước ${Math.round(effectiveWidthM * 1000)}×${Math.round(effectiveHeightM * 1000)}mm).`
      );
      if (curvedDistortionWarning) extraNotices.push(`• ⚠️ ${curvedDistortionWarning}`);
    }

    const latestRowAfter = await prisma.designRequest.findUnique({ where: { id: requestId } });
    const latestMetaAfter = parseProjectMetadata(latestRowAfter?.installPositionJson ?? null);
    const existingChat = latestMetaAfter.chatMessages || currentMeta.chatMessages || [];
    const updatedChat: DesignChatMessageDto[] = [
      ...existingChat,
      {
        id: `msg-user-${Date.now()}`,
        role: 'user',
        text: input.prompt,
        timestamp: new Date().toISOString(),
        chatMode: 'image_generator',
        attachedProductPhotos:
          attachedProductPhotosMeta.length > 0 ? attachedProductPhotosMeta : undefined,
      },
      {
        id: `msg-ai-${Date.now() + 1}`,
        role: 'assistant',
        text: [
          isLocalStudioOutput
            ? `Đã dựng bản phối cảnh kỹ thuật nội bộ (v${createdVersion.versionNumber} · Studio Engine ${providerResult.modelUsed}) và cập nhật lên màn hình chính.`
            : `Đã kết xuất phiên bản thiết kế Cloud AI (v${createdVersion.versionNumber} · ${providerResult.modelUsed}) và cập nhật lên màn hình chính.`,
          ...extraNotices,
        ].join('\n'),
        timestamp: new Date().toISOString(),
        chatMode: 'image_generator',
        versionNumber: createdVersion.versionNumber,
        versionId: createdVersion.id,
        providerId: providerResult.provider,
        modelUsed: providerResult.modelUsed,
        durationSec: Number((providerResult.durationMs / 1000).toFixed(2)),
        tokenUsed: providerResult.totalTokens,
        cost: `$${(Number(providerResult.costMicros) / 1_000_000).toFixed(3)}`,
        status: 'success',
      },
    ];

    const processedKeys = { ...(latestMetaAfter.processedIdempotencyKeys || currentMeta.processedIdempotencyKeys || {}) };
    if (input.idempotencyKey) {
      processedKeys[input.idempotencyKey] = {
        versionId: createdVersion.id,
        versionNumber: createdVersion.versionNumber,
        timestamp: new Date().toISOString(),
      };
    }

    const completedJob: DesignActiveJobDto = {
      ...runningJob,
      status: 'succeeded',
      providerId: providerResult.provider,
      modelId: providerResult.modelUsed,
      finishedAt: new Date().toISOString(),
      resultVersionNo: createdVersion.versionNumber,
      fallbackUsed: Boolean(providerResult.isLocalFallback),
      message: providerResult.fallbackNotice || 'Hoàn tất kết xuất bản thiết kế.',
    };

    const updatedMetadata: StoredMetadata = {
      ...currentMeta,
      ...latestMetaAfter,
      placementQuad: effectiveQuad,
      chatMessages: updatedChat,
      designContext,
      activeJob: completedJob,
      processedIdempotencyKeys: processedKeys,
    };

    const baseRowForTotals = latestRowAfter || existing;
    const newTotalTokens =
      (baseRowForTotals.tokenCost ?? 0) + (hasActualTokens ? providerResult.totalTokens : 0);
    const newTotalCostMicros = (baseRowForTotals.totalCostMicros ?? 0n) + providerResult.costMicros;

    await prisma.designRequest.update({
      where: { id: requestId },
      data: {
        prompt: input.prompt,
        aiDraftImageUrl: savedFile.storageObjectKey,
        installPositionJson: JSON.stringify(updatedMetadata),
        designStatus: 'ai_drafted',
        processingTimeMs: (baseRowForTotals.processingTimeMs ?? 0) + providerResult.durationMs,
        tokenCost: newTotalTokens,
        totalCostMicros: newTotalCostMicros,
        version: { increment: 1 },
      },
    });

    if (input.asyncMode) {
      await upsertActionableNotification({
        userId: actor.id,
        title: `Hoàn tất kết xuất bản thiết kế v${createdVersion.versionNumber} (#${requestId})`,
        summary: `Phiên bản v${createdVersion.versionNumber} (${providerResult.modelUsed}) đã sẵn sàng trong Studio AI.`,
        category: 'Thiết kế AI',
        actionLabel: 'Mở bản vẽ',
        actionUrl: `/design?projectId=${requestId}`,
        requiredPermission: 'AI_DESIGN',
      }).catch(() => null);
    }

    bumpDomainRevisions(['design', 'reports', 'notifications'], 'design_image_generated');

    return {
      requestId,
      commandAction: routeDecision.action,
      taskCode: effectiveTaskCode,
      taskId: runningJob.jobId,
      generationOrigin,
      requestedModel: providerResult.requestedModel || input.modelId || providerResult.modelUsed,
      reportedModel: providerResult.reportedModel ?? null,
      reportedModelNote: providerResult.reportedModelNote ?? null,
      parentVersionId: requestedParentVerId,
      versionNumber: createdVersion.versionNumber,
      versionId: createdVersion.id,
      downloadUrl: `/api/v1/design/asset/${createdVersion.id}`,
      compositingMode: effectiveCompositingMode,
      sourcePhotoId: activePhotoObj?.id ?? null,
      sourceVersionId: sourceVersionObj?.id ?? null,
      typographyWarning: bannerTypographyWarning,
      resizeExplanation: bannerResizeExplanation,
      curvedDistortionWarning,
      layoutOverlayNote,
      chatMessages: updatedChat,
      designContext,
    };
  };

  if (input.asyncMode) {
    void (async () => {
      try {
        await executeImageGenerationCore();
        await releaseDurableJobLease({
          jobKey: `m05_design_${requestId}`,
          ownerId: durableLease.ownerId,
          status: 'completed',
          checkpointNote: runningJob.jobId,
        }).catch(() => undefined);
      } catch (bgErr) {
        const bgMsg = bgErr instanceof Error ? bgErr.message : 'Lỗi kết xuất hình ảnh AI.';
        await markActiveJobFailed(bgMsg).catch(() => undefined);
        await releaseDurableJobLease({
          jobKey: `m05_design_${requestId}`,
          ownerId: durableLease.ownerId,
          status: 'failed',
          checkpointNote: runningJob.jobId,
        }).catch(() => undefined);
      } finally {
        activeDesignJobLocks.delete(requestId);
      }
    })();

    return {
      accepted: true,
      asyncQueued: true,
      requestId,
      jobId: runningJob.jobId,
      activeJob: runningJob,
      status: 'running' as const,
      commandAction: routeDecision.action,
      taskCode: effectiveTaskCode,
    };
  }

  try {
    const out = await executeImageGenerationCore();
    await releaseDurableJobLease({
      jobKey: `m05_design_${requestId}`,
      ownerId: durableLease.ownerId,
      status: 'completed',
      checkpointNote: runningJob.jobId,
    }).catch(() => undefined);
    return out;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Lỗi kết xuất hình ảnh AI.';
    await markActiveJobFailed(errMsg).catch(() => undefined);
    await releaseDurableJobLease({
      jobKey: `m05_design_${requestId}`,
      ownerId: durableLease.ownerId,
      status: 'failed',
      checkpointNote: runningJob.jobId,
    }).catch(() => undefined);
    throw err;
  } finally {
    activeDesignJobLocks.delete(requestId);
  }
}
