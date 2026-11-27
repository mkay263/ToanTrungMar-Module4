'use client';

import React from 'react';
import { Download, FolderKanban, Image as ImageIcon, Plus, Trash2, Upload } from 'lucide-react';
import type { DesignRequestItemDto } from '@toantrung/contracts';
import { apiRequest } from '@/core/http/client';
import { resolveAssetUrl } from './ai-workspace-helpers';

export interface StudioConfirmModalState {
  title: string;
  subtitle?: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => Promise<void> | void;
}

export interface StudioProjectsAndPhotosPanelProps {
  sidebarActiveTab: 'projects' | 'photos';
  filteredProjects: DesignRequestItemDto[];
  currentProject: DesignRequestItemDto | null;
  searchProject: string;
  setSearchProject: React.Dispatch<React.SetStateAction<string>>;
  onOpenCreateProject: () => void;
  onSelectProject: (proj: DesignRequestItemDto) => void;
  onOpenQuickEditProject: (proj: DesignRequestItemDto) => void;
  onRequestDeleteProject: (proj: DesignRequestItemDto) => void;
  photoVaultTab: 'site_photos' | 'company_products';
  setPhotoVaultTab: React.Dispatch<React.SetStateAction<'site_photos' | 'company_products'>>;
  currentSitePhotos: DesignRequestItemDto['photos'];
  companyProductVaultPhotos: DesignRequestItemDto['photos'];
  activeProductPhotos: DesignRequestItemDto['photos'];
  selectedPhoto: DesignRequestItemDto['photos'][number] | null;
  selectedAssetIds: string[];
  toggleAssetSelection: (assetId: string) => void;
  uploadingPhoto: boolean;
  uploadingProductPhoto: boolean;
  uploadPhotoInputRef: React.MutableRefObject<HTMLInputElement | null>;
  uploadProductPhotoInputRef: React.MutableRefObject<HTMLInputElement | null>;
  onImportLeadPhotos: () => void | Promise<void>;
  onBulkDeleteSelectedPhotos: () => void;
  onUploadTechnicalPhotos: (e: React.ChangeEvent<HTMLInputElement>) => void | Promise<void>;
  onUploadProductPhotos: (e: React.ChangeEvent<HTMLInputElement>) => void | Promise<void>;
  onToggleProductPhotoRole: (photo: DesignRequestItemDto['photos'][number]) => void | Promise<void>;
  setAttachedProductPhotoIds: React.Dispatch<React.SetStateAction<string[]>>;
  setViewMode: React.Dispatch<React.SetStateAction<'original' | 'result' | 'live_3d' | 'compare' | 'bom'>>;
  setShowHandles: React.Dispatch<React.SetStateAction<boolean>>;
  setRequests: React.Dispatch<React.SetStateAction<DesignRequestItemDto[]>>;
  setConfirmModal: React.Dispatch<React.SetStateAction<StudioConfirmModalState | null>>;
  setSuccessToast: React.Dispatch<React.SetStateAction<string | null>>;
  loadData: (preferredProjectId?: number, silent?: boolean) => Promise<void>;
  csrfToken?: string;
}

export function StudioProjectsAndPhotosPanel({
  sidebarActiveTab,
  filteredProjects,
  currentProject,
  searchProject,
  setSearchProject,
  onOpenCreateProject,
  onSelectProject,
  onOpenQuickEditProject,
  onRequestDeleteProject,
  photoVaultTab,
  setPhotoVaultTab,
  currentSitePhotos,
  companyProductVaultPhotos,
  activeProductPhotos,
  selectedPhoto,
  selectedAssetIds,
  toggleAssetSelection,
  uploadingPhoto,
  uploadingProductPhoto,
  uploadPhotoInputRef,
  uploadProductPhotoInputRef,
  onImportLeadPhotos,
  onBulkDeleteSelectedPhotos,
  onUploadTechnicalPhotos,
  onUploadProductPhotos,
  onToggleProductPhotoRole,
  setAttachedProductPhotoIds,
  setViewMode,
  setShowHandles,
  setRequests,
  setConfirmModal,
  setSuccessToast,
  loadData,
  csrfToken,
}: StudioProjectsAndPhotosPanelProps) {
  if (sidebarActiveTab === 'projects') {
    return (
      /* CARD 1: "1. DỰ ÁN & LIÊN KẾT LEAD" */
      <div className="flex flex-col flex-1 min-h-0 h-full rounded-2xl border border-[#D8E2F0] bg-white p-3.5 shadow-2xs">
        <div className="flex items-center justify-between gap-1.5 shrink-0">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-[#17253F] truncate">
            <FolderKanban className="h-4 w-4 text-[#1553A2]" />
            <span>Dự án &amp; Lead ({filteredProjects.length})</span>
          </div>
          <button
            type="button"
            data-testid="create-new-project-btn"
            onClick={onOpenCreateProject}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#1553A2] px-2.5 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-[#1E3A8A]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tạo dự án</span>
          </button>
        </div>

        <div className="my-2.5 shrink-0">
          <input
            type="text"
            placeholder="🔍 Tìm kiếm dự án..."
            value={searchProject}
            onChange={(e) => setSearchProject(e.target.value)}
            className="w-full rounded-xl border border-[#D8E2F0] bg-[#F5F7FC] px-3 py-1.5 text-xs font-medium text-[#17253F] placeholder-slate-400 focus:border-[#1553A2] focus:bg-white focus:outline-none"
          />
        </div>

        {/* Scrollable Project Cards */}
        <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-0.5 [scrollbar-width:thin]">
          {filteredProjects.map((proj) => {
            const isSelected = proj.id === currentProject?.id;
            const dimText =
              proj.designType === 'banner'
                ? `${proj.bannerWidthPx || 1920}×${proj.bannerHeightPx || 1080}px`
                : `${proj.screenWidthM || 4.8}m × ${proj.screenHeightM || 2.7}m`;
            const statusShort = proj.status === 'completed' ? 'Đã chốt' : 'Đang thiết kế';

            return (
              <div
                key={proj.id}
                data-testid={`project-item-${proj.id}`}
                onClick={() => onSelectProject(proj)}
                className={`group relative flex flex-col rounded-xl p-2.5 text-left transition cursor-pointer border ${
                  isSelected
                    ? 'border-2 border-[#1553A2] bg-[#EFF6FF] shadow-2xs'
                    : 'border-[#D8E2F0] bg-white hover:border-slate-300 hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider ${
                      isSelected ? 'text-[#1553A2]' : 'text-slate-400'
                    }`}
                  >
                    {isSelected
                      ? 'Đang chọn'
                      : proj.designType === 'banner'
                        ? 'Banner LED'
                        : 'Phối cảnh 3D'}
                  </span>
                  <div
                    className={`flex items-center gap-1 transition-opacity ${
                      isSelected ? 'opacity-100' : 'opacity-70 group-hover:opacity-100'
                    }`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      data-testid={`edit-project-btn-${proj.id}`}
                      aria-label={`Sửa dự án ${proj.projectName}`}
                      title="Sửa nhanh dự án"
                      onClick={() => onOpenQuickEditProject(proj)}
                      className="rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 border border-slate-200 hover:border-[#1553A2] hover:text-[#1553A2]"
                    >
                      Sửa
                    </button>
                    <button
                      type="button"
                      data-testid={`delete-project-btn-${proj.id}`}
                      aria-label={`Xóa dự án ${proj.projectName}`}
                      title="Xóa dự án"
                      onClick={() => onRequestDeleteProject(proj)}
                      className="rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-bold text-red-600 border border-red-200 hover:bg-red-50"
                    >
                      Xoá
                    </button>
                  </div>
                </div>

                <div className="mt-0.5 truncate text-xs font-extrabold text-[#17253F]">
                  {proj.projectName}
                </div>
                <div className="mt-1 truncate text-[11px] font-medium text-slate-500">
                  {proj.leadCode ? `Lead: ${proj.leadCode}` : 'Độc lập'} · {dimText} · {statusShort}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    /* CARD 2: "2. KHO ẢNH (2 KHO TÁCH BIỆT: ẢNH CÔNG TRÌNH & KHO SẢN PHẨM CÔNG TY)" */
    <div className="flex flex-col flex-1 min-h-0 h-full rounded-2xl border border-[#D8E2F0] bg-white p-3 shadow-2xs">
      {/* 2-Vault Switcher Tabs */}
      <div className="mb-2.5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 shrink-0">
        <button
          type="button"
          data-testid="vault-tab-site-photos"
          onClick={() => setPhotoVaultTab('site_photos')}
          className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-extrabold transition ${
            photoVaultTab === 'site_photos'
              ? 'bg-white text-[#1553A2] shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
          title="Kho ảnh công trình / khảo sát của riêng dự án này (hỗ trợ tải lên hàng loạt)"
        >
          <span>🏗️ Công trình ({currentSitePhotos.length})</span>
        </button>
        <button
          type="button"
          data-testid="vault-tab-company-products"
          onClick={() => setPhotoVaultTab('company_products')}
          className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-extrabold transition ${
            photoVaultTab === 'company_products'
              ? 'bg-[#7846FF] text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
          title="Kho Sản phẩm Công ty dùng chung cho mọi dự án — chọn ảnh SP để ghép vào công trình hoặc tạo Banner"
        >
          <span>🏢 Kho SP Cty ({companyProductVaultPhotos.length})</span>
        </button>
      </div>

      {photoVaultTab === 'site_photos' ? (
        <>
          <div className="mb-2 flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => uploadPhotoInputRef.current?.click()}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#1553A2] px-2.5 py-1.5 text-[11px] font-bold text-white shadow-2xs hover:bg-[#1E3A8A] transition"
              title="Chọn nhiều ảnh công trình cùng lúc để tải hàng loạt vào dự án"
            >
              <Plus className="h-3 w-3 shrink-0" />
              <span>{uploadingPhoto ? 'Đang tải...' : 'Up hàng loạt ảnh'}</span>
            </button>

            <button
              type="button"
              onClick={() => void onImportLeadPhotos()}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#D8E2F0] bg-white px-2 py-1.5 text-[11px] font-bold text-[#17253F] hover:bg-slate-50 transition"
              title="Đồng bộ ảnh khảo sát từ hồ sơ Lead liên kết"
            >
              <Download className="h-3 w-3 shrink-0 text-[#1553A2]" />
              <span>Từ Lead</span>
            </button>

            <button
              type="button"
              onClick={onBulkDeleteSelectedPhotos}
              disabled={currentSitePhotos.length === 0}
              className="ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-[11px] font-bold text-red-600 hover:bg-red-100 disabled:opacity-40 transition"
              title="Xoá các ảnh đã tích chọn"
            >
              <Trash2 className="h-3 w-3 shrink-0" />
              <span>
                Xoá
                {selectedAssetIds.filter((id) => !id.startsWith('ver-')).length > 0
                  ? ` (${selectedAssetIds.filter((id) => !id.startsWith('ver-')).length})`
                  : ''}
              </span>
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
            {currentSitePhotos.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-3 text-center">
                <ImageIcon className="h-6 w-6 text-slate-400 mb-1" />
                <p className="text-[11px] font-semibold text-slate-600">
                  Chưa có ảnh công trình trong dự án này
                </p>
                <p className="mt-0.5 text-[10px] text-slate-400">
                  Khi đi chụp công trình về, bạn bấm chọn hoặc kéo thả hàng loạt ảnh vào đây.
                </p>
                <button
                  type="button"
                  onClick={() => uploadPhotoInputRef.current?.click()}
                  className="mt-2 rounded-lg bg-[#1553A2] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#1E3A8A]"
                >
                  + Up hàng loạt ảnh công trình
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {currentSitePhotos.map((photo) => {
                  const resolvedSrc = resolveAssetUrl(photo.url);
                  const isChecked = selectedAssetIds.includes(photo.id);
                  const isSelectedSite = selectedPhoto?.id === photo.id;
                  return (
                    <div
                      key={photo.id}
                      onClick={async () => {
                        if (!currentProject) return;
                        const targetPid = currentProject.id;
                        setViewMode('original');
                        setShowHandles(false);
                        setRequests((prev) =>
                          prev.map((r) =>
                            r.id === targetPid
                              ? {
                                  ...r,
                                  sitePhotoDownloadUrl: photo.url,
                                  photos: r.photos.map((p) => ({
                                    ...p,
                                    selected: p.id === photo.id,
                                  })),
                                }
                              : r,
                          ),
                        );
                        await apiRequest(`/api/v1/design/${targetPid}`, {
                          method: 'PATCH',
                          csrfToken,
                          body: {
                            action: 'update_project',
                            selectedPhotoId: photo.id,
                          },
                        });
                      }}
                      className={`group relative cursor-pointer overflow-hidden rounded-xl border-2 bg-slate-900 transition ${
                        isSelectedSite
                          ? 'border-[#1553A2] ring-2 ring-blue-500/20'
                          : 'border-[#D8E2F0] hover:border-slate-400'
                      }`}
                      title={`Ảnh công trình: ${photo.name}`}
                    >
                      <div className="relative aspect-4/3 w-full">
                        <img
                          src={resolvedSrc}
                          alt={photo.name}
                          className="h-full w-full object-cover"
                        />
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => toggleAssetSelection(photo.id)}
                          className="absolute left-1.5 top-1.5 h-4 w-4 rounded border-white accent-[#1553A2] shadow"
                          title="Tích chọn ảnh này để xoá hàng loạt"
                        />
                        {isSelectedSite && (
                          <span className="absolute bottom-1 left-1 rounded bg-[#1553A2]/90 px-1.5 py-0.5 text-[9px] font-bold text-white">
                            Đang mở
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onToggleProductPhotoRole(photo);
                          }}
                          className="absolute bottom-1 right-1 rounded bg-slate-900/80 px-1.5 py-0.5 text-[9px] font-bold text-white hover:bg-[#7846FF] transition"
                          title="Chuyển ảnh này sang Kho Sản phẩm Công ty"
                        >
                          → Kho SP
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!currentProject) return;
                            const targetPid = currentProject.id;
                            setConfirmModal({
                              title: 'Xoá ảnh công trình',
                              subtitle: `Dự án: ${currentProject.projectName}`,
                              message: `Bạn có chắc chắn muốn xoá ảnh "${photo.name}" khỏi dự án?`,
                              confirmLabel: 'Xoá ảnh này',
                              onConfirm: async () => {
                                await apiRequest(
                                  `/api/v1/design/${targetPid}?photoId=${encodeURIComponent(photo.id)}`,
                                  {
                                    method: 'DELETE',
                                    csrfToken,
                                  },
                                );
                                setSuccessToast(`Đã xoá ảnh "${photo.name}".`);
                                await loadData(targetPid, true);
                                setViewMode('original');
                              },
                            });
                          }}
                          className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900/75 text-white text-xs font-bold hover:bg-red-600 transition"
                          title="Xoá ảnh này"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <label className="mt-2.5 flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#D8E2F0] bg-[#F5F7FC] py-2 text-xs font-semibold text-slate-600 transition hover:border-[#1553A2] hover:bg-blue-50/40 hover:text-[#1553A2]">
            <Upload className="h-3.5 w-3.5" />
            <span>
              {uploadingPhoto ? 'Đang tải hàng loạt...' : 'Kéo thả / Chọn hàng loạt ảnh công trình'}
            </span>
            <input
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => void onUploadTechnicalPhotos(e)}
            />
          </label>
        </>
      ) : (
        <>
          <div className="mb-2 flex items-center justify-between gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="upload-product-photo-btn"
              onClick={() => uploadProductPhotoInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg bg-[#7846FF] px-2.5 py-1.5 text-[11px] font-bold text-white shadow-2xs hover:bg-[#6D28D9] transition"
              title="Thêm ảnh mẫu sản phẩm của công ty vào Kho dùng chung cho mọi dự án"
            >
              <Plus className="h-3 w-3 shrink-0" />
              <span>{uploadingProductPhoto ? 'Đang tải...' : 'Thêm SP vào Kho Cty'}</span>
            </button>
            <span className="text-[10px] font-bold text-purple-700">
              Đang ghép: {activeProductPhotos.length} SP
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
            {companyProductVaultPhotos.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-purple-200 bg-purple-50/40 p-3 text-center">
                <ImageIcon className="h-6 w-6 text-purple-400 mb-1" />
                <p className="text-[11px] font-semibold text-purple-950">
                  Kho Sản phẩm Công ty chưa có ảnh mẫu
                </p>
                <p className="mt-0.5 text-[10px] text-purple-700">
                  Tải ảnh sản phẩm bên công ty một lần để dùng chung cho mọi dự án khi cần ghép vào hiện trường hoặc thiết kế Banner.
                </p>
                <button
                  type="button"
                  onClick={() => uploadProductPhotoInputRef.current?.click()}
                  className="mt-2 rounded-lg bg-[#7846FF] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#6D28D9]"
                >
                  + Tải ảnh Sản phẩm Công ty
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {companyProductVaultPhotos.map((photo) => {
                  const resolvedSrc = resolveAssetUrl(photo.url);
                  const isAttached = activeProductPhotos.some(
                    (p) => p.id === photo.id || p.url === photo.url,
                  );
                  return (
                    <div
                      key={photo.id}
                      onClick={() => {
                        setAttachedProductPhotoIds((prev) =>
                          prev.includes(photo.id)
                            ? prev.filter((id) => id !== photo.id)
                            : [...prev, photo.id],
                        );
                      }}
                      className={`group relative cursor-pointer overflow-hidden rounded-xl border-2 bg-slate-900 transition ${
                        isAttached
                          ? 'border-[#7846FF] ring-2 ring-purple-500/30'
                          : 'border-slate-200 hover:border-purple-400'
                      }`}
                      title={`Bấm để ${isAttached ? 'bỏ chọn' : 'chọn ghép'} sản phẩm "${photo.name}" vào ảnh công trình / Banner`}
                    >
                      <div className="relative aspect-4/3 w-full">
                        <img
                          src={resolvedSrc}
                          alt={photo.name}
                          className="h-full w-full object-cover"
                        />
                        <span
                          className={`absolute bottom-1 left-1 right-1 truncate rounded px-1.5 py-0.5 text-center text-[9px] font-extrabold shadow ${
                            isAttached ? 'bg-[#7846FF] text-white' : 'bg-slate-900/80 text-white'
                          }`}
                        >
                          {isAttached ? '✓ Đang chọn ghép' : '+ Bấm để ghép SP'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <label className="mt-2.5 flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-purple-200 bg-purple-50/40 py-2 text-xs font-semibold text-purple-800 transition hover:border-[#7846FF] hover:bg-purple-50">
            <Upload className="h-3.5 w-3.5" />
            <span>
              {uploadingProductPhoto ? 'Đang tải...' : 'Tải thêm ảnh mẫu vào Kho SP Công ty'}
            </span>
            <input
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => void onUploadProductPhotos(e)}
            />
          </label>
        </>
      )}
    </div>
  );
}
