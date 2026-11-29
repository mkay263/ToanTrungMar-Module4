'use client';

import type React from 'react';
import { useMemo } from 'react';
import type {
  AiProviderId,
  CreateDesignRequestDto,
  DesignRequestItemDto,
  DesignType,
  QuadCoordinatesDto,
  SessionUserDto,
} from '@toantrung/contracts';
import { apiRequest } from '@/core/http/client';
import { buildTechnicalDossierHtml, renderLiveCompositeCanvasBase64 } from '../studio-export-renderers';
import {
  parseAspectRatioValue,
  type LeadOpt,
  type ProjectParameterFormState,
} from '../ai-workspace-helpers';

export interface StudioConfirmModalState {
  title: string;
  subtitle?: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => Promise<void> | void;
}

export interface UseStudioProjectAndPhotoParams {
  user: SessionUserDto | null;
  requests: DesignRequestItemDto[];
  setRequests: React.Dispatch<React.SetStateAction<DesignRequestItemDto[]>>;
  currentProject: DesignRequestItemDto | null;
  currentVersion: DesignRequestItemDto['assetVersions'][number] | null;
  selectedPhoto: DesignRequestItemDto['photos'][number] | null;
  sitePhotoUrl: string;
  versionImageUrl: string;
  attachedProductPhotoIds: string[];
  setAttachedProductPhotoIds: React.Dispatch<React.SetStateAction<string[]>>;
  selectedAssetIds: string[];
  setSelectedAssetIds: React.Dispatch<React.SetStateAction<string[]>>;
  selectedProjectIds: number[];
  setSelectedProjectIds: React.Dispatch<React.SetStateAction<number[]>>;
  setSelectedId: (id: number | null) => void;
  setSelectedVersionId: (id: number | null) => void;
  setViewMode: (m: 'original' | 'result' | 'live_3d' | 'compare' | 'bom') => void;
  setShowHandles: (b: boolean) => void;
  setConfirmModal: React.Dispatch<React.SetStateAction<StudioConfirmModalState | null>>;
  setError: (v: string | null) => void;
  setSuccessToast: (v: string | null) => void;
  savingFinal: boolean;
  setSavingFinal: (b: boolean) => void;
  setUploadingPhoto: (b: boolean) => void;
  setUploadingProductPhoto: (b: boolean) => void;
  setUploadingFinalFile: (b: boolean) => void;
  setSubmitting: (b: boolean) => void;
  savingComposite: boolean;
  setSavingComposite: (b: boolean) => void;
  setShowCreateModal: (b: boolean) => void;
  setCollapseProjectList: (b: boolean) => void;
  setOpenMenuProjectId: (id: number | null) => void;
  setBulkSelectMode: (b: boolean) => void;
  newProjectName: string;
  setNewProjectName: (v: string) => void;
  newProjectType: DesignType;
  newLeadId: string;
  setNewLeadId: (v: string) => void;
  newContactName: string;
  setNewContactName: (v: string) => void;
  newNotes: string;
  newPrompt: string;
  setNewPrompt: (v: string) => void;
  newProjectFiles: File[];
  setNewProjectFiles: React.Dispatch<React.SetStateAction<File[]>>;
  leadOptions: LeadOpt[];
  selectedProviderId: AiProviderId;
  selectedModelId: string;
  paramForm: ProjectParameterFormState;
  setParamForm: React.Dispatch<React.SetStateAction<ProjectParameterFormState>>;
  quad: QuadCoordinatesDto;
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
  ledBrightnessNits: number;
  live3dTheme: 'ai_version' | 'conference_navy' | 'ocean_4k' | 'gala_stage' | 'factory_andon';
  renameTargetId: number | null;
  setRenameTargetId: (id: number | null) => void;
  renameValue: string;
  setRenameValue: (v: string) => void;
  quickEditDesignType: DesignType;
  setQuickEditDesignType: (t: DesignType) => void;
  quickEditLeadId: string;
  setQuickEditLeadId: (v: string) => void;
  quickEditContactName: string;
  setQuickEditContactName: (v: string) => void;
  quickEditPitch: string;
  setQuickEditPitch: (v: string) => void;
  quickEditWidthM: number;
  setQuickEditWidthM: (n: number) => void;
  quickEditHeightM: number;
  setQuickEditHeightM: (n: number) => void;
  quickEditInstallInfo: string;
  setQuickEditInstallInfo: (v: string) => void;
  setEditingName: (b: boolean) => void;
  setSavingQuickEdit: (b: boolean) => void;
  searchProject: string;
  showArchivedProjects: boolean;
  loadData: (preferredProjectId?: number, silent?: boolean) => Promise<void>;
}

export function useStudioProjectAndPhotoActions(params: UseStudioProjectAndPhotoParams) {
  const {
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
    live3dTheme,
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
  } = params;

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


  return {
    handleBulkDeleteSelectedPhotos,
    handleSaveFinished,
    readImageFileOptimizedForAi,
    handleUploadTechnicalPhotos,
    handleUploadProductPhotos,
    handleToggleProductPhotoRole,
    handleUploadDesignerFinal,
    handleImportLeadPhotos,
    handleDownloadProjectZip,
    handleCreateProject,
    handlePrintTechnicalDossier,
    handleSaveLiveCompositeToVersion,
    openQuickEditProject,
    handleRenameProject,
    requestDeleteProject,
    requestBulkDeleteProjects,
    toggleSelectProjectId,
    handleToggleArchiveProject,
    filteredProjects,
    isBannerProject,
    toggleAssetSelection,
    handleAspectRatioChange,
  };
}
