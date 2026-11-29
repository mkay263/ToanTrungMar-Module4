/**
 * Module 05: Hỗ trợ Thiết kế & Phối cảnh AI (UC06) Service
 * Owner: Nhóm 5 (05-ai-design)
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  prisma,
  ConcurrencyConflictError,
  recordAiUsageAttempt,
} from '@toantrung/database';
import {
  buildCompactRefinerSystemPrompt,
  buildHighQualityStructuredPrompt,
  computeCompactLedSpecTag,
  rankCostOptimalChatModel,
} from './led-ai-playbook';
import { APP_CONFIG } from '../../core/config';
import {
  DESIGN_TASK_LABELS,
  LED_SCREEN_SHAPE_META,
  containsCustomerPiiInPrompt,
  sanitizeProjectOrSubjectText,
  toMonetaryAmountDto,
  type AddProjectPhotoDto,
  type AiProviderId,
  type ApproveDesignVersionDto,
  type AutoDetectLedPlacementRequestDto,
  type ChatDesignRequestDto,
  type ConfigureAiProvidersDto,
  type CreateDesignRequestDto,
  type DesignActiveJobDto,
  type DesignAssetVersionItemDto,
  type DesignBriefDto,
  type DesignChatMessageDto,
  type DesignPromptPreviewDto,
  type DesignRequestItemDto,
  type DesignStatus,
  type DesignTaskCode,
  type DesignType,
  type GenerateLedScreenContentRequestDto,
  type LedProductSpecDto,
  type LedQuickInstallRequestDto,
  type LedScreenInstanceDto,
  type LedScreenShapeType,
  type MarketingBriefSubmitDto,
  type PreparePromptPreviewDto,
  type ProjectPhotoItemDto,
  type QuadCoordinatesDto,
  type RegenerateDesignDraftDto,
  type SessionUserDto,
  type UpdateDesignProjectDto,
} from '@toantrung/contracts';
import {
  deletePrivateBusinessFile,
  readPrivateBusinessFile,
  resolvePrivateBusinessFilePath,
  savePrivateBusinessFile,
} from '../../core/storage/private-files.service';
import {
  bumpDomainRevisions,
  getOrComputeScopedCache,
} from '../../core/cache/server-data-cache';
import { upsertActionableNotification } from '../../core/notifications/service';
import {
  acquireDurableJobLease,
  releaseDurableJobLease,
} from '../../core/jobs/durable-lease';
import { notifyLeadSalesOnDesignCompleted } from '../01-leads/service';
import {
  AiDesignProviderFactory,
  AiModelRegistryService,
  resolveEffectiveProviderCredential,
  type ProviderStatusInfo,
} from './providers';
import {
  routeDesignCommand,
  validateCommandReadiness,
} from './command-router';
import {
  formatVietnamNowLabel,
  gatherLiveWebGrounding,
} from './live-web-grounding';
import {
  createInitialDesignContext,
  extractAndMergeUserChatContext,
  summarizeDesignContextForAssistant,
  type CompositingProtectionMode,
  type ProjectDesignContext,
} from './design-context';
import {
  buildVerifiedLedProductSpecDto,
  evaluateLedTechnicalConfig,
} from './led-technical.engine';
import {
  processBannerToTargetResolution,
  renderBrandLayoutOverlayOnImage,
  renderPerspectiveCompositeWithProtection,
  validateGeneratedImageBuffer,
} from './perspective-compositor';
import {
  applyPostAiPixelGuard,
  canonicalizeQuad,
  generateFeatheredAlphaMaskPng,
} from './led-homography';
import {
  buildFallbackAutoSnapAroundPoint,
  buildLedScreenContentPrompt,
  buildMaskedLedInpaintPrompt,
  buildVisionAutoSnapPrompt,
  parseVisionAutoSnapResponse,
  recordApprovedLedPattern,
  type VisionAutoSnapResult,
} from './led-placement-playbook';

import {
  activeDesignJobLocks,
  cleanupUnusedDesignStorageKeys,
  computeLedProductSpec,
  createDesignAssetVersionSafe,
  DAO_TAO_ANH_POSTER_REGEX,
  DAO_TAO_ANH_REGEX,
  DEFAULT_PLACEMENT_QUAD,
  DEFAULT_SHOWROOM_PHOTO,
  DESIGN_REQUEST_INCLUDE,
  findSingleDesignRequestRow,
  getPrivateAssetMetaCached,
  mapDbRequestTypeToDto,
  mapDbStatusToDto,
  mapDesignRequestRowToDto,
  parseDimensions,
  parseProjectMetadata,
  type StoredMetadata,
} from './design-mappers';
import { runConsultantChatTurn } from './chat-consultant';
import { executeDesignImagePipeline } from './image-job-runner';
import {
  ForbiddenDesignProjectAccessError,
  assertCanAccessDesignProject,
  assertCanAccessStorageObjectKey,
  canUserAccessDesignProject,
} from './access-control';

export {
  ForbiddenDesignProjectAccessError,
  assertCanAccessDesignProject,
  assertCanAccessStorageObjectKey,
  canUserAccessDesignProject,
  computeLedProductSpec,
  createDesignAssetVersionSafe,
  parseProjectMetadata,
  type StoredMetadata,
};

export async function getDesignProjectForUser(
  user: SessionUserDto,
  requestId: number
): Promise<{
  project: DesignRequestItemDto;
  designContext: ProjectDesignContext;
}> {
  const rawRow = await findSingleDesignRequestRow(requestId);
  if (!rawRow) {
    throw new Error('Không tìm thấy yêu cầu thiết kế.');
  }
  if (!canUserAccessDesignProject(user, rawRow)) {
    throw new ForbiddenDesignProjectAccessError();
  }
  const providerStatus = AiDesignProviderFactory.getActiveProviderInfo();
  const project = mapDesignRequestRowToDto(rawRow, {
    fallbackDesignerId: user.id,
    isAnonymizedLead: user.roleCode === 'DESIGNER',
    providerStatus,
  });
  const meta = parseProjectMetadata(rawRow.installPositionJson);
  const designContext =
    meta.designContext ||
    createInitialDesignContext({
      projectId: project.id,
      leadId: project.leadId,
      widthMm: Math.round((project.screenWidthM ?? 4.8) * 1000),
      heightMm: Math.round((project.screenHeightM ?? 2.7) * 1000),
      pixelPitch: project.productSpec?.pixelPitch || 'P2.5',
      placementQuad: project.placementQuad || null,
      selectedPhotoId: project.photos.find((p) => p.selected)?.id || null,
      activeVersionId: project.assetVersions[project.assetVersions.length - 1]?.id || null,
      screenStyle: project.productSpec?.screenStyle || 'flat',
      compositingMode: meta.compositingMode || 'STRICT',
    });
  return { project, designContext };
}

export async function getAiDesignStatus(): Promise<ProviderStatusInfo> {
  const base = AiDesignProviderFactory.getActiveProviderInfo();
  const modelRegistry = await AiDesignProviderFactory.getModelRegistry(false).catch(() => undefined);
  return { ...base, modelRegistry };
}

export async function createMarketingDesignBrief(
  actor: SessionUserDto,
  input: MarketingBriefSubmitDto
): Promise<{
  ok: boolean;
  projectId: number;
  assignedDesignerName: string;
  taskCode: DesignTaskCode;
  message: string;
}> {
  const textToCheck = [
    input.projectName,
    input.notes || '',
    input.designBrief.objective || '',
    input.designBrief.headlineText || '',
    input.designBrief.subheadlineText || '',
  ].join('\n');
  const piiCheck = containsCustomerPiiInPrompt(textToCheck);
  if (piiCheck.hasPii) {
    throw new Error(piiCheck.reason);
  }

  let assignedDesigner = input.designBrief.assignedDesignerId
    ? await prisma.user.findUnique({ where: { id: input.designBrief.assignedDesignerId } })
    : null;
  if (!assignedDesigner || !assignedDesigner.isActive) {
    assignedDesigner = await prisma.user.findFirst({
      where: { isActive: true, role: { roleCode: 'DESIGNER' } },
      orderBy: { id: 'asc' },
    });
  }
  const assignedDesignerId = assignedDesigner?.id ?? actor.id;
  const assignedDesignerName = assignedDesigner?.fullName ?? 'Designer Toàn Trung';

  const product = input.productId
    ? await prisma.product.findUnique({ where: { id: input.productId } })
    : input.designBrief.productId
      ? await prisma.product.findUnique({ where: { id: input.designBrief.productId } })
      : null;

  const outW = input.designBrief.outputWidthPx ?? 1536;
  const outH = input.designBrief.outputHeightPx ?? 1024;
  const isBanner = input.designType === 'banner' || input.taskCode === 'banner_generate';
  const dbRequestType = isBanner ? 'banner' : '3d_perspective';

  const briefRecord: DesignBriefDto = {
    ...input.designBrief,
    requesterUserId: actor.id,
    requesterName: actor.fullName,
    assignedDesignerId,
  };

  const metadata: StoredMetadata = {
    projectName: input.projectName.trim(),
    contactName: null,
    installationInfo: null,
    productId: product?.id ?? null,
    taskCode: input.taskCode,
    designBrief: briefRecord,
    websiteId: briefRecord.websiteId ?? null,
    websiteDomain: briefRecord.websiteDomain ?? null,
    campaignId: briefRecord.campaignId ?? null,
    campaignName: briefRecord.campaignName ?? null,
    contentId: briefRecord.contentId ?? null,
    sourceModule: input.sourceModule,
    ...(isBanner ? { bannerWidthPx: outW, bannerHeightPx: outH } : {}),
    photos: [],
    chatMessages: [
      {
        id: `msg-brief-init-${Date.now()}`,
        role: 'assistant',
        text: [
          `📋 **Brief Thiết kế mới từ ${actor.fullName}** (${DESIGN_TASK_LABELS[input.taskCode].title})`,
          briefRecord.objective ? `• Mục tiêu: ${briefRecord.objective}` : null,
          briefRecord.websiteDomain ? `• Website: ${briefRecord.websiteDomain}` : null,
          briefRecord.campaignName ? `• Chiến dịch: ${briefRecord.campaignName}` : null,
          briefRecord.targetChannel || briefRecord.outputFormat
            ? `• Kênh / Định dạng: ${[briefRecord.targetChannel, briefRecord.outputFormat].filter(Boolean).join(' · ')} (${outW}×${outH}px)`
            : `• Kích thước mục tiêu: ${outW}×${outH}px`,
          briefRecord.headlineText ? `• Headline: "${briefRecord.headlineText}"` : null,
          briefRecord.ctaText ? `• CTA: "${briefRecord.ctaText}"` : null,
        ]
          .filter(Boolean)
          .join('\n'),
        timestamp: new Date().toISOString(),
        chatMode: 'consultant_free',
        modelUsed: 'Brief Marketing',
        cost: '$0.00',
        status: 'success',
      },
    ],
  };

  const created = await prisma.designRequest.create({
    data: {
      requestType: dbRequestType,
      ledCategory: product?.productName || (isBanner ? 'Ấn phẩm Marketing / Banner' : 'Thiết kế phối cảnh'),
      screenDimensions: `${outW}x${outH}px`,
      aspectRatio: `${outW}:${outH}`,
      prompt: briefRecord.objective || input.projectName,
      notes: input.notes || null,
      assignedDesignerId,
      designStatus: 'pending',
      installPositionJson: JSON.stringify(metadata),
    },
  });

  await prisma.auditLog.create({
    data: {
      actorUserId: actor.id,
      action: 'MARKETING_DESIGN_BRIEF_CREATED',
      targetType: 'DesignRequest',
      targetId: String(created.id),
      detailsJson: JSON.stringify({
        taskCode: input.taskCode,
        sourceModule: input.sourceModule,
        websiteDomain: briefRecord.websiteDomain || null,
        campaignId: briefRecord.campaignId || null,
        contentId: briefRecord.contentId ?? null,
        hasBaselineSnapshot: Boolean(briefRecord.baselineSnapshot),
      }),
    },
  });

  bumpDomainRevisions(['design', 'notifications', 'reports'], 'marketing_design_brief_created');

  return {
    ok: true,
    projectId: created.id,
    assignedDesignerName,
    taskCode: input.taskCode,
    message: `Đã gửi Brief "${input.projectName}" (#${created.id}) tới ${assignedDesignerName}.`,
  };
}

export async function configureAiProviders(
  actor: SessionUserDto,
  input: ConfigureAiProvidersDto
): Promise<ProviderStatusInfo> {
  const updatedStatus = AiDesignProviderFactory.updateConfiguration(input);
  await prisma.auditLog.create({
    data: {
      actorUserId: actor.id,
      action: 'AI_DESIGN_PROVIDER_CONFIGURED',
      targetType: 'SystemSetting',
      targetId: input.defaultProviderId,
      detailsJson: JSON.stringify({
        defaultProviderId: input.defaultProviderId,
        defaultModelId: input.defaultModelId,
        autoFallbackToLocal: input.autoFallbackToLocal,
        configuredProvider: input.providerConfig?.providerId,
      }),
    },
  });
  bumpDomainRevisions(['design'], 'ai_providers_configured');
  return updatedStatus;
}

export async function listDesignRequestsForUser(
  user: SessionUserDto,
  options?: { page?: number; pageSize?: number }
): Promise<{
  requests: DesignRequestItemDto[];
  leadOptions: Array<{ id: number; leadCode: string; label: string }>;
  productOptions: Array<{ id: number; code: string; name: string; categoryGroup: string }>;
  providerStatus: ProviderStatusInfo;
  pagination: {
    page: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
    hasMore: boolean;
  };
}> {
  const canAccessDesignScope =
    user.roleCode === 'ADMIN' ||
    user.roleCode === 'BOD' ||
    user.roleCode === 'SALES_LEAD' ||
    user.roleCode === 'DESIGNER' ||
    user.roleCode === 'SALES';
  if (!canAccessDesignScope) {
    throw new ForbiddenDesignProjectAccessError(
      'Vai trò hiện tại không được phân quyền xem hồ sơ ảnh hiện trạng và bản vẽ thiết kế.'
    );
  }

  const page = Math.max(1, Math.floor(options?.page || 1));
  const pageSize = Math.min(250, Math.max(1, Math.floor(options?.pageSize || 100)));

  const cached = await getOrComputeScopedCache({
    key: `design:list:${user.roleCode}:${user.roleCode === 'SALES' ? user.id : 'all'}:p${page}:s${pageSize}`,
    domains: ['design', 'leads'],
    ttlMs: 120_000,
    compute: async () => {
      const isAnonymizedLead = user.roleCode === 'DESIGNER';
      const requestScopeWhere =
        user.roleCode === 'SALES'
          ? {
              OR: [
                { requestedBySalesId: user.id },
                { lead: { assignedSalesId: user.id } },
                { lead: { createdByUserId: user.id } },
              ],
            }
          : undefined;

      const [rows, totalCount, leads, products, providerStatus, modelRegistry] = await Promise.all([
        prisma.designRequest.findMany({
          where: requestScopeWhere,
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: DESIGN_REQUEST_INCLUDE,
          orderBy: { createdAt: 'desc' },
        }),
        prisma.designRequest.count({ where: requestScopeWhere }),
        prisma.lead.findMany({
          where: {
            isSpam: false,
            ...(user.roleCode === 'SALES'
              ? { OR: [{ assignedSalesId: user.id }, { createdByUserId: user.id }] }
              : {}),
          },
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: {
            id: true,
            leadCode: true,
            projectName: true,
            companyName: true,
            contactName: true,
          },
        }),
        prisma.product.findMany({
          where: { isActive: true },
          orderBy: { id: 'asc' },
          select: {
            id: true,
            productCode: true,
            productName: true,
            categoryGroup: true,
          },
        }),
        Promise.resolve(AiDesignProviderFactory.getActiveProviderInfo()),
        AiDesignProviderFactory.getModelRegistry(false).catch(() => undefined),
      ]);

      const requests: DesignRequestItemDto[] = rows.map((r) =>
        mapDesignRequestRowToDto(r, {
          fallbackDesignerId: user.id,
          isAnonymizedLead,
          providerStatus,
        })
      );

      const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
      return {
        requests,
        leadOptions: leads.map((l) => {
          const projLabel = sanitizeProjectOrSubjectText(l.projectName) || 'Dự án LED';
          return {
            id: l.id,
            leadCode: l.leadCode,
            label: isAnonymizedLead
              ? `${l.leadCode} · Khách hàng ẩn danh (${projLabel})`
              : `${l.leadCode} · ${l.companyName || l.contactName || 'Khách hàng'} (${projLabel})`,
          };
        }),
        productOptions: products.map((p) => ({
          id: p.id,
          code: p.productCode,
          name: p.productName,
          categoryGroup: p.categoryGroup,
        })),
        providerStatus: {
          ...providerStatus,
          modelRegistry,
        },
        pagination: {
          page,
          pageSize,
          totalCount,
          totalPages,
          hasMore: page * pageSize < totalCount,
        },
      };
    },
  });

  return cached.data;
}

export async function createDesignRequestWithAiDraft(
  actor: SessionUserDto,
  input: CreateDesignRequestDto
) {
  const piiCheck = containsCustomerPiiInPrompt(input.aiPrompt);
  if (piiCheck.hasPii) {
    throw new Error(piiCheck.reason);
  }

  const designerUser = await prisma.user.findFirst({
    where: {
      isActive: true,
      role: { roleCode: 'DESIGNER' },
    },
    orderBy: { id: 'asc' },
  });
  const assignedDesignerId = designerUser?.id ?? actor.id;

  let ledCategory = 'Banner Truyền thông LED';
  let screenDimensions = '1920x1080px';
  let aspectRatio = '16:9';
  let sitePhotoUrl: string | null = null;
  let dimensionsData: { widthM: number; heightM: number } = { widthM: 4.8, heightM: 2.7 };

  if (input.designType === 'perspective_3d') {
    const product = await prisma.product.findUnique({ where: { id: input.productId } });
    ledCategory = product ? `${product.productName} (${input.ledModuleSpec})` : input.ledModuleSpec;
    screenDimensions = `${input.screenWidthM.toFixed(2).replace('.', ',')} x ${input.screenHeightM.toFixed(2).replace('.', ',')} m`;
    aspectRatio = `${input.screenWidthM}:${input.screenHeightM}`;
    sitePhotoUrl = input.sitePhotoObjectKey || DEFAULT_SHOWROOM_PHOTO;
    dimensionsData = { widthM: input.screenWidthM, heightM: input.screenHeightM };
  } else {
    if (input.productId) {
      const product = await prisma.product.findUnique({ where: { id: input.productId } });
      if (product) {
        ledCategory = `Banner ${product.productName}`;
      }
    }
    screenDimensions = `${input.bannerWidthPx}x${input.bannerHeightPx}px`;
    aspectRatio = input.aspectRatio;
  }

  const dbRequestType: 'banner' | '3d_perspective' =
    input.designType === 'banner' ? 'banner' : '3d_perspective';

  // Clean project initialization (when user clicks "+ Tạo dự án" in Studio without calling @TaoAnh yet)
  if (input.aiPrompt.startsWith('[INIT_PROJECT]')) {
    const cleanNote = input.aiPrompt.replace(/^\[INIT_PROJECT\]\s*/i, '').trim();
    const productSpec = computeLedProductSpec({
      productName: ledCategory,
      widthM: dimensionsData.widthM,
      heightM: dimensionsData.heightM,
      pitch: 'P2.5',
    });

    const leadPhotos: ProjectPhotoItemDto[] = [];
    let leadContactFallback: string | null = null;
    if (input.leadId) {
      const linkedLead = await prisma.lead.findUnique({
        where: { id: input.leadId },
        include: {
          attachments: {
            where: { attachmentType: { not: 'quote_doc' } },
            orderBy: { uploadedAt: 'desc' },
            take: 10,
          },
        },
      });
      if (linkedLead) {
        leadContactFallback = linkedLead.contactName || linkedLead.companyName || null;
        for (const att of linkedLead.attachments) {
          const isImg =
            att.attachmentType === 'site_photo' ||
            /\.(png|jpe?g|webp)$/i.test(att.fileName || '') ||
            /\.(png|jpe?g|webp)$/i.test(att.fileUrl || '');
          if (isImg) {
            leadPhotos.push({
              id: `lead-att-${att.id}`,
              name: att.fileName || `Ảnh khảo sát Lead #${att.id}`,
              url: `/api/v1/leads/attachments/${att.id}`,
              storageObjectKey: att.fileUrl,
              selected: leadPhotos.length === 0,
              uploadedAt: att.uploadedAt.toISOString(),
              sourceLeadAttachmentId: att.id,
            });
          }
        }
      }
    }

    const initialMetadata: StoredMetadata = {
      projectName:
        input.projectName ||
        (input.designType === 'banner' ? 'Banner Quảng cáo LED' : 'Dự án Phối cảnh LED'),
      contactName: input.contactName || leadContactFallback,
      installationInfo: input.installationInfo || 'Vị trí lắp đặt thực tế tại công trình',
      productId: input.productId ?? 1,
      pixelPitch: 'P2.5',
      screenStyle: 'flat',
      screenWidthM: dimensionsData.widthM,
      screenHeightM: dimensionsData.heightM,
      bannerWidthPx:
        input.designType === 'banner' ? input.bannerWidthPx : productSpec.resolutionWidthPx,
      bannerHeightPx:
        input.designType === 'banner' ? input.bannerHeightPx : productSpec.resolutionHeightPx,
      aspectLocked: true,
      isArchived: false,
      photos: leadPhotos,
      placementQuad: input.placementQuad || DEFAULT_PLACEMENT_QUAD,
      chatMessages: [
        {
          id: `msg-ai-welcome-${Date.now()}`,
          role: 'assistant',
          text: [
            `👋 **Xin chào! Mình là ToanTrung AI:**`,
            `• Đã sẵn sàng phiên làm việc **${input.projectName || 'Trò chuyện mới'}**. Bạn có thể hỏi bất cứ điều gì, tra cứu thông tin trực tuyến hoặc yêu cầu tạo ảnh ngay trong khung chat.`,
            leadPhotos.length > 0
              ? `• Đã tự động đồng bộ **${leadPhotos.length} ảnh khảo sát** từ hồ sơ Lead liên kết.`
              : `• Nếu cần dựng phối cảnh LED trên ảnh thật, bạn chỉ cần tải ảnh ở cột trái rồi nhắn yêu cầu cho ToanTrung nhé.`,
          ].join('\n'),
          timestamp: new Date().toISOString(),
          chatMode: 'consultant_free',
          suggestedTaoAnhPrompt:
            input.designType === 'banner'
              ? `@TaoAnhPoster: Thiết kế Poster quảng cáo LED chuyên nghiệp (${input.bannerWidthPx || 1920}×${input.bannerHeightPx || 1080}px)`
              : `@TaoAnh: Ghép màn hình LED P2.5 kích thước ${Math.round(dimensionsData.widthM * 1000)}×${Math.round(dimensionsData.heightM * 1000)}mm vào các điểm chạm đã chấm trên ảnh hiện trạng, kèm đường gióng kích thước kỹ thuật (mm)`,
          modelUsed: 'AI Tư vấn Toàn Trung (Gemini Flash Free)',
          cost: '$0.00',
          status: 'success',
        },
      ],
      productSpec,
    };

    const createdRequest = await prisma.designRequest.create({
      data: {
        leadId: input.leadId ?? null,
        requestedBySalesId:
          actor.roleCode === 'SALES' || actor.roleCode === 'SALES_LEAD' ? actor.id : null,
        assignedDesignerId,
        requestType: dbRequestType,
        ledCategory,
        screenDimensions,
        aspectRatio,
        installPositionJson: JSON.stringify(initialMetadata),
        sitePhotoUrl: leadPhotos[0]?.storageObjectKey || null,
        prompt: cleanNote || 'Khởi tạo dự án thiết kế mới',
        designStatus: 'pending',
        notes: input.notes || cleanNote || 'Dự án mới khởi tạo — sẵn sàng tải ảnh khảo sát & chạy AI.',
      },
    });

    bumpDomainRevisions(['design', 'leads', 'reports'], 'design_request_init');

    return {
      id: createdRequest.id,
      status: 'pending',
      versionId: null,
    };
  }

  // Call provider adapter with Multi-AI selection & auto-fallback
  const providerResult =
    input.designType === 'perspective_3d'
      ? await AiDesignProviderFactory.executePerspectiveWithFallback(
          {
            workflow: 'perspective_3d',
            prompt: input.aiPrompt,
            referenceImageUrl: sitePhotoUrl || DEFAULT_SHOWROOM_PHOTO,
            placementQuad: input.placementQuad || DEFAULT_PLACEMENT_QUAD,
            dimensions: {
              widthM: input.screenWidthM,
              heightM: input.screenHeightM,
              aspectRatio,
            },
            quality: input.quality || 'draft',
            modelId: input.modelId,
            idempotencyKey: `design-create-${Date.now()}`,
            simulateTimeout: input.simulateAiTimeout,
          },
          input.providerId
        )
      : await AiDesignProviderFactory.executeBannerWithFallback(
          {
            workflow: 'banner',
            prompt: input.aiPrompt,
            dimensions: {
              widthPx: input.bannerWidthPx,
              heightPx: input.bannerHeightPx,
              aspectRatio,
            },
            quality: input.quality || 'draft',
            modelId: input.modelId,
            idempotencyKey: `design-create-banner-${Date.now()}`,
            simulateTimeout: input.simulateAiTimeout,
          },
          input.providerId
        );

  if (providerResult.status === 'timeout' || input.simulateAiTimeout) {
    const pendingReq = await prisma.designRequest.create({
      data: {
        leadId: input.leadId ?? null,
        requestedBySalesId:
          actor.roleCode === 'SALES' || actor.roleCode === 'SALES_LEAD' ? actor.id : null,
        assignedDesignerId,
        requestType: dbRequestType,
        ledCategory,
        screenDimensions,
        aspectRatio,
        installPositionJson: JSON.stringify({
          projectName: input.projectName || 'Dự án LED',
          contactName: input.contactName || null,
          installationInfo: input.installationInfo || null,
          placementQuad: input.placementQuad || DEFAULT_PLACEMENT_QUAD,
          chatMessages: [
            {
              id: `msg-user-${Date.now()}`,
              role: 'user',
              text: input.aiPrompt,
              timestamp: new Date().toISOString(),
            },
            {
              id: `msg-ai-${Date.now()}`,
              role: 'assistant',
              text: 'Hệ thống AI quá thời gian phản hồi (UC06 E1). Yêu cầu đã được lưu lại để Designer thử lại.',
              timestamp: new Date().toISOString(),
              status: 'timeout',
            },
          ],
        }),
        sitePhotoUrl,
        prompt: input.aiPrompt,
        designStatus: 'pending',
        notes:
          'AI quá thời gian phản hồi (UC06 E1). Đã lưu thông số để Designer thử lại hoặc tải file thủ công.',
      },
    });

    await recordAiUsageAttempt(prisma, {
      idempotencyKey: `design-ai-timeout-${pendingReq.id}-${Date.now()}`,
      attemptNumber: 1,
      moduleCode: '05-ai-design',
      taskType: dbRequestType,
      userId: actor.id,
      designRequestId: pendingReq.id,
      modelName: providerResult.modelUsed || 'imagen-3.0-generate-002',
      promptTokens: null,
      completionTokens: null,
      totalTokens: null,
      costMicros: null,
      durationMs: providerResult.durationMs,
      status: 'timeout',
      errorMessage: 'Hệ thống AI dựng ảnh quá thời gian phản hồi 60s (Simulated UC06 E1).',
    });

    bumpDomainRevisions(['design', 'leads', 'reports', 'notifications'], 'design_request_timeout');

    return {
      id: pendingReq.id,
      status: 'pending',
      warning:
        'Kết nối AI quá thời gian phản hồi (UC06 E1). Hệ thống đã bảo toàn thông số yêu cầu để bạn thử lại.',
    };
  }

  // Save generated asset to private storage
  const savedFile = savePrivateBusinessFile({
    bucket: 'design',
    prefix: `ai-draft-${dbRequestType}-v1`,
    fileBuffer: providerResult.imageBuffer,
    declaredMimeType: providerResult.mimeType || 'image/png',
  });

  const productSpec = computeLedProductSpec({
    productName: ledCategory,
    widthM: dimensionsData.widthM,
    heightM: dimensionsData.heightM,
    pitch: 'P2.5',
  });

  // Gather any permitted site_photo attachments from the linked Lead
  const rawPhotoKey = 'sitePhotoObjectKey' in input ? input.sitePhotoObjectKey : undefined;
  const leadPhotos: ProjectPhotoItemDto[] = [];
  let leadContactFallback: string | null = null;
  if (input.leadId) {
    const linkedLead = await prisma.lead.findUnique({
      where: { id: input.leadId },
      include: {
        attachments: {
          where: { attachmentType: { not: 'quote_doc' } },
          orderBy: { uploadedAt: 'desc' },
          take: 10,
        },
      },
    });
    if (linkedLead) {
      leadContactFallback = linkedLead.contactName || linkedLead.companyName || null;
      for (const att of linkedLead.attachments) {
        const isImg =
          att.attachmentType === 'site_photo' ||
          /\.(png|jpe?g|webp)$/i.test(att.fileName || '') ||
          /\.(png|jpe?g|webp)$/i.test(att.fileUrl || '');
        if (isImg) {
          leadPhotos.push({
            id: `lead-att-${att.id}`,
            name: att.fileName || `Ảnh khảo sát Lead #${att.id}`,
            url: `/api/v1/leads/attachments/${att.id}`,
            storageObjectKey: att.fileUrl,
            selected: leadPhotos.length === 0 && !rawPhotoKey,
            uploadedAt: att.uploadedAt.toISOString(),
            sourceLeadAttachmentId: att.id,
          });
        }
      }
    }
  }

  const defaultPhotos: ProjectPhotoItemDto[] = [
    ...(rawPhotoKey
      ? [
          {
            id: `photo-input-${Date.now()}`,
            name: 'Ảnh hiện trạng tải lên',
            url: rawPhotoKey.startsWith('/') || rawPhotoKey.startsWith('http')
              ? rawPhotoKey
              : `/api/v1/design/asset-file?key=${encodeURIComponent(rawPhotoKey)}`,
            storageObjectKey: rawPhotoKey,
            selected: true,
            uploadedAt: new Date().toISOString(),
          },
        ]
      : []),
    ...leadPhotos,
  ];

  const initialMetadata: StoredMetadata = {
    projectName: input.projectName || (input.designType === 'banner' ? 'Banner Quảng cáo LED' : 'Showroom LED'),
    contactName: input.contactName || leadContactFallback,
    installationInfo: input.installationInfo || 'Tường bên phải showroom, cách sàn 1.2m',
    productId: input.productId ?? 1,
    pixelPitch: 'P2.5',
    screenStyle: 'flat',
    screenWidthM: dimensionsData.widthM,
    screenHeightM: dimensionsData.heightM,
    bannerWidthPx: input.designType === 'banner' ? input.bannerWidthPx : productSpec.resolutionWidthPx,
    bannerHeightPx: input.designType === 'banner' ? input.bannerHeightPx : productSpec.resolutionHeightPx,
    aspectLocked: true,
    isArchived: false,
    photos: defaultPhotos,
    placementQuad: input.placementQuad || DEFAULT_PLACEMENT_QUAD,
    chatMessages: [
      {
        id: `msg-user-1-${Date.now()}`,
        role: 'user',
        text: input.aiPrompt,
        timestamp: new Date().toISOString(),
      },
      {
        id: `msg-ai-1-${Date.now()}`,
        role: 'assistant',
        text: `Bản nháp mới (v1 · ${providerResult.modelUsed}) đã được thêm vào thư viện.`,
        timestamp: new Date().toISOString(),
        versionNumber: 1,
        providerId: providerResult.provider,
        modelUsed: providerResult.modelUsed,
        durationSec: Number((providerResult.durationMs / 1000).toFixed(2)),
        tokenUsed: providerResult.totalTokens,
        cost: `$${(Number(providerResult.costMicros) / 1_000_000).toFixed(3)}`,
        status: 'success',
      },
    ],
    productSpec,
  };

  const createdRequest = await prisma.designRequest.create({
    data: {
      leadId: input.leadId ?? null,
      requestedBySalesId:
        actor.roleCode === 'SALES' || actor.roleCode === 'SALES_LEAD' ? actor.id : null,
      assignedDesignerId,
      requestType: dbRequestType,
      ledCategory,
      screenDimensions,
      aspectRatio,
      installPositionJson: JSON.stringify(initialMetadata),
      sitePhotoUrl,
      prompt: input.aiPrompt,
      designStatus: 'ai_drafting',
      aiDraftImageUrl: savedFile.storageObjectKey,
      processingTimeMs: providerResult.durationMs,
      tokenCost: providerResult.totalTokens,
      totalCostMicros: providerResult.costMicros,
      costCurrency: providerResult.costCurrency,
      notes:
        input.leadId == null
          ? 'Ấn phẩm tạo độc lập không gắn Lead (UC06 Luồng phụ 2a).'
          : 'Đã khởi tạo bản nháp AI v1.',
    },
  });

  const aiLog = await recordAiUsageAttempt(prisma, {
    idempotencyKey: `design-ai-create-${createdRequest.id}-v1-${Date.now()}`,
    attemptNumber: 1,
    providerRequestId: `${providerResult.provider}-${createdRequest.id}-v1`,
    moduleCode: '05-ai-design',
    taskType: dbRequestType,
    userId: actor.id,
    designRequestId: createdRequest.id,
    modelName: providerResult.modelUsed,
    promptTokens: providerResult.promptTokens,
    completionTokens: providerResult.completionTokens,
    totalTokens: providerResult.totalTokens,
    costMicros: providerResult.costMicros,
    costCurrency: providerResult.costCurrency,
    durationMs: providerResult.durationMs,
    status: providerResult.status,
  });

  const v1 = await prisma.designAssetVersion.create({
    data: {
      designRequestId: createdRequest.id,
      versionNumber: 1,
      versionType: 'ai_draft',
      storageObjectKey: savedFile.storageObjectKey,
      mimeType: savedFile.mimeType,
      fileSizeBytes: savedFile.fileSizeBytes,
      promptUsed: input.aiPrompt,
      parametersJson: JSON.stringify({
        designType: input.designType,
        screenDimensions,
        aspectRatio,
        quality: input.quality || 'draft',
        providerId: providerResult.provider,
        modelUsed: providerResult.modelUsed,
      }),
      aiUsageLogId: aiLog.log.id,
      uploadedByUserId: actor.id,
      isApprovedFinal: false,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorUserId: actor.id,
      action: 'DESIGN_REQUEST_CREATED',
      targetType: 'DesignRequest',
      targetId: String(createdRequest.id),
      detailsJson: JSON.stringify({
        requestType: dbRequestType,
        leadId: createdRequest.leadId,
        versionId: v1.id,
        durationMs: providerResult.durationMs,
      }),
    },
  });

  bumpDomainRevisions(['design', 'leads', 'reports', 'notifications'], 'design_request_created');

  return {
    id: createdRequest.id,
    status: 'ai_drafted',
    versionId: v1.id,
  };
}

// Consultant reply & live LLM chat handler delegated to ./chat-consultant.ts

export async function processChatDesignRequest(
  actor: SessionUserDto,
  requestId: number,
  input: ChatDesignRequestDto
) {
  await assertCanAccessDesignProject(actor, requestId);

  const piiCheck = containsCustomerPiiInPrompt(input.prompt);
  if (piiCheck.hasPii) {
    throw new Error(piiCheck.reason);
  }

  const existing = await prisma.designRequest.findUnique({
    where: { id: requestId },
    include: {
      assetVersions: {
        orderBy: { versionNumber: 'desc' },
      },
    },
  });

  if (!existing) {
    throw new Error('Không tìm thấy yêu cầu thiết kế.');
  }

  if (
    typeof input.expectedVersion === 'number' &&
    input.expectedVersion > 0 &&
    existing.version !== input.expectedVersion
  ) {
    throw new ConcurrencyConflictError('DesignRequest', requestId, input.expectedVersion);
  }

  const currentMeta = parseProjectMetadata(existing.installPositionJson);

  // 0. Idempotency check (memory + DB metadata + aiUsageLogs): prevent duplicate billable jobs or versions across restarts
  if (input.idempotencyKey && currentMeta.processedIdempotencyKeys?.[input.idempotencyKey]) {
    const prevRecord = currentMeta.processedIdempotencyKeys[input.idempotencyKey];
    return {
      requestId,
      idempotentReplay: true,
      versionNumber: prevRecord.versionNumber,
      versionId: prevRecord.versionId,
      downloadUrl: `/api/v1/design/asset/${prevRecord.versionId}`,
      chatMessages: currentMeta.chatMessages || [],
      designContext: currentMeta.designContext,
    };
  }
  if (input.idempotencyKey) {
    const existingUsage = await prisma.aiUsageLog.findFirst({
      where: {
        designRequestId: requestId,
        idempotencyKey: input.idempotencyKey,
        status: 'success',
      },
      include: {
        designAssetVersion: true,
      },
    });
    const versionRel = existingUsage?.designAssetVersion;
    const matchedVer =
      (Array.isArray(versionRel) ? versionRel[0] : versionRel) || existing.assetVersions[0];
    if (existingUsage && matchedVer) {
      return {
        requestId,
        idempotentReplay: true,
        versionNumber: matchedVer.versionNumber,
        versionId: matchedVer.id,
        downloadUrl: `/api/v1/design/asset/${matchedVer.id}`,
        chatMessages: currentMeta.chatMessages || [],
        designContext: currentMeta.designContext,
      };
    }
  }
  if (
    input.idempotencyKey &&
    currentMeta.activeJob?.status === 'running' &&
    currentMeta.activeJob.idempotencyKey === input.idempotencyKey &&
    activeDesignJobLocks.has(requestId)
  ) {
    return {
      accepted: true,
      asyncQueued: true,
      idempotentReplay: true,
      requestId,
      jobId: currentMeta.activeJob.jobId,
      activeJob: currentMeta.activeJob,
      status: 'running' as const,
      chatMessages: currentMeta.chatMessages || [],
      designContext: currentMeta.designContext,
    };
  }

  const nextVersionNumber = (existing.assetVersions[0]?.versionNumber ?? 0) + 1;

  // 1. Initialize or load per-project DesignContext
  let designContext: ProjectDesignContext =
    currentMeta.designContext ||
    createInitialDesignContext({
      projectId: requestId,
      leadId: existing.leadId,
      widthMm: Math.round((currentMeta.screenWidthM ?? 4.8) * 1000),
      heightMm: Math.round((currentMeta.screenHeightM ?? 2.7) * 1000),
      pixelPitch: currentMeta.pixelPitch || 'P2.5',
      cabinetModel: currentMeta.cabinetModelCode || 'CAB-640x480-DIE',
      placementQuad: input.placementQuad || currentMeta.placementQuad || null,
      selectedPhotoId:
        input.selectedPhotoId || (currentMeta.photos || []).find((p) => p.selected)?.id || null,
      activeVersionId: input.sourceVersionId ?? existing.assetVersions[0]?.id ?? null,
      screenStyle: currentMeta.screenStyle || 'flat',
      compositingMode: input.compositingMode || currentMeta.compositingMode || 'STRICT',
    });

  if (input.placementQuad) {
    designContext.fields.placementQuad = input.placementQuad;
    designContext.provenance.placementQuad = 'user_confirmed';
  }
  if (input.selectedPhotoId) {
    designContext.fields.selectedPhotoId = input.selectedPhotoId;
  }
  if (input.sourceVersionId !== undefined) {
    designContext.fields.activeVersionId = input.sourceVersionId;
  }
  if (input.compositingMode) {
    designContext.fields.compositingMode = input.compositingMode;
  }

  // Persist brief/task metadata when provided in chat request
  if (input.taskCode) {
    currentMeta.taskCode = input.taskCode;
  }
  if (input.designBrief) {
    currentMeta.designBrief = {
      ...(currentMeta.designBrief || {}),
      ...input.designBrief,
    };
    if (input.designBrief.websiteId !== undefined) currentMeta.websiteId = input.designBrief.websiteId;
    if (input.designBrief.websiteDomain !== undefined) currentMeta.websiteDomain = input.designBrief.websiteDomain;
    if (input.designBrief.campaignId !== undefined) currentMeta.campaignId = input.designBrief.campaignId;
    if (input.designBrief.campaignName !== undefined) currentMeta.campaignName = input.designBrief.campaignName;
    if (input.designBrief.contentId !== undefined) currentMeta.contentId = input.designBrief.contentId;
    if (input.designBrief.outputWidthPx) currentMeta.bannerWidthPx = input.designBrief.outputWidthPx;
    if (input.designBrief.outputHeightPx) currentMeta.bannerHeightPx = input.designBrief.outputHeightPx;
  }

  // 2. Deterministic Command Router (free chat mode stays CHAT unless explicit @banner/@taobanner/@TaoAnh command is typed)
  const isExplicitBannerCommand = DAO_TAO_ANH_POSTER_REGEX.test(input.prompt);
  const isExplicitSceneCommand = !isExplicitBannerCommand && DAO_TAO_ANH_REGEX.test(input.prompt);
  const isExplicitImageCommand = isExplicitBannerCommand || isExplicitSceneCommand;
  const triggerSource = input.triggerSource || 'user_input';
  const routeDecision =
    input.taskCode === 'brief_analyze' ||
    (input.chatMode === 'consultant_free' && !isExplicitImageCommand)
      ? {
          action: 'CHAT' as const,
          commandToken: null,
          cleanInstruction: input.prompt,
          isMetaQuestionAboutCommand: false,
          blockedNonUserTrigger: false,
          reason:
            input.taskCode === 'brief_analyze'
              ? 'taskCode:brief_analyze'
              : 'chatMode:consultant_free',
        }
      : isExplicitImageCommand
        ? routeDesignCommand({
            rawMessage: input.prompt,
            source: triggerSource,
            explicitButtonAction: null,
          })
        : input.taskCode === 'banner_generate'
          ? {
              action: 'GENERATE_BANNER' as const,
              commandToken: '@banner',
              cleanInstruction: input.prompt,
              isMetaQuestionAboutCommand: false,
              blockedNonUserTrigger: false,
              reason: 'taskCode:banner_generate',
            }
          : input.taskCode === 'perspective_compose'
            ? {
                action: 'GENERATE_SCENE' as const,
                commandToken: '@taoanh',
                cleanInstruction: input.prompt,
                isMetaQuestionAboutCommand: false,
                blockedNonUserTrigger: false,
                reason: 'taskCode:perspective_compose',
              }
            : input.taskCode === 'design_edit'
              ? {
                  action: (existing.requestType === 'banner' ? 'GENERATE_BANNER' : 'GENERATE_SCENE') as
                    | 'GENERATE_BANNER'
                    | 'GENERATE_SCENE',
                  commandToken: existing.requestType === 'banner' ? '@banner' : '@taoanh',
                  cleanInstruction: input.prompt,
                  isMetaQuestionAboutCommand: false,
                  blockedNonUserTrigger: false,
                  reason: 'taskCode:design_edit',
                }
              : routeDesignCommand({
                  rawMessage: input.prompt,
                  source: triggerSource,
                  explicitButtonAction:
                    input.chatMode === 'image_generator' &&
                    triggerSource === 'user_button'
                      ? existing.requestType === 'banner'
                        ? 'GENERATE_BANNER'
                        : 'GENERATE_SCENE'
                      : null,
                });

  // Extract multi-turn user-confirmed specifications from chat text
  const extraction = extractAndMergeUserChatContext(designContext, input.prompt);
  designContext = extraction.updatedContext;

  // Sync user-confirmed DesignContext parameters into StoredMetadata without overwriting confirmed fields with defaults
  if (designContext.provenance.widthMm === 'user_confirmed' && designContext.fields.widthMm) {
    currentMeta.screenWidthM = Number((designContext.fields.widthMm / 1000).toFixed(3));
  } else if (input.screenWidthM && designContext.provenance.widthMm !== 'user_confirmed') {
    currentMeta.screenWidthM = input.screenWidthM;
  }
  if (designContext.provenance.heightMm === 'user_confirmed' && designContext.fields.heightMm) {
    currentMeta.screenHeightM = Number((designContext.fields.heightMm / 1000).toFixed(3));
  } else if (input.screenHeightM && designContext.provenance.heightMm !== 'user_confirmed') {
    currentMeta.screenHeightM = input.screenHeightM;
  }
  if (designContext.provenance.pixelPitch === 'user_confirmed' && designContext.fields.pixelPitch) {
    currentMeta.pixelPitch = designContext.fields.pixelPitch;
  }
  if (
    designContext.provenance.installPosition === 'user_confirmed' &&
    designContext.fields.installPosition
  ) {
    currentMeta.installationInfo = designContext.fields.installPosition;
  }
  if (
    designContext.provenance.screenStyle === 'user_confirmed' &&
    designContext.fields.screenStyle
  ) {
    currentMeta.screenStyle = designContext.fields.screenStyle;
  }
  if (
    designContext.provenance.targetResolution === 'user_confirmed' &&
    designContext.fields.targetResolution
  ) {
    currentMeta.bannerWidthPx = designContext.fields.targetResolution.widthPx;
    currentMeta.bannerHeightPx = designContext.fields.targetResolution.heightPx;
  }
  currentMeta.compositingMode = designContext.fields.compositingMode;

  // 3. Resolve exact source image (either a selected survey photo OR a specific source version for iterative editing)
  const photosList = currentMeta.photos || [];
  if (input.selectedPhotoId && photosList.length > 0) {
    for (const p of photosList) {
      p.selected = p.id === input.selectedPhotoId;
    }
    currentMeta.photos = photosList;
  }
  const activePhotoObj =
    (input.selectedPhotoId
      ? photosList.find((p) => p.id === input.selectedPhotoId)
      : undefined) ||
    photosList.find((p) => p.selected) ||
    photosList[0];

  const requestedParentVerId =
    input.parentVersionId ??
    input.sourceVersionId ??
    (input.taskCode === 'design_edit' ? existing.assetVersions[0]?.id ?? null : null);

  const sourceVersionObj = requestedParentVerId
    ? existing.assetVersions.find((v) => v.id === requestedParentVerId) || null
    : null;

  let storageKeyToRead: string | null = null;
  let sourceImageOrigin: 'version' | 'survey_photo' | 'none' = 'none';
  if (sourceVersionObj?.storageObjectKey) {
    storageKeyToRead = sourceVersionObj.storageObjectKey;
    sourceImageOrigin = 'version';
  } else if (activePhotoObj?.storageObjectKey) {
    storageKeyToRead = activePhotoObj.storageObjectKey;
    sourceImageOrigin = 'survey_photo';
  } else if (input.selectedPhotoUrl?.includes('key=')) {
    try {
      const q = input.selectedPhotoUrl.split('?')[1] || '';
      storageKeyToRead = new URLSearchParams(q).get('key');
      if (storageKeyToRead) sourceImageOrigin = 'survey_photo';
    } catch {
      storageKeyToRead = null;
    }
  } else if (existing.sitePhotoUrl && !existing.sitePhotoUrl.startsWith('/')) {
    storageKeyToRead = existing.sitePhotoUrl;
    sourceImageOrigin = 'survey_photo';
  }

  const activePhotoFileData = storageKeyToRead ? readPrivateBusinessFile(storageKeyToRead) : null;
  const resolvedInputAssetIds: string[] = Array.from(
    new Set([
      ...(Array.isArray(input.inputAssetIds) ? input.inputAssetIds : []),
      ...(sourceVersionObj ? [`version:${sourceVersionObj.id}`] : []),
      ...(activePhotoObj?.id ? [`photo:${activePhotoObj.id}`] : []),
      ...(input.referenceProductPhotoIds || []).map((id) => `product:${id}`),
    ]),
  );

  // Gather any Product Reference Photos (only when NOT explicitly running pure-prompt banner mode)
  const isPromptOnlyBannerMode = input.bannerMode === 'prompt_only';
  const requestedProductIds = new Set(isPromptOnlyBannerMode ? [] : input.referenceProductPhotoIds || []);
  const productReferencePhotoObjs = isPromptOnlyBannerMode
    ? []
    : photosList.filter(
        (p) => requestedProductIds.has(p.id) || (requestedProductIds.size === 0 && p.photoRole === 'product_reference')
      );
  const productReferenceBuffers: Array<{ buffer: Buffer; mimeType: string; name: string }> = [];
  const attachedProductPhotosMeta: Array<{ id: string; name: string; url: string }> = [];
  const seenStorageKeys = new Set<string>();

  if (!isPromptOnlyBannerMode) {
    for (const prodPhoto of productReferencePhotoObjs) {
      attachedProductPhotosMeta.push({
        id: prodPhoto.id,
        name: prodPhoto.name,
        url: prodPhoto.url,
      });
      if (prodPhoto.storageObjectKey && !seenStorageKeys.has(prodPhoto.storageObjectKey)) {
        seenStorageKeys.add(prodPhoto.storageObjectKey);
        const f = readPrivateBusinessFile(prodPhoto.storageObjectKey);
        if (f && f.buffer.length > 0) {
          productReferenceBuffers.push({
            buffer: f.buffer,
            mimeType: f.mimeType || 'image/jpeg',
            name: prodPhoto.name,
          });
        }
      }
    }

    // Also support Company Product Vault photos selected across projects via referenceProductPhotoUrls
    for (const rawUrl of input.referenceProductPhotoUrls || []) {
      try {
        const q = rawUrl.includes('?') ? rawUrl.split('?')[1] || '' : '';
        const storageKey = new URLSearchParams(q).get('key');
        if (storageKey && !seenStorageKeys.has(storageKey)) {
          seenStorageKeys.add(storageKey);
          const f = readPrivateBusinessFile(storageKey);
          if (f && f.buffer.length > 0) {
            productReferenceBuffers.push({
              buffer: f.buffer,
              mimeType: f.mimeType || 'image/jpeg',
              name: input.referenceProductName || f.fileName || 'san-pham-cong-ty.png',
            });
          }
        }
      } catch {
        // ignore invalid url
      }
    }
  }

  const effectiveWidthM =
    (designContext.fields.widthMm ? designContext.fields.widthMm / 1000 : null) ||
    input.screenWidthM ||
    currentMeta.screenWidthM ||
    4.8;
  const effectiveHeightM =
    (designContext.fields.heightMm ? designContext.fields.heightMm / 1000 : null) ||
    input.screenHeightM ||
    currentMeta.screenHeightM ||
    2.7;
  const effectiveBannerW =
    designContext.fields.targetResolution?.widthPx ||
    input.bannerWidthPx ||
    currentMeta.bannerWidthPx ||
    1920;
  const effectiveBannerH =
    designContext.fields.targetResolution?.heightPx ||
    input.bannerHeightPx ||
    currentMeta.bannerHeightPx ||
    1080;
  const effectivePitch =
    designContext.fields.pixelPitch ||
    currentMeta.pixelPitch ||
    currentMeta.productSpec?.pixelPitch ||
    'P2.5';
  const effectiveStyle =
    designContext.fields.screenStyle ||
    currentMeta.screenStyle ||
    currentMeta.productSpec?.screenStyle ||
    'flat';

  // Recompute independent LED technical spec & BOM
  currentMeta.productSpec = computeLedProductSpec({
    productCode: currentMeta.productSpec?.productCode,
    productName: existing.ledCategory || 'Màn hình LED Indoor',
    categoryGroup: currentMeta.productSpec?.categoryGroup,
    widthM: effectiveWidthM,
    heightM: effectiveHeightM,
    pitch: effectivePitch,
    screenStyle: effectiveStyle,
    cabinetModelCode: currentMeta.cabinetModelCode,
  });

  const dbType: 'banner' | '3d_perspective' =
    routeDecision.action === 'GENERATE_BANNER'
      ? 'banner'
      : routeDecision.action === 'GENERATE_SCENE'
        ? '3d_perspective'
        : existing.requestType === 'banner'
          ? 'banner'
          : '3d_perspective';

  const isImageGenerationMode =
    routeDecision.action === 'GENERATE_SCENE' || routeDecision.action === 'GENERATE_BANNER';

  // MODE 1: CHAT MODEL ONLY ($0.00 - Never auto-creates an AI Image Job on normal chat messages)
  if (!isImageGenerationMode) {
    return runConsultantChatTurn({
      requestId,
      requestType: existing.requestType,
      aspectRatio: existing.aspectRatio,
      latestVersionNumber: existing.assetVersions[0]?.versionNumber,
      latestVersionId: existing.assetVersions[0]?.id,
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
      newlyConfirmedLabels: extraction.newlyConfirmedLabels,
      activePhotoFileData,
      attachedProductPhotosMeta,
    });
  }

  // MODE 2: IMAGE GENERATION & COMPOSITING PIPELINE
  return executeDesignImagePipeline({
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
  });
}

export async function updateDesignProject(
  actor: SessionUserDto,
  requestId: number,
  input: UpdateDesignProjectDto
) {
  await assertCanAccessDesignProject(actor, requestId);

  const existing = await prisma.designRequest.findUnique({ where: { id: requestId } });
  if (!existing) throw new Error('Không tìm thấy dự án thiết kế.');
  if (input.expectedVersion !== undefined && existing.version !== input.expectedVersion) {
    throw new ConcurrencyConflictError('DesignRequest', requestId, input.expectedVersion);
  }

  const dims = parseDimensions(existing.screenDimensions);
  const meta = parseProjectMetadata(existing.installPositionJson);

  if (input.projectName) meta.projectName = input.projectName;
  if (input.contactName !== undefined) meta.contactName = input.contactName;
  if (input.installationInfo !== undefined) meta.installationInfo = input.installationInfo;
  if (input.productId !== undefined) meta.productId = input.productId;
  if (input.pixelPitch !== undefined && input.pixelPitch !== null) meta.pixelPitch = input.pixelPitch;
  if (input.screenStyle !== undefined) meta.screenStyle = input.screenStyle;
  if (input.screenWidthM !== undefined && input.screenWidthM !== null) meta.screenWidthM = input.screenWidthM;
  if (input.screenHeightM !== undefined && input.screenHeightM !== null) meta.screenHeightM = input.screenHeightM;
  if (input.bannerWidthPx !== undefined && input.bannerWidthPx !== null) meta.bannerWidthPx = input.bannerWidthPx;
  if (input.bannerHeightPx !== undefined && input.bannerHeightPx !== null) meta.bannerHeightPx = input.bannerHeightPx;
  if (input.aspectLocked !== undefined) meta.aspectLocked = input.aspectLocked;
  if (input.isArchived !== undefined) meta.isArchived = input.isArchived;
  if (input.placementQuad) meta.placementQuad = input.placementQuad;
  if (input.taskCode !== undefined) meta.taskCode = input.taskCode;
  if (input.websiteId !== undefined) meta.websiteId = input.websiteId;
  if (input.campaignId !== undefined) meta.campaignId = input.campaignId;
  if (input.contentId !== undefined) meta.contentId = input.contentId;
  if (input.designBrief !== undefined) {
    meta.designBrief = input.designBrief ? { ...(meta.designBrief || {}), ...input.designBrief } : null;
    if (input.designBrief?.websiteDomain !== undefined) {
      meta.websiteDomain = input.designBrief.websiteDomain;
    }
    if (input.designBrief?.campaignName !== undefined) {
      meta.campaignName = input.designBrief.campaignName;
    }
    if (input.designBrief?.outputWidthPx) {
      meta.bannerWidthPx = input.designBrief.outputWidthPx;
    }
    if (input.designBrief?.outputHeightPx) {
      meta.bannerHeightPx = input.designBrief.outputHeightPx;
    }
  }

  // Keep per-project DesignContext synchronized when user manually updates fields
  if (meta.designContext) {
    if (input.screenWidthM != null) {
      meta.designContext.fields.widthMm = Math.round(input.screenWidthM * 1000);
      meta.designContext.provenance.widthMm = 'user_confirmed';
    }
    if (input.screenHeightM != null) {
      meta.designContext.fields.heightMm = Math.round(input.screenHeightM * 1000);
      meta.designContext.provenance.heightMm = 'user_confirmed';
    }
    if (input.pixelPitch) {
      meta.designContext.fields.pixelPitch = input.pixelPitch;
      meta.designContext.provenance.pixelPitch = 'user_confirmed';
    }
    if (input.installationInfo) {
      meta.designContext.fields.installPosition = input.installationInfo;
      meta.designContext.provenance.installPosition = 'user_confirmed';
    }
    if (input.screenStyle) {
      meta.designContext.fields.screenStyle = input.screenStyle;
      meta.designContext.provenance.screenStyle = 'user_confirmed';
    }
    if (input.placementQuad) {
      meta.designContext.fields.placementQuad = input.placementQuad;
      meta.designContext.provenance.placementQuad = 'user_confirmed';
    }
    if (input.selectedPhotoId) {
      meta.designContext.fields.selectedPhotoId = input.selectedPhotoId;
    }
    meta.designContext.updatedAt = new Date().toISOString();
  }

  let nextSitePhotoUrl = existing.sitePhotoUrl;
  const photos = meta.photos && meta.photos.length > 0 ? [...meta.photos] : [];

  if (input.selectedPhotoId && photos.length > 0) {
    for (const p of photos) {
      p.selected = p.id === input.selectedPhotoId;
      if (p.selected) {
        nextSitePhotoUrl = p.storageObjectKey || p.url;
      }
    }
    meta.photos = photos;
  }

  if (input.renamePhotoId && input.renamePhotoName && photos.length > 0) {
    for (const p of photos) {
      if (p.id === input.renamePhotoId) {
        p.name = input.renamePhotoName;
      }
    }
    meta.photos = photos;
  }

  if (input.toggleProductPhotoId && photos.length > 0) {
    for (const p of photos) {
      if (p.id === input.toggleProductPhotoId) {
        p.photoRole =
          input.productPhotoRole ||
          (p.photoRole === 'product_reference' ? 'site_photo' : 'product_reference');
      }
    }
    meta.photos = photos;
  }

  // Import Lead attachments into Ảnh kỹ thuật when requested
  const targetLeadId = input.leadId !== undefined ? input.leadId : existing.leadId;
  if (input.importLeadAttachments && targetLeadId) {
    const linkedLead = await prisma.lead.findUnique({
      where: { id: targetLeadId },
      include: {
        attachments: {
          where: { attachmentType: { not: 'quote_doc' } },
          orderBy: { uploadedAt: 'desc' },
          take: 15,
        },
      },
    });
    if (linkedLead) {
      for (const att of linkedLead.attachments) {
        const alreadyExists = photos.some((p) => p.sourceLeadAttachmentId === att.id || p.id === `lead-att-${att.id}`);
        if (!alreadyExists) {
          photos.push({
            id: `lead-att-${att.id}`,
            name: att.fileName || `Ảnh khảo sát Lead #${att.id}`,
            url: `/api/v1/leads/attachments/${att.id}`,
            storageObjectKey: att.fileUrl,
            selected: photos.length === 0,
            uploadedAt: att.uploadedAt.toISOString(),
            sourceLeadAttachmentId: att.id,
          });
        }
      }
      meta.photos = photos;
    }
  }

  if (input.renameVersionId && input.renameVersionLabel) {
    await prisma.designAssetVersion.updateMany({
      where: { id: input.renameVersionId, designRequestId: requestId },
      data: { promptUsed: input.renameVersionLabel },
    });
  }

  let nextLedCategory = input.ledModuleSpec || existing.ledCategory;
  let productObj: { id: number; productCode: string; productName: string; categoryGroup: string } | null = null;
  if (meta.productId) {
    productObj = await prisma.product.findUnique({ where: { id: meta.productId } });
    if (productObj && !input.ledModuleSpec) {
      const pitchTag = meta.pixelPitch || meta.productSpec?.pixelPitch || 'P2.5';
      nextLedCategory = `${productObj.productName} (${pitchTag})`;
    }
  }

  const nextDesignType = input.designType
    ? input.designType === 'banner'
      ? 'banner'
      : '3d_perspective'
    : existing.requestType;

  const hasMeasuredDims = meta.screenWidthM != null || dims.screenWidthM != null;
  const wM = meta.screenWidthM ?? dims.screenWidthM ?? 4.8;
  const hM = meta.screenHeightM ?? dims.screenHeightM ?? 2.7;
  const bW = meta.bannerWidthPx ?? dims.bannerWidthPx ?? 1536;
  const bH = meta.bannerHeightPx ?? dims.bannerHeightPx ?? 1024;

  if (nextDesignType === 'banner' && !hasMeasuredDims) {
    meta.productSpec = undefined;
  } else {
    meta.productSpec = computeLedProductSpec({
      productCode: productObj?.productCode || meta.productSpec?.productCode,
      productName: productObj?.productName || nextLedCategory || 'Màn hình LED Indoor',
      categoryGroup: productObj?.categoryGroup || meta.productSpec?.categoryGroup,
      widthM: wM,
      heightM: hM,
      pitch: meta.pixelPitch || meta.productSpec?.pixelPitch || 'P2.5',
      screenStyle: meta.screenStyle || meta.productSpec?.screenStyle || 'flat',
      cabinetModelCode: meta.cabinetModelCode,
    });
    if (meta.productId && meta.productSpec) {
      meta.productSpec.productId = meta.productId;
    }
  }

  const nextScreenDimensions =
    nextDesignType === 'banner'
      ? `${bW}x${bH}px`
      : `${wM.toFixed(2).replace('.', ',')} x ${hM.toFixed(2).replace('.', ',')} m`;

  const nextAspectRatio = input.aspectRatio || existing.aspectRatio || '16:9';

  await prisma.designRequest.update({
    where: { id: requestId },
    data: {
      requestType: nextDesignType,
      ledCategory: nextLedCategory,
      screenDimensions: nextScreenDimensions,
      aspectRatio: nextAspectRatio,
      sitePhotoUrl: nextSitePhotoUrl,
      notes: input.notes !== undefined ? input.notes : existing.notes,
      leadId: targetLeadId,
      installPositionJson: JSON.stringify(meta),
      version: { increment: 1 },
    },
  });

  await prisma.auditLog.create({
    data: {
      actorUserId: actor.id,
      action: 'DESIGN_PROJECT_PARAMETERS_UPDATED',
      targetType: 'DesignRequest',
      targetId: String(requestId),
      detailsJson: JSON.stringify({
        projectName: meta.projectName,
        designType: nextDesignType,
        screenDimensions: nextScreenDimensions,
        aspectRatio: nextAspectRatio,
        leadId: targetLeadId,
      }),
    },
  });

  bumpDomainRevisions(['design', 'leads'], 'design_project_updated');

  return { id: requestId, ok: true };
}

export async function addProjectPhoto(
  actor: SessionUserDto,
  requestId: number,
  input: AddProjectPhotoDto
) {
  await assertCanAccessDesignProject(actor, requestId);

  const existing = await prisma.designRequest.findUnique({ where: { id: requestId } });
  if (!existing) throw new Error('Không tìm thấy dự án thiết kế.');

  const buffer = Buffer.from(input.base64Data, 'base64');
  const saved = savePrivateBusinessFile({
    bucket: 'design',
    prefix: `site-photo-req-${requestId}`,
    fileBuffer: buffer,
    declaredMimeType: input.mimeType || 'image/jpeg',
    originalFileName: input.fileName,
  });

  const meta = parseProjectMetadata(existing.installPositionJson);
  const photos = meta.photos || [];

  const isProductRef = input.photoRole === 'product_reference';
  const newPhoto: ProjectPhotoItemDto = {
    id: `photo-${Date.now()}-${photos.length + 1}`,
    name: input.photoName || input.fileName,
    url: `/api/v1/design/asset-file?key=${encodeURIComponent(saved.storageObjectKey)}`,
    storageObjectKey: saved.storageObjectKey,
    selected: !isProductRef || photos.length === 0,
    photoRole: isProductRef ? 'product_reference' : 'site_photo',
    uploadedAt: new Date().toISOString(),
  };

  // If this is a site photo (or first photo), select it and deselect other site photos
  if (!isProductRef || photos.length === 0) {
    photos.forEach((p) => {
      p.selected = false;
    });
  }
  photos.push(newPhoto);
  meta.photos = photos;
  if (meta.designContext && (!isProductRef || photos.length === 1)) {
    meta.designContext.fields.selectedPhotoId = newPhoto.id;
  }

  await prisma.designRequest.update({
    where: { id: requestId },
    data: {
      sitePhotoUrl: !isProductRef || !existing.sitePhotoUrl ? saved.storageObjectKey : existing.sitePhotoUrl,
      installPositionJson: JSON.stringify(meta),
      version: { increment: 1 },
    },
  });

  bumpDomainRevisions(['design'], 'design_photo_added');

  return newPhoto;
}

export async function deleteProjectPhoto(
  actor: SessionUserDto,
  requestId: number,
  photoId: string
) {
  await assertCanAccessDesignProject(actor, requestId);

  const existing = await prisma.designRequest.findUnique({ where: { id: requestId } });
  if (!existing) throw new Error('Không tìm thấy dự án thiết kế.');

  const meta = parseProjectMetadata(existing.installPositionJson);
  const photos = meta.photos || [];

  const target = photos.find((p) => p.id === photoId);

  // Check if this photo's storage key is referenced by an approved final version
  if (target?.storageObjectKey && existing.finalRenderUrl === target.storageObjectKey) {
    throw new Error('Không thể xóa ảnh đang được phiên bản hoàn thiện chính thức tham chiếu.');
  }

  const updatedPhotos = target ? photos.filter((p) => p.id !== photoId) : [...photos];
  if (updatedPhotos.length > 0 && !updatedPhotos.some((p) => p.selected)) {
    updatedPhotos[0].selected = true;
  }
  const activeAfterDelete = updatedPhotos.find((p) => p.selected) || updatedPhotos[0] || null;
  meta.photos = updatedPhotos;

  await prisma.designRequest.update({
    where: { id: requestId },
    data: {
      sitePhotoUrl: activeAfterDelete?.storageObjectKey || activeAfterDelete?.url || null,
      installPositionJson: JSON.stringify(meta),
      version: { increment: 1 },
    },
  });

  bumpDomainRevisions(['design'], 'design_photo_deleted');

  if (target?.storageObjectKey) {
    await cleanupUnusedDesignStorageKeys([target.storageObjectKey]);
  }

  return { ok: true, remainingCount: updatedPhotos.length };
}

export async function deleteDesignAssetVersion(
  actor: SessionUserDto,
  requestId: number,
  versionId: number
) {
  await assertCanAccessDesignProject(actor, requestId);

  const existing = await prisma.designRequest.findUnique({
    where: { id: requestId },
    include: {
      assetVersions: {
        orderBy: { versionNumber: 'asc' },
      },
    },
  });
  if (!existing) throw new Error('Không tìm thấy dự án thiết kế.');

  const targetVer = existing.assetVersions.find((v) => v.id === versionId);
  if (!targetVer) {
    throw new Error('Không tìm thấy phiên bản ảnh AI cần xóa.');
  }

  await prisma.designAssetVersion.delete({
    where: { id: versionId },
  });

  const remaining = existing.assetVersions.filter((v) => v.id !== versionId);
  const latestRemaining = remaining[remaining.length - 1] || null;
  const nextApprovedId =
    existing.approvedVersionId === versionId ? null : existing.approvedVersionId;

  await prisma.designRequest.update({
    where: { id: requestId },
    data: {
      approvedVersionId: nextApprovedId,
      finalRenderUrl: nextApprovedId ? existing.finalRenderUrl : null,
      aiDraftImageUrl: latestRemaining?.storageObjectKey || null,
      designStatus: nextApprovedId
        ? 'completed'
        : latestRemaining
          ? 'ai_drafting'
          : 'pending',
      version: { increment: 1 },
    },
  });

  bumpDomainRevisions(['design', 'reports'], 'design_version_deleted');

  await cleanupUnusedDesignStorageKeys([targetVer.storageObjectKey]);

  return {
    ok: true,
    deletedVersionId: versionId,
    remainingCount: remaining.length,
  };
}

export async function deleteDesignProject(
  actor: SessionUserDto,
  requestId: number,
) {
  await assertCanAccessDesignProject(actor, requestId);

  const existing = await prisma.designRequest.findUnique({
    where: { id: requestId },
    include: { assetVersions: { select: { storageObjectKey: true } } },
  });
  if (!existing) throw new Error('Không tìm thấy dự án thiết kế cần xóa.');

  const meta = parseProjectMetadata(existing.installPositionJson);
  const candidateKeys = [
    existing.sitePhotoUrl,
    existing.aiDraftImageUrl,
    existing.finalRenderUrl,
    ...existing.assetVersions.map((v) => v.storageObjectKey),
    ...(meta.photos || []).map((p) => p.storageObjectKey),
  ];

  await prisma.$transaction([
    prisma.designAssetVersion.deleteMany({ where: { designRequestId: requestId } }),
    prisma.designRequest.delete({ where: { id: requestId } }),
    prisma.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: 'DESIGN_PROJECT_DELETED',
        targetType: 'DesignRequest',
        targetId: String(requestId),
        detailsJson: JSON.stringify({ deletedRequestId: requestId }),
      },
    }),
  ]);

  bumpDomainRevisions(['design', 'leads', 'reports', 'notifications'], 'design_project_deleted');

  await cleanupUnusedDesignStorageKeys(candidateKeys);

  return { ok: true, deletedId: requestId };
}


export async function approveDesignAssetVersion(
  actor: SessionUserDto,
  requestId: number,
  input: ApproveDesignVersionDto
) {
  await assertCanAccessDesignProject(actor, requestId);

  const existing = await prisma.designRequest.findUnique({
    where: { id: requestId },
    include: { assetVersions: true },
  });

  if (!existing) throw new Error('Không tìm thấy yêu cầu thiết kế.');
  if (
    typeof input.expectedVersion === 'number' &&
    input.expectedVersion > 0 &&
    existing.version !== input.expectedVersion
  ) {
    throw new ConcurrencyConflictError('DesignRequest', requestId, input.expectedVersion);
  }

  const targetVer = existing.assetVersions.find((v) => v.id === input.versionId);
  if (!targetVer) {
    throw new Error('Phiên bản thiết kế cần phê duyệt không thuộc yêu cầu này.');
  }

  await prisma.$transaction([
    prisma.designAssetVersion.updateMany({
      where: { designRequestId: requestId },
      data: { isApprovedFinal: false },
    }),
    prisma.designAssetVersion.update({
      where: { id: targetVer.id },
      data: { isApprovedFinal: true },
    }),
    prisma.designRequest.update({
      where: { id: requestId },
      data: {
        approvedVersionId: targetVer.id,
        finalRenderUrl: targetVer.storageObjectKey,
        designStatus: 'completed',
        completedAt: new Date(),
        version: { increment: 1 },
      },
    }),
    prisma.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: 'DESIGN_VERSION_APPROVED',
        targetType: 'DesignRequest',
        targetId: String(requestId),
        detailsJson: JSON.stringify({
          approvedVersionId: targetVer.id,
          versionNumber: targetVer.versionNumber,
          note: input.note,
        }),
      },
    }),
  ]);

  if (existing.leadId) {
    await notifyLeadSalesOnDesignCompleted({
      leadId: existing.leadId,
      designRequestId: requestId,
      versionNumber: targetVer.versionNumber,
      actor,
      note: input.note || undefined,
      storageObjectKey: targetVer.storageObjectKey,
      fileSizeBytes: targetVer.fileSizeBytes,
    });
  }

  // Record anonymized successful LED pattern when approving an AI quick-install version (Zero PII)
  try {
    if (targetVer.parametersJson) {
      const vp = JSON.parse(targetVer.parametersJson) as {
        ledScreens?: LedScreenInstanceDto[];
        contextHint?: string;
      };
      if (Array.isArray(vp.ledScreens) && vp.ledScreens.length > 0) {
        const s0 = vp.ledScreens[0];
        const projMeta = parseProjectMetadata(existing.installPositionJson);
        recordApprovedLedPattern({
          contextType: vp.contextHint || projMeta.installationInfo || existing.ledCategory || 'led_scene',
          shapeType: s0.shapeType,
          brightnessPct: s0.material?.brightnessPct ?? 102,
          bezelThicknessPx: s0.material?.bezelThicknessPx ?? 6,
          transparencyPct: s0.material?.transparencyPct ?? 0,
          cornerRoundnessPct: s0.cornerRoundnessPct ?? 0,
          savedAt: new Date().toISOString(),
        });
      }
    }
  } catch {
    // Non-fatal pattern learning
  }

  bumpDomainRevisions(['design', 'leads', 'reports', 'notifications'], 'design_version_approved');

  return {
    requestId,
    approvedVersionId: targetVer.id,
    status: 'completed',
  };
}

export async function regenerateDesignDraftByAi(
  actor: SessionUserDto,
  requestId: number,
  input: RegenerateDesignDraftDto
) {
  return processChatDesignRequest(actor, requestId, {
    expectedVersion: input.expectedVersion,
    prompt: input.aiPrompt,
    quality: input.quality || 'draft',
    providerId: input.providerId,
    modelId: input.modelId,
    screenWidthM: input.screenWidthM,
    screenHeightM: input.screenHeightM,
    bannerWidthPx: input.bannerWidthPx,
    bannerHeightPx: input.bannerHeightPx,
    aspectRatio: input.aspectRatio,
    simulateAiTimeout: input.simulateAiTimeout,
    asyncMode: input.asyncMode,
    idempotencyKey: input.idempotencyKey,
  });
}

export async function saveCompositedDraftVersion(
  actor: SessionUserDto,
  requestId: number,
  params: {
    fileName: string;
    mimeType: string;
    buffer: Buffer;
    note?: string;
    placementQuad?: QuadCoordinatesDto;
  }
) {
  await assertCanAccessDesignProject(actor, requestId);

  const existing = await prisma.designRequest.findUnique({
    where: { id: requestId },
    include: {
      assetVersions: {
        orderBy: { versionNumber: 'desc' },
        take: 1,
      },
    },
  });

  if (!existing) {
    throw new Error('Không tìm thấy yêu cầu thiết kế.');
  }

  const savedFile = savePrivateBusinessFile({
    bucket: 'design',
    prefix: `studio-composite-req-${requestId}`,
    fileBuffer: params.buffer,
    declaredMimeType: params.mimeType || 'image/png',
    originalFileName: params.fileName,
  });

  const currentMeta = parseProjectMetadata(existing.installPositionJson);

  const createdVersion = await createDesignAssetVersionSafe(requestId, (versionNumber) => ({
    designRequestId: requestId,
    versionNumber,
    versionType: 'ai_draft',
    storageObjectKey: savedFile.storageObjectKey,
    mimeType: savedFile.mimeType,
    fileSizeBytes: savedFile.fileSizeBytes,
    promptUsed: params.note || `Bản ghép phối cảnh 3D trực tiếp trên ảnh hiện trạng (v${versionNumber})`,
    parametersJson: JSON.stringify({
      studioComposite: true,
      providerId: 'local_sandbox',
      modelUsed: 'Toàn Trung Live 3D Compositor',
      placementQuad: params.placementQuad || currentMeta.placementQuad,
    }),
    uploadedByUserId: actor.id,
    isApprovedFinal: false,
  }));
  const nextVersionNumber = createdVersion.versionNumber;

  const existingChat = currentMeta.chatMessages || [];
  const isTaoAnhCommand = params.note ? /^@/i.test(params.note.trim()) : false;
  const updatedChat: DesignChatMessageDto[] = [
    ...existingChat,
    ...(isTaoAnhCommand && params.note
      ? [
          {
            id: `msg-user-${Date.now()}`,
            role: 'user' as const,
            text: params.note,
            timestamp: new Date().toISOString(),
            chatMode: 'image_generator' as const,
          },
        ]
      : []),
    {
      id: `msg-composite-${Date.now() + 1}`,
      role: 'assistant',
      text: isTaoAnhCommand
        ? `Đã thực thi lệnh **${DAO_TAO_ANH_POSTER_REGEX.test(params.note || '') ? '@TaoAnhPoster' : '@TaoAnh'}** và xuất bản thiết kế mới **v${nextVersionNumber}** trực tiếp trên ảnh công trình.`
        : `Đã kết xuất & lưu bản ghép phối cảnh 3D thực tế (v${nextVersionNumber}) vào thư viện Phiên bản AI.`,
      timestamp: new Date().toISOString(),
      chatMode: 'image_generator',
      versionNumber: nextVersionNumber,
      versionId: createdVersion.id,
      providerId: 'local_sandbox',
      modelUsed: DAO_TAO_ANH_POSTER_REGEX.test(params.note || '')
        ? 'AI Tạo Poster LED (@TaoAnhPoster)'
        : 'AI Phối Cảnh 3D LED (@TaoAnh)',
      durationSec: 0.8,
      cost: isTaoAnhCommand ? '$0.020' : '$0.000',
      status: 'success',
    },
  ];

  const updatedMetadata: StoredMetadata = {
    ...currentMeta,
    placementQuad: params.placementQuad || currentMeta.placementQuad,
    chatMessages: updatedChat,
  };

  await prisma.designRequest.update({
    where: { id: requestId },
    data: {
      aiDraftImageUrl: savedFile.storageObjectKey,
      installPositionJson: JSON.stringify(updatedMetadata),
      designStatus: 'ai_drafting',
      version: { increment: 1 },
    },
  });

  bumpDomainRevisions(['design', 'reports'], 'design_composited_saved');

  return {
    requestId,
    versionId: createdVersion.id,
    versionNumber: createdVersion.versionNumber,
  };
}

export async function uploadDesignerFinalRender(
  actor: SessionUserDto,
  requestId: number,
  params: {
    fileName: string;
    mimeType: string;
    buffer: Buffer;
    note?: string;
  }
) {
  await assertCanAccessDesignProject(actor, requestId);

  const existing = await prisma.designRequest.findUnique({
    where: { id: requestId },
    include: {
      assetVersions: {
        orderBy: { versionNumber: 'desc' },
        take: 1,
      },
    },
  });

  if (!existing) {
    throw new Error('Không tìm thấy yêu cầu thiết kế.');
  }

  const savedFile = savePrivateBusinessFile({
    bucket: 'design',
    prefix: `final-render-req-${requestId}`,
    fileBuffer: params.buffer,
    declaredMimeType: params.mimeType,
    originalFileName: params.fileName,
    allowPdfOrDoc: true,
  });

  const finalVer = await createDesignAssetVersionSafe(requestId, (versionNumber) => ({
    designRequestId: requestId,
    versionNumber,
    versionType: 'final_render',
    storageObjectKey: savedFile.storageObjectKey,
    mimeType: savedFile.mimeType,
    fileSizeBytes: savedFile.fileSizeBytes,
    promptUsed: params.note || 'Bản thiết kế hoàn thiện tải lên bởi Designer (Photoshop/3DsMax)',
    parametersJson: JSON.stringify({ manualDesignerUpload: true }),
    uploadedByUserId: actor.id,
    isApprovedFinal: true,
  }));

  await prisma.designRequest.update({
    where: { id: requestId },
    data: {
      finalRenderUrl: savedFile.storageObjectKey,
      approvedVersionId: finalVer.id,
      designStatus: 'completed',
      completedAt: new Date(),
      notes: params.note || existing.notes,
      version: { increment: 1 },
    },
  });

  if (existing.leadId) {
    await notifyLeadSalesOnDesignCompleted({
      leadId: existing.leadId,
      designRequestId: requestId,
      versionNumber: finalVer.versionNumber,
      actor,
      note: params.note,
      storageObjectKey: savedFile.storageObjectKey,
      fileSizeBytes: savedFile.fileSizeBytes,
    });
  }

  bumpDomainRevisions(['design', 'leads', 'reports', 'notifications'], 'design_final_uploaded');

  return {
    requestId,
    versionId: finalVer.id,
    versionNumber: finalVer.versionNumber,
  };
}

/**
 * Đánh giá thông số kỹ thuật LED, cấu hình ghép cabinet chuẩn mm và danh mục vật tư BOM hoàn toàn độc lập ở phía Server.
 */
export async function evaluateProjectTechnicalBom(
  actor: SessionUserDto,
  requestId: number,
  overrides?: {
    widthMm?: number | null;
    heightMm?: number | null;
    pixelPitch?: string | null;
    cabinetModelCode?: string | null;
    screenStyle?: 'flat' | 'curved' | 'corner_90';
  }
) {
  await assertCanAccessDesignProject(actor, requestId);
  const existing = await prisma.designRequest.findUnique({ where: { id: requestId } });
  if (!existing) {
    throw new Error('Không tìm thấy dự án thiết kế.');
  }
  const meta = parseProjectMetadata(existing.installPositionJson);
  const dims = parseDimensions(existing.screenDimensions);
  const widthMm =
    overrides?.widthMm !== undefined
      ? overrides.widthMm
      : meta.screenWidthM
        ? Math.round(meta.screenWidthM * 1000)
        : dims.screenWidthM
          ? Math.round(dims.screenWidthM * 1000)
          : null;
  const heightMm =
    overrides?.heightMm !== undefined
      ? overrides.heightMm
      : meta.screenHeightM
        ? Math.round(meta.screenHeightM * 1000)
        : dims.screenHeightM
          ? Math.round(dims.screenHeightM * 1000)
          : null;
  const pixelPitch =
    overrides?.pixelPitch ?? meta.pixelPitch ?? meta.productSpec?.pixelPitch ?? 'P2.5';
  const cabinetModelCode = overrides?.cabinetModelCode ?? meta.cabinetModelCode ?? 'CAB_640_480';
  const screenStyle = overrides?.screenStyle ?? meta.screenStyle ?? 'flat';

  const evaluation = evaluateLedTechnicalConfig({
    widthMm,
    heightMm,
    pixelPitch,
    cabinetModelCode,
    screenStyle,
  });

  return {
    requestId,
    evaluation,
  };
}

/**
 * Thử lại an toàn (Singleflight + Idempotent) lệnh tạo ảnh bị lỗi / quá thời gian gần nhất của dự án.
 */
export async function retryLastFailedDesignGeneration(
  actor: SessionUserDto,
  requestId: number,
  asyncMode = false
) {
  await assertCanAccessDesignProject(actor, requestId);
  if (activeDesignJobLocks.has(requestId)) {
    throw new Error('Dự án đang có tiến trình kết xuất chạy nền, vui lòng chờ hoàn tất.');
  }

  const existing = await prisma.designRequest.findUnique({ where: { id: requestId } });
  if (!existing) {
    throw new Error('Không tìm thấy dự án thiết kế.');
  }
  const meta = parseProjectMetadata(existing.installPositionJson);
  const messages = meta.chatMessages || [];
  let promptToRetry: string | null = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === 'assistant' && (m.status === 'failed' || m.status === 'timeout')) {
      const prevUser = messages
        .slice(0, i)
        .reverse()
        .find((u) => u.role === 'user');
      if (prevUser?.text) {
        promptToRetry = prevUser.text;
        break;
      }
    }
  }
  if (!promptToRetry) {
    promptToRetry = existing.prompt?.startsWith('@')
      ? existing.prompt
      : `@TaoAnh: ${existing.prompt || 'Ghép phối cảnh màn hình LED theo thông số hiện tại'}`;
  }

  return await processChatDesignRequest(actor, requestId, {
    expectedVersion: existing.version,
    prompt: promptToRetry,
    quality: 'draft',
    asyncMode,
    idempotencyKey: `retry-design-${requestId}-${existing.version}-${Date.now()}`,
  });
}

/**
 * Phương án 1 + Phương án 2 (Tiết kiệm Token M05):
 * Chuẩn hóa ý tưởng thô thành Prompt Preview có cấu trúc (chỉ dùng text LLM rẻ hoặc local 0-token),
 * TUYỆT ĐỐI KHÔNG gọi Image Generation API cho đến khi người dùng bấm Duyệt & Gọi API tạo ảnh.
 * Đồng thời thống kê số tin nhắn cũ & phiên bản rẽ nhánh bị bỏ qua (Stateless Version Branching)
 * và hạn mức tạo ảnh Cloud mềm của dự án.
 */
export async function preparePromptPreviewForDesign(
  actor: SessionUserDto,
  requestId: number,
  input: PreparePromptPreviewDto
): Promise<DesignPromptPreviewDto> {
  await assertCanAccessDesignProject(actor, requestId);

  const rawPrompt = (input.prompt || '').trim();
  if (!rawPrompt) {
    throw new Error('Vui lòng nhập ý tưởng hoặc câu lệnh chỉnh sửa.');
  }

  const piiCheck = containsCustomerPiiInPrompt(rawPrompt);
  if (piiCheck.hasPii) {
    throw new Error(
      `ZERO_PII_BLOCKED: ${piiCheck.reason || 'Phát hiện thông tin cá nhân khách hàng (SĐT/Email/CCCD) trong nội dung prompt. Vui lòng xóa trước khi gửi tới AI.'}`
    );
  }

  const existing = await prisma.designRequest.findUnique({
    where: { id: requestId },
    include: {
      assetVersions: { orderBy: { versionNumber: 'desc' } },
    },
  });
  if (!existing) {
    throw new Error('Không tìm thấy dự án thiết kế.');
  }

  const currentMeta = parseProjectMetadata(existing.installPositionJson);
  const photosList = currentMeta.photos || [];
  const activePhotoObj =
    (input.selectedPhotoId
      ? photosList.find((p) => p.id === input.selectedPhotoId)
      : undefined) ||
    photosList.find((p) => p.selected) ||
    photosList[0] ||
    null;

  const requestedParentVerId = input.parentVersionId ?? input.sourceVersionId ?? null;
  const sourceVersionObj = requestedParentVerId
    ? existing.assetVersions.find((v) => v.id === requestedParentVerId) || null
    : null;

  const sourceOrigin: 'version' | 'survey_photo' | 'none' = sourceVersionObj
    ? 'version'
    : activePhotoObj
      ? 'survey_photo'
      : 'none';

  const sourceLabel = sourceVersionObj
    ? `Phiên bản v${sourceVersionObj.versionNumber}`
    : activePhotoObj
      ? `Ảnh hiện trạng (${activePhotoObj.name || 'Chính'})`
      : 'Khởi tạo mới từ Prompt';

  const statelessBranching = input.statelessBranching !== false;
  const omittedHistoryMessagesCount = statelessBranching
    ? (currentMeta.chatMessages || []).length
    : 0;
  const omittedSiblingVersionsCount =
    statelessBranching && sourceVersionObj
      ? existing.assetVersions.filter((v) => v.versionNumber > sourceVersionObj.versionNumber).length
      : 0;

  const isBannerWorkflow =
    input.taskCode === 'banner_generate' ||
    DAO_TAO_ANH_POSTER_REGEX.test(rawPrompt) ||
    existing.requestType === 'banner';
  const workflow: 'perspective_3d' | 'banner' = isBannerWorkflow ? 'banner' : 'perspective_3d';

  const cleanIdea = rawPrompt
    .replace(DAO_TAO_ANH_POSTER_REGEX, '')
    .replace(DAO_TAO_ANH_REGEX, '')
    .trim() || rawPrompt;

  const widthM = currentMeta.screenWidthM ?? 4.8;
  const heightM = currentMeta.screenHeightM ?? 2.7;
  const pitch = currentMeta.pixelPitch || 'P2.5 Indoor';
  const screenStyle = currentMeta.screenStyle || 'flat';
  const aspectRatio = input.aspectRatio || existing.aspectRatio || '16:9';
  const bannerW = input.designBrief?.outputWidthPx || currentMeta.bannerWidthPx || 1536;
  const bannerH = input.designBrief?.outputHeightPx || currentMeta.bannerHeightPx || 1024;

  const computedSpecTag = computeCompactLedSpecTag({
    widthM,
    heightM,
    pitch,
    screenStyle,
    cabinetModelCode: currentMeta.cabinetModelCode,
  });
  const designSpecsSummary =
    workflow === 'banner'
      ? `Banner/Poster ${bannerW}×${bannerH}px (${aspectRatio})`
      : `${computedSpecTag.compactSummary} · Tỷ lệ ${aspectRatio}`;

  // Count successful Cloud image renders used in this project (soft quota guardrail = 5)
  const cloudRendersUsedInProject = await prisma.aiUsageLog.count({
    where: {
      designRequestId: requestId,
      status: 'success',
      taskType: { not: 'chat' },
    },
  });
  const projectSoftQuotaLimit = 5;
  const quotaWarning =
    cloudRendersUsedInProject >= projectSoftQuotaLimit
      ? `Dự án đã dùng ${cloudRendersUsedInProject}/${projectSoftQuotaLimit} lượt tạo ảnh Cloud. Hãy rà kỹ Prompt bên dưới hoặc giữ chế độ Nháp 1K để tránh lãng phí token.`
      : null;

  // Deterministic $0 high-quality structured prompt from Toàn Trung Playbook
  const includeSpecCallout =
    workflow === 'perspective_3d' &&
    /số\s*liệu|thông\s*số|kích\s*thước|bản\s*vẽ|chú\s*thích|callout|m2|m²|mm\b/i.test(cleanIdea);
  let refinedPrompt = buildHighQualityStructuredPrompt({
    workflow,
    cleanIdea,
    widthM,
    heightM,
    bannerWidthPx: bannerW,
    bannerHeightPx: bannerH,
    aspectRatio,
    pitch,
    screenStyle,
    cabinetModelCode: currentMeta.cabinetModelCode,
    sourceLabel,
    isBranchEdit: Boolean(sourceVersionObj),
    includeSpecCallout,
  });
  let refinerSource: 'gemini_text' | 'local_structured' = 'local_structured';
  let estimatedTextTokens = 0;

  // Optional cheap text-only refinement using Gemini Flash OR 3rd-party OpenAI-compatible cheap chat model (ZERO image API call!)
  const { config: aiCatalogCfg } = AiDesignProviderFactory.getCatalog();
  const geminiCred = resolveEffectiveProviderCredential('google_imagen', aiCatalogCfg);
  const customCred = resolveEffectiveProviderCredential('custom_endpoint', aiCatalogCfg);
  const openAiCred = resolveEffectiveProviderCredential('openai_dalle', aiCatalogCfg);
  const canCallRemoteRefiner =
    process.env.NODE_ENV !== 'test' && !process.env.DISABLE_GEMINI_PROMPT_REFINER;

  const systemPrompt = buildCompactRefinerSystemPrompt({
    workflow,
    designSpecsSummary,
    sourceLabel,
    isBranchEdit: Boolean(sourceVersionObj),
    includeSpecCallout,
  });

  const applyCandidateRefinedPrompt = (candidateText: string | undefined, tokensUsed?: number) => {
    if (!candidateText || candidateText.length < 12 || containsCustomerPiiInPrompt(candidateText).hasPii) {
      return false;
    }
    const normalized = candidateText.replace(/^["'`]+|["'`]+$/g, '').trim();
    const hasTag = DAO_TAO_ANH_REGEX.test(normalized) || DAO_TAO_ANH_POSTER_REGEX.test(normalized);
    refinedPrompt = hasTag
      ? normalized
      : `${workflow === 'banner' ? '@TaoAnhPoster:' : '@TaoAnh:'} ${normalized}`;
    refinerSource = 'gemini_text';
    estimatedTextTokens =
      tokensUsed ||
      Math.max(60, Math.round((systemPrompt.length + cleanIdea.length + refinedPrompt.length) / 3.5));
    return true;
  };

  if (canCallRemoteRefiner && geminiCred.apiKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiCred.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [{ text: `${systemPrompt}\n\nÝ tưởng thô: ${cleanIdea}` }],
              },
            ],
            generationConfig: {
              temperature: 0.3,
              maxOutputTokens: 200,
            },
          }),
        }
      );
      if (resp.ok) {
        const json = (await resp.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          usageMetadata?: { totalTokenCount?: number };
        };
        applyCandidateRefinedPrompt(
          json.candidates?.[0]?.content?.parts?.[0]?.text?.trim(),
          json.usageMetadata?.totalTokenCount,
        );
      }
    } catch {
      // Gracefully fall through to 3rd-party gateway or deterministic $0 prompt
    } finally {
      clearTimeout(timer);
    }
  }

  // Fallback Step-1 text refiner via 3rd-party / OpenAI-compatible cheap chat model if Gemini did not refine
  if (canCallRemoteRefiner && refinerSource === 'local_structured') {
    const gwKey = customCred.apiKey || openAiCred.apiKey;
    const gwRawBase = customCred.apiKey
      ? customCred.apiEndpoint || 'https://api.openai.com/v1'
      : openAiCred.apiEndpoint || 'https://api.openai.com/v1';
    if (gwKey) {
      const cleanBase = gwRawBase
        .replace(/\/(images\/generations|images\/edits|chat\/completions|models).*$/i, '')
        .replace(/\/+$/, '');
      const chatUrl = cleanBase.endsWith('/v1') ? `${cleanBase}/chat/completions` : `${cleanBase}/v1/chat/completions`;
      const discoveredCheap = (
        aiCatalogCfg.providers.custom_endpoint?.discoveredModels ||
        aiCatalogCfg.providers.openai_dalle?.discoveredModels ||
        []
      )
        .map((m) => m.id.trim())
        .filter((id) => id && AiDesignProviderFactory.isChatOnlyModel(id))
        .sort((a, b) => rankCostOptimalChatModel(a) - rankCostOptimalChatModel(b));
      const cheapModel = discoveredCheap[0] || 'gpt-4o-mini';
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const resp = await fetch(chatUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${gwKey}`,
            'Content-Type': 'application/json',
          },
          signal: controller.signal,
          body: JSON.stringify({
            model: cheapModel,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: `Ý tưởng thô: ${cleanIdea}` },
            ],
            temperature: 0.3,
            max_tokens: 200,
          }),
        });
        if (resp.ok) {
          const json = (await resp.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
            usage?: { total_tokens?: number };
          };
          applyCandidateRefinedPrompt(
            json.choices?.[0]?.message?.content?.trim(),
            json.usage?.total_tokens,
          );
        }
      } catch {
        // Keep deterministic $0 Playbook prompt
      } finally {
        clearTimeout(timer);
      }
    }
  }

  const quality: 'draft' | 'high_quality' = input.quality === 'high_quality' ? 'high_quality' : 'draft';
  const estimatedImageCostUsd =
    input.providerId === 'local_sandbox'
      ? '$0.00 (Local Studio)'
      : quality === 'high_quality'
        ? '~$0.08 – $0.12 / ảnh Final'
        : '~$0.02 – $0.04 / ảnh Nháp 1K';

  return {
    requestId,
    rawInstruction: rawPrompt,
    refinedPrompt,
    workflow,
    quality,
    modelId: input.modelId || 'gemini-2.5-flash-image',
    sourceOrigin,
    sourceVersionId: sourceVersionObj?.id ?? null,
    sourceVersionNumber: sourceVersionObj?.versionNumber ?? null,
    sourceLabel,
    statelessBranching,
    omittedHistoryMessagesCount,
    omittedSiblingVersionsCount,
    designSpecsSummary,
    estimatedTextTokens,
    estimatedImageCostUsd,
    cloudRendersUsedInProject,
    projectSoftQuotaLimit,
    quotaWarning,
    refinerSource,
  };
}

export {
  autoDetectLedPlacement,
  executeQuickLedInstall,
  generateLedScreenContent,
} from './quick-led-studio.service';
