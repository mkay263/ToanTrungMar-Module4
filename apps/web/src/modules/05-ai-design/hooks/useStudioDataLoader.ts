'use client';

import { useCallback, useEffect, useRef } from 'react';
import type {
  DesignBriefDto,
  DesignRequestItemDto,
  DesignTaskCode,
  QuadCoordinatesDto,
} from '@toantrung/contracts';
import { apiRequest, peekApiCache } from '@/core/http/client';
import { subscribeDataSync } from '@/core/http/data-sync-bus';
import {
  STORAGE_SELECTED_PROJECT_KEY,
  STORAGE_UNIVERSAL_PARAMS_KEY,
  type LeadOpt,
  type ProductOpt,
  type ProjectParameterFormState,
  type ProviderStatusInfo,
  type UniversalUseCaseCategory,
} from '../ai-workspace-helpers';

export interface UseStudioDataLoaderParams {
  user: { csrfToken?: string; roleCode?: string } | null;
  requests: DesignRequestItemDto[];
  setRequests: React.Dispatch<React.SetStateAction<DesignRequestItemDto[]>>;
  leadOptions: LeadOpt[];
  setLeadOptions: React.Dispatch<React.SetStateAction<LeadOpt[]>>;
  setProductOptions: React.Dispatch<React.SetStateAction<ProductOpt[]>>;
  selectedId: number | null;
  setSelectedId: React.Dispatch<React.SetStateAction<number | null>>;
  setSelectedVersionId: React.Dispatch<React.SetStateAction<number | null>>;
  loading: boolean;
  setLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  setSuccessToast: React.Dispatch<React.SetStateAction<string | null>>;
  setActiveTaskCode: React.Dispatch<React.SetStateAction<DesignTaskCode>>;
  setActiveBrief: React.Dispatch<React.SetStateAction<DesignBriefDto>>;
  setQuad: React.Dispatch<React.SetStateAction<QuadCoordinatesDto>>;
  setViewMode: React.Dispatch<React.SetStateAction<'original' | 'result' | 'live_3d' | 'compare' | 'bom'>>;
  setSelectedAssetIds: React.Dispatch<React.SetStateAction<string[]>>;
  setAttachedProductPhotoIds: React.Dispatch<React.SetStateAction<string[]>>;
  setShowHandles: React.Dispatch<React.SetStateAction<boolean>>;
  setTouchPoints: React.Dispatch<
    React.SetStateAction<Array<{ id: string; label: string; x: number; y: number; edgeLengthM?: number }>>
  >;
  setParamValidationError: React.Dispatch<React.SetStateAction<string | null>>;
  setParamForm: React.Dispatch<React.SetStateAction<ProjectParameterFormState>>;
  setNewLeadId: React.Dispatch<React.SetStateAction<string>>;
  setNewProjectName: React.Dispatch<React.SetStateAction<string>>;
  setShowCreateModal: React.Dispatch<React.SetStateAction<boolean>>;
  setLiveTokenSummary: React.Dispatch<
    React.SetStateAction<{ monthTokens: number; monthCalls: number; monthCostUsdFormatted: string } | null>
  >;
  hydrateFromProviderStatus: (status: ProviderStatusInfo | undefined, silent?: boolean) => void;
  currentProject: DesignRequestItemDto | null;
}

export function useStudioDataLoader(params: UseStudioDataLoaderParams) {
  const {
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
  } = params;

  const loadAbortRef = useRef<AbortController | null>(null);
  const reqSeqRef = useRef<number>(0);
  const loadDataRef = useRef<((preferredProjectId?: number, silent?: boolean) => Promise<void>) | null>(null);
  const prevActiveJobRef = useRef<{ jobId: string; status: string } | null>(null);

  const syncProjectSelection = useCallback(
    (project: DesignRequestItemDto) => {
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
      setActiveBrief(
        project.designBrief || {
          websiteId: project.websiteId ?? null,
          websiteDomain: project.websiteDomain ?? null,
          campaignId: project.campaignId ?? null,
          campaignName: project.campaignName ?? null,
          contentId: project.contentId ?? null,
          outputWidthPx: project.bannerWidthPx ?? 1536,
          outputHeightPx: project.bannerHeightPx ?? 1024,
        }
      );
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
        (project.photos || []).filter((p) => p.photoRole === 'product_reference').map((p) => p.id)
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
    },
    [
      setSelectedId,
      setActiveTaskCode,
      setActiveBrief,
      setQuad,
      setSelectedVersionId,
      setViewMode,
      setSelectedAssetIds,
      setAttachedProductPhotoIds,
      setShowHandles,
      setTouchPoints,
      setParamValidationError,
      setParamForm,
    ]
  );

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
            if (Number.isInteger(fromUrl) && fromUrl > 0) targetId = fromUrl;
            else if (Number.isInteger(fromStorage) && fromStorage > 0) targetId = fromStorage;
          }
          const currentReq = (targetId ? cachedList.find((r) => r.id === targetId) : null) || cachedList[0];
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
            if (Number.isInteger(fromUrl) && fromUrl > 0) targetId = fromUrl;
            else if (Number.isInteger(fromStorage) && fromStorage > 0) targetId = fromStorage;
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
    [
      selectedId,
      syncProjectSelection,
      hydrateFromProviderStatus,
      setRequests,
      setLeadOptions,
      setProductOptions,
      setLoading,
      setError,
    ]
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

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const fetchTokenBadge = async (skipCache = false) => {
      try {
        const res = await apiRequest<{
          myStats: { monthTokens: number; monthCalls: number; monthCostUsdFormatted: string };
        }>('/api/v1/ai/copilot?mode=finops&module=05-ai-design', { skipCache });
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
  }, [user, setLiveTokenSummary]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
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
        const srcMod =
          (urlParams.get('sourceModule') as 'reports' | 'tracking' | 'seo_ai' | 'leads' | 'design' | null) ||
          'reports';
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
  }, [setActiveTaskCode, setActiveBrief, setSuccessToast]);

  useEffect(() => {
    if (typeof window === 'undefined' || loading) return;
    const paramsUrl = new URLSearchParams(window.location.search);
    const leadIdParam = Number(paramsUrl.get('leadId'));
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
  }, [loading, requests, leadOptions, syncProjectSelection, setNewLeadId, setNewProjectName, setShowCreateModal]);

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
  }, [currentProject, setSelectedVersionId, setShowHandles, setViewMode, setSuccessToast]);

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

  return {
    syncProjectSelection,
    loadData,
  };
}
