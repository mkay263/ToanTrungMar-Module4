'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  hasBaPermission,
  type DesignBriefDto,
  type DesignPromptPreviewDto,
  type DesignRequestItemDto,
  type DesignTaskCode,
  type QuadCoordinatesDto,
} from '@toantrung/contracts';
import { apiRequest } from '@/core/http/client';
import { useSession } from '@/core/session/SessionContext';
import dynamic from 'next/dynamic';
const ModelRegistryModal = dynamic(
  () => import('./ModelRegistryModal').then((m) => m.ModelRegistryModal),
  { ssr: false },
);
const StudioProjectModals = dynamic(() => import('./StudioProjectModals'), { ssr: false });
const StudioAiConfigAndPromptModals = dynamic(
  () => import('./StudioAiConfigAndPromptModals'),
  { ssr: false },
);
import { StudioParametersForm } from './StudioParametersForm';
import { StudioProjectsAndPhotosPanel } from './StudioProjectsAndPhotosPanel';
import { StudioChatPanel } from './StudioChatPanel';
import { StudioTopToolbar } from './StudioTopToolbar';
import { StudioLeftAndCanvasColumns } from './StudioLeftAndCanvasColumns';
import {
  isExplicitImageCommand,
  isExplicitPosterCommand,
  isPureConsultQuestion,
  parseSmartPastedAiInput,
  type LeadOpt,
  type ProductOpt,
  type ProjectParameterFormState,
} from './ai-workspace-helpers';
import { useAiProviderConfig } from './hooks/useAiProviderConfig';
import { usePromptLibrary } from './hooks/usePromptLibrary';
import { useStudioQuadAndExportActions } from './hooks/useStudioQuadAndExportActions';
import { useStudioProjectAndPhotoActions } from './hooks/useStudioProjectAndPhotoActions';
import { useStudioLayoutControls } from './hooks/useStudioLayoutControls';
import { useStudioGeometryTools } from './hooks/useStudioGeometryTools';
import { useStudioDataLoader } from './hooks/useStudioDataLoader';
import { useStudioDerivedSpecs } from './hooks/useStudioDerivedSpecs';
import { StudioToastsAndMobileSwitcher, StudioTokenFinOpsModal } from './StudioToastAndFinOpsModal';

export function AiDesignWorkspace() {
  const { user } = useSession();
  const canUseAiDesign = Boolean(user && hasBaPermission(user.roleCode, 'AI_DESIGN'));
  const canExport = Boolean(user && hasBaPermission(user.roleCode, 'EXPORT_DATA'));

  // Data states
  const [requests, setRequests] = useState<DesignRequestItemDto[]>([]);
  const [leadOptions, setLeadOptions] = useState<LeadOpt[]>([]);
  const [productOptions, setProductOptions] = useState<ProductOpt[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<number | null>(null);

  // UI state
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [savingParams, setSavingParams] = useState(false);
  const [savingFinal, setSavingFinal] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingFinalFile, setUploadingFinalFile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const {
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
    showAiConfigModal,
    setShowAiConfigModal,
    aiModalTab,
    setAiModalTab,
    setConfigModalProviderId,
    setConfigEndpointInput,
    setConfigCustomModelInput,
    gmailGeminiKeyInput,
    setGmailGeminiKeyInput,
    quickCustomEndpoint,
    setQuickCustomEndpoint,
    testingAiConnection,
    testAiResult,
    setTestAiResult,
    savingAiConfig,
    autoDiscoveredModels,
    hydrateFromProviderStatus,
    handleQuickConnectGmailGemini,
    handleTestProviderKey,
  } = useAiProviderConfig({
    csrfToken: user?.csrfToken,
    setError,
    setSuccessToast,
  });

  // Three Prominent Workspace Areas: 'perspective' (Phối cảnh) | 'assistant' (Trợ lý AI) | 'specs' (Thông số)
  const [activeWorkspaceArea, setActiveWorkspaceArea] = useState<'perspective' | 'assistant' | 'specs'>('perspective');
  // Side dock tab when viewing Phối cảnh on wide desktop
  const [sideDockTab, setSideDockTab] = useState<'assistant' | 'specs'>('assistant');

  // MK04: 4-Task Workflow, Structured Brief & Server Registry Modal
  const [activeTaskCode, setActiveTaskCode] = useState<DesignTaskCode>('perspective_compose');
  const [activeBrief, setActiveBrief] = useState<DesignBriefDto>({});
  const [applyLayoutOverlay, setApplyLayoutOverlay] = useState<boolean>(false);
  const [savingBrief, setSavingBrief] = useState<boolean>(false);
  const [showModelRegistryModal, setShowModelRegistryModal] = useState<boolean>(false);
  const [tabletDrawerOpen, setTabletDrawerOpen] = useState<boolean>(false);
  const [pinModeActive, setPinModeActive] = useState<boolean>(false);
  const [showTokenFinOpsModal, setShowTokenFinOpsModal] = useState<boolean>(false);
  const [liveTokenSummary, setLiveTokenSummary] = useState<{ monthTokens: number; monthCalls: number; monthCostUsdFormatted: string } | null>(null);

  // Canvas View Mode: 'original' (Ảnh gốc) | 'result' (Kết quả AI) | 'live_3d' (Chấm điểm & Ghép 3D $0) | 'compare' (So sánh Trước/Sau) | 'bom' (Sơ đồ Cabin & BOM)
  const [viewMode, setViewMode] = useState<'original' | 'result' | 'live_3d' | 'compare' | 'bom'>('result');
  const [exportingBlueprint, setExportingBlueprint] = useState<boolean>(false);
  const [savingComposite, setSavingComposite] = useState(false);

  // Environment Lighting & Brightness Simulator (Max-level 3D Studio controls)
  const [ambientLightingMode] = useState<'daylight' | 'night_glow' | 'stage_concert'>('daylight');
  const [ledBrightnessNits] = useState<number>(4500);

  // Chat Thread & Photo Upload Refs
  const [pendingUserPrompt, setPendingUserPrompt] = useState<string | null>(null);
  const chatThreadRef = useRef<HTMLDivElement>(null);
  const uploadFinalInputRef = useRef<HTMLInputElement>(null);
  const uploadPhotoInputRef = useRef<HTMLInputElement>(null);
  const uploadProductPhotoInputRef = useRef<HTMLInputElement>(null);
  const [uploadingProductPhoto, setUploadingProductPhoto] = useState(false);
  const [attachedProductPhotoIds, setAttachedProductPhotoIds] = useState<string[]>([]);

  // Left Sidebar: Project Search, Archive toggle, Secondary menu (`...`), and Kho ảnh dự án folder
  const [searchProject, setSearchProject] = useState('');
  const [showArchivedProjects] = useState(false);
  const [, setOpenMenuProjectId] = useState<number | null>(null);
  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>([]);

  // Responsive Mobile Switcher
  const {
    workspaceBodyRef,
    mobilePane,
    setMobilePane,
    showProjectsPanel,
    setShowProjectsPanel,
    sidebarActiveTab,
    toggleProjectsPanel,
    changeSidebarTab,
    chatPanelWidth,
    isResizingChat,
    collapseVersionHistory,
    setCollapseVersionHistory,
    showVersionDetails,
    setShowVersionDetails,
    imageFitMode,
    setImageFitMode,
    showPromptMenu,
    setShowPromptMenu,
    toggleWideChatPanel,
    handleStartChatResize,
  } = useStudioLayoutControls();

  // Zoom & Multi-Point Geometric Touch Tools (Hidden by default so points never appear out of nowhere!)
  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const [showHandles, setShowHandles] = useState(false);
  const [compareSplit, setCompareSplit] = useState<number>(50);
  const [touchPoints, setTouchPoints] = useState<
    Array<{ id: string; label: string; x: number; y: number; edgeLengthM?: number }>
  >([]);
  const [draggingPointIdx, setDraggingPointIdx] = useState<number | null>(null);

  // AI Assistant Composer
  const [chatPrompt, setChatPrompt] = useState('');
  const [chatQuality, setChatQuality] = useState<'draft' | 'high_quality'>('draft');
  const [piiAlert, setPiiAlert] = useState<string | null>(null);

  // Interactive 4-Corner Placement Handles
  const [quad, setQuad] = useState<QuadCoordinatesDto>({
    topLeft: { x: 64.2, y: 44.5 },
    topRight: { x: 93.8, y: 45.2 },
    bottomRight: { x: 94.5, y: 72.8 },
    bottomLeft: { x: 64.5, y: 70.1 },
  });
  const [unmeasuredMode, setUnmeasuredMode] = useState<boolean>(false);
  const [draggingHandle, setDraggingHandle] = useState<keyof QuadCoordinatesDto | null>(null);
  const [draggingCompare, setDraggingCompare] = useState(false);
  const canvasContainerRef = useRef<HTMLDivElement>(null);

  // Controlled Form State for "Thông số" (isolated per project & supports ALL use cases)
  const [paramForm, setParamForm] = useState<ProjectParameterFormState>({
    projectName: 'Dự án Thiết kế AI',
    designType: 'perspective_3d',
    useCaseCategory: 'general_photo',
    customSubjectName: '',
    editActionMode: 'inpaint_keep_bg',
    visualStylePreset: 'photorealistic',
    dimensionUnit: 'auto_photo',
    targetScopeMode: 'full_image',
    leadId: '',
    contactName: '',
    installationInfo: 'Chỉnh sửa & hoàn thiện theo yêu cầu thực tế',
    notes: '',
    productId: 1,
    pixelPitch: 'P2.5',
    screenStyle: 'flat',
    screenWidthM: 4.8,
    screenHeightM: 2.7,
    aspectRatio: '16:9',
    aspectLocked: true,
    bannerWidthPx: 1920,
    bannerHeightPx: 1080,
  });
  const [paramValidationError, setParamValidationError] = useState<string | null>(null);

  // Modal: Create New Project
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectType, setNewProjectType] = useState<'perspective_3d' | 'banner'>('perspective_3d');
  const [newLeadId, setNewLeadId] = useState<string>('');
  const [newContactName, setNewContactName] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [newPrompt, setNewPrompt] = useState('');
  const [newProjectFiles, setNewProjectFiles] = useState<File[]>([]);

  // Modal: Quick Edit / Rename Project
  const [editingName, setEditingName] = useState(false);
  const [renameTargetId, setRenameTargetId] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [quickEditDesignType, setQuickEditDesignType] = useState<'perspective_3d' | 'banner'>('perspective_3d');
  const [quickEditLeadId, setQuickEditLeadId] = useState<string>('');
  const [quickEditContactName, setQuickEditContactName] = useState('');
  const [quickEditInstallInfo, setQuickEditInstallInfo] = useState('');
  const [quickEditWidthM, setQuickEditWidthM] = useState<number>(4.8);
  const [quickEditHeightM, setQuickEditHeightM] = useState<number>(2.7);
  const [quickEditPitch, setQuickEditPitch] = useState<string>('P2.5');
  const [savingQuickEdit, setSavingQuickEdit] = useState(false);

  // Multi-select Projects for Bulk Delete
  const [selectedProjectIds, setSelectedProjectIds] = useState<number[]>([]);
  const [bulkSelectMode, setBulkSelectMode] = useState(false);

  // Collapse Card 1 ("1. DỰ ÁN & LIÊN KẾT LEAD") so Card 2 ("2. CHỌN / THÊM / BỚT ẢNH DỰ ÁN") expands upward
  const [collapseProjectList, setCollapseProjectList] = useState(false);

  // V4 Token-Saving Controls: Phương án 1 (Duyệt Prompt trước) + Phương án 2 (Rẽ nhánh sạch không cộng dồn lịch sử)
  const [promptApprovalEnabled, setPromptApprovalEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem('toantrung_m05_prompt_approval_v1');
    return saved === null ? true : saved === '1';
  });
  const [statelessBranchingEnabled, setStatelessBranchingEnabled] = useState<boolean>(true);
  const [pendingPromptPreview, setPendingPromptPreview] = useState<DesignPromptPreviewDto | null>(null);
  const [editableRefinedPrompt, setEditableRefinedPrompt] = useState<string>('');
  const [previewQuality, setPreviewQuality] = useState<'draft' | 'high_quality'>('draft');
  const [preparingPreview, setPreparingPreview] = useState<boolean>(false);

  const togglePromptApprovalMode = useCallback(() => {
    setPromptApprovalEnabled((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('toantrung_m05_prompt_approval_v1', next ? '1' : '0');
      }
      if (!next) {
        setPendingPromptPreview(null);
      }
      return next;
    });
  }, []);

  // Prompt Library ("Thư viện lưu trữ các lệnh Prompt") persisted in localStorage
  const {
    showPromptLibraryModal,
    setShowPromptLibraryModal,
    promptLibCategoryFilter,
    setPromptLibCategoryFilter,
    newSavedPromptTitle,
    setNewSavedPromptTitle,
    newSavedPromptText,
    setNewSavedPromptText,
    newSavedPromptCat,
    setNewSavedPromptCat,
    editingPromptId,
    setEditingPromptId,
    promptLibrary,
    savePromptLibraryToStorage,
  } = usePromptLibrary();

  // Custom Aesthetic Web Confirm & Input Modals (replaces native window.confirm / window.prompt)
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    subtitle?: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void> | void;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [promptModal, setPromptModal] = useState<{
    title: string;
    label: string;
    value: string;
    placeholder?: string;
    onConfirm: (val: string) => Promise<void> | void;
  } | null>(null);
  const [promptBusy, setPromptBusy] = useState(false);

  // Auto-dismiss successToast after 3.8s so it never clutters the screen
  useEffect(() => {
    if (!successToast) return;
    const timer = window.setTimeout(() => {
      setSuccessToast(null);
    }, 3800);
    return () => window.clearTimeout(timer);
  }, [successToast]);

  const submitLockRef = useRef<boolean>(false);
  const pendingIdempotencyRef = useRef<{ sig: string; key: string } | null>(null);
  const selectedIdRef = useRef<number | null>(selectedId);
  selectedIdRef.current = selectedId;

  const currentProject = useMemo(
    () => requests.find((r) => r.id === selectedId) || requests[0] || null,
    [requests, selectedId]
  );

  const currentVersion = useMemo(
    () =>
      currentProject?.assetVersions.find((v) => v.id === selectedVersionId) ||
      currentProject?.assetVersions[currentProject.assetVersions.length - 1] ||
      null,
    [currentProject, selectedVersionId]
  );

  const { syncProjectSelection, loadData } = useStudioDataLoader({
    user,
    requests,
    setRequests,
    leadOptions,
    setLeadOptions,
    setProductOptions,
    selectedId,
    setSelectedId,
    setSelectedVersionId,
    loading,
    setLoading,
    setError,
    setSuccessToast,
    setActiveTaskCode,
    setActiveBrief,
    setQuad,
    setViewMode,
    setSelectedAssetIds,
    setAttachedProductPhotoIds,
    setShowHandles,
    setTouchPoints,
    setParamValidationError,
    setParamForm,
    setNewLeadId,
    setNewProjectName,
    setShowCreateModal,
    setLiveTokenSummary,
    hydrateFromProviderStatus,
    currentProject,
  });

  const [photoVaultTab, setPhotoVaultTab] = useState<'site_photos' | 'company_products'>('site_photos');
  const [naturalImageRatio, setNaturalImageRatio] = useState<number | null>(null);
  const [canvasRatioMode, setCanvasRatioMode] = useState<'16:9' | 'fit_image'>('fit_image');

  // Sync with Top Header Global Scoped Search Bar
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const scopeLabel =
      photoVaultTab === 'company_products'
        ? 'Thiết kế 3D › Kho SP Cty'
        : collapseProjectList
          ? 'Thiết kế 3D › Ảnh công trình'
          : 'Thiết kế 3D › Dự án & Ảnh';
    window.dispatchEvent(new CustomEvent('tt-search-scope-change', { detail: scopeLabel }));
  }, [photoVaultTab, collapseProjectList]);

  useEffect(() => {
    const handleGlobalSearch = (e: Event) => {
      const custom = e as CustomEvent<string>;
      setSearchProject(typeof custom.detail === 'string' ? custom.detail : '');
    };
    window.addEventListener('tt-global-search', handleGlobalSearch as EventListener);
    window.addEventListener('tt-lead-search', handleGlobalSearch as EventListener);
    return () => {
      window.removeEventListener('tt-global-search', handleGlobalSearch as EventListener);
      window.removeEventListener('tt-lead-search', handleGlobalSearch as EventListener);
    };
  }, []);

  const {
    currentSitePhotos,
    companyProductVaultPhotos,
    selectedPhoto,
    activeProductPhotos,
    sitePhotoUrl,
    versionImageUrl,
    computedLiveSpecs,
    canvasRatio,
  } = useStudioDerivedSpecs({
    requests,
    currentProject,
    currentVersion,
    searchProject,
    collapseProjectList,
    photoVaultTab,
    attachedProductPhotoIds,
    quad,
    unmeasuredMode,
    paramForm,
    canvasRatioMode,
    naturalImageRatio,
  });

  // Helper: Sync bounding 4-corner quad from arbitrary multi-point polygon (A, B, C, D, E, F...)
  const { syncQuadFromTouchPoints, applyPresetTouchPoints, handleCanvasClickToAddPoint } = useStudioGeometryTools({
    screenWidthM: paramForm.screenWidthM,
    screenHeightM: paramForm.screenHeightM,
    showHandles,
    draggingPointIdx,
    draggingHandle,
    canvasContainerRef,
    setQuad,
    setTouchPoints,
    setShowHandles,
    setViewMode,
  });

  const {
    handleMouseDownTouchPoint,
    handleMouseMoveCanvas,
    handleMouseUpCanvas,
    handlePromptChange,
    handleSaveParameters,
    renderRealPhotoAiCompositeBase64,
    handleExportCadBlueprintVersion,
  } = useStudioQuadAndExportActions({
    user,
    currentProject,
    selectedPhoto,
    activeProductPhotos,
    productOptions,
    sitePhotoUrl,
    canvasContainerRef,
    chatThreadRef,
    viewMode,
    setViewMode,
    draggingHandle,
    setDraggingHandle,
    draggingPointIdx,
    setDraggingPointIdx,
    draggingCompare,
    setDraggingCompare,
    setCompareSplit,
    unmeasuredMode,
    quad,
    setQuad,
    touchPoints,
    setTouchPoints,
    syncQuadFromTouchPoints,
    paramForm,
    setParamForm,
    setParamValidationError,
    savingParams,
    setSavingParams,
    exportingBlueprint,
    setExportingBlueprint,
    ambientLightingMode,
    ledScreenVisualTheme: 'gala_red',
    ledBrightnessNits,
    computedLiveSpecs,
    pendingUserPrompt,
    pendingPromptPreview,
    preparingPreview,
    submitting,
    setChatPrompt,
    setPiiAlert,
    setError,
    setSuccessToast,
    setShowHandles,
    setSelectedVersionId,
    loadData,
  });

  const executeChatSubmit = async (
    rawText: string,
    forceImageMode?: boolean,
    opts?: {
      bypassPromptPreview?: boolean;
      overrideQuality?: 'draft' | 'high_quality';
      promptApproved?: boolean;
    }
  ) => {
    const trimmed = rawText.trim();
    if (!trimmed || submitLockRef.current || submitting || preparingPreview || piiAlert) return;

    const isExplicitPosterTag = isExplicitPosterCommand(trimmed);
    const hasTaoAnhTag = isExplicitImageCommand(trimmed);

    // Avoid triggering iterative prompt refinement if user asks a pure consultation question
    const isPureQuestionOrConsult = !forceImageMode && isPureConsultQuestion(trimmed);

    // Strict explicit trigger: normal chat ALWAYS goes to the live Chat LLM API (`consultant_free`).
    // Only switch to the image generation model when the user sends `@taoanh` / `@suaanh` / `@banner` or clicks an explicit image button (`forceImageMode`).
    const shouldRunImageMode = Boolean(forceImageMode || hasTaoAnhTag);
    const isPosterTag = isExplicitPosterTag;

    if (shouldRunImageMode && currentProject?.activeJob?.status === 'running') {
      setError(
        'Tác vụ tạo ảnh trước đang chạy hoặc chưa xác định kết quả. Hệ thống chặn gửi trùng để không tạo ảnh lặp — vui lòng chờ hoàn tất.'
      );
      return;
    }

    const effectiveMode = shouldRunImageMode ? 'image_generator' : 'consultant_free';
    const finalPrompt =
      shouldRunImageMode && !hasTaoAnhTag
        ? `${isPosterTag ? '@TaoAnhPoster' : '@TaoAnh'}: ${trimmed}`
        : trimmed;

    // Lock source image & version snapshot synchronously BEFORE any async await
    // so changing the viewed image in canvas mid-flight NEVER mutates this task's source image.
    const lockedParentVersionId =
      activeTaskCode === 'design_edit' && currentVersion
        ? currentVersion.id
        : viewMode === 'result' && currentVersion
          ? currentVersion.id
          : null;
    const lockedSelectedPhotoId = selectedPhoto?.id ?? null;
    const lockedSelectedPhotoUrl = sitePhotoUrl;
    const lockedProductPhotoIds = activeProductPhotos.map((p) => p.id);
    const lockedProductPhotoUrls = activeProductPhotos.map((p) => p.url);
    const lockedProductName = activeProductPhotos[0]?.name || undefined;
    const lockedHasSurveyPhoto = Boolean(
      (currentProject?.photos && currentProject.photos.length > 0) ||
        currentProject?.sitePhotoDownloadUrl ||
        selectedPhoto
    );
    const parentVersionIdForEdit = lockedParentVersionId;

    // Phương án 1 (Tiết kiệm Token): Chặn trước khi gọi Image API để AI ngôn ngữ chuẩn hóa Prompt
    // Hỗ trợ tinh chỉnh ngôn ngữ nhiều lượt ($0 ảnh) ngay khi thẻ Đề xuất Prompt đang mở!
    const isIterativePromptRefinement =
      Boolean(pendingPromptPreview) &&
      promptApprovalEnabled &&
      !opts?.bypassPromptPreview &&
      !isPureQuestionOrConsult;

    if (
      (shouldRunImageMode || isIterativePromptRefinement) &&
      promptApprovalEnabled &&
      !opts?.bypassPromptPreview
    ) {
      const promptInputForPreview = isIterativePromptRefinement
        ? `${editableRefinedPrompt.trim()} — Điều chỉnh bổ sung: ${trimmed}`
        : finalPrompt;
      setPreparingPreview(true);
      setChatPrompt('');
      setError(null);
      try {
        let activeProj = currentProject;
        if (!activeProj) {
          const created = await apiRequest<{ id: number }>('/api/v1/design', {
            method: 'POST',
            csrfToken: user?.csrfToken,
            body: {
              designType: isPosterTag ? 'banner' : 'perspective_3d',
              projectName: 'Dự án Thiết kế AI mới',
              productId: 1,
              ledModuleSpec: 'P2.5 Indoor',
              screenWidthM: 4.8,
              screenHeightM: 2.7,
              placementQuad: quad,
              aiPrompt: '[INIT_PROJECT] Khởi tạo dự án từ Ô Chat AI',
              quality: 'draft',
              providerId: 'google_imagen',
              modelId: selectedModelId,
            },
          });
          await loadData(created.id, true);
          activeProj = {
            id: created.id,
            version: 1,
            assetVersions: [],
          } as unknown as DesignRequestItemDto;
        }

        const preview = await apiRequest<DesignPromptPreviewDto>(
          `/api/v1/design/${activeProj.id}`,
          {
            method: 'PATCH',
            csrfToken: user?.csrfToken,
            body: {
              action: 'prepare_prompt_preview',
              prompt: promptInputForPreview,
              taskCode: activeTaskCode,
              quality: isIterativePromptRefinement ? previewQuality : chatQuality,
              sourceVersionId: parentVersionIdForEdit,
              parentVersionId: parentVersionIdForEdit,
              selectedPhotoId: selectedPhoto?.id ?? null,
              aspectRatio: paramForm.aspectRatio || '16:9',
              providerId: selectedProviderId,
              modelId: selectedModelId,
              statelessBranching: statelessBranchingEnabled,
              designBrief: activeBrief,
            },
          }
        );
        setPendingPromptPreview({
          ...preview,
          rawInstruction: trimmed,
        });
        setEditableRefinedPrompt(preview.refinedPrompt);
        setPreviewQuality(preview.quality);
      } catch (err) {
        setChatPrompt(trimmed);
        setError(err instanceof Error ? err.message : 'Không thể chuẩn hóa Prompt trước khi tạo ảnh.');
      } finally {
        setPreparingPreview(false);
      }
      return;
    }

    submitLockRef.current = true;
    setPendingPromptPreview(null);
    setSubmitting(true);
    setPendingUserPrompt(trimmed);
    setChatPrompt('');
    setError(null);
    let activeProj = currentProject;
    try {
      if (!activeProj) {
        const created = await apiRequest<{ id: number }>('/api/v1/design', {
          method: 'POST',
          csrfToken: user?.csrfToken,
          body: {
            designType: isPosterTag ? 'banner' : 'perspective_3d',
            projectName: 'Dự án Thiết kế AI mới',
            productId: 1,
            ledModuleSpec: 'P2.5 Indoor',
            screenWidthM: 4.8,
            screenHeightM: 2.7,
            placementQuad: quad,
            aiPrompt: '[INIT_PROJECT] Khởi tạo dự án từ Ô Chat AI',
            quality: 'draft',
            providerId: 'google_imagen',
            modelId: selectedModelId,
          },
        });
        await loadData(created.id, true);
        activeProj = {
          id: created.id,
          version: 1,
          assetVersions: [],
        } as unknown as DesignRequestItemDto;
      }

      const hasSurveyPhotoOnProject =
        lockedHasSurveyPhoto ||
        Boolean(
          (activeProj.photos && activeProj.photos.length > 0) ||
            activeProj.sitePhotoDownloadUrl
        );

      // Generate high-accuracy client composite (supports grafting Company Product Photos + Site Photo + Banner)
      // and pass it via clientRenderedBase64 so backend saves BOTH the AI Version AND the conversational chat bubble!
      let preRenderedCompositeB64: string | undefined;
      if (
        effectiveMode === 'image_generator' &&
        (isPosterTag || hasSurveyPhotoOnProject)
      ) {
        const compositedB64 = await renderRealPhotoAiCompositeBase64(
          isPosterTag ? 'poster' : '3d_led',
          finalPrompt
        );
        if (compositedB64) {
          preRenderedCompositeB64 = compositedB64;
        }
      }

      const submitSignature = `${activeProj.id}|${effectiveMode}|${finalPrompt}|${lockedParentVersionId ?? ''}|${lockedSelectedPhotoId ?? ''}`;
      const idempotencyKey =
        pendingIdempotencyRef.current?.sig === submitSignature
          ? pendingIdempotencyRef.current.key
          : `chat-design-${activeProj.id}-${Date.now()}`;
      pendingIdempotencyRef.current = { sig: submitSignature, key: idempotencyKey };

      const payload = {
        action: 'chat_edit',
        prompt: finalPrompt,
        taskCode: activeTaskCode,
        chatMode: effectiveMode,
        quality: opts?.overrideQuality || chatQuality,
        providerId: effectiveMode === 'consultant_free' ? consultantProviderId : selectedProviderId,
        modelId: effectiveMode === 'consultant_free' ? consultantModelId : selectedModelId,
        placementQuad: quad,
        ...(paramForm.productId ? { productId: Number(paramForm.productId) } : {}),
        ...(paramForm.screenWidthM > 0 && activeProj.screenWidthM != null
          ? { screenWidthM: Number(paramForm.screenWidthM) }
          : {}),
        ...(paramForm.screenHeightM > 0 && activeProj.screenHeightM != null
          ? { screenHeightM: Number(paramForm.screenHeightM) }
          : {}),
        bannerWidthPx: Math.round(Number(activeBrief.outputWidthPx || paramForm.bannerWidthPx) || 1536),
        bannerHeightPx: Math.round(Number(activeBrief.outputHeightPx || paramForm.bannerHeightPx) || 1024),
        aspectRatio: paramForm.aspectRatio || '16:9',
        selectedPhotoUrl: hasSurveyPhotoOnProject ? lockedSelectedPhotoUrl : undefined,
        selectedPhotoId: lockedSelectedPhotoId,
        referenceProductPhotoIds: lockedProductPhotoIds,
        referenceProductPhotoUrls: lockedProductPhotoUrls,
        referenceProductName: lockedProductName,
        clientRenderedBase64: preRenderedCompositeB64,
        parentVersionId: lockedParentVersionId,
        sourceVersionId: lockedParentVersionId,
        statelessBranching: statelessBranchingEnabled,
        promptApproved: Boolean(opts?.promptApproved),
        applyLayoutOverlay,
        designBrief: activeBrief,
        compositingMode:
          paramForm.editActionMode === 'inpaint_keep_bg' ? 'STRICT' : 'REALISTIC',
        triggerSource: shouldRunImageMode && !hasTaoAnhTag ? 'user_button' : 'user_input',
        idempotencyKey,
      };

      const data = await apiRequest<{
        mode?: 'consultant_free' | 'image_generator';
        freeTierImageBlocked?: boolean;
        versionNumber: number;
        versionId?: number;
        suggestedTaoAnhPrompt?: string;
        chatMessages?: DesignRequestItemDto['chatMessages'];
      }>(`/api/v1/design/${activeProj.id}`, {
        method: 'PATCH',
        csrfToken: user?.csrfToken,
        body: payload,
      });

      pendingIdempotencyRef.current = null;

      if (data.chatMessages && data.chatMessages.length > 0) {
        const preservedMsgs = data.chatMessages;
        setRequests((prev) =>
          prev.map((r) => (r.id === activeProj!.id ? { ...r, chatMessages: preservedMsgs } : r))
        );
      }

      if (
        effectiveMode === 'image_generator' &&
        !data.freeTierImageBlocked &&
        data.mode !== 'consultant_free'
      ) {
        if (selectedIdRef.current === activeProj.id) {
          setViewMode('result');
          setShowHandles(false);
        }
        setSuccessToast(
          isPosterTag
            ? `Đã tạo Banner/Poster mới (Phiên bản v${data.versionNumber}) và hiển thị lên màn hình chính!`
            : lockedProductPhotoIds.length > 0
              ? `Đã ghép ảnh sản phẩm "${lockedProductName}" vào hiện trường (Phiên bản v${data.versionNumber})!`
              : `Đã kết xuất phương án ảnh mới (Phiên bản v${data.versionNumber}) và hiển thị lên màn hình chính!`
        );
        await loadData(activeProj.id, true);
        if (data.versionId && selectedIdRef.current === activeProj.id) {
          setSelectedVersionId(data.versionId);
        }
      } else {
        await loadData(activeProj.id, true);
      }
    } catch (err) {
      const errTxt = err instanceof Error ? err.message : 'Lỗi gửi yêu cầu chat AI.';
      setChatPrompt(rawText);
      setError(errTxt);
      const targetProjId = activeProj?.id ?? currentProject?.id ?? null;
      if (targetProjId) {
        setRequests((prev) =>
          prev.map((r) =>
            r.id === targetProjId
              ? {
                  ...r,
                  chatMessages: [
                    ...r.chatMessages,
                    {
                      id: `msg-user-err-${Date.now()}`,
                      role: 'user',
                      text: rawText,
                      timestamp: new Date().toISOString(),
                    },
                    {
                      id: `msg-ai-err-${Date.now() + 1}`,
                      role: 'assistant',
                      text: `⚠️ Không thể kết xuất ảnh (${errTxt}). Lịch sử trò chuyện được giữ nguyên và đã hoàn trả câu lệnh vào ô nhập để bạn kiểm tra lại.`,
                      modelUsed: consultantModelName,
                      timestamp: new Date().toISOString(),
                      status: 'failed',
                    },
                  ],
                }
              : r
          )
        );
      }
    } finally {
      submitLockRef.current = false;
      setPendingUserPrompt(null);
      setSubmitting(false);
    }
  };

  const handleSendChatEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeChatSubmit(chatPrompt);
  };

  const {
    handleBulkDeleteSelectedPhotos,
    handleSaveFinished,
    handleUploadTechnicalPhotos,
    handleUploadProductPhotos,
    handleToggleProductPhotoRole,
    handleUploadDesignerFinal,
    handleImportLeadPhotos,
    handleDownloadProjectZip,
    handleCreateProject,
    openQuickEditProject,
    handleRenameProject,
    requestDeleteProject,
    filteredProjects,
    toggleAssetSelection,
    handleAspectRatioChange,
  } = useStudioProjectAndPhotoActions({
    user,
    requests,
    setRequests,
    currentProject,
    currentVersion,
    selectedPhoto,
    sitePhotoUrl,
    versionImageUrl,
    attachedProductPhotoIds,
    setAttachedProductPhotoIds,
    selectedAssetIds,
    setSelectedAssetIds,
    selectedProjectIds,
    setSelectedProjectIds,
    setSelectedId,
    setSelectedVersionId,
    setViewMode,
    setShowHandles,
    setConfirmModal,
    setError,
    setSuccessToast,
    savingFinal,
    setSavingFinal,
    setUploadingPhoto,
    setUploadingProductPhoto,
    setUploadingFinalFile,
    setSubmitting,
    savingComposite,
    setSavingComposite,
    setShowCreateModal,
    setCollapseProjectList,
    setOpenMenuProjectId,
    setBulkSelectMode,
    newProjectName,
    setNewProjectName,
    newProjectType,
    newLeadId,
    setNewLeadId,
    newContactName,
    setNewContactName,
    newNotes,
    newPrompt,
    setNewPrompt,
    newProjectFiles,
    setNewProjectFiles,
    leadOptions,
    selectedProviderId,
    selectedModelId,
    paramForm,
    setParamForm,
    quad,
    computedLiveSpecs,
    ledBrightnessNits,
    live3dTheme: 'conference_navy',
    renameTargetId,
    setRenameTargetId,
    renameValue,
    setRenameValue,
    quickEditDesignType,
    setQuickEditDesignType,
    quickEditLeadId,
    setQuickEditLeadId,
    quickEditContactName,
    setQuickEditContactName,
    quickEditPitch,
    setQuickEditPitch,
    quickEditWidthM,
    setQuickEditWidthM,
    quickEditHeightM,
    setQuickEditHeightM,
    quickEditInstallInfo,
    setQuickEditInstallInfo,
    setEditingName,
    setSavingQuickEdit,
    searchProject,
    showArchivedProjects,
    loadData,
  });

  const renderParametersFormContent = (compact = false) => (
    <StudioParametersForm
      compact={compact}
      currentProject={currentProject}
      paramForm={paramForm}
      setParamForm={setParamForm}
      productOptions={productOptions}
      leadOptions={leadOptions}
      quad={quad}
      setQuad={setQuad}
      paramValidationError={paramValidationError}
      savingParams={savingParams}
      canUseAiDesign={canUseAiDesign}
      onAspectRatioChange={handleAspectRatioChange}
      onSubmit={handleSaveParameters}
    />
  );

  const renderProjectsAndPhotosCards = () => (
    <StudioProjectsAndPhotosPanel
      sidebarActiveTab={sidebarActiveTab}
      filteredProjects={filteredProjects}
      currentProject={currentProject}
      searchProject={searchProject}
      setSearchProject={setSearchProject}
      onOpenCreateProject={() => {
        setNewProjectName('');
        setNewContactName('');
        setNewLeadId('');
        setNewPrompt('');
        setNewProjectFiles([]);
        setShowCreateModal(true);
      }}
      onSelectProject={(proj) => {
        syncProjectSelection(proj);
        setOpenMenuProjectId(null);
        setMobilePane('canvas');
      }}
      onOpenQuickEditProject={openQuickEditProject}
      onRequestDeleteProject={requestDeleteProject}
      photoVaultTab={photoVaultTab}
      setPhotoVaultTab={setPhotoVaultTab}
      currentSitePhotos={currentSitePhotos}
      companyProductVaultPhotos={companyProductVaultPhotos}
      activeProductPhotos={activeProductPhotos}
      selectedPhoto={selectedPhoto}
      selectedAssetIds={selectedAssetIds}
      toggleAssetSelection={toggleAssetSelection}
      uploadingPhoto={uploadingPhoto}
      uploadingProductPhoto={uploadingProductPhoto}
      uploadPhotoInputRef={uploadPhotoInputRef}
      uploadProductPhotoInputRef={uploadProductPhotoInputRef}
      onImportLeadPhotos={handleImportLeadPhotos}
      onBulkDeleteSelectedPhotos={handleBulkDeleteSelectedPhotos}
      onUploadTechnicalPhotos={handleUploadTechnicalPhotos}
      onUploadProductPhotos={handleUploadProductPhotos}
      onToggleProductPhotoRole={handleToggleProductPhotoRole}
      setAttachedProductPhotoIds={setAttachedProductPhotoIds}
      setViewMode={setViewMode}
      setShowHandles={setShowHandles}
      setRequests={setRequests}
      setConfirmModal={setConfirmModal}
      setSuccessToast={setSuccessToast}
      loadData={loadData}
      csrfToken={user?.csrfToken}
    />
  );

  return (
    <div className="flex h-full w-full flex-col bg-[#F5F7FC] font-sans text-[#17253F] antialiased overflow-hidden select-none">
      {/* Hidden global file inputs */}
      <input
        ref={uploadFinalInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={handleUploadDesignerFinal}
      />
      <input
        ref={uploadPhotoInputRef}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={handleUploadTechnicalPhotos}
      />
      <input
        ref={uploadProductPhotoInputRef}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={handleUploadProductPhotos}
      />

      {/* 1. TOP MODULE HEADER BAR (CLEAN EXECUTIVE STUDIO TOOLBAR) */}
      <StudioTopToolbar
        showProjectsPanel={showProjectsPanel}
        onToggleProjectsPanel={toggleProjectsPanel}
        currentProject={currentProject}
        activeWorkspaceArea={activeWorkspaceArea}
        onToggleSpecsArea={() =>
          setActiveWorkspaceArea((prev) => (prev === 'specs' ? 'perspective' : 'specs'))
        }
        tabletDrawerOpen={tabletDrawerOpen}
        onToggleTabletDrawer={() => setTabletDrawerOpen((prev) => !prev)}
        liveTokenSummary={liveTokenSummary}
        onOpenTokenFinOpsModal={() => setShowTokenFinOpsModal(true)}
        onOpenModelRegistryModal={() => setShowModelRegistryModal(true)}
        providerStatus={providerStatus}
        selectedProviderId={selectedProviderId}
        selectedModelId={selectedModelId}
        consultantModelName={consultantModelName}
        testingAiConnection={testingAiConnection}
        testAiResult={testAiResult}
        onTestLiveConnection={async (pid, modelId, endpoint) => {
          await handleTestProviderKey(pid, '', endpoint || '', modelId);
        }}
        onOpenKeyConfig={(tab, pid) => {
          const targetPid =
            pid || selectedProviderId || providerStatus?.defaultProviderId || 'google_imagen';
          setConfigModalProviderId(targetPid);
          const cat = providerStatus?.availableProviders?.find((p) => p.providerId === targetPid);
          if (cat) {
            setConfigEndpointInput(cat.apiEndpoint || '');
            setConfigCustomModelInput(cat.activeModel || selectedModelId || '');
          }
          setTestAiResult(null);
          setAiModalTab(tab);
          setShowAiConfigModal(true);
        }}
        canUseAiDesign={canUseAiDesign}
        uploadingFinalFile={uploadingFinalFile}
        onClickUploadFinal={() => uploadFinalInputRef.current?.click()}
        onDownloadProjectZip={() => handleDownloadProjectZip('all')}
        currentVersionAvailable={Boolean(currentVersion)}
        savingFinal={savingFinal}
        onSaveFinished={handleSaveFinished}
      />

      <StudioToastsAndMobileSwitcher
        successToast={successToast}
        error={error}
        setSuccessToast={setSuccessToast}
        setError={setError}
        mobilePane={mobilePane}
        setMobilePane={setMobilePane}
      />

      {/* 2. MAIN 3-COLUMN STUDIO BODY (MATCHING REFERENCE SCREENSHOT) */}
      <div ref={workspaceBodyRef} className="relative flex flex-1 min-h-0 overflow-hidden gap-2 p-2.5">
        <StudioLeftAndCanvasColumns
          user={user}
          showProjectsPanel={showProjectsPanel}
          setShowProjectsPanel={setShowProjectsPanel}
          mobilePane={mobilePane}
          sidebarActiveTab={sidebarActiveTab}
          changeSidebarTab={changeSidebarTab}
          renderProjectsAndPhotosCards={renderProjectsAndPhotosCards}
          activeWorkspaceArea={activeWorkspaceArea}
          setActiveWorkspaceArea={setActiveWorkspaceArea}
          handleSaveParameters={handleSaveParameters}
          savingParams={savingParams}
          canUseAiDesign={canUseAiDesign}
          renderParametersFormContent={renderParametersFormContent}
          currentProject={currentProject}
          selectedPhoto={selectedPhoto}
          currentVersion={currentVersion}
          sitePhotoUrl={sitePhotoUrl}
          versionImageUrl={versionImageUrl}
          viewMode={viewMode}
          setViewMode={setViewMode}
          showHandles={showHandles}
          setShowHandles={setShowHandles}
          pinModeActive={pinModeActive}
          setPinModeActive={setPinModeActive}
          zoomLevel={zoomLevel}
          setZoomLevel={setZoomLevel}
          touchPoints={touchPoints}
          setTouchPoints={setTouchPoints}
          applyPresetTouchPoints={applyPresetTouchPoints}
          paramForm={paramForm}
          setParamForm={setParamForm}
          computedLiveSpecs={computedLiveSpecs}
          exportingBlueprint={exportingBlueprint}
          onExportCadBlueprintVersion={handleExportCadBlueprintVersion}
          uploadPhotoInputRef={uploadPhotoInputRef}
          canvasContainerRef={canvasContainerRef}
          canvasRatioMode={canvasRatioMode}
          setCanvasRatioMode={setCanvasRatioMode}
          canvasRatio={canvasRatio}
          imageFitMode={imageFitMode}
          setImageFitMode={setImageFitMode}
          ambientLightingMode={ambientLightingMode}
          ledBrightnessNits={ledBrightnessNits}
          draggingPointIdx={draggingPointIdx}
          draggingHandle={draggingHandle}
          draggingCompare={draggingCompare}
          setDraggingCompare={setDraggingCompare}
          compareSplit={compareSplit}
          setNaturalImageRatio={setNaturalImageRatio}
          onCanvasClickToAddPoint={handleCanvasClickToAddPoint}
          onMouseMoveCanvas={handleMouseMoveCanvas}
          onMouseUpCanvas={handleMouseUpCanvas}
          onMouseDownTouchPoint={handleMouseDownTouchPoint}
          onPromptChange={handlePromptChange}
          setPromptModal={setPromptModal}
          setConfirmModal={setConfirmModal}
          setSuccessToast={setSuccessToast}
          setError={setError}
          showVersionDetails={showVersionDetails}
          setShowVersionDetails={setShowVersionDetails}
          selectedVersionId={selectedVersionId}
          setSelectedVersionId={setSelectedVersionId}
          collapseVersionHistory={collapseVersionHistory}
          setCollapseVersionHistory={setCollapseVersionHistory}
          loadData={loadData}
          isResizingChat={isResizingChat}
          handleStartChatResize={handleStartChatResize}
          chatPanelSlot={
            <StudioChatPanel
              mobilePane={mobilePane}
              tabletDrawerOpen={tabletDrawerOpen}
              chatPanelWidth={chatPanelWidth}
              isResizingChat={isResizingChat}
              consultantModelId={consultantModelId}
              consultantModelName={consultantModelName}
              autoDiscoveredModels={autoDiscoveredModels}
              onSelectConsultantModel={(nextId) => {
                setConsultantModelId(nextId);
                const found = autoDiscoveredModels.find((m) => m.id === nextId);
                if (found) {
                  setConsultantModelName(found.name);
                  setConsultantProviderId(found.providerId);
                } else {
                  setConsultantModelName(nextId);
                }
              }}
              onOpenKeyModal={() => {
                setAiModalTab('select_ai');
                setShowAiConfigModal(true);
              }}
              onToggleWideChatPanel={toggleWideChatPanel}
              selectedProviderId={selectedProviderId}
              onChangeSelectedProviderId={setSelectedProviderId}
              selectedModelId={selectedModelId}
              onChangeSelectedModelId={setSelectedModelId}
              providerStatus={providerStatus}
              chatThreadRef={chatThreadRef}
              currentProject={currentProject}
              currentVersion={currentVersion}
              versionImageUrl={versionImageUrl || null}
              sitePhotoUrl={sitePhotoUrl || null}
              selectedPhoto={selectedPhoto}
              viewMode={viewMode}
              statelessBranchingEnabled={statelessBranchingEnabled}
              onToggleStatelessBranching={() => setStatelessBranchingEnabled((v) => !v)}
              aspectRatio={paramForm.aspectRatio}
              bannerWidthPx={paramForm.bannerWidthPx}
              bannerHeightPx={paramForm.bannerHeightPx}
              submitting={submitting}
              preparingPreview={preparingPreview}
              pendingUserPrompt={pendingUserPrompt}
              pendingPromptPreview={pendingPromptPreview}
              editableRefinedPrompt={editableRefinedPrompt}
              onChangeEditableRefinedPrompt={setEditableRefinedPrompt}
              previewQuality={previewQuality}
              onChangePreviewQuality={setPreviewQuality}
              onCancelPromptPreview={() => setPendingPromptPreview(null)}
              onApproveAndRender={() => {
                setChatQuality(previewQuality);
                void executeChatSubmit(editableRefinedPrompt, true, {
                  bypassPromptPreview: true,
                  overrideQuality: previewQuality,
                  promptApproved: true,
                });
              }}
              onPromptChange={handlePromptChange}
              onExecuteChatSubmit={(txt, force) => void executeChatSubmit(txt, force)}
              onSelectVersion={(ver) => {
                setSelectedVersionId(ver.id);
                setShowHandles(false);
                setViewMode('result');
              }}
              onSaveFinishedVersion={(ver) => {
                setSelectedVersionId(ver.id);
                handleSaveFinished();
              }}
              piiAlert={piiAlert}
              activeProductPhotos={activeProductPhotos}
              onToggleProductPhotoRole={(prod) => void handleToggleProductPhotoRole(prod)}
              onClickAddProductPhoto={() => uploadProductPhotoInputRef.current?.click()}
              touchPoints={touchPoints}
              chatPrompt={chatPrompt}
              onSendFormSubmit={handleSendChatEdit}
              promptLibraryCount={promptLibrary.length}
              onOpenPromptLibrary={() => {
                setEditingPromptId(null);
                setNewSavedPromptTitle('');
                setNewSavedPromptText(chatPrompt.trim());
                setShowPromptLibraryModal(true);
              }}
              promptApprovalEnabled={promptApprovalEnabled}
              onTogglePromptApprovalMode={togglePromptApprovalMode}
            />
          }
        />
      </div>

      {(showCreateModal || editingName || confirmModal || promptModal) && (
        <StudioProjectModals
          showCreateModal={showCreateModal}
          setShowCreateModal={setShowCreateModal}
          handleCreateProject={handleCreateProject}
          newProjectType={newProjectType}
          setNewProjectType={setNewProjectType}
          newProjectName={newProjectName}
          setNewProjectName={setNewProjectName}
          newLeadId={newLeadId}
          setNewLeadId={setNewLeadId}
          leadOptions={leadOptions}
          newContactName={newContactName}
          setNewContactName={setNewContactName}
          selectedProviderId={selectedProviderId}
          setSelectedProviderId={setSelectedProviderId}
          selectedModelId={selectedModelId}
          setSelectedModelId={setSelectedModelId}
          providerStatus={providerStatus}
          newProjectFiles={newProjectFiles}
          setNewProjectFiles={setNewProjectFiles}
          newPrompt={newPrompt}
          setNewPrompt={setNewPrompt}
          submitting={submitting}
          editingName={editingName}
          setEditingName={setEditingName}
          renameTargetId={renameTargetId}
          setRenameTargetId={setRenameTargetId}
          currentProject={currentProject}
          requests={requests}
          handleRenameProject={handleRenameProject}
          renameValue={renameValue}
          setRenameValue={setRenameValue}
          quickEditDesignType={quickEditDesignType}
          setQuickEditDesignType={setQuickEditDesignType}
          quickEditLeadId={quickEditLeadId}
          setQuickEditLeadId={setQuickEditLeadId}
          quickEditContactName={quickEditContactName}
          setQuickEditContactName={setQuickEditContactName}
          quickEditPitch={quickEditPitch}
          setQuickEditPitch={setQuickEditPitch}
          quickEditWidthM={quickEditWidthM}
          setQuickEditWidthM={setQuickEditWidthM}
          quickEditHeightM={quickEditHeightM}
          setQuickEditHeightM={setQuickEditHeightM}
          quickEditInstallInfo={quickEditInstallInfo}
          setQuickEditInstallInfo={setQuickEditInstallInfo}
          savingQuickEdit={savingQuickEdit}
          requestDeleteProject={requestDeleteProject}
          confirmModal={confirmModal}
          setConfirmModal={setConfirmModal}
          confirmBusy={confirmBusy}
          setConfirmBusy={setConfirmBusy}
          promptModal={promptModal}
          setPromptModal={setPromptModal}
          promptBusy={promptBusy}
          setPromptBusy={setPromptBusy}
          setError={setError}
        />
      )}

      {(showAiConfigModal || showPromptLibraryModal) && (
        <StudioAiConfigAndPromptModals
          showAiConfigModal={showAiConfigModal}
          setShowAiConfigModal={setShowAiConfigModal}
          aiModalTab={aiModalTab}
          setAiModalTab={setAiModalTab}
          autoDiscoveredModels={autoDiscoveredModels}
          consultantModelId={consultantModelId}
          setConsultantModelId={setConsultantModelId}
          setConsultantModelName={setConsultantModelName}
          setSelectedModelId={setSelectedModelId}
          setSelectedProviderId={setSelectedProviderId}
          setConfigModalProviderId={setConfigModalProviderId}
          setConfigCustomModelInput={setConfigCustomModelInput}
          setSuccessToast={setSuccessToast}
          providerStatus={providerStatus}
          gmailGeminiKeyInput={gmailGeminiKeyInput}
          setGmailGeminiKeyInput={setGmailGeminiKeyInput}
          quickCustomEndpoint={quickCustomEndpoint}
          setQuickCustomEndpoint={setQuickCustomEndpoint}
          parseSmartPastedAiInput={parseSmartPastedAiInput}
          testingAiConnection={testingAiConnection}
          savingAiConfig={savingAiConfig}
          handleQuickConnectGmailGemini={handleQuickConnectGmailGemini}
          testAiResult={testAiResult}
          showPromptLibraryModal={showPromptLibraryModal}
          setShowPromptLibraryModal={setShowPromptLibraryModal}
          editingPromptId={editingPromptId}
          setEditingPromptId={setEditingPromptId}
          newSavedPromptTitle={newSavedPromptTitle}
          setNewSavedPromptTitle={setNewSavedPromptTitle}
          newSavedPromptCat={newSavedPromptCat}
          setNewSavedPromptCat={setNewSavedPromptCat}
          newSavedPromptText={newSavedPromptText}
          setNewSavedPromptText={setNewSavedPromptText}
          promptLibrary={promptLibrary}
          savePromptLibraryToStorage={savePromptLibraryToStorage}
          promptLibCategoryFilter={promptLibCategoryFilter}
          setPromptLibCategoryFilter={setPromptLibCategoryFilter}
          handlePromptChange={handlePromptChange}
          executeChatSubmit={executeChatSubmit}
        />
      )}

      <StudioTokenFinOpsModal
        showTokenFinOpsModal={showTokenFinOpsModal}
        setShowTokenFinOpsModal={setShowTokenFinOpsModal}
        user={user}
        setLiveTokenSummary={setLiveTokenSummary}
      />

      <ModelRegistryModal
        open={showModelRegistryModal}
        onClose={() => setShowModelRegistryModal(false)}
        snapshot={providerStatus?.modelRegistry}
        canAdminRefresh={Boolean(user && hasBaPermission(user.roleCode, 'SYSTEM_USER_ADMIN'))}
        canProbe={Boolean(
          user &&
            (hasBaPermission(user.roleCode, 'AI_DESIGN') ||
              hasBaPermission(user.roleCode, 'SYSTEM_USER_ADMIN')),
        )}
        onRegistryUpdated={(nextSnapshot) => {
          setProviderStatus((prev) =>
            prev ? { ...prev, modelRegistry: nextSnapshot } : prev,
          );
        }}
      />
    </div>
  );
}


