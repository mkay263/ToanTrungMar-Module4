import fs from 'node:fs';
import { prisma } from '@toantrung/database';
import {
  sanitizeProjectOrSubjectText,
  toMonetaryAmountDto,
  type DesignActiveJobDto,
  type DesignAssetVersionItemDto,
  type DesignBriefDto,
  type DesignChatMessageDto,
  type DesignRequestItemDto,
  type DesignStatus,
  type DesignTaskCode,
  type DesignType,
  type LedProductSpecDto,
  type LedScreenInstanceDto,
  type ProjectPhotoItemDto,
  type QuadCoordinatesDto,
} from '@toantrung/contracts';
import {
  deletePrivateBusinessFile,
  readPrivateBusinessFile,
  resolvePrivateBusinessFilePath,
} from '../../core/storage/private-files.service';
import { bumpDomainRevisions } from '../../core/cache/server-data-cache';
import type { ProviderStatusInfo } from './providers';
import type { CompositingProtectionMode, ProjectDesignContext } from './design-context';
import { buildVerifiedLedProductSpecDto } from './led-technical.engine';
import { validateGeneratedImageBuffer } from './perspective-compositor';

export const DEFAULT_SHOWROOM_PHOTO = '/brand/toantrung-led-wall.png';

export const DEFAULT_PLACEMENT_QUAD: QuadCoordinatesDto = {
  topLeft: { x: 64.2, y: 44.5 },
  topRight: { x: 93.8, y: 45.2 },
  bottomRight: { x: 94.5, y: 72.8 },
  bottomLeft: { x: 64.5, y: 70.1 },
};

export const DAO_TAO_ANH_POSTER_REGEX =
  /^\s*@(?:banner|baneer|tao[\s_-]*banner|tạo[\s_-]*banner|tao[\s_-]*anh[\s_-]*banner|tao[\s_-]*anh[\s_-]*poster|tạo[\s_-]*ảnh[\s_-]*poster|tao[\s_-]*poster|tạo[\s_-]*poster|poster)(?=$|[\s:,\-–—])\s*[:\-–—]?\s*/i;

export const DAO_TAO_ANH_REGEX =
  /^\s*@(?:banner|baneer|tao[\s_-]*banner|tạo[\s_-]*banner|tao[\s_-]*anh[\s_-]*banner|tao[\s_-]*anh[\s_-]*poster|tạo[\s_-]*ảnh[\s_-]*poster|tao[\s_-]*poster|tạo[\s_-]*poster|poster|sua[\s_-]*anh|sửa[\s_-]*ảnh|chinh[\s_-]*anh|chỉnh[\s_-]*ảnh|edit[\s_-]*image|tao[\s_-]*anh|tạo[\s_-]*ảnh|taoj[\s_-]*anh|draw|render)(?=$|[\s:,\-–—])\s*[:\-–—]?\s*/i;

export interface StoredMetadata {
  projectName?: string;
  contactName?: string | null;
  installationInfo?: string | null;
  productId?: number | null;
  taskCode?: DesignTaskCode | null;
  designBrief?: DesignBriefDto | null;
  websiteId?: string | null;
  websiteDomain?: string | null;
  campaignId?: string | null;
  campaignName?: string | null;
  contentId?: number | null;
  sourceModule?: string | null;
  pixelPitch?: string;
  cabinetModelCode?: string | null;
  compositingMode?: CompositingProtectionMode;
  screenStyle?: 'flat' | 'curved' | 'corner_90';
  screenWidthM?: number;
  screenHeightM?: number;
  bannerWidthPx?: number;
  bannerHeightPx?: number;
  aspectLocked?: boolean;
  isArchived?: boolean;
  photos?: ProjectPhotoItemDto[];
  placementQuad?: QuadCoordinatesDto;
  ledScreens?: LedScreenInstanceDto[];
  chatMessages?: DesignChatMessageDto[];
  productSpec?: LedProductSpecDto;
  designContext?: ProjectDesignContext;
  activeJob?: DesignActiveJobDto | null;
  processedIdempotencyKeys?: Record<
    string,
    { versionId: number; versionNumber: number; timestamp: string }
  >;
}

export interface CachedAssetFileMeta {
  fileAvailable: boolean;
  fileSizeBytes: number;
  mimeType: string | null;
  widthPx: number | null;
  heightPx: number | null;
}

export const DESIGN_REQUEST_INCLUDE = {
  lead: true,
  requestedBySales: true,
  assignedDesigner: true,
  assetVersions: {
    include: {
      uploadedBy: true,
      aiUsageLog: true,
    },
    orderBy: { versionNumber: 'asc' as const },
  },
} as const;

export async function findSingleDesignRequestRow(requestId: number) {
  return prisma.designRequest.findUnique({
    where: { id: requestId },
    include: DESIGN_REQUEST_INCLUDE,
  });
}

export type DesignRequestFullRow = NonNullable<Awaited<ReturnType<typeof findSingleDesignRequestRow>>>;

const globalForDesignRuntime = globalThis as unknown as {
  __toantrungDesignJobLocks?: Map<number, { jobId: string; startedAt: number }>;
  __toantrungPrivateAssetMetaCache?: Map<string, CachedAssetFileMeta>;
};

export const activeDesignJobLocks =
  globalForDesignRuntime.__toantrungDesignJobLocks ??
  (globalForDesignRuntime.__toantrungDesignJobLocks = new Map<
    number,
    { jobId: string; startedAt: number }
  >());

export async function getNextDesignAssetVersionNumber(designRequestId: number): Promise<number> {
  const latest = await prisma.designAssetVersion.findFirst({
    where: { designRequestId },
    orderBy: { versionNumber: 'desc' },
    select: { versionNumber: true },
  });
  return (latest?.versionNumber ?? 0) + 1;
}

export async function createDesignAssetVersionSafe(
  designRequestId: number,
  buildData: (
    versionNumber: number
  ) => Parameters<typeof prisma.designAssetVersion.create>[0]['data']
) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const versionNumber = await getNextDesignAssetVersionNumber(designRequestId);
    try {
      return await prisma.designAssetVersion.create({
        data: buildData(versionNumber),
      });
    } catch (err: unknown) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'P2002' && attempt < 4) {
        continue;
      }
      throw err;
    }
  }
  throw new Error('Không thể cấp số phiên bản thiết kế mới do xung đột đồng thời.');
}

export function mapDbRequestTypeToDto(dbType: string): DesignType {
  return dbType === 'banner' ? 'banner' : 'perspective_3d';
}

export function mapDbStatusToDto(dbStatus: string): DesignStatus {
  if (dbStatus === 'completed') return 'completed';
  if (dbStatus === 'in_review') return 'in_review';
  if (dbStatus === 'ai_drafting' || dbStatus === 'ai_drafted') return 'ai_drafted';
  return 'pending';
}

export function parseDimensions(dimStr: string | null): {
  screenWidthM: number | null;
  screenHeightM: number | null;
  bannerWidthPx: number | null;
  bannerHeightPx: number | null;
} {
  if (!dimStr) {
    return {
      screenWidthM: null,
      screenHeightM: null,
      bannerWidthPx: null,
      bannerHeightPx: null,
    };
  }
  const pxMatch = dimStr.match(/(\d+)\s*x\s*(\d+)\s*px/i);
  if (pxMatch) {
    return {
      screenWidthM: null,
      screenHeightM: null,
      bannerWidthPx: Number(pxMatch[1]),
      bannerHeightPx: Number(pxMatch[2]),
    };
  }
  const mMatch = dimStr.match(/([\d.,]+)\s*m?\s*x\s*(?:Cao\s*)?([\d.,]+)\s*m/i);
  if (mMatch) {
    return {
      screenWidthM: Number(mMatch[1].replace(',', '.')),
      screenHeightM: Number(mMatch[2].replace(',', '.')),
      bannerWidthPx: null,
      bannerHeightPx: null,
    };
  }
  return {
    screenWidthM: null,
    screenHeightM: null,
    bannerWidthPx: null,
    bannerHeightPx: null,
  };
}

export function computeLedProductSpec(params: {
  productId?: number;
  productCode?: string;
  productName?: string;
  categoryGroup?: string;
  widthM?: number;
  heightM?: number;
  pitch?: string;
  screenStyle?: 'flat' | 'curved' | 'corner_90';
  cabinetModelCode?: string | null;
}): LedProductSpecDto {
  return buildVerifiedLedProductSpecDto(params);
}

export function parseProjectMetadata(jsonStr: string | null): StoredMetadata {
  if (!jsonStr) return {};
  try {
    return JSON.parse(jsonStr) as StoredMetadata;
  } catch {
    return {};
  }
}

export async function cleanupUnusedDesignStorageKeys(
  keys: Array<string | null | undefined>
): Promise<void> {
  const uniqueKeys = Array.from(
    new Set(
      keys
        .map((k) => (typeof k === 'string' ? k.trim() : ''))
        .filter((k) => k.length > 0 && !k.startsWith('http://') && !k.startsWith('https://'))
    )
  );
  for (const key of uniqueKeys) {
    const [versionRefCount, requestRefCount] = await Promise.all([
      prisma.designAssetVersion.count({ where: { storageObjectKey: key } }),
      prisma.designRequest.count({
        where: {
          OR: [
            { sitePhotoUrl: key },
            { aiDraftImageUrl: key },
            { finalRenderUrl: key },
            { installPositionJson: { contains: key } },
          ],
        },
      }),
    ]);
    if (versionRefCount === 0 && requestRefCount === 0) {
      deletePrivateBusinessFile(key);
    }
  }
}

export function getPrivateAssetMetaCached(storageObjectKey: string): CachedAssetFileMeta | null {
  if (!storageObjectKey) return null;
  const fullPath = resolvePrivateBusinessFilePath(storageObjectKey);
  if (!fullPath) return null;
  try {
    const stat = fs.statSync(fullPath);
    if (!stat.isFile() || stat.size <= 0) {
      return { fileAvailable: false, fileSizeBytes: 0, mimeType: null, widthPx: null, heightPx: null };
    }
    const cache =
      globalForDesignRuntime.__toantrungPrivateAssetMetaCache ??
      (globalForDesignRuntime.__toantrungPrivateAssetMetaCache = new Map<string, CachedAssetFileMeta>());
    const cacheKey = `${fullPath}:${stat.mtimeMs}:${stat.size}`;
    const hit = cache.get(cacheKey);
    if (hit) return hit;

    const fileData = readPrivateBusinessFile(storageObjectKey);
    const measured = fileData && fileData.buffer.length > 0 ? validateGeneratedImageBuffer(fileData.buffer) : null;
    const entry: CachedAssetFileMeta = {
      fileAvailable: Boolean(fileData && fileData.buffer.length > 0),
      fileSizeBytes: fileData ? fileData.buffer.length : stat.size,
      mimeType: measured?.detectedMimeType || fileData?.mimeType || null,
      widthPx: measured?.widthPx ?? null,
      heightPx: measured?.heightPx ?? null,
    };
    if (cache.size >= 500) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
    cache.set(cacheKey, entry);
    return entry;
  } catch {
    return null;
  }
}

export async function expireStaleActiveJobInDb(requestId: number): Promise<void> {
  try {
    const row = await prisma.designRequest.findUnique({
      where: { id: requestId },
      include: { assetVersions: { take: 1, select: { id: true } } },
    });
    if (!row) return;
    const meta = parseProjectMetadata(row.installPositionJson);
    if (meta.activeJob?.status !== 'running') return;
    if (Date.now() - Date.parse(meta.activeJob.startedAt) <= 5 * 60_000) return;
    meta.activeJob = {
      ...meta.activeJob,
      status: 'failed',
      finishedAt: new Date().toISOString(),
      message: 'Tác vụ quá thời gian xử lý trên máy chủ (5 phút) hoặc tiến trình bị gián đoạn.',
    };
    await prisma.designRequest.update({
      where: { id: requestId },
      data: {
        designStatus: row.assetVersions.length > 0 ? 'ai_drafted' : 'pending',
        installPositionJson: JSON.stringify(meta),
      },
    });
    bumpDomainRevisions(['design'], 'design_stale_job_expired');
  } catch {
    // non-fatal cleanup
  }
}

export function mapDesignRequestRowToDto(
  r: DesignRequestFullRow,
  opts: {
    fallbackDesignerId: number;
    isAnonymizedLead: boolean;
    providerStatus: ProviderStatusInfo;
  }
): DesignRequestItemDto {
  const { fallbackDesignerId, isAnonymizedLead, providerStatus } = opts;
  const dims = parseDimensions(r.screenDimensions);
  const meta = parseProjectMetadata(r.installPositionJson);

  let effectiveActiveJob = meta.activeJob ?? null;
  let effectiveDbStatus = r.designStatus;
  if (
    effectiveActiveJob?.status === 'running' &&
    !activeDesignJobLocks.has(r.id) &&
    Date.now() - Date.parse(effectiveActiveJob.startedAt) > 5 * 60_000
  ) {
    effectiveActiveJob = {
      ...effectiveActiveJob,
      status: 'failed',
      finishedAt: new Date().toISOString(),
      message: 'Tác vụ quá thời gian xử lý trên máy chủ (5 phút) hoặc tiến trình bị gián đoạn.',
    };
    effectiveDbStatus = r.assetVersions.length > 0 ? 'ai_drafted' : 'pending';
    void expireStaleActiveJobInDb(r.id);
  }

  const assetVersions: DesignAssetVersionItemDto[] = r.assetVersions.map((v) => {
    let parsedVerParams: {
      providerId?: string;
      modelUsed?: string;
      requestedModel?: string | null;
      reportedModel?: string | null;
      reportedModelNote?: string | null;
      costState?: 'actual' | 'estimated' | 'unknown' | null;
      tokensActual?: boolean;
      taskCode?: DesignTaskCode | null;
      taskId?: string | null;
      inputAssetIds?: string[];
      parentVersionId?: number | null;
      generationOrigin?: 'CLOUD_AI' | 'AI_PLUS_LAYOUT' | 'LOCAL_COMPOSITE_FALLBACK' | 'DESIGNER_UPLOAD' | null;
      studioComposite?: boolean;
      referenceSitePhotoId?: string | null;
      sourcePhotoId?: string | null;
      referenceProductPhotoIds?: string[];
      sourceVersionId?: number | null;
      effectivePrompt?: string | null;
      actualWidthPx?: number | null;
      actualHeightPx?: number | null;
      statelessBranching?: boolean;
      omittedSiblingVersionsCount?: number;
    } = {};
    if (v.parametersJson) {
      try {
        parsedVerParams = JSON.parse(v.parametersJson);
      } catch {
        parsedVerParams = {};
      }
    }
    const cachedFileMeta = getPrivateAssetMetaCached(v.storageObjectKey);
    const fileAvailable = Boolean(cachedFileMeta?.fileAvailable);
    const realWidthPx =
      parsedVerParams.actualWidthPx ??
      cachedFileMeta?.widthPx ??
      dims.bannerWidthPx ??
      null;
    const realHeightPx =
      parsedVerParams.actualHeightPx ??
      cachedFileMeta?.heightPx ??
      dims.bannerHeightPx ??
      null;
    const inferredOrigin: DesignAssetVersionItemDto['generationOrigin'] =
      parsedVerParams.generationOrigin ||
      (v.versionType === 'final_render'
        ? 'DESIGNER_UPLOAD'
        : parsedVerParams.providerId === 'local_sandbox' ||
            parsedVerParams.studioComposite ||
            (parsedVerParams.modelUsed || '').includes('toantrung-studio') ||
            (parsedVerParams.modelUsed || '').includes('Compositor')
          ? 'LOCAL_COMPOSITE_FALLBACK'
          : 'CLOUD_AI');
    return {
      id: v.id,
      designRequestId: v.designRequestId,
      versionNumber: v.versionNumber,
      sourceType: v.versionType === 'final_render' ? 'DESIGNER_FINAL_UPLOAD' : 'AI_DRAFT',
      generationOrigin: inferredOrigin,
      providerId: parsedVerParams.providerId ?? null,
      modelUsed: parsedVerParams.modelUsed ?? v.aiUsageLog?.modelName ?? null,
      requestedModel: parsedVerParams.requestedModel ?? parsedVerParams.modelUsed ?? null,
      reportedModel: parsedVerParams.reportedModel ?? null,
      reportedModelNote: parsedVerParams.reportedModelNote ?? null,
      costState: parsedVerParams.costState ?? (v.aiUsageLog?.costMicros ? 'estimated' : 'unknown'),
      taskCode: parsedVerParams.taskCode ?? meta.taskCode ?? null,
      taskId: parsedVerParams.taskId ?? null,
      inputAssetIds: Array.isArray(parsedVerParams.inputAssetIds) ? parsedVerParams.inputAssetIds : [],
      parentVersionId: parsedVerParams.parentVersionId ?? parsedVerParams.sourceVersionId ?? null,
      storageObjectKey: v.storageObjectKey,
      downloadUrl: `/api/v1/design/asset/${v.id}`,
      mimeType: cachedFileMeta?.mimeType || v.mimeType,
      fileSizeBytes: cachedFileMeta ? cachedFileMeta.fileSizeBytes : v.fileSizeBytes,
      widthPx: realWidthPx,
      heightPx: realHeightPx,
      aspectRatio:
        realWidthPx && realHeightPx
          ? `${realWidthPx}×${realHeightPx}px (${r.aspectRatio || '16:9'})`
          : r.aspectRatio,
      promptUsed: v.promptUsed,
      processingDurationMs: v.aiUsageLog?.durationMs ?? r.processingTimeMs,
      tokenUsed:
        parsedVerParams.tokensActual === false
          ? null
          : v.aiUsageLog?.totalTokens ?? r.tokenCost ?? null,
      cost:
        v.aiUsageLog?.costMicros != null && v.aiUsageLog.costMicros > 0n
          ? toMonetaryAmountDto(v.aiUsageLog.costMicros, 'USD', 'micros')
          : null,
      isApprovedFinal: v.isApprovedFinal,
      uploadedByName: v.uploadedBy?.fullName || r.assignedDesigner?.fullName || 'Hệ thống AI',
      createdAt: v.createdAt.toISOString(),
      fileAvailable,
      referenceSitePhotoId:
        parsedVerParams.referenceSitePhotoId ?? parsedVerParams.sourcePhotoId ?? null,
      referenceProductPhotoIds: Array.isArray(parsedVerParams.referenceProductPhotoIds)
        ? parsedVerParams.referenceProductPhotoIds
        : [],
      sourceVersionId: parsedVerParams.sourceVersionId ?? null,
      effectivePrompt: parsedVerParams.effectivePrompt ?? v.promptUsed ?? null,
      statelessBranching:
        parsedVerParams.statelessBranching !== undefined
          ? Boolean(parsedVerParams.statelessBranching)
          : undefined,
      omittedSiblingVersionsCount:
        typeof parsedVerParams.omittedSiblingVersionsCount === 'number'
          ? parsedVerParams.omittedSiblingVersionsCount
          : undefined,
    };
  });

  const latestAiDraft = [...assetVersions].reverse().find((v) => v.sourceType === 'AI_DRAFT');
  const latestFinal = [...assetVersions]
    .reverse()
    .find((v) => v.sourceType === 'DESIGNER_FINAL_UPLOAD' || v.isApprovedFinal);

  const currency: 'VND' | 'USD' = r.costCurrency === 'VND' ? 'VND' : 'USD';

  const photos: ProjectPhotoItemDto[] = Array.isArray(meta.photos)
    ? meta.photos
    : r.sitePhotoUrl
      ? [
          {
            id: `photo-site-${r.id}`,
            name: 'Ảnh hiện trạng công trình',
            url:
              r.sitePhotoUrl.startsWith('/') || r.sitePhotoUrl.startsWith('http')
                ? r.sitePhotoUrl
                : `/api/v1/design/asset-file?key=${encodeURIComponent(r.sitePhotoUrl)}`,
            storageObjectKey: r.sitePhotoUrl,
            selected: true,
            uploadedAt: r.createdAt.toISOString(),
          },
        ]
      : [];

  const cleanedStoredChat = (meta.chatMessages || []).filter(
    (m) =>
      !m.text?.includes('Phân tích Kỹ thuật Chuyên sâu (Chuẩn thi công LED Toàn Trung') &&
      !m.text?.includes('Mình đã nhận được chia sẻ của bạn:')
  );
  const chatMessages: DesignChatMessageDto[] =
    cleanedStoredChat.length > 0
      ? cleanedStoredChat
      : [
          {
            id: `msg-ai-welcome-${r.id}`,
            role: 'assistant',
            text: providerStatus.isConfigured
              ? 'Chào bạn! Mình là ToanTrung AI — trợ lý thông minh hỗ trợ trò chuyện, tra cứu thông tin, tạo ảnh và dựng phối cảnh 3D. Bạn cần mình giúp gì hôm nay?'
              : 'Chào bạn! Mình là ToanTrung AI. Bạn có thể trò chuyện, tải ảnh công trình dựng phối cảnh hoặc gắn khóa API để sử dụng đầy đủ AI đám mây.',
            timestamp: r.createdAt.toISOString(),
            chatMode: 'consultant_free',
            modelUsed: providerStatus.isConfigured
              ? providerStatus.activeModel
              : 'ToanTrung Studio',
            cost: '$0.00',
            status: 'success',
          },
        ];

  const hasMeasuredPhysicalDims =
    meta.screenWidthM != null || dims.screenWidthM != null;
  const isUnmeasuredBannerOrBrief =
    r.requestType === 'banner' && !hasMeasuredPhysicalDims;

  const effectiveWidthM = meta.screenWidthM ?? dims.screenWidthM ?? 4.8;
  const effectiveHeightM = meta.screenHeightM ?? dims.screenHeightM ?? 2.7;
  const effectiveBannerW = meta.bannerWidthPx ?? dims.bannerWidthPx ?? 1536;
  const effectiveBannerH = meta.bannerHeightPx ?? dims.bannerHeightPx ?? 1024;
  const effectivePitch = meta.pixelPitch || meta.productSpec?.pixelPitch || 'P2.5';
  const effectiveStyle = meta.screenStyle || meta.productSpec?.screenStyle || 'flat';

  const productSpec = isUnmeasuredBannerOrBrief
    ? null
    : computeLedProductSpec({
        productCode: meta.productSpec?.productCode,
        productName: r.ledCategory || 'Màn hình LED Indoor',
        categoryGroup: meta.productSpec?.categoryGroup,
        widthM: effectiveWidthM,
        heightM: effectiveHeightM,
        pitch: effectivePitch,
        screenStyle: effectiveStyle,
      });
  if (productSpec && meta.productId) {
    productSpec.productId = meta.productId;
  }

  const cleanLeadProject = r.lead ? sanitizeProjectOrSubjectText(r.lead.projectName) : null;
  const projectName =
    meta.projectName ||
    (r.lead
      ? cleanLeadProject || r.lead.companyName || 'Dự án LED'
      : r.requestType === 'banner'
        ? 'Banner Quảng cáo LED'
        : 'Showroom LED');
  const selectedPhoto = photos.find((p) => p.selected) || photos[0];

  return {
    id: r.id,
    version: r.version,
    projectName,
    contactName: isAnonymizedLead
      ? 'Khách hàng ẩn danh (UC01)'
      : meta.contactName ?? r.lead?.contactName ?? null,
    installationInfo: isUnmeasuredBannerOrBrief
      ? meta.installationInfo ?? null
      : meta.installationInfo || 'Tường bên phải showroom, cách sàn 1.2m',
    notes: r.notes,
    leadId: r.leadId,
    leadCode: r.lead?.leadCode ?? null,
    leadProjectLabel: r.lead
      ? `${r.lead.leadCode} — ${
          isAnonymizedLead
            ? cleanLeadProject || 'Dự án LED (Ẩn danh)'
            : r.lead.companyName || r.lead.contactName || 'Dự án LED'
        }`
      : null,
    productId: meta.productId ?? null,
    productName: r.ledCategory,
    websiteId: meta.websiteId ?? null,
    websiteDomain: meta.websiteDomain ?? null,
    campaignId: meta.campaignId ?? null,
    campaignName: meta.campaignName ?? null,
    contentId: meta.contentId ?? null,
    sourceModule: meta.sourceModule ?? null,
    taskCode: meta.taskCode ?? (r.requestType === 'banner' ? 'banner_generate' : 'perspective_compose'),
    designBrief: meta.designBrief ?? null,
    requestedBySalesId: r.requestedBySalesId,
    requestedBySalesName: r.requestedBySales?.fullName ?? null,
    assignedDesignerId: r.assignedDesignerId ?? fallbackDesignerId,
    assignedDesignerName: r.assignedDesigner?.fullName ?? 'Designer Toàn Trung',
    designType: mapDbRequestTypeToDto(r.requestType),
    ledModuleSpec: r.ledCategory,
    screenWidthM: meta.screenWidthM ?? dims.screenWidthM,
    screenHeightM: meta.screenHeightM ?? dims.screenHeightM,
    installZoneBboxJson: meta.placementQuad ? JSON.stringify(meta.placementQuad) : null,
    placementQuad: meta.placementQuad || DEFAULT_PLACEMENT_QUAD,
    ledScreens: Array.isArray(meta.ledScreens) ? meta.ledScreens : undefined,
    bannerWidthPx: meta.bannerWidthPx ?? dims.bannerWidthPx ?? effectiveBannerW,
    bannerHeightPx: meta.bannerHeightPx ?? dims.bannerHeightPx ?? effectiveBannerH,
    aspectRatio: r.aspectRatio || '16:9',
    aspectLocked: meta.aspectLocked ?? true,
    isArchived: meta.isArchived ?? false,
    sitePhotoDownloadUrl: selectedPhoto?.url || null,
    photos,
    chatMessages,
    productSpec,
    aiPrompt: r.prompt ?? '',
    aiDraftDownloadUrl: latestAiDraft?.downloadUrl ?? null,
    finalRenderDownloadUrl: latestFinal?.downloadUrl ?? null,
    approvedVersionId: r.approvedVersionId,
    processingDurationSec:
      r.processingTimeMs != null ? Number((r.processingTimeMs / 1000).toFixed(2)) : null,
    tokenCost: r.tokenCost,
    totalCost:
      r.totalCostMicros != null
        ? toMonetaryAmountDto(r.totalCostMicros, currency, 'micros')
        : null,
    status: mapDbStatusToDto(effectiveDbStatus),
    activeJob: effectiveActiveJob,
    createdAt: r.createdAt.toISOString(),
    updatedAt: (r.completedAt ?? r.createdAt).toISOString(),
    completedAt: r.completedAt ? r.completedAt.toISOString() : null,
    assetVersions,
  };
}
