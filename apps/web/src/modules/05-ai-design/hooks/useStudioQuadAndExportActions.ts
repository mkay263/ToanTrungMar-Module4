'use client';

import type React from 'react';
import { useCallback, useEffect } from 'react';
import type {
  DesignPromptPreviewDto,
  DesignRequestItemDto,
  QuadCoordinatesDto,
  SessionUserDto,
} from '@toantrung/contracts';
import { apiRequest } from '@/core/http/client';
import { renderRealPhotoAiCompositeCanvas } from '../studio-composite-renderer';
import { renderCadBlueprintCanvasBase64 } from '../studio-export-renderers';
import {
  STORAGE_UNIVERSAL_PARAMS_KEY,
  type ProductOpt,
  type ProjectParameterFormState,
  type UniversalUseCaseCategory,
} from '../ai-workspace-helpers';

export interface UseStudioQuadAndExportParams {
  user: SessionUserDto | null;
  currentProject: DesignRequestItemDto | null;
  selectedPhoto: DesignRequestItemDto['photos'][number] | null;
  activeProductPhotos: DesignRequestItemDto['photos'];
  productOptions: ProductOpt[];
  sitePhotoUrl: string;
  canvasContainerRef: React.RefObject<HTMLDivElement | null>;
  chatThreadRef: React.RefObject<HTMLDivElement | null>;
  viewMode: 'original' | 'result' | 'live_3d' | 'compare' | 'bom';
  setViewMode: (m: 'original' | 'result' | 'live_3d' | 'compare' | 'bom') => void;
  draggingHandle: keyof QuadCoordinatesDto | null;
  setDraggingHandle: (c: keyof QuadCoordinatesDto | null) => void;
  draggingPointIdx: number | null;
  setDraggingPointIdx: (i: number | null) => void;
  draggingCompare: boolean;
  setDraggingCompare: (b: boolean) => void;
  setCompareSplit: (v: number) => void;
  unmeasuredMode: boolean;
  quad: QuadCoordinatesDto;
  setQuad: React.Dispatch<React.SetStateAction<QuadCoordinatesDto>>;
  touchPoints: Array<{ id: string; x: number; y: number; label: string; edgeLengthM?: number }>;
  setTouchPoints: React.Dispatch<
    React.SetStateAction<Array<{ id: string; x: number; y: number; label: string; edgeLengthM?: number }>>
  >;
  syncQuadFromTouchPoints: (
    pts: Array<{ id: string; label: string; x: number; y: number; edgeLengthM?: number }>
  ) => void;
  paramForm: ProjectParameterFormState;
  setParamForm: React.Dispatch<React.SetStateAction<ProjectParameterFormState>>;
  setParamValidationError: (v: string | null) => void;
  savingParams: boolean;
  setSavingParams: (b: boolean) => void;
  exportingBlueprint: boolean;
  setExportingBlueprint: (b: boolean) => void;
  ambientLightingMode: 'daylight' | 'night_glow' | 'stage_concert';
  ledScreenVisualTheme: 'gala_red' | 'corp_navy' | 'vivid_commercial' | 'factory_andon' | 'mapped_poster';
  ledBrightnessNits: number;
  computedLiveSpecs: {
    w: number;
    h: number;
    areaM2: number;
    pitchMm: number;
    resW: number;
    resH: number;
    cabinetCols: number;
    cabinetRows: number;
    cabinetCount: number;
    moduleCount: number;
    avgKw: number;
    maxKw: number;
  };
  pendingUserPrompt: string | null;
  pendingPromptPreview: DesignPromptPreviewDto | null;
  preparingPreview: boolean;
  submitting: boolean;
  setChatPrompt: (v: string) => void;
  setPiiAlert: (v: string | null) => void;
  setError: (v: string | null) => void;
  setSuccessToast: (v: string | null) => void;
  setShowHandles: (b: boolean) => void;
  setSelectedVersionId: (id: number | null) => void;
  loadData: (preferredProjectId?: number, silent?: boolean) => Promise<void>;
}

export function useStudioQuadAndExportActions(params: UseStudioQuadAndExportParams) {
  const {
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
    ledScreenVisualTheme,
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
  } = params;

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

  return {
    handleMouseDownTouchPoint,
    handleMouseDownHandle,
    handleMouseMoveCanvas,
    handleMouseUpCanvas,
    handlePromptChange,
    handleSaveParameters,
    renderRealPhotoAiCompositeBase64,
    handleExportCadBlueprintVersion,
  };
}
