'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DESIGN_STATUS_LABELS,
  DESIGN_TYPE_LABELS,
  hasBaPermission,
  type AiModelRegistrySnapshotDto,
  type AiProviderCatalogItemDto,
  type AiProviderId,
  type CreateDesignRequestDto,
  type DesignBriefDto,
  type DesignPromptPreviewDto,
  type DesignRequestItemDto,
  type DesignTaskCode,
  type DesignType,
  type QuadCoordinatesDto,
} from '@toantrung/contracts';
import {
  Archive,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Download,
  Edit2,
  Expand,
  Eye,
  FileArchive,
  FileSpreadsheet,
  FolderOpen,
  GitBranch,
  Image as ImageIcon,
  Info,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Minus,
  Monitor,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  Wand2,
  Maximize2,
  MessageSquare,
  Minimize2,
  ChevronDown,
  FolderKanban,
  Pin,
  PinOff,
  X,
} from 'lucide-react';
import { apiRequest, peekApiCache } from '@/core/http/client';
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
import { renderRealPhotoAiCompositeCanvas } from './studio-composite-renderer';
import { buildTechnicalDossierHtml, renderCadBlueprintCanvasBase64, renderLiveCompositeCanvasBase64 } from './studio-export-renderers';
import { StudioParametersForm } from './StudioParametersForm';
import { StudioProjectsAndPhotosPanel } from './StudioProjectsAndPhotosPanel';
import { StudioCanvasStage } from './StudioCanvasStage';
import { StudioChatThread } from './StudioChatThread';
import { StudioPromptComposer } from './StudioPromptComposer';
import { StudioVersionBranchStrip } from './StudioVersionBranchStrip';
import { StudioApiStatusPill } from './StudioApiStatusPill';
const AiFinOpsControlPanel = dynamic(
  () => import('@/core/components/common/AiFinOpsControlPanel'),
  { ssr: false },
);
import { subscribeDataSync } from '@/core/http/data-sync-bus';
import {
  STORAGE_SELECTED_PROJECT_KEY,
  STORAGE_UNIVERSAL_PARAMS_KEY,
  isExplicitImageCommand,
  isExplicitPosterCommand,
  isPureConsultQuestion,
  parseAspectRatioValue,
  parseSmartPastedAiInput,
  resolveAssetUrl,
  type LeadOpt,
  type ProductOpt,
  type ProjectParameterFormState,
  type ProviderStatusInfo,
  type UniversalUseCaseCategory,
} from './ai-workspace-helpers';
import { useAiProviderConfig } from './hooks/useAiProviderConfig';
import { usePromptLibrary } from './hooks/usePromptLibrary';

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

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const fetchTokenBadge = async (skipCache = false) => {
      try {
        const res = await apiRequest<{ myStats: { monthTokens: number; monthCalls: number; monthCostUsdFormatted: string } }>('/api/v1/ai/copilot?mode=finops&module=05-ai-design', { skipCache });
        if (!cancelled && res?.myStats) setLiveTokenSummary(res.myStats);
      } catch {
        // ignore for roles without AI permission
      }
    };
    void fetchTokenBadge(false);
    const unsub = subscribeDataSync(['design'], () => {
      void fetchTokenBadge(true);
      void loadDataRef.current?.(undefined, true);
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [user]);

  // Canvas View Mode: 'original' (Ảnh gốc) | 'result' (Kết quả AI) | 'live_3d' (Chấm điểm & Ghép 3D $0) | 'compare' (So sánh Trước/Sau) | 'bom' (Sơ đồ Cabin & BOM)
  const [viewMode, setViewMode] = useState<'original' | 'result' | 'live_3d' | 'compare' | 'bom'>('result');
  const [live3dTheme, setLive3dTheme] = useState<
    'ai_version' | 'conference_navy' | 'ocean_4k' | 'gala_stage' | 'factory_andon'
  >('conference_navy');
  const [ledScreenVisualTheme, setLedScreenVisualTheme] = useState<
    'gala_red' | 'corp_navy' | 'vivid_commercial' | 'factory_andon' | 'mapped_poster'
  >('gala_red');
  const [includeCadOverlay, setIncludeCadOverlay] = useState<boolean>(true);
  const [exportingBlueprint, setExportingBlueprint] = useState<boolean>(false);
  const [savingComposite, setSavingComposite] = useState(false);

  // Environment Lighting & Brightness Simulator (Max-level 3D Studio controls)
  const [ambientLightingMode, setAmbientLightingMode] = useState<
    'daylight' | 'night_glow' | 'stage_concert'
  >('daylight');
  const [ledBrightnessNits, setLedBrightnessNits] = useState<number>(4500);

  // Chat Thread & Photo Upload Refs
  const [pendingUserPrompt, setPendingUserPrompt] = useState<string | null>(null);
  const chatThreadRef = useRef<HTMLDivElement>(null);
  const uploadFinalInputRef = useRef<HTMLInputElement>(null);
  const uploadPhotoInputRef = useRef<HTMLInputElement>(null);
  const uploadProductPhotoInputRef = useRef<HTMLInputElement>(null);
  const [uploadingProductPhoto, setUploadingProductPhoto] = useState(false);
  const [attachedProductPhotoIds, setAttachedProductPhotoIds] = useState<string[]>([]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      // Auto-prefill Marketing Brief from Reports / Tracking / SEO AI URL query parameters
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('fromBrief') === '1') {
        const tc = urlParams.get('taskCode') as DesignTaskCode | null;
        if (
          tc === 'banner_generate' ||
          tc === 'design_edit' ||
          tc === 'perspective_compose' ||
          tc === 'brief_analyze'
        ) {
          setActiveTaskCode(tc);
        } else {
          setActiveTaskCode('banner_generate');
        }
        const dom = urlParams.get('websiteDomain') || undefined;
        const wid = urlParams.get('websiteId') || undefined;
        const cid = urlParams.get('campaignId') || undefined;
        const cname = urlParams.get('campaignName') || undefined;
        const df = urlParams.get('dateFrom') || undefined;
        const dt = urlParams.get('dateTo') || undefined;
        const srcMod = (urlParams.get('sourceModule') as 'reports' | 'tracking' | 'seo_ai' | 'leads' | 'design' | null) || 'reports';
        const snapId = urlParams.get('snapshotId') || undefined;
        setActiveBrief({
          websiteId: wid && wid !== 'all' ? wid : null,
          websiteDomain: dom || null,
          campaignId: cid || null,
          campaignName: cname || null,
          outputWidthPx: 1536,
          outputHeightPx: 1024,
          baselineSnapshot: {
            capturedAt: new Date().toISOString(),
            sourceModule: srcMod,
            scopeLabel: `${dom || wid || 'Toàn hệ thống'}${df && dt ? ` (${df} → ${dt})` : ''}`,
            websiteId: wid || null,
            websiteDomain: dom || null,
            campaignId: cid || null,
            campaignName: cname || null,
            dateFrom: df || null,
            dateTo: dt || null,
            snapshotId: snapId || null,
          },
        });
        setSuccessToast('Đã nhận Brief & baseline ngữ cảnh từ phân hệ Marketing.');
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Left Sidebar: Project Search, Archive toggle, Secondary menu (`...`), and Kho ảnh dự án folder
  const [searchProject, setSearchProject] = useState('');
  const [showArchivedProjects, setShowArchivedProjects] = useState(false);
  const [openMenuProjectId, setOpenMenuProjectId] = useState<number | null>(null);
  const [assetFolder, setAssetFolder] = useState<'technical' | 'designs'>('technical');
  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>([]);

  // Responsive Mobile Switcher
  const [mobilePane, setMobilePane] = useState<'projects' | 'canvas' | 'assistant'>('canvas');
  // Bật/tắt Cột combo Dự án & Hình ảnh công trình (chia layout, không che màn hình)
  const [showProjectsPanel, setShowProjectsPanel] = useState<boolean>(false);
  const [sidebarActiveTab, setSidebarActiveTab] = useState<'projects' | 'photos'>('projects');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setShowProjectsPanel(window.localStorage.getItem('m05.showProjectsPanel') === '1');
    const savedTab = window.localStorage.getItem('m05.sidebarActiveTab') as 'projects' | 'photos' | null;
    if (savedTab === 'projects' || savedTab === 'photos') {
      setSidebarActiveTab(savedTab);
    }
  }, []);

  const toggleProjectsPanel = () => {
    setShowProjectsPanel((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('m05.showProjectsPanel', next ? '1' : '0');
      }
      return next;
    });
  };

  const changeSidebarTab = (tab: 'projects' | 'photos') => {
    setSidebarActiveTab(tab);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('m05.sidebarActiveTab', tab);
    }
  };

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
  const workspaceBodyRef = useRef<HTMLDivElement>(null);

  // Dynamic Draggable Resizer for AI Chat vs Design Canvas (spacious 460px default, 1-click Wide 580px)
  const [chatPanelWidth, setChatPanelWidth] = useState<number>(460);
  const [isResizingChat, setIsResizingChat] = useState<boolean>(false);
  const isResizingChatRef = useRef(false);
  const startResizeXRef = useRef(0);
  const startChatWidthRef = useRef(460);

  // Canvas Viewport Enhancements: Collapsible Version History & Fill/Cover Mode
  const [collapseVersionHistory, setCollapseVersionHistory] = useState<boolean>(true);
  const [showVersionDetails, setShowVersionDetails] = useState<boolean>(false);
  const [imageFitMode, setImageFitMode] = useState<'cover' | 'contain'>('contain');
  const [showPromptMenu, setShowPromptMenu] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = window.localStorage.getItem('m05.chatPanelWidth');
    if (saved) {
      const parsed = Number(saved);
      if (parsed >= 380 && parsed <= 850) {
        setChatPanelWidth(parsed);
        startChatWidthRef.current = parsed;
      }
    }
  }, []);

  const toggleWideChatPanel = () => {
    const nextWidth = chatPanelWidth >= 540 ? 460 : 580;
    setChatPanelWidth(nextWidth);
    startChatWidthRef.current = nextWidth;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('m05.chatPanelWidth', String(nextWidth));
    }
  };

  const handleStartChatResize = (e: React.MouseEvent) => {
    e.preventDefault();
    isResizingChatRef.current = true;
    startResizeXRef.current = e.clientX;
    startChatWidthRef.current = chatPanelWidth;
    setIsResizingChat(true);

    const onMouseMove = (moveEvent: MouseEvent) => {
      if (!isResizingChatRef.current) return;
      const deltaX = startResizeXRef.current - moveEvent.clientX;
      const bodyWidth = workspaceBodyRef.current?.clientWidth || window.innerWidth;
      const leftColWidth = showProjectsPanel ? 335 : 0;
      const maxAllowed = Math.max(380, Math.min(850, bodyWidth - leftColWidth - 400));
      const newWidth = Math.round(Math.min(Math.max(startChatWidthRef.current + deltaX, 320), maxAllowed));
      setChatPanelWidth(newWidth);
    };

    const onMouseUp = () => {
      if (isResizingChatRef.current) {
        isResizingChatRef.current = false;
        setIsResizingChat(false);
        setChatPanelWidth((latest) => {
          if (typeof window !== 'undefined') {
            window.localStorage.setItem('m05.chatPanelWidth', String(latest));
          }
          return latest;
        });
      }
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.body.style.removeProperty('cursor');
      document.body.style.removeProperty('user-select');
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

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

  const syncProjectSelection = useCallback((project: DesignRequestItemDto) => {
    setSelectedId(project.id);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_SELECTED_PROJECT_KEY, String(project.id));
      const url = new URL(window.location.href);
      url.searchParams.set('projectId', String(project.id));
      window.history.replaceState({}, '', url.toString());
    }
    if (project.taskCode) {
      setActiveTaskCode(project.taskCode);
    } else {
      setActiveTaskCode(project.designType === 'banner' ? 'banner_generate' : 'perspective_compose');
    }
    setActiveBrief(project.designBrief || {
      websiteId: project.websiteId ?? null,
      websiteDomain: project.websiteDomain ?? null,
      campaignId: project.campaignId ?? null,
      campaignName: project.campaignName ?? null,
      contentId: project.contentId ?? null,
      outputWidthPx: project.bannerWidthPx ?? 1536,
      outputHeightPx: project.bannerHeightPx ?? 1024,
    });
    if (project.placementQuad) {
      setQuad(project.placementQuad);
    }
    if (project.assetVersions.length > 0) {
      const approved = project.assetVersions.find((v) => v.isApprovedFinal);
      const latest = project.assetVersions[project.assetVersions.length - 1];
      setSelectedVersionId((approved || latest).id);
      setViewMode('result');
    } else {
      setSelectedVersionId(null);
      setViewMode('original');
    }
    setSelectedAssetIds([]);
    setAttachedProductPhotoIds(
      (project.photos || [])
        .filter((p) => p.photoRole === 'product_reference')
        .map((p) => p.id)
    );
    setShowHandles(false);
    setTouchPoints([]);
    setParamValidationError(null);

    let savedUniversal: Partial<ProjectParameterFormState> = {};
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(STORAGE_UNIVERSAL_PARAMS_KEY);
        if (raw) {
          const map = JSON.parse(raw) as Record<string, Partial<ProjectParameterFormState>>;
          savedUniversal = map[String(project.id)] || {};
        }
      } catch {
        // ignore storage parse error
      }
    }

    const inferredCategory: UniversalUseCaseCategory =
      savedUniversal.useCaseCategory ||
      (project.designType === 'banner'
        ? 'marketing_poster'
        : /\b(bdu|showroom|màn hình led|indoor|outdoor)\b/i.test(project.projectName || '')
          ? 'led_screen'
          : 'general_photo');

    setParamForm({
      projectName: project.projectName || 'Dự án Thiết kế AI',
      designType: project.designType || 'perspective_3d',
      useCaseCategory: inferredCategory,
      customSubjectName: savedUniversal.customSubjectName ?? '',
      editActionMode: savedUniversal.editActionMode || 'inpaint_keep_bg',
      visualStylePreset: savedUniversal.visualStylePreset || 'photorealistic',
      dimensionUnit: savedUniversal.dimensionUnit || 'auto_photo',
      targetScopeMode: savedUniversal.targetScopeMode || 'full_image',
      leadId: project.leadId ? String(project.leadId) : '',
      contactName: project.contactName && project.contactName !== 'Chưa cập nhật' ? project.contactName : '',
      installationInfo: project.installationInfo || 'Chỉnh sửa & hoàn thiện theo yêu cầu thực tế',
      notes: project.notes || '',
      productId: project.productId || project.productSpec?.productId || 1,
      pixelPitch: project.productSpec?.pixelPitch || 'P2.5',
      screenStyle: project.productSpec?.screenStyle || 'flat',
      screenWidthM: project.screenWidthM || 4.8,
      screenHeightM: project.screenHeightM || 2.7,
      aspectRatio: project.aspectRatio || '16:9',
      aspectLocked: project.aspectLocked ?? true,
      bannerWidthPx: project.bannerWidthPx || project.productSpec?.resolutionWidthPx || 1920,
      bannerHeightPx: project.bannerHeightPx || project.productSpec?.resolutionHeightPx || 1080,
    });
  }, []);

  const loadAbortRef = useRef<AbortController | null>(null);
  const reqSeqRef = useRef<number>(0);
  const loadDataRef = useRef<((preferredProjectId?: number, silent?: boolean) => Promise<void>) | null>(null);
  const submitLockRef = useRef<boolean>(false);
  const pendingIdempotencyRef = useRef<{ sig: string; key: string } | null>(null);
  const selectedIdRef = useRef<number | null>(selectedId);
  selectedIdRef.current = selectedId;

  // Load Data from API
  const loadData = useCallback(
    async (preferredProjectId?: number, silent?: boolean) => {
      loadAbortRef.current?.abort();
      const controller = new AbortController();
      loadAbortRef.current = controller;
      const reqSeq = ++reqSeqRef.current;

      type DesignListPayload = {
        requests: DesignRequestItemDto[];
        leadOptions: LeadOpt[];
        productOptions: ProductOpt[];
        providerStatus: ProviderStatusInfo;
      };
      const cachedDesign = !silent ? peekApiCache<DesignListPayload>('/api/v1/design') : null;
      if (cachedDesign) {
        const cachedList: DesignRequestItemDto[] = cachedDesign.requests || [];
        setRequests(cachedList);
        setLeadOptions(cachedDesign.leadOptions || []);
        setProductOptions(cachedDesign.productOptions || []);
        hydrateFromProviderStatus(cachedDesign.providerStatus, silent);
        if (cachedList.length > 0) {
          let targetId = preferredProjectId ?? selectedId;
          if (!targetId && typeof window !== 'undefined') {
            const urlParams = new URLSearchParams(window.location.search);
            const fromUrl = Number(urlParams.get('projectId'));
            const fromStorage = Number(window.localStorage.getItem(STORAGE_SELECTED_PROJECT_KEY));
            if (Number.isInteger(fromUrl) && fromUrl > 0) {
              targetId = fromUrl;
            } else if (Number.isInteger(fromStorage) && fromStorage > 0) {
              targetId = fromStorage;
            }
          }
          const currentReq =
            (targetId ? cachedList.find((r) => r.id === targetId) : null) || cachedList[0];
          syncProjectSelection(currentReq);
        }
        setLoading(false);
      } else if (!silent) {
        setLoading(true);
      }
      setError(null);
      try {
        const data = await apiRequest<DesignListPayload>('/api/v1/design', {
          skipCache: Boolean(silent),
          signal: controller.signal,
        });
        if (reqSeq !== reqSeqRef.current || controller.signal.aborted) return;

        const list: DesignRequestItemDto[] = data.requests || [];
        setRequests(list);
        setLeadOptions(data.leadOptions || []);
        setProductOptions(data.productOptions || []);
        hydrateFromProviderStatus(data.providerStatus, silent);

        if (list.length > 0) {
          let targetId = preferredProjectId ?? selectedId;
          if (!targetId && typeof window !== 'undefined') {
            const urlParams = new URLSearchParams(window.location.search);
            const fromUrl = Number(urlParams.get('projectId'));
            const fromStorage = Number(window.localStorage.getItem(STORAGE_SELECTED_PROJECT_KEY));
            if (Number.isInteger(fromUrl) && fromUrl > 0) {
              targetId = fromUrl;
            } else if (Number.isInteger(fromStorage) && fromStorage > 0) {
              targetId = fromStorage;
            }
          }
          const currentReq = (targetId ? list.find((r) => r.id === targetId) : null) || list[0];
          if (!silent || currentReq.id !== selectedId) {
            syncProjectSelection(currentReq);
          }
        }
      } catch (err) {
        if (reqSeq !== reqSeqRef.current || controller.signal.aborted) return;
        if (err instanceof Error && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu Studio thiết kế.');
      } finally {
        if (!silent && reqSeq === reqSeqRef.current && !controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [selectedId, syncProjectSelection, hydrateFromProviderStatus]
  );

  useEffect(() => {
    loadDataRef.current = loadData;
  }, [loadData]);

  useEffect(() => {
    void loadData();
    return () => {
      loadAbortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-select or prefill project when navigated with ?leadId=<id> from LeadsWorkspace
  useEffect(() => {
    if (typeof window === 'undefined' || loading) return;
    const params = new URLSearchParams(window.location.search);
    const leadIdParam = Number(params.get('leadId'));
    if (Number.isInteger(leadIdParam) && leadIdParam > 0) {
      const existingReq = requests.find((r) => r.leadId === leadIdParam);
      if (existingReq) {
        syncProjectSelection(existingReq);
      } else {
        const opt = leadOptions.find((l) => l.id === leadIdParam);
        setNewLeadId(String(leadIdParam));
        if (opt) {
          setNewProjectName(`Phối cảnh ${opt.leadCode}`);
        }
        setShowCreateModal(true);
      }
    }
  }, [loading, requests, leadOptions, syncProjectSelection]);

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

  // Rời trang không làm mất job đang chạy: tự động poll DB mỗi 2.5s khi activeJob === 'running'
  const prevActiveJobRef = useRef<{ jobId: string; status: string } | null>(null);
  useEffect(() => {
    const job = currentProject?.activeJob;
    if (!currentProject || !job) return;
    const prev = prevActiveJobRef.current;
    if (prev && prev.jobId === job.jobId && prev.status === 'running' && job.status === 'succeeded') {
      const latestVer = currentProject.assetVersions[currentProject.assetVersions.length - 1];
      if (latestVer) {
        setSelectedVersionId(latestVer.id);
        setShowHandles(false);
        setViewMode('result');
      }
      setSuccessToast(
        job.fallbackUsed
          ? `Đã hoàn tất bản phối cảnh kỹ thuật nội bộ v${job.resultVersionNo ?? ''} (Studio Engine).`
          : `Đã hoàn tất phiên bản Thiết kế AI v${job.resultVersionNo ?? ''}.`
      );
    }
    prevActiveJobRef.current = { jobId: job.jobId, status: job.status };
  }, [currentProject]);

  useEffect(() => {
    if (currentProject?.activeJob?.status !== 'running') return;
    const pid = currentProject.id;
    const timer = window.setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void loadData(pid, true);
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [currentProject?.id, currentProject?.activeJob?.status, loadData]);

  // Two distinct photo vaults in Left Sidebar Card 2:
  // 1) 'site_photos': Ảnh Công trình của dự án đang chọn (Up hàng loạt khi đi chụp thực tế)
  // 2) 'company_products': Kho Sản phẩm Công ty dùng chung cho mọi dự án (Chèn/ghép vào ảnh công trình hoặc Banner)
  const [photoVaultTab, setPhotoVaultTab] = useState<'site_photos' | 'company_products'>('site_photos');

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

  // Site photos belonging to the currently active project (filtered when searching)
  const currentSitePhotos = useMemo(() => {
    const base = (currentProject?.photos || []).filter(
      (p) => p.photoRole !== 'product_reference' && !/^\[Sản phẩm\]/i.test(p.name)
    );
    const q = searchProject.trim().toLowerCase();
    if (!q || !collapseProjectList) return base;
    return base.filter((p) => p.name.toLowerCase().includes(q));
  }, [currentProject, searchProject, collapseProjectList]);

  // Shared Company Product Vault across all projects (upload once, use in any project!)
  const companyProductVaultPhotos = useMemo(() => {
    const map = new Map<string, DesignRequestItemDto['photos'][number]>();
    for (const req of requests) {
      for (const p of req.photos || []) {
        if (p.photoRole === 'product_reference' || /^\[Sản phẩm\]/i.test(p.name)) {
          const dedupeKey = p.url || p.id;
          if (!map.has(dedupeKey)) {
            map.set(dedupeKey, p);
          }
        }
      }
    }
    const all = Array.from(map.values());
    const q = searchProject.trim().toLowerCase();
    if (!q || photoVaultTab !== 'company_products') return all;
    return all.filter((p) => p.name.toLowerCase().includes(q));
  }, [requests, searchProject, photoVaultTab]);

  const selectedPhoto = useMemo(
    () =>
      currentSitePhotos.find((p) => p.selected) ||
      currentSitePhotos[0] ||
      currentProject?.photos.find((p) => p.selected) ||
      currentProject?.photos[0] ||
      null,
    [currentSitePhotos, currentProject]
  );

  const activeProductPhotos = useMemo(() => {
    const idSet = new Set(attachedProductPhotoIds);
    const combined = new Map<string, DesignRequestItemDto['photos'][number]>();
    for (const p of companyProductVaultPhotos) {
      if (idSet.has(p.id)) {
        combined.set(p.id, p);
      }
    }
    for (const p of currentProject?.photos || []) {
      if (idSet.has(p.id) || (combined.size === 0 && p.photoRole === 'product_reference')) {
        combined.set(p.id, p);
      }
    }
    return Array.from(combined.values());
  }, [companyProductVaultPhotos, currentProject, attachedProductPhotoIds]);

  // Resolve distinct URLs for Original input photo vs Output design version
  const sitePhotoUrl = resolveAssetUrl(selectedPhoto?.url || currentProject?.sitePhotoDownloadUrl);
  const versionImageUrl =
    currentVersion && currentVersion.fileAvailable !== false
      ? `/api/v1/design/asset/${currentVersion.id}`
      : sitePhotoUrl;

  // Auto-estimated LED Cabinet dimensions directly from the 4 blue corner dots (when customer has no measurements yet)
  const quadEstimatedSpecs = useMemo(() => {
    const topW = Math.hypot(quad.topRight.x - quad.topLeft.x, (quad.topRight.y - quad.topLeft.y) * 0.56);
    const botW = Math.hypot(quad.bottomRight.x - quad.bottomLeft.x, (quad.bottomRight.y - quad.bottomLeft.y) * 0.56);
    const leftH = Math.hypot((quad.bottomLeft.x - quad.topLeft.x) * 1.77, quad.bottomLeft.y - quad.topLeft.y);
    const rightH = Math.hypot((quad.bottomRight.x - quad.topRight.x) * 1.77, quad.bottomRight.y - quad.topRight.y);

    const avgSpanW = Math.max(6, (topW + botW) / 2);
    const avgSpanH = Math.max(6, (leftH + rightH) / 2);

    // Map visual span % on a standard 16:9 room/hall photo to standard 640x480mm LED cabinets
    const cabinetCols = Math.max(2, Math.min(30, Math.round((avgSpanW / 100) * 18)));
    const cabinetRows = Math.max(2, Math.min(20, Math.round((avgSpanH / 100) * 12)));
    const estWidthM = Number((cabinetCols * 0.64).toFixed(2));
    const estHeightM = Number((cabinetRows * 0.48).toFixed(2));
    const visualRatio = Number((estWidthM / Math.max(0.48, estHeightM)).toFixed(2));

    let nearestStandardRatio = '16:9';
    if (Math.abs(visualRatio - 16 / 9) <= 0.25) nearestStandardRatio = '16:9';
    else if (Math.abs(visualRatio - 4 / 3) <= 0.22) nearestStandardRatio = '4:3';
    else if (Math.abs(visualRatio - 21 / 9) <= 0.35) nearestStandardRatio = '21:9';
    else if (Math.abs(visualRatio - 1) <= 0.2) nearestStandardRatio = '1:1';
    else if (visualRatio > 2.7) nearestStandardRatio = '32:9';

    return {
      cabinetCols,
      cabinetRows,
      totalCabinets: cabinetCols * cabinetRows,
      estWidthM,
      estHeightM,
      nearestStandardRatio,
    };
  }, [quad]);

  // Live computed LED hardware specs from paramForm (or quadEstimatedSpecs when in unmeasuredMode)
  const computedLiveSpecs = useMemo(() => {
    const w = unmeasuredMode
      ? quadEstimatedSpecs.estWidthM
      : Math.max(0.2, Number(paramForm.screenWidthM) || 4.8);
    const h = unmeasuredMode
      ? quadEstimatedSpecs.estHeightM
      : Math.max(0.2, Number(paramForm.screenHeightM) || 2.7);
    const areaM2 = Number((w * h).toFixed(2));
    const pitchMm = Number(paramForm.pixelPitch.replace(/[^0-9.]/g, '')) || 2.5;
    const resW = Math.round((w * 1000) / pitchMm);
    const resH = Math.round((h * 1000) / pitchMm);
    const cabinetCols = Math.max(1, Math.round((w * 1000) / 640));
    const cabinetRows = Math.max(1, Math.round((h * 1000) / 480));
    const cabinetCount = cabinetCols * cabinetRows;
    const moduleCount = cabinetCount * 6;
    const avgKw = Number(((areaM2 * 250) / 1000).toFixed(2));
    const maxKw = Number(((areaM2 * 600) / 1000).toFixed(2));
    return {
      w,
      h,
      areaM2,
      pitchMm,
      resW,
      resH,
      cabinetCols,
      cabinetRows,
      cabinetCount,
      moduleCount,
      avgKw,
      maxKw,
    };
  }, [unmeasuredMode, quadEstimatedSpecs, paramForm.screenWidthM, paramForm.screenHeightM, paramForm.pixelPitch]);

  // Helper: Sync bounding 4-corner quad from arbitrary multi-point polygon (A, B, C, D, E, F...)
  const syncQuadFromTouchPoints = useCallback(
    (pts: Array<{ id: string; label: string; x: number; y: number; edgeLengthM?: number }>) => {
      if (pts.length < 3) return;
      if (pts.length === 4) {
        setQuad({
          topLeft: { x: pts[0].x, y: pts[0].y },
          topRight: { x: pts[1].x, y: pts[1].y },
          bottomRight: { x: pts[2].x, y: pts[2].y },
          bottomLeft: { x: pts[3].x, y: pts[3].y },
        });
        return;
      }
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      setQuad({
        topLeft: { x: minX, y: minY },
        topRight: { x: maxX, y: minY },
        bottomRight: { x: maxX, y: maxY },
        bottomLeft: { x: minX, y: maxY },
      });
    },
    []
  );

  // Preset multi-point templates when user clicks a preset button
  const applyPresetTouchPoints = useCallback(
    (preset: '4_rect' | '6_lshape' | '8_polygon') => {
      let nextPts: Array<{ id: string; label: string; x: number; y: number; edgeLengthM?: number }> = [];
      if (preset === '4_rect') {
        nextPts = [
          { id: 'pt-A', label: 'A', x: 56, y: 26, edgeLengthM: paramForm.screenWidthM },
          { id: 'pt-B', label: 'B', x: 88, y: 18, edgeLengthM: paramForm.screenHeightM },
          { id: 'pt-C', label: 'C', x: 88, y: 66, edgeLengthM: paramForm.screenWidthM },
          { id: 'pt-D', label: 'D', x: 56, y: 62, edgeLengthM: paramForm.screenHeightM },
        ];
      } else if (preset === '6_lshape') {
        nextPts = [
          { id: 'pt-A', label: 'A', x: 46, y: 24, edgeLengthM: 2.4 },
          { id: 'pt-B', label: 'B', x: 68, y: 20, edgeLengthM: 2.4 },
          { id: 'pt-C', label: 'C', x: 90, y: 28, edgeLengthM: 2.7 },
          { id: 'pt-D', label: 'D', x: 90, y: 68, edgeLengthM: 2.4 },
          { id: 'pt-E', label: 'E', x: 68, y: 60, edgeLengthM: 2.4 },
          { id: 'pt-F', label: 'F', x: 46, y: 64, edgeLengthM: 2.7 },
        ];
      } else {
        nextPts = [
          { id: 'pt-A', label: 'A', x: 44, y: 28, edgeLengthM: 1.6 },
          { id: 'pt-B', label: 'B', x: 58, y: 23, edgeLengthM: 1.6 },
          { id: 'pt-C', label: 'C', x: 74, y: 22, edgeLengthM: 1.6 },
          { id: 'pt-D', label: 'D', x: 89, y: 27, edgeLengthM: 2.7 },
          { id: 'pt-E', label: 'E', x: 89, y: 66, edgeLengthM: 1.6 },
          { id: 'pt-F', label: 'F', x: 74, y: 62, edgeLengthM: 1.6 },
          { id: 'pt-G', label: 'G', x: 58, y: 62, edgeLengthM: 1.6 },
          { id: 'pt-H', label: 'H', x: 44, y: 66, edgeLengthM: 2.7 },
        ];
      }
      setTouchPoints(nextPts);
      setShowHandles(true);
      syncQuadFromTouchPoints(nextPts);
      setViewMode('original');
    },
    [paramForm.screenWidthM, paramForm.screenHeightM, syncQuadFromTouchPoints]
  );

  // Click anywhere on canvas when showHandles is active to place a new point (A, B, C, D, E, F...)
  const handleCanvasClickToAddPoint = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!showHandles || draggingPointIdx !== null || draggingHandle) return;
      if (!canvasContainerRef.current) return;
      const rect = canvasContainerRef.current.getBoundingClientRect();
      const x = Number(Math.max(2, Math.min(98, ((e.clientX - rect.left) / rect.width) * 100)).toFixed(1));
      const y = Number(Math.max(2, Math.min(98, ((e.clientY - rect.top) / rect.height) * 100)).toFixed(1));

      setTouchPoints((prev) => {
        const nextIndex = prev.length;
        const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        const label =
          nextIndex < alphabet.length
            ? alphabet[nextIndex]
            : `P${nextIndex + 1}`;
        const nextPts = [
          ...prev,
          {
            id: `pt-${Date.now()}-${nextIndex}`,
            label,
            x,
            y,
          },
        ];
        if (nextPts.length >= 3) {
          syncQuadFromTouchPoints(nextPts);
        }
        return nextPts;
      });
    },
    [showHandles, draggingPointIdx, draggingHandle, syncQuadFromTouchPoints]
  );

  const handleMouseDownTouchPoint = (idx: number) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDraggingPointIdx(idx);
  };

  // Dragging logic for multi-point touch handles & 4-corner fallback
  const handleMouseDownHandle = (corner: keyof QuadCoordinatesDto) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (viewMode === 'result' || viewMode === 'original') {
      setViewMode('live_3d');
    }
    setDraggingHandle(corner);
  };

  const handleMouseMoveCanvas = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!canvasContainerRef.current) return;
      const rect = canvasContainerRef.current.getBoundingClientRect();
      const x = Math.max(1, Math.min(99, ((e.clientX - rect.left) / rect.width) * 100));
      const y = Math.max(1, Math.min(99, ((e.clientY - rect.top) / rect.height) * 100));

      if (draggingPointIdx !== null) {
        setTouchPoints((prev) => {
          const updated = prev.map((pt, idx) =>
            idx === draggingPointIdx
              ? { ...pt, x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) }
              : pt
          );
          if (updated.length >= 3) {
            syncQuadFromTouchPoints(updated);
          }
          return updated;
        });
        return;
      }

      if (draggingCompare) {
        setCompareSplit(Number(x.toFixed(1)));
        return;
      }

      if (!draggingHandle) return;
      setQuad((prev) => {
        const nextQuad = {
          ...prev,
          [draggingHandle]: { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) },
        };
        if (unmeasuredMode) {
          const topW = Math.hypot(
            nextQuad.topRight.x - nextQuad.topLeft.x,
            (nextQuad.topRight.y - nextQuad.topLeft.y) * 0.56
          );
          const botW = Math.hypot(
            nextQuad.bottomRight.x - nextQuad.bottomLeft.x,
            (nextQuad.bottomRight.y - nextQuad.bottomLeft.y) * 0.56
          );
          const leftH = Math.hypot(
            (nextQuad.bottomLeft.x - nextQuad.topLeft.x) * 1.77,
            nextQuad.bottomLeft.y - nextQuad.topLeft.y
          );
          const rightH = Math.hypot(
            (nextQuad.bottomRight.x - nextQuad.topRight.x) * 1.77,
            nextQuad.bottomRight.y - nextQuad.topRight.y
          );
          const cols = Math.max(2, Math.min(30, Math.round(((topW + botW) / 200) * 18)));
          const rows = Math.max(2, Math.min(20, Math.round(((leftH + rightH) / 200) * 12)));
          setParamForm((pf) => ({
            ...pf,
            screenWidthM: Number((cols * 0.64).toFixed(2)),
            screenHeightM: Number((rows * 0.48).toFixed(2)),
          }));
        }
        return nextQuad;
      });
    },
    [draggingPointIdx, draggingHandle, draggingCompare, unmeasuredMode, syncQuadFromTouchPoints]
  );

  const handleMouseUpCanvas = useCallback(() => {
    setDraggingPointIdx(null);
    setDraggingHandle(null);
    setDraggingCompare(false);
  }, []);

  // Check PII on prompt typing
  const handlePromptChange = (val: string) => {
    setChatPrompt(val);
    const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
    const vnPhoneRegex = /(?:\+84|0)(?:3|5|7|8|9)(?:[\s.-]*\d){8}\b/;
    if (emailRegex.test(val) || vnPhoneRegex.test(val)) {
      setPiiAlert(
        'Phát hiện SĐT/Email trong nội dung. Theo quy định bảo mật dữ liệu (UC06), tuyệt đối không gửi thông tin liên hệ khách hàng sang AI.'
      );
    } else {
      setPiiAlert(null);
    }
  };

  // Save Parameters ("Thông số") to Backend (Universal across all use cases)
  const handleSaveParameters = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!currentProject || savingParams) return;

    if (!paramForm.projectName.trim() || paramForm.projectName.trim().length < 2) {
      setParamValidationError('Tên dự án phải có tối thiểu 2 ký tự.');
      return;
    }
    if (paramForm.designType === 'perspective_3d') {
      if (paramForm.screenWidthM <= 0 || paramForm.screenHeightM <= 0) {
        setParamValidationError('Chiều ngang và chiều cao phải lớn hơn 0.');
        return;
      }
    } else {
      if (paramForm.bannerWidthPx < 128 || paramForm.bannerHeightPx < 64) {
        setParamValidationError('Độ phân giải đầu ra tối thiểu là 128×64 px.');
        return;
      }
    }

    setParamValidationError(null);
    setSavingParams(true);
    setError(null);
    try {
      if (typeof window !== 'undefined') {
        try {
          const raw = window.localStorage.getItem(STORAGE_UNIVERSAL_PARAMS_KEY);
          const map = raw ? (JSON.parse(raw) as Record<string, Partial<ProjectParameterFormState>>) : {};
          map[String(currentProject.id)] = {
            useCaseCategory: paramForm.useCaseCategory,
            customSubjectName: paramForm.customSubjectName,
            editActionMode: paramForm.editActionMode,
            visualStylePreset: paramForm.visualStylePreset,
            dimensionUnit: paramForm.dimensionUnit,
            targetScopeMode: paramForm.targetScopeMode,
          };
          window.localStorage.setItem(STORAGE_UNIVERSAL_PARAMS_KEY, JSON.stringify(map));
        } catch {
          // ignore storage write error
        }
      }

      const selectedProduct = productOptions.find((p) => p.id === paramForm.productId);
      const categoryLabelMap: Record<UniversalUseCaseCategory, string> = {
        general_photo: 'Chỉnh sửa ảnh & Thiết kế tự do',
        marketing_poster: 'Thiết kế Poster / Banner Marketing',
        space_architecture: 'Phối cảnh 3D Không gian / Kiến trúc',
        led_screen: selectedProduct
          ? `${selectedProduct.name} (${paramForm.pixelPitch})`
          : `Màn hình LED ${paramForm.pixelPitch}`,
        custom_other: 'Dự án Tùy chỉnh Đa năng',
      };
      const ledModuleSpec =
        paramForm.customSubjectName.trim() || categoryLabelMap[paramForm.useCaseCategory];

      await apiRequest(`/api/v1/design/${currentProject.id}`, {
        method: 'PATCH',
        csrfToken: user?.csrfToken,
        body: {
          action: 'update_project',
          projectName: paramForm.projectName.trim(),
          designType: paramForm.designType,
          leadId: paramForm.leadId ? Number(paramForm.leadId) : null,
          contactName: paramForm.contactName.trim() || null,
          installationInfo: paramForm.installationInfo.trim() || null,
          notes: paramForm.notes.trim() || null,
          productId: paramForm.productId,
          ledModuleSpec,
          pixelPitch: paramForm.pixelPitch,
          screenStyle: paramForm.screenStyle,
          screenWidthM: Number(paramForm.screenWidthM),
          screenHeightM: Number(paramForm.screenHeightM),
          bannerWidthPx: Math.round(Number(paramForm.bannerWidthPx)),
          bannerHeightPx: Math.round(Number(paramForm.bannerHeightPx)),
          aspectRatio: paramForm.aspectRatio,
          aspectLocked: paramForm.aspectLocked,
          placementQuad: quad,
        },
      });

      setSuccessToast(`Đã lưu thông số dự án "${paramForm.projectName.trim()}" (áp dụng cho mọi trường hợp).`);
      await loadData(currentProject.id, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu thông số dự án.');
    } finally {
      setSavingParams(false);
    }
  };

  // Helper: Render realistic Composite or Poster directly on the user real photo
  const renderRealPhotoAiCompositeBase64 = async (
    mode: '3d_led' | 'poster',
    promptText: string,
  ): Promise<string | null> =>
    renderRealPhotoAiCompositeCanvas({
      mode,
      promptText,
      paramForm,
      currentProject,
      activeProductPhotos,
      sitePhotoUrl,
      ambientLightingMode,
      ledScreenVisualTheme,
      ledBrightnessNits,
      touchPoints,
      quad,
      computedLiveSpecs,
    });

  // Export 2D CAD Cabinet Matrix & BOM Blueprint Sheet as an official AI Version
  const handleExportCadBlueprintVersion = async () => {
    if (!currentProject || exportingBlueprint) return;
    setExportingBlueprint(true);
    setError(null);
    try {
      const b64 = renderCadBlueprintCanvasBase64({
        currentProject,
        paramForm,
        computedLiveSpecs,
      });
      const saved = await apiRequest<{ versionId: number; versionNumber: number }>(
        `/api/v1/design/${currentProject.id}`,
        {
          method: 'POST',
          csrfToken: user?.csrfToken,
          body: {
            action: 'save_composited_version',
            fileName: `ban-ve-so-do-cabin-bom-req-${currentProject.id}.png`,
            mimeType: 'image/png',
            base64Data: b64,
            note: `@TaoAnh: Bản vẽ Sơ đồ ghép ${computedLiveSpecs.cabinetCols}×${computedLiveSpecs.cabinetRows} Cabinet (${computedLiveSpecs.cabinetCount} Cabin) & Bóc tách vật tư BOM LED ${paramForm.pixelPitch}`,
            placementQuad: quad,
          },
        },
      );
      setSuccessToast(
        `Đã xuất Bản vẽ Sơ đồ Cabin & BOM thành Phiên bản AI v${saved.versionNumber}! Bạn có thể tải về hoặc Phê duyệt bàn giao Sales.`,
      );
      await loadData(currentProject.id);
      if (saved.versionId) {
        setSelectedVersionId(saved.versionId);
        setViewMode('result');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi xuất bản vẽ kỹ thuật BOM.');
    } finally {
      setExportingBlueprint(false);
    }
  };

  // Auto-scroll Chat Thread whenever messages, prompt preview, or submitting state changes
  useEffect(() => {
    if (!chatThreadRef.current) return;
    const el = chatThreadRef.current;
    const timer = window.setTimeout(() => {
      el.scrollTop = el.scrollHeight;
    }, 40);
    return () => window.clearTimeout(timer);
  }, [
    currentProject?.id,
    currentProject?.chatMessages.length,
    pendingUserPrompt,
    pendingPromptPreview,
    preparingPreview,
    submitting,
  ]);

  // Chat Submit: Conversational AI — automatically understands whether the user is chatting/consulting OR requesting a perspective/product composite/banner!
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

  // Delete selected photos from Kho ảnh dự án (or currently active photo if no checkboxes ticked)
  const handleBulkDeleteSelectedPhotos = () => {
    if (!currentProject) return;
    const checkedIds = selectedAssetIds.filter((id) => !id.startsWith('ver-'));
    const photoIdsToDelete =
      checkedIds.length > 0
        ? checkedIds
        : selectedPhoto
          ? [selectedPhoto.id]
          : [];
    if (photoIdsToDelete.length === 0) {
      setError('Dự án hiện chưa có ảnh nào để xoá.');
      return;
    }
    const targetPid = currentProject.id;
    setConfirmModal({
      title: `Xoá ${photoIdsToDelete.length} ảnh khỏi dự án`,
      subtitle: `Dự án: ${currentProject.projectName}`,
      message: `Bạn có chắc chắn muốn xoá ${photoIdsToDelete.length} ảnh đã chọn khỏi Kho ảnh dự án?`,
      confirmLabel: `Xoá (${photoIdsToDelete.length}) ảnh`,
      onConfirm: async () => {
        for (const pid of photoIdsToDelete) {
          await apiRequest(`/api/v1/design/${targetPid}?photoId=${encodeURIComponent(pid)}`, {
            method: 'DELETE',
            csrfToken: user?.csrfToken,
          });
        }
        setSelectedAssetIds([]);
        setSuccessToast(`Đã xoá ${photoIdsToDelete.length} ảnh khỏi Kho ảnh dự án.`);
        await loadData(targetPid, true);
        setViewMode('original');
      },
    });
  };

  // Approve & Save Finished Version
  const handleSaveFinished = async () => {
    if (!currentProject || !currentVersion || savingFinal) return;
    setSavingFinal(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/design/${currentProject.id}`, {
        method: 'PATCH',
        csrfToken: user?.csrfToken,
        body: {
          action: 'save_finished',
          expectedVersion: currentProject.version,
          versionId: currentVersion.id,
          note: `Phê duyệt bản thiết kế v${currentVersion.versionNumber} bàn giao chính thức`,
        },
      });

      setSuccessToast(
        `Đã chốt duyệt phiên bản v${currentVersion.versionNumber} và đồng bộ sang hồ sơ Lead / NVKD.`
      );
      await loadData(currentProject.id, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi phê duyệt bản hoàn thiện.');
    } finally {
      setSavingFinal(false);
    }
  };

  // Client-side image downscaler (max edge 1024px Eco) to cut M05 vision input tokens ~55% on 4K photos
  const readImageFileOptimizedForAi = async (
    file: File,
    maxEdge = 1024
  ): Promise<{ base64: string; mimeType: string }> => {
    const rawDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve((reader.result as string) || '');
      reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh.'));
      reader.readAsDataURL(file);
    });
    const fallbackMime = file.type || 'image/jpeg';
    const rawBase64 = rawDataUrl.split(',')[1] || '';
    if (!rawBase64 || typeof window === 'undefined') {
      return { base64: rawBase64, mimeType: fallbackMime };
    }
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new window.Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('decode_failed'));
        el.src = rawDataUrl;
      });
      const longest = Math.max(img.naturalWidth || 0, img.naturalHeight || 0);
      if (longest <= maxEdge || longest === 0) {
        return { base64: rawBase64, mimeType: fallbackMime };
      }
      const scale = maxEdge / longest;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return { base64: rawBase64, mimeType: fallbackMime };
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const outMime = fallbackMime === 'image/png' ? 'image/png' : 'image/jpeg';
      const outDataUrl = canvas.toDataURL(outMime, outMime === 'image/jpeg' ? 0.82 : undefined);
      const outB64 = outDataUrl.split(',')[1] || rawBase64;
      return outB64.length < rawBase64.length
        ? { base64: outB64, mimeType: outMime }
        : { base64: rawBase64, mimeType: fallbackMime };
    } catch {
      return { base64: rawBase64, mimeType: fallbackMime };
    }
  };

  // Multi-file Upload for "Ảnh hiện trường / Khảo sát"
  const handleUploadTechnicalPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !currentProject) return;

    setUploadingPhoto(true);
    setError(null);
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const optimized = await readImageFileOptimizedForAi(file, 1024);
        await apiRequest(`/api/v1/design/${currentProject.id}`, {
          method: 'POST',
          csrfToken: user?.csrfToken,
          body: {
            action: 'add_photo',
            photoName: file.name,
            fileName: file.name,
            mimeType: optimized.mimeType,
            base64Data: optimized.base64,
            photoRole: 'site_photo',
          },
        });
      }
      setSuccessToast(`Đã tải ${files.length} ảnh hiện trường vào dự án và hiển thị lên màn hình.`);
      await loadData(currentProject.id, true);
      setViewMode('original');
      setShowHandles(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tải ảnh kỹ thuật.');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  // Multi-file Upload for "Ảnh Sản phẩm bên công ty" (to composite into site photo or banner)
  const handleUploadProductPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !currentProject) return;

    setUploadingProductPhoto(true);
    setError(null);
    try {
      const uploadedIds: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const optimized = await readImageFileOptimizedForAi(file, 1024);
        const res = await apiRequest<{ photoId?: string }>(`/api/v1/design/${currentProject.id}`, {
          method: 'POST',
          csrfToken: user?.csrfToken,
          body: {
            action: 'add_photo',
            photoName: `[Sản phẩm] ${file.name}`,
            fileName: file.name,
            mimeType: optimized.mimeType,
            base64Data: optimized.base64,
            photoRole: 'product_reference',
          },
        });
        if (res?.photoId) {
          uploadedIds.push(res.photoId);
        }
      }
      if (uploadedIds.length > 0) {
        setAttachedProductPhotoIds((prev) => Array.from(new Set([...prev, ...uploadedIds])));
      }
      setSuccessToast(
        `Đã thêm ${files.length} ảnh Sản phẩm công ty! Bạn có thể yêu cầu AI ghép sản phẩm này vào ảnh hiện trường hoặc tạo Banner ngay trong ô Chat.`
      );
      await loadData(currentProject.id, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tải ảnh sản phẩm.');
    } finally {
      setUploadingProductPhoto(false);
      e.target.value = '';
    }
  };

  // Toggle a photo in project gallery between 'site_photo' (Ảnh hiện trường) and 'product_reference' (Ảnh sản phẩm mẫu ghép vào)
  const handleToggleProductPhotoRole = async (photo: DesignRequestItemDto['photos'][number]) => {
    if (!currentProject) return;
    const targetPid = currentProject.id;
    const isCurrentlyProduct =
      photo.photoRole === 'product_reference' || attachedProductPhotoIds.includes(photo.id);
    const nextRole: 'site_photo' | 'product_reference' = isCurrentlyProduct
      ? 'site_photo'
      : 'product_reference';

    setAttachedProductPhotoIds((prev) =>
      nextRole === 'product_reference'
        ? Array.from(new Set([...prev, photo.id]))
        : prev.filter((id) => id !== photo.id)
    );
    setRequests((prev) =>
      prev.map((r) =>
        r.id === targetPid
          ? {
              ...r,
              photos: r.photos.map((p) =>
                p.id === photo.id ? { ...p, photoRole: nextRole } : p
              ),
            }
          : r
      )
    );

    try {
      await apiRequest(`/api/v1/design/${targetPid}`, {
        method: 'PATCH',
        csrfToken: user?.csrfToken,
        body: {
          action: 'update_project',
          toggleProductPhotoId: photo.id,
          productPhotoRole: nextRole,
        },
      });
      setSuccessToast(
        nextRole === 'product_reference'
          ? `Đã đánh dấu "${photo.name}" là Ảnh Sản phẩm công ty để ghép vào hiện trường / Banner.`
          : `Đã chuyển "${photo.name}" về làm Ảnh hiện trường.`
      );
    } catch {
      // Ignore non-blocking role toggle error
    }
  };

  // Upload Designer Final Output into "Bản thiết kế"
  const handleUploadDesignerFinal = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentProject) return;

    setUploadingFinalFile(true);
    setError(null);
    try {
      const b64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve((reader.result as string).split(',')[1] || '');
        reader.onerror = () => reject(new Error('Không thể đọc tệp thiết kế.'));
        reader.readAsDataURL(file);
      });
      await apiRequest(`/api/v1/design/${currentProject.id}`, {
        method: 'POST',
        csrfToken: user?.csrfToken,
        body: {
          action: 'upload_final',
          fileName: file.name,
          mimeType: file.type || 'image/png',
          base64Data: b64,
          note: `Bản thiết kế hoàn thiện tải lên: ${file.name}`,
        },
      });
      setSuccessToast(`Đã tải bản thiết kế hoàn thiện "${file.name}" vào thư mục Bản thiết kế.`);
      await loadData(currentProject.id);
      setViewMode('result');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tải bản thiết kế hoàn thiện.');
    } finally {
      setUploadingFinalFile(false);
      e.target.value = '';
    }
  };

  // Import attachments from linked Lead into "Ảnh kỹ thuật"
  const handleImportLeadPhotos = async () => {
    if (!currentProject) return;
    if (!currentProject.leadId) {
      openQuickEditProject(currentProject);
      setSuccessToast('Dự án chưa gắn Lead — hãy chọn Hồ sơ Lead liên kết trong cửa sổ này để đồng bộ ảnh!');
      return;
    }
    try {
      await apiRequest(`/api/v1/design/${currentProject.id}`, {
        method: 'PATCH',
        csrfToken: user?.csrfToken,
        body: {
          action: 'update_project',
          importLeadAttachments: true,
        },
      });
      setSuccessToast('Đã đồng bộ ảnh hiện trạng từ hồ sơ Lead vào dự án.');
      await loadData(currentProject.id);
      setViewMode('original');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể nhập ảnh từ Lead.');
    }
  };

  // Download ZIP of selected or all items in Kho ảnh dự án
  const handleDownloadProjectZip = (folderScope: 'all' | 'technical' | 'designs' = 'all') => {
    if (!currentProject) return;
    const params = new URLSearchParams();
    params.set('folder', folderScope);
    if (selectedAssetIds.length > 0) {
      params.set('ids', selectedAssetIds.join(','));
    }
    window.open(`/api/v1/design/${currentProject.id}/download-zip?${params.toString()}`, '_blank');
  };

  // Create New Project Submit (Clean project initialization without preloading fake BDU/Showroom photos)
  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) {
      setError('Vui lòng nhập Tên dự án thiết kế.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const initPrompt = `[INIT_PROJECT] ${newPrompt.trim() || 'Khởi tạo hồ sơ dự án mới'}`;
      const payload: CreateDesignRequestDto =
        newProjectType === 'perspective_3d'
          ? {
              designType: 'perspective_3d',
              projectName: newProjectName.trim(),
              contactName: newContactName.trim() || null,
              notes: newNotes.trim() || null,
              leadId: newLeadId ? Number(newLeadId) : null,
              productId: 1,
              ledModuleSpec: 'P2.5 Indoor',
              screenWidthM: 4.8,
              screenHeightM: 2.7,
              placementQuad: quad,
              aiPrompt: initPrompt,
              quality: 'draft',
              providerId: selectedProviderId,
              modelId: selectedModelId,
            }
          : {
              designType: 'banner',
              projectName: newProjectName.trim(),
              contactName: newContactName.trim() || null,
              notes: newNotes.trim() || null,
              leadId: newLeadId ? Number(newLeadId) : null,
              bannerWidthPx: 1920,
              bannerHeightPx: 1080,
              aspectRatio: '16:9',
              aiPrompt: initPrompt,
              quality: 'draft',
              providerId: selectedProviderId,
              modelId: selectedModelId,
            };

      const data = await apiRequest<{ id: number }>('/api/v1/design', {
        method: 'POST',
        csrfToken: user?.csrfToken,
        body: payload,
      });

      // If user attached survey photo files while creating the project, upload them immediately
      if (newProjectFiles.length > 0) {
        for (const file of newProjectFiles) {
          const b64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve((reader.result as string).split(',')[1] || '');
            reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh.'));
            reader.readAsDataURL(file);
          });
          await apiRequest(`/api/v1/design/${data.id}`, {
            method: 'POST',
            csrfToken: user?.csrfToken,
            body: {
              action: 'add_photo',
              photoName: file.name,
              fileName: file.name,
              mimeType: file.type || 'image/jpeg',
              base64Data: b64,
            },
          });
        }
      }

      setShowCreateModal(false);
      setNewProjectFiles([]);
      setCollapseProjectList(true);
      setSuccessToast(`Đã tạo dự án "${newProjectName.trim()}" (#${data.id}) thành công. Đã thu gọn mục 1 để mở rộng khung ảnh dự án.`);
      await loadData(data.id);
      setViewMode('original');
      setShowHandles(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tạo dự án mới.');
    } finally {
      setSubmitting(false);
    }
  };

  // Export & Print A4 Technical Proposal Dossier
  const handlePrintTechnicalDossier = () => {
    if (!currentProject) return;
    const win = window.open('', '_blank', 'width=1100,height=850');
    if (!win) {
      setError('Trình duyệt đang chặn cửa sổ bật lên (Pop-up). Vui lòng cho phép mở cửa sổ để in Hồ sơ PDF.');
      return;
    }
    const origin = window.location.origin;
    const beforeSrc = selectedPhoto
      ? sitePhotoUrl.startsWith('http')
        ? sitePhotoUrl
        : `${origin}${sitePhotoUrl}`
      : '';
    const afterSrc = currentVersion
      ? versionImageUrl.startsWith('http')
        ? versionImageUrl
        : `${origin}${versionImageUrl}`
      : beforeSrc;
    const html = buildTechnicalDossierHtml({
      currentProject,
      paramForm,
      computedLiveSpecs,
      ledBrightnessNits,
      beforeSrc,
      afterSrc,
      versionNumber: currentVersion?.versionNumber || 1,
    });
    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  // Render & Save Real-Photo 4-Corner Perspective Composite as a New Version vN
  const handleSaveLiveCompositeToVersion = async () => {
    if (!currentProject || savingComposite) return;
    setSavingComposite(true);
    setError(null);
    try {
      const b64 = await renderLiveCompositeCanvasBase64({
        sitePhotoUrl,
        versionImageUrl,
        quad,
        live3dTheme,
        paramForm,
        computedLiveSpecs,
      });
      const saved = await apiRequest<{ versionId: number; versionNumber: number }>(
        `/api/v1/design/${currentProject.id}`,
        {
          method: 'POST',
          csrfToken: user?.csrfToken,
          body: {
            action: 'save_composited_version',
            fileName: `phoi-canh-3d-thuc-te-req-${currentProject.id}.png`,
            mimeType: 'image/png',
            base64Data: b64,
            note: `Ghép phối cảnh 3D thực tế (${paramForm.pixelPitch} · ${paramForm.screenWidthM}×${paramForm.screenHeightM}m) trên ảnh hiện trạng`,
            placementQuad: quad,
          },
        },
      );
      setViewMode('result');
      setSuccessToast(
        `Đã lưu bản ghép phối cảnh 3D thực tế thành phiên bản v${saved.versionNumber} trong Bản thiết kế!`,
      );
      await loadData(currentProject.id);
      if (saved.versionId) {
        setSelectedVersionId(saved.versionId);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể xuất & lưu bản ghép phối cảnh 3D thực tế.',
      );
    } finally {
      setSavingComposite(false);
    }
  };

  // Open Quick Edit Modal for any project
  const openQuickEditProject = (proj: DesignRequestItemDto) => {
    setRenameTargetId(proj.id);
    setRenameValue(proj.projectName || 'Dự án thiết kế');
    setQuickEditDesignType(proj.designType || 'perspective_3d');
    setQuickEditLeadId(proj.leadId ? String(proj.leadId) : '');
    setQuickEditContactName(
      proj.contactName && proj.contactName !== 'Chưa cập nhật' ? proj.contactName : ''
    );
    setQuickEditInstallInfo(proj.installationInfo || '');
    setQuickEditWidthM(proj.screenWidthM || 4.8);
    setQuickEditHeightM(proj.screenHeightM || 2.7);
    setQuickEditPitch(proj.productSpec?.pixelPitch || 'P2.5');
    setOpenMenuProjectId(null);
    setEditingName(true);
  };

  // Quick Edit / Rename Project Submit
  const handleRenameProject = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const targetId = renameTargetId || currentProject?.id;
    if (!targetId || !renameValue.trim()) return;
    setSavingQuickEdit(true);
    try {
      await apiRequest(`/api/v1/design/${targetId}`, {
        method: 'PATCH',
        csrfToken: user?.csrfToken,
        body: {
          action: 'update_project',
          projectName: renameValue.trim(),
          designType: quickEditDesignType,
          leadId: quickEditLeadId ? Number(quickEditLeadId) : null,
          contactName: quickEditContactName.trim() || 'Chưa cập nhật',
          installationInfo: quickEditInstallInfo.trim() || 'Tường bên phải showroom',
          screenWidthM: Number(quickEditWidthM) || 4.8,
          screenHeightM: Number(quickEditHeightM) || 2.7,
          pixelPitch: quickEditPitch,
        },
      });
      setEditingName(false);
      setRenameTargetId(null);
      setSuccessToast(`Đã cập nhật thông tin dự án "${renameValue.trim()}".`);
      await loadData(targetId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi cập nhật dự án.');
    } finally {
      setSavingQuickEdit(false);
    }
  };

  // Request Single Project Delete with Sleek Custom Confirm Modal
  const requestDeleteProject = (proj: DesignRequestItemDto) => {
    setOpenMenuProjectId(null);
    setConfirmModal({
      title: 'Xác nhận xóa dự án thiết kế',
      subtitle: `Mã dự án: DA-${String(proj.id).padStart(4, '0')}${proj.leadCode ? ` · Lead: ${proj.leadCode}` : ''}`,
      message: `Bạn có chắc chắn muốn xóa dự án "${proj.projectName}"? Toàn bộ phiên bản hình ảnh AI và ảnh kỹ thuật thuộc dự án này sẽ được xóa khỏi danh sách.`,
      confirmLabel: 'Xóa dự án này',
      onConfirm: async () => {
        await apiRequest(`/api/v1/design/${proj.id}`, {
          method: 'DELETE',
          csrfToken: user?.csrfToken,
        });
        setSelectedProjectIds((prev) => prev.filter((id) => id !== proj.id));
        setSuccessToast(`Đã xóa dự án "${proj.projectName}".`);
        const remaining = requests.filter((r) => r.id !== proj.id);
        await loadData(remaining[0]?.id);
      },
    });
  };

  // Request Bulk Delete Selected Projects
  const requestBulkDeleteProjects = () => {
    if (selectedProjectIds.length === 0) return;
    const count = selectedProjectIds.length;
    setConfirmModal({
      title: `Xóa ${count} dự án đã chọn`,
      subtitle: 'Thao tác dọn dẹp nhanh danh sách dự án',
      message: `Bạn có chắc chắn muốn xóa ${count} dự án đang đánh dấu? Thao tác này giúp làm gọn danh sách dự án ngay lập tức.`,
      confirmLabel: `Xóa ${count} dự án`,
      onConfirm: async () => {
        const res = await apiRequest<{ ok: boolean; deletedCount: number }>('/api/v1/design', {
          method: 'POST',
          csrfToken: user?.csrfToken,
          body: {
            action: 'bulk_delete_projects',
            projectIds: selectedProjectIds,
          },
        });
        const deleted = res.deletedCount || count;
        const deletedSet = new Set(selectedProjectIds);
        setSelectedProjectIds([]);
        setBulkSelectMode(false);
        setSuccessToast(`Đã xóa thành công ${deleted} dự án thiết kế.`);
        const remaining = requests.filter((r) => !deletedSet.has(r.id));
        await loadData(remaining[0]?.id);
      },
    });
  };

  const toggleSelectProjectId = (id: number) => {
    setSelectedProjectIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  // Toggle Archive Project
  const handleToggleArchiveProject = async (proj: DesignRequestItemDto) => {
    try {
      const nextArchived = !proj.isArchived;
      await apiRequest(`/api/v1/design/${proj.id}`, {
        method: 'PATCH',
        csrfToken: user?.csrfToken,
        body: {
          action: 'update_project',
          isArchived: nextArchived,
        },
      });
      setOpenMenuProjectId(null);
      setSuccessToast(
        nextArchived
          ? `Đã lưu trữ dự án "${proj.projectName}".`
          : `Đã khôi phục dự án "${proj.projectName}".`
      );
      await loadData(proj.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu trữ dự án.');
    }
  };

  // Filter projects by search term & archive toggle
  const filteredProjects = useMemo(() => {
    return requests.filter((r) => {
      if (!showArchivedProjects && r.isArchived) return false;
      const q = searchProject.trim().toLowerCase();
      if (!q) return true;
      return (
        r.projectName.toLowerCase().includes(q) ||
        (r.leadCode && r.leadCode.toLowerCase().includes(q)) ||
        (r.leadProjectLabel && r.leadProjectLabel.toLowerCase().includes(q))
      );
    });
  }, [requests, searchProject, showArchivedProjects]);

  const isBannerProject = currentProject?.designType === 'banner';

  const toggleAssetSelection = (assetKey: string) => {
    setSelectedAssetIds((prev) =>
      prev.includes(assetKey) ? prev.filter((k) => k !== assetKey) : [...prev, assetKey]
    );
  };

  // Helper to update aspect ratio and auto-calculate dimensions when aspectLocked is true
  const handleAspectRatioChange = (nextRatio: string) => {
    const ratioNum = parseAspectRatioValue(nextRatio);
    setParamForm((prev) => {
      let nextW = prev.screenWidthM;
      let nextH = prev.screenHeightM;
      let nextPxW = prev.bannerWidthPx;
      let nextPxH = prev.bannerHeightPx;
      if (ratioNum && prev.aspectLocked) {
        nextH = Number((nextW / ratioNum).toFixed(2));
        nextPxH = Math.max(64, Math.round(nextPxW / ratioNum));
      }
      return {
        ...prev,
        aspectRatio: nextRatio,
        screenHeightM: nextH,
        bannerHeightPx: nextPxH,
      };
    });
  };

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

  const [naturalImageRatio, setNaturalImageRatio] = useState<number | null>(null);
  // Canvas ratio mode: default strictly to fit_image so generated banners/photos are NEVER cropped
  const [canvasRatioMode, setCanvasRatioMode] = useState<'16:9' | 'fit_image'>('fit_image');
  const projectAspectRatio = (() => {
    const [w, h] = String(currentProject?.aspectRatio || '16:9').split(':').map(Number);
    return w > 0 && h > 0 ? w / h : 16 / 9;
  })();
  const canvasRatio = canvasRatioMode === '16:9' ? 16 / 9 : (naturalImageRatio || projectAspectRatio);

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
      <div className="relative z-40 flex min-h-12 w-full shrink-0 flex-nowrap items-center justify-between gap-2 overflow-visible border-b border-slate-200/90 bg-white/95 backdrop-blur-md px-3.5 py-1.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        {/* Left Section: Dự án & Ảnh + Tên dự án đang mở + Thông số + Lead */}
        <div className="flex min-w-0 items-center gap-2">
          <div className="shrink-0">
            <button
              type="button"
              data-testid="toggle-projects-panel-btn"
              onClick={toggleProjectsPanel}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold transition shadow-2xs ${
                showProjectsPanel
                  ? 'bg-[#0B1D48] text-white shadow-xs'
                  : 'border border-blue-200 bg-blue-50/80 text-[#0B1D48] hover:bg-blue-100 hover:border-blue-300'
              }`}
              title={
                showProjectsPanel
                  ? 'Thu gọn cột Dự án & Hình công trình'
                  : 'Mở cột Dự án & Hình công trình'
              }
            >
              <FolderKanban className="h-3.5 w-3.5" />
              <span>Dự án &amp; Ảnh</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  showProjectsPanel ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>

          {currentProject && (
            <div className="hidden lg:flex items-center gap-1.5 min-w-0 max-w-[240px] rounded-xl bg-slate-100/90 border border-slate-200/80 px-2.5 py-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
              <span className="truncate text-xs font-bold text-slate-800" title={currentProject.projectName}>
                {currentProject.projectName}
              </span>
            </div>
          )}

          <div className="h-4 w-px bg-slate-200 shrink-0" />

          {/* Workflow Switcher Pills (Cài đặt thông số) */}
          <div
            role="tablist"
            aria-label="Khu vực làm việc Studio"
            className="flex shrink-0 items-center gap-1.5"
          >
            <button
              type="button"
              role="tab"
              data-testid="workspace-tab-specs"
              aria-selected={activeWorkspaceArea === 'specs'}
              onClick={() => {
                setActiveWorkspaceArea((prev) => (prev === 'specs' ? 'perspective' : 'specs'));
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
                activeWorkspaceArea === 'specs'
                  ? 'bg-[#1553A2] text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
              title="Mở bảng cài đặt thông tin dự án & chuẩn đầu ra"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>Thông số</span>
            </button>

            {currentProject?.leadId && (
              <a
                href={`/leads?leadId=${currentProject.leadId}`}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-blue-200 bg-blue-50/70 px-2.5 py-1.5 text-xs font-bold text-[#1553A2] hover:bg-blue-100 transition"
                title={`Mở nhanh hồ sơ Lead ${currentProject.leadCode || currentProject.leadId} tại Module 01`}
              >
                <span>Lead {currentProject.leadCode || `#${currentProject.leadId}`}</span>
              </a>
            )}
          </div>
        </div>

        {/* Right Section: AI Engine Pill, Grouped File Actions, Primary Handoff CTA */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTabletDrawerOpen((prev) => !prev)}
            className="xl:hidden hidden md:inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-[#1E3A8A] shadow-2xs transition hover:bg-indigo-100"
            title="Thu gọn / mở rộng bảng Trợ lý AI trên màn hình Tablet"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>{tabletDrawerOpen ? 'Ẩn Trợ lý AI' : 'Mở Trợ lý AI'}</span>
          </button>

          <button
            type="button"
            data-testid="open-m05-token-finops-btn"
            onClick={() => setShowTokenFinOpsModal(true)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 hover:border-slate-300"
            title="Xem thống kê tiêu thụ Token (Prompt / Output) và chi phí AI thực tế tại M05"
          >
            <Coins className="h-3.5 w-3.5 text-slate-500 shrink-0" />
            <span>
              {liveTokenSummary
                ? `Token AI: ${liveTokenSummary.monthTokens.toLocaleString('vi-VN')} tok (${liveTokenSummary.monthCostUsdFormatted})`
                : 'Token & Chi phí AI'}
            </span>
          </button>

          <button
            type="button"
            data-testid="open-model-registry-btn"
            onClick={() => setShowModelRegistryModal(true)}
            className="hidden 2xl:inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
            title="Xem danh mục Model & trạng thái kiểm chứng trên máy chủ"
          >
            <Sparkles className="h-3.5 w-3.5 text-slate-500" />
            <span>Registry</span>
          </button>

          <StudioApiStatusPill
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
              const cat = providerStatus?.availableProviders?.find(
                (p) => p.providerId === targetPid,
              );
              if (cat) {
                setConfigEndpointInput(cat.apiEndpoint || '');
                setConfigCustomModelInput(cat.activeModel || selectedModelId || '');
              }
              setTestAiResult(null);
              setAiModalTab(tab);
              setShowAiConfigModal(true);
            }}
          />

          {/* Grouped Secondary File Actions */}
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 gap-0.5">
            {canUseAiDesign && (
              <button
                type="button"
                onClick={() => uploadFinalInputRef.current?.click()}
                disabled={!currentProject || uploadingFinalFile}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-white hover:bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 transition disabled:opacity-45"
                title="Designer tải bản thiết kế hoàn thiện (Final Render) lên hệ thống"
              >
                <Upload className="h-3.5 w-3.5 text-slate-500" />
                <span>{uploadingFinalFile ? 'Đang tải...' : 'Tải Final'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleDownloadProjectZip('all')}
              disabled={
                !currentProject ||
                ((currentProject.photos || []).length === 0 &&
                  !(currentProject.assetVersions || []).some((v) => v.fileAvailable !== false))
              }
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-white transition disabled:opacity-45 disabled:cursor-not-allowed"
              title="Tải gói ZIP trọn bộ hồ sơ dự án"
            >
              <FileArchive className="h-3.5 w-3.5 text-slate-500" />
              <span>ZIP</span>
            </button>
          </div>

          {canUseAiDesign && (
            <button
              type="button"
              onClick={handleSaveFinished}
              disabled={!currentProject || !currentVersion || savingFinal}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm shadow-emerald-600/20 transition hover:from-emerald-700 hover:to-teal-700 disabled:opacity-45"
              title="Phê duyệt phiên bản đang chọn và tự động bàn giao sang hồ sơ Lead cho Sales"
            >
              <Check className="h-3.5 w-3.5 stroke-[2.5]" />
              <span>{savingFinal ? 'Đang duyệt...' : 'Duyệt & Bàn giao'}</span>
            </button>
          )}
        </div>
      </div>

      {/* SLEEK FLOATING WEB NOTIFICATION STACK (Success & Error Toasts) */}
      {(successToast || error) && (
        <div className="fixed right-5 top-16 z-50 flex flex-col gap-2 max-w-md w-full pointer-events-none px-4 sm:px-0">
          {successToast && (
            <div
              role="status"
              data-testid="studio-toast-notification"
              className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-emerald-200/90 bg-white/95 p-3.5 shadow-xl backdrop-blur-md ring-1 ring-emerald-500/10 transition-all"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200/70">
                <CheckCircle2 className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-slate-900">Đã cập nhật thành công</div>
                <div className="mt-0.5 text-xs text-slate-600 leading-relaxed">{successToast}</div>
              </div>
              <button
                type="button"
                onClick={() => setSuccessToast(null)}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                Đóng
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-red-200/90 bg-white/95 p-3.5 shadow-xl backdrop-blur-md ring-1 ring-red-500/10 transition-all"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 border border-red-200/70">
                <ShieldAlert className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-red-900">Thông báo hệ thống</div>
                <div className="mt-0.5 text-xs text-red-700 leading-relaxed">{error}</div>
              </div>
              <button
                type="button"
                onClick={() => setError(null)}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                Đóng
              </button>
            </div>
          )}
        </div>
      )}

      {/* Mobile Switcher (<768px) */}
      <div className="md:hidden grid grid-cols-3 gap-1 bg-white border-b border-slate-200 px-3 py-1.5 shrink-0 text-xs font-bold">
        {[
          { id: 'projects' as const, label: 'Dự án & Kho ảnh' },
          { id: 'canvas' as const, label: 'Phối cảnh' },
          { id: 'assistant' as const, label: 'Trợ lý & Thông số' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobilePane(tab.id)}
            className={`py-1.5 rounded-lg text-center transition ${
              mobilePane === tab.id ? 'bg-[#1E3A8A] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 2. MAIN 3-COLUMN STUDIO BODY (MATCHING REFERENCE SCREENSHOT) */}
      <div ref={workspaceBodyRef} className="relative flex flex-1 min-h-0 overflow-hidden gap-2 p-2.5">
        {/* ================= LEFT COLUMN: DỰ ÁN HOẶC HÌNH ẢNH (2 NÚT CHUYỂN ĐỔI GIAO DIỆN) ================= */}
        {(showProjectsPanel || mobilePane === 'projects') && (
          <aside
            className={`${
              mobilePane === 'projects' ? 'flex w-full' : 'hidden'
            } md:flex md:w-[320px] xl:w-[345px] shrink-0 flex-col h-full min-h-0 gap-2 animate-in fade-in slide-in-from-left-2 duration-150`}
          >
            {/* Header: 2 Nút bấm chuyển đổi: Bấm nút nào giao diện phần đó hiện ra */}
            <div className="flex items-center justify-between gap-1 p-1 bg-slate-100 rounded-xl shrink-0 border border-slate-200/80">
              <div className="grid grid-cols-2 gap-1 flex-1">
                <button
                  type="button"
                  data-testid="sidebar-tab-projects-btn"
                  onClick={() => changeSidebarTab('projects')}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-bold transition ${
                    sidebarActiveTab === 'projects'
                      ? 'bg-white text-[#1553A2] shadow-xs font-extrabold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                  title="Xem danh sách Dự án & Lead"
                >
                  <FolderKanban className="h-3.5 w-3.5" />
                  <span>Dự án</span>
                </button>
                <button
                  type="button"
                  data-testid="sidebar-tab-photos-btn"
                  onClick={() => changeSidebarTab('photos')}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-bold transition ${
                    sidebarActiveTab === 'photos'
                      ? 'bg-white text-[#1553A2] shadow-xs font-extrabold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                  title="Xem và tải ảnh công trình / kho sản phẩm"
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Hình ảnh</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowProjectsPanel(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white transition cursor-pointer"
                title="Thu gọn cột này để mở rộng tối đa màn hình"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Nội dung giao diện tương ứng */}
            {renderProjectsAndPhotosCards()}
          </aside>
        )}

        {/* ================= MAIN WORKSPACE AREA ================= */}
        {activeWorkspaceArea === 'specs' ? (
          /* FULL-WIDTH "THÔNG SỐ" WORKSPACE AREA — ĐƠN GIẢN HÓA 2 CỘT */
          <div className="flex-1 overflow-y-auto p-5 bg-slate-100">
            <div className="mx-auto max-w-5xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-2xs">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold text-slate-900">
                      Cài đặt Thông tin Dự án &amp; Chuẩn Đầu ra
                    </h2>
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-extrabold text-[#1E3A8A] border border-indigo-200">
                      Tối giản &amp; Linh hoạt
                    </span>
                  </div>
                  <p className="text-sm text-slate-500">
                    Chỉ cần lưu tên dự án và chuẩn kích thước ảnh xuất — mọi yêu cầu phối cảnh, ghép sản phẩm hay tạo Banner hãy trò chuyện trực tiếp với AI.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveWorkspaceArea('perspective')}
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Quay lại màn hình ảnh
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveParameters()}
                    disabled={savingParams || !canUseAiDesign}
                    className="rounded-xl bg-[#1E3A8A] px-4 py-2 text-sm font-bold text-white shadow-xs hover:bg-[#2563EB] disabled:opacity-50"
                  >
                    {savingParams ? 'Đang lưu...' : 'Lưu thông số dự án'}
                  </button>
                </div>
              </div>

              {renderParametersFormContent(false)}
            </div>
          </div>
        ) : (
          /* "MÀN HÌNH AI STUDIO" (CENTER) + "Ô CHAT TRỰC TIẾP VỚI AI" (RIGHT) */
          <>
            <div
              className={`${
                mobilePane === 'canvas' ? 'flex' : 'hidden md:flex'
              } flex-1 min-w-0 flex-col overflow-hidden bg-[#F5F7FC] p-1.5 pl-0 transition-all`}
            >
              <div className="flex flex-1 min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-2.5 shadow-2xs">
                <StudioCanvasStage
                  user={user}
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
                  setSuccessToast={setSuccessToast}
                  setError={setError}
                  showVersionDetails={showVersionDetails}
                  setShowVersionDetails={setShowVersionDetails}
                />

                {/* BOTTOM STRIP: R1 → R2 → R3 VISUAL BRANCHING TIMELINE */}
                <StudioVersionBranchStrip
                  versions={currentProject?.assetVersions || []}
                  selectedVersionId={selectedVersionId}
                  currentVersionId={currentVersion?.id ?? null}
                  viewMode={viewMode}
                  showHandles={showHandles}
                  sitePhotoUrl={sitePhotoUrl || null}
                  sitePhotoName={selectedPhoto?.name ?? null}
                  projectDesignType={currentProject?.designType ?? null}
                  pixelPitch={paramForm.pixelPitch}
                  collapsed={collapseVersionHistory}
                  onToggleCollapse={() => setCollapseVersionHistory((c) => !c)}
                  onSelectOriginalPhoto={() => {
                    setSelectedVersionId(null);
                    setShowHandles(false);
                    setViewMode('original');
                  }}
                  onSelectVersion={(ver) => {
                    setSelectedVersionId(ver.id);
                    setShowHandles(false);
                    setViewMode('result');
                  }}
                  onRenameVersion={(ver, customTitle) => {
                    if (!currentProject) return;
                    const targetPid = currentProject.id;
                    setPromptModal({
                      title: `Đổi tên Phiên bản AI R${ver.versionNumber}`,
                      label: 'Nhập tên gợi nhớ cho phương án thiết kế này:',
                      value: customTitle || `Phương án R${ver.versionNumber} (${paramForm.pixelPitch})`,
                      placeholder: 'VD: Phương án P2.5 Kèm đường gióng CAD',
                      onConfirm: async (newLabel) => {
                        if (!newLabel.trim()) return;
                        await apiRequest(`/api/v1/design/${targetPid}`, {
                          method: 'PATCH',
                          csrfToken: user?.csrfToken,
                          body: {
                            action: 'update_project',
                            renameVersionId: ver.id,
                            renameVersionLabel: newLabel.trim(),
                          },
                        });
                        setSuccessToast(
                          `Đã đổi tên Phiên bản R${ver.versionNumber} thành "${newLabel.trim()}".`
                        );
                        await loadData(targetPid);
                      },
                    });
                  }}
                  onDeleteVersion={(ver) => {
                    if (!currentProject) return;
                    const targetPid = currentProject.id;
                    setConfirmModal({
                      title: `Xoá Phiên bản AI R${ver.versionNumber}`,
                      subtitle: `Dự án: ${currentProject.projectName}`,
                      message: `Bạn có chắc chắn muốn xoá Phiên bản AI R${ver.versionNumber} khỏi dự án này?`,
                      confirmLabel: 'Xoá phiên bản',
                      onConfirm: async () => {
                        await apiRequest(`/api/v1/design/${targetPid}?versionId=${ver.id}`, {
                          method: 'DELETE',
                          csrfToken: user?.csrfToken,
                        });
                        setSuccessToast(`Đã xoá Phiên bản AI R${ver.versionNumber}.`);
                        await loadData(targetPid);
                      },
                    });
                  }}
                />
              </div>
            </div>

            {/* Draggable Resizer between Design Canvas and AI Chat Panel (Claude-style) */}
            <div
              role="separator"
              aria-orientation="vertical"
              title="Kéo sang trái / phải để điều chỉnh kích thước Ô chat AI và Khung thiết kế"
              onMouseDown={handleStartChatResize}
              className={`relative hidden xl:flex w-2.5 shrink-0 cursor-col-resize select-none items-center justify-center group my-2 transition-colors ${
                isResizingChat ? 'bg-blue-100/50' : 'hover:bg-blue-50/50'
              }`}
            >
              {/* Highlightable vertical bar */}
              <div
                className={`h-[94%] w-1 rounded-full transition-all duration-150 ${
                  isResizingChat
                    ? 'bg-[#1553A2] w-1.5 shadow-sm'
                    : 'bg-slate-200 group-hover:bg-[#1553A2] group-hover:w-1.5'
                }`}
              />
            </div>

            {/* ================= RIGHT COLUMN: RESIZABLE "Ô CHAT TRỰC TIẾP VỚI AI" ================= */}
            <aside
              style={
                mobilePane === 'assistant'
                  ? { width: '100%' }
                  : { width: `${chatPanelWidth}px` }
              }
              className={`${
                mobilePane === 'assistant' || tabletDrawerOpen
                  ? 'flex w-full md:w-[390px]'
                  : 'hidden xl:flex'
              } my-2 mr-1 shrink-0 flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs transition-[width] ${
                isResizingChat ? 'transition-none select-none' : 'duration-75'
              }`}
            >
              {/* Spacious Studio Right-Panel Header */}
              <div className="shrink-0 border-b border-slate-100 bg-white px-4 py-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B1D48] to-[#7846FF] text-white shadow-2xs">
                      <Sparkles className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-[13px] font-extrabold text-slate-900 truncate">
                        Trợ lý Thiết kế AI
                      </h2>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 min-w-0">
                    <select
                      data-testid="chat-header-model-select"
                      value={consultantModelId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setConsultantModelId(nextId);
                        const found = autoDiscoveredModels.find((m) => m.id === nextId);
                        if (found) {
                          setConsultantModelName(found.name);
                          setConsultantProviderId(found.providerId);
                        } else {
                          setConsultantModelName(nextId);
                        }
                      }}
                      className="max-w-[165px] truncate rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11.5px] font-bold text-[#0B1D48] focus:outline-none cursor-pointer"
                      title="Danh sách các Model đọc trực tiếp từ API Key đã gắn"
                    >
                      {autoDiscoveredModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} · [{m.providerLabel} · {m.badge}]
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        setAiModalTab('select_ai');
                        setShowAiConfigModal(true);
                      }}
                      className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-bold text-slate-700 hover:bg-slate-50 transition"
                      title="Chọn Model hoặc đổi API Key (chính hãng / bên thứ 3)"
                    >
                      <Settings2 className="h-3.5 w-3.5 text-slate-500" />
                      <span>Key</span>
                    </button>
                    <button
                      type="button"
                      onClick={toggleWideChatPanel}
                      className="hidden xl:inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-[#0B1D48] transition"
                      title={chatPanelWidth >= 540 ? 'Thu về khung chat Vừa (460px)' : 'Mở rộng khung chat Rộng (580px)'}
                    >
                      {chatPanelWidth >= 540 ? (
                        <Minimize2 className="h-3.5 w-3.5" />
                      ) : (
                        <Maximize2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  {/* Hidden test-compatible selects */}
                  <div className="sr-only">
                    <select
                      data-testid="ai-provider-select"
                      value={selectedProviderId}
                      onChange={(e) => setSelectedProviderId(e.target.value as AiProviderId)}
                    >
                      {(providerStatus?.availableProviders || []).map((prov) => (
                        <option key={prov.providerId} value={prov.providerId}>
                          {prov.shortName}
                        </option>
                      ))}
                    </select>
                    <select
                      data-testid="ai-model-select"
                      value={selectedModelId}
                      onChange={(e) => setSelectedModelId(e.target.value)}
                    >
                      {(
                        providerStatus?.availableProviders?.find(
                          (p) => p.providerId === selectedProviderId
                        )?.models || [
                          { id: 'imagen-3.0-generate-002', name: 'Google Imagen 3 Pro' },
                        ]
                      ).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Slim 2-Step Workflow Indicator */}
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1 rounded-lg bg-slate-50 px-2 py-1 text-[10.5px] border border-slate-200/70">
                  <div
                    className={`flex items-center justify-center rounded-md py-0.5 font-bold transition ${
                      !pendingPromptPreview && !submitting
                        ? 'bg-white text-indigo-700 border-b-2 border-indigo-600 shadow-2xs'
                        : 'text-slate-500'
                    }`}
                  >
                    1. Chốt Prompt ($0)
                  </div>
                  <span className="text-slate-400 font-bold">→</span>
                  <div
                    className={`flex items-center justify-center rounded-md py-0.5 font-bold transition ${
                      Boolean(pendingPromptPreview) || submitting
                        ? 'bg-white text-emerald-700 border-b-2 border-emerald-600 shadow-2xs'
                        : 'text-slate-500'
                    }`}
                  >
                    2. Duyệt &amp; Tạo ảnh
                  </div>
                </div>
              </div>

              {/* Interactive Branch-Filtered Chat Thread + In-Thread Prompt Card (Phương án C) */}
              <StudioChatThread
                chatThreadRef={chatThreadRef}
                chatMessages={currentProject?.chatMessages || []}
                versions={currentProject?.assetVersions || []}
                currentVersion={currentVersion}
                versionImageUrl={versionImageUrl || null}
                sitePhotoUrl={sitePhotoUrl || null}
                selectedPhotoName={selectedPhoto?.name ?? null}
                viewMode={viewMode}
                statelessBranchingEnabled={statelessBranchingEnabled}
                skippedVersionNumbers={
                  currentVersion && currentProject
                    ? currentProject.assetVersions
                        .filter((v) => v.versionNumber > currentVersion.versionNumber)
                        .map((v) => v.versionNumber)
                    : []
                }
                aspectRatio={paramForm.aspectRatio}
                bannerWidthPx={paramForm.bannerWidthPx}
                bannerHeightPx={paramForm.bannerHeightPx}
                consultantModelName={consultantModelName}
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
                onOpenApiKeyConfig={() => {
                  setAiModalTab('select_ai');
                  setShowAiConfigModal(true);
                }}
              />

              {/* PII Security Alert */}
              {piiAlert && (
                <div className="mx-3.5 mb-2 flex items-start gap-2 rounded-xl bg-red-50 p-2 text-xs text-red-700 border border-red-200">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                  <span>{piiAlert}</span>
                </div>
              )}

              {/* Ultra-Clean Single-Box Bottom Composer */}
              <StudioPromptComposer
                selectedPhoto={selectedPhoto}
                sitePhotoUrl={sitePhotoUrl || null}
                activeProductPhotos={activeProductPhotos}
                onToggleProductPhotoRole={(prod) => void handleToggleProductPhotoRole(prod)}
                onClickAddProductPhoto={() => uploadProductPhotoInputRef.current?.click()}
                touchPoints={touchPoints}
                bannerWidthPx={paramForm.bannerWidthPx}
                bannerHeightPx={paramForm.bannerHeightPx}
                aspectRatio={paramForm.aspectRatio}
                chatPrompt={chatPrompt}
                onPromptChange={handlePromptChange}
                onExecuteChatSubmit={(txt, force) => void executeChatSubmit(txt, force)}
                onSendFormSubmit={handleSendChatEdit}
                submitting={submitting}
                preparingPreview={preparingPreview}
                piiAlert={piiAlert}
                promptLibraryCount={promptLibrary.length}
                onOpenPromptLibrary={() => {
                  setEditingPromptId(null);
                  setNewSavedPromptTitle('');
                  setNewSavedPromptText(chatPrompt.trim());
                  setShowPromptLibraryModal(true);
                }}
                promptApprovalEnabled={promptApprovalEnabled}
                onTogglePromptApprovalMode={togglePromptApprovalMode}
                viewMode={viewMode}
                currentVersionId={currentVersion?.id ?? null}
                currentVersionNumber={currentVersion?.versionNumber ?? null}
                statelessBranchingEnabled={statelessBranchingEnabled}
                onToggleStatelessBranching={() => setStatelessBranchingEnabled((v) => !v)}
                hasPendingPreview={Boolean(pendingPromptPreview)}
              />
            </aside>
          </>
        )}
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

      {showTokenFinOpsModal && (
        <div
          data-testid="m05-token-finops-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-3 sm:p-6"
          onClick={() => setShowTokenFinOpsModal(false)}
        >
          <div
            className="w-full max-w-5xl max-h-[90vh] overflow-y-auto rounded-2xl bg-slate-50 border border-slate-200 shadow-2xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Coins className="w-4 h-4 text-purple-700" />
                <span className="font-bold text-sm text-slate-900">
                  Bảng Theo Dõi Tiêu Thụ Token &amp; Chi Phí AI — Studio Thiết Kế M05
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowTokenFinOpsModal(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                <X className="w-3.5 h-3.5" />
                <span>Đóng</span>
              </button>
            </div>
            <AiFinOpsControlPanel
              user={user}
              defaultModule="05-ai-design"
              showRecentLogs
              onSummaryLoaded={(res) => setLiveTokenSummary(res.myStats)}
            />
          </div>
        </div>
      )}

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
