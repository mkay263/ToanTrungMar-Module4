'use client';

import React from 'react';
import type { DesignRequestItemDto, QuadCoordinatesDto, SessionUserDto } from '@toantrung/contracts';
import { FolderKanban, Image as ImageIcon, X } from 'lucide-react';
import { apiRequest } from '@/core/http/client';
import type { ProjectParameterFormState } from './ai-workspace-helpers';
import { StudioCanvasStage } from './StudioCanvasStage';
import { StudioVersionBranchStrip } from './StudioVersionBranchStrip';

export interface StudioLeftAndCanvasColumnsProps {
  user: SessionUserDto | null;
  showProjectsPanel: boolean;
  setShowProjectsPanel: React.Dispatch<React.SetStateAction<boolean>>;
  mobilePane: 'projects' | 'canvas' | 'assistant';
  sidebarActiveTab: 'projects' | 'photos';
  changeSidebarTab: (tab: 'projects' | 'photos') => void;
  renderProjectsAndPhotosCards: () => React.ReactNode;
  activeWorkspaceArea: 'perspective' | 'assistant' | 'specs';
  setActiveWorkspaceArea: React.Dispatch<React.SetStateAction<'perspective' | 'assistant' | 'specs'>>;
  handleSaveParameters: () => Promise<void>;
  savingParams: boolean;
  canUseAiDesign: boolean;
  renderParametersFormContent: (compact?: boolean) => React.ReactNode;
  currentProject: DesignRequestItemDto | null;
  selectedPhoto: DesignRequestItemDto['photos'][number] | null;
  currentVersion: DesignRequestItemDto['assetVersions'][number] | null;
  sitePhotoUrl: string;
  versionImageUrl: string;
  viewMode: 'original' | 'result' | 'live_3d' | 'compare' | 'bom';
  setViewMode: React.Dispatch<React.SetStateAction<'original' | 'result' | 'live_3d' | 'compare' | 'bom'>>;
  showHandles: boolean;
  setShowHandles: React.Dispatch<React.SetStateAction<boolean>>;
  pinModeActive: boolean;
  setPinModeActive: React.Dispatch<React.SetStateAction<boolean>>;
  zoomLevel: number;
  setZoomLevel: React.Dispatch<React.SetStateAction<number>>;
  touchPoints: Array<{ id: string; label: string; x: number; y: number; edgeLengthM?: number }>;
  setTouchPoints: React.Dispatch<
    React.SetStateAction<Array<{ id: string; label: string; x: number; y: number; edgeLengthM?: number }>>
  >;
  applyPresetTouchPoints: (preset: '4_rect' | '6_lshape' | '8_polygon') => void;
  paramForm: ProjectParameterFormState;
  setParamForm: React.Dispatch<React.SetStateAction<ProjectParameterFormState>>;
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
  exportingBlueprint: boolean;
  onExportCadBlueprintVersion: () => Promise<void>;
  uploadPhotoInputRef: React.RefObject<HTMLInputElement | null>;
  canvasContainerRef: React.RefObject<HTMLDivElement | null>;
  canvasRatioMode: '16:9' | 'fit_image';
  setCanvasRatioMode: React.Dispatch<React.SetStateAction<'16:9' | 'fit_image'>>;
  canvasRatio: number;
  imageFitMode: 'contain' | 'cover';
  setImageFitMode: React.Dispatch<React.SetStateAction<'contain' | 'cover'>>;
  ambientLightingMode: 'daylight' | 'night_glow' | 'stage_concert';
  ledBrightnessNits: number;
  draggingPointIdx: number | null;
  draggingHandle: keyof QuadCoordinatesDto | null;
  draggingCompare: boolean;
  setDraggingCompare: React.Dispatch<React.SetStateAction<boolean>>;
  compareSplit: number;
  setNaturalImageRatio: React.Dispatch<React.SetStateAction<number | null>>;
  onCanvasClickToAddPoint: (e: React.MouseEvent<HTMLDivElement>) => void;
  onMouseMoveCanvas: (e: React.MouseEvent<HTMLDivElement>) => void;
  onMouseUpCanvas: () => void;
  onMouseDownTouchPoint: (idx: number) => (e: React.MouseEvent) => void;
  onPromptChange: (val: string) => void;
  setPromptModal: React.Dispatch<
    React.SetStateAction<{
      title: string;
      label: string;
      value: string;
      placeholder?: string;
      onConfirm: (val: string) => Promise<void> | void;
    } | null>
  >;
  setConfirmModal: React.Dispatch<
    React.SetStateAction<{
      title: string;
      subtitle?: string;
      message: string;
      confirmLabel: string;
      onConfirm: () => Promise<void> | void;
    } | null>
  >;
  setSuccessToast: React.Dispatch<React.SetStateAction<string | null>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  showVersionDetails: boolean;
  setShowVersionDetails: React.Dispatch<React.SetStateAction<boolean>>;
  selectedVersionId: number | null;
  setSelectedVersionId: React.Dispatch<React.SetStateAction<number | null>>;
  collapseVersionHistory: boolean;
  setCollapseVersionHistory: React.Dispatch<React.SetStateAction<boolean>>;
  loadData: (preferredProjectId?: number, silent?: boolean) => Promise<void>;
  isResizingChat: boolean;
  handleStartChatResize: (e: React.MouseEvent<HTMLDivElement>) => void;
  chatPanelSlot: React.ReactNode;
}

export function StudioLeftAndCanvasColumns(props: StudioLeftAndCanvasColumnsProps) {
  const {
    user,
    showProjectsPanel,
    setShowProjectsPanel,
    mobilePane,
    sidebarActiveTab,
    changeSidebarTab,
    renderProjectsAndPhotosCards,
    activeWorkspaceArea,
    setActiveWorkspaceArea,
    handleSaveParameters,
    savingParams,
    canUseAiDesign,
    renderParametersFormContent,
    currentProject,
    selectedPhoto,
    currentVersion,
    sitePhotoUrl,
    versionImageUrl,
    viewMode,
    setViewMode,
    showHandles,
    setShowHandles,
    pinModeActive,
    setPinModeActive,
    zoomLevel,
    setZoomLevel,
    touchPoints,
    setTouchPoints,
    applyPresetTouchPoints,
    paramForm,
    setParamForm,
    computedLiveSpecs,
    exportingBlueprint,
    onExportCadBlueprintVersion,
    uploadPhotoInputRef,
    canvasContainerRef,
    canvasRatioMode,
    setCanvasRatioMode,
    canvasRatio,
    imageFitMode,
    setImageFitMode,
    ambientLightingMode,
    ledBrightnessNits,
    draggingPointIdx,
    draggingHandle,
    draggingCompare,
    setDraggingCompare,
    compareSplit,
    setNaturalImageRatio,
    onCanvasClickToAddPoint,
    onMouseMoveCanvas,
    onMouseUpCanvas,
    onMouseDownTouchPoint,
    onPromptChange,
    setPromptModal,
    setConfirmModal,
    setSuccessToast,
    setError,
    showVersionDetails,
    setShowVersionDetails,
    selectedVersionId,
    setSelectedVersionId,
    collapseVersionHistory,
    setCollapseVersionHistory,
    loadData,
    isResizingChat,
    handleStartChatResize,
    chatPanelSlot,
  } = props;

  return (
    <>
      {(showProjectsPanel || mobilePane === 'projects') && (
        <aside
          className={`${
            mobilePane === 'projects' ? 'flex w-full' : 'hidden'
          } md:flex md:w-[320px] xl:w-[345px] shrink-0 flex-col h-full min-h-0 gap-2 animate-in fade-in slide-in-from-left-2 duration-150`}
        >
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

          {renderProjectsAndPhotosCards()}
        </aside>
      )}

      {activeWorkspaceArea === 'specs' ? (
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
                onExportCadBlueprintVersion={onExportCadBlueprintVersion}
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
                onCanvasClickToAddPoint={onCanvasClickToAddPoint}
                onMouseMoveCanvas={onMouseMoveCanvas}
                onMouseUpCanvas={onMouseUpCanvas}
                onMouseDownTouchPoint={onMouseDownTouchPoint}
                onPromptChange={onPromptChange}
                setPromptModal={setPromptModal}
                setSuccessToast={setSuccessToast}
                setError={setError}
                showVersionDetails={showVersionDetails}
                setShowVersionDetails={setShowVersionDetails}
              />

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
                      setSuccessToast(`Đã đổi tên Phiên bản R${ver.versionNumber} thành "${newLabel.trim()}".`);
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

          <div
            role="separator"
            aria-orientation="vertical"
            title="Kéo sang trái / phải để điều chỉnh kích thước Ô chat AI và Khung thiết kế"
            onMouseDown={handleStartChatResize}
            className={`relative hidden xl:flex w-2.5 shrink-0 cursor-col-resize select-none items-center justify-center group my-2 transition-colors ${
              isResizingChat ? 'bg-blue-100/50' : 'hover:bg-blue-50/50'
            }`}
          >
            <div
              className={`h-[94%] w-1 rounded-full transition-all duration-150 ${
                isResizingChat
                  ? 'bg-[#1553A2] w-1.5 shadow-sm'
                  : 'bg-slate-200 group-hover:bg-[#1553A2] group-hover:w-1.5'
              }`}
            />
          </div>

          {chatPanelSlot}
        </>
      )}
    </>
  );
}
