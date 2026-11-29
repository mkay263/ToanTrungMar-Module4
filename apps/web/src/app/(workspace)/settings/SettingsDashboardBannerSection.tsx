'use client';

import React from 'react';
import { ArrowRight, Check, LayoutTemplate, RotateCcw, Trash2, Upload } from 'lucide-react';

export interface SettingsDashboardBannerSectionProps {
  bannerTab: 'content' | 'image';
  onChangeBannerTab: (tab: 'content' | 'image') => void;
  bannerStatus: { type: 'ok' | 'err'; text: string } | null;
  onClearBannerStatus: () => void;
  draftBannerHeadline: string;
  onChangeDraftBannerHeadline: (val: string) => void;
  draftBannerDescription: string;
  onChangeDraftBannerDescription: (val: string) => void;
  draftBannerShowButton: boolean;
  onChangeDraftBannerShowButton: (val: boolean) => void;
  draftBannerButtonLabel: string;
  onChangeDraftBannerButtonLabel: (val: string) => void;
  draftBannerButtonHref: string;
  onChangeDraftBannerButtonHref: (val: string) => void;
  bannerInputRef: React.RefObject<HTMLInputElement>;
  pendingBannerFile: File | null;
  onSelectBannerFile: (file: File) => void;
  draftBannerShowImage: boolean;
  onHideBannerImage: () => void;
  onShowBannerImage: () => void;
  draftBannerImageAlt: string;
  onChangeDraftBannerImageAlt: (val: string) => void;
  activeBannerDraftImageUrl: string | null;
  busySection: string | null;
  onCancelBannerDraft: () => void;
  onSaveBannerChanges: () => void;
}

export function SettingsDashboardBannerSection({
  bannerTab,
  onChangeBannerTab,
  bannerStatus,
  draftBannerHeadline,
  onChangeDraftBannerHeadline,
  draftBannerDescription,
  onChangeDraftBannerDescription,
  draftBannerShowButton,
  onChangeDraftBannerShowButton,
  draftBannerButtonLabel,
  onChangeDraftBannerButtonLabel,
  draftBannerButtonHref,
  onChangeDraftBannerButtonHref,
  bannerInputRef,
  pendingBannerFile,
  onSelectBannerFile,
  draftBannerShowImage,
  onHideBannerImage,
  onShowBannerImage,
  draftBannerImageAlt,
  onChangeDraftBannerImageAlt,
  activeBannerDraftImageUrl,
  busySection,
  onCancelBannerDraft,
  onSaveBannerChanges,
}: SettingsDashboardBannerSectionProps) {
  return (
    <section
      id="dashboard-banner-settings"
      className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-card space-y-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-soft text-brand grid place-items-center shrink-0">
            <LayoutTemplate className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-ink">Banner Dashboard</h2>
            <p className="text-xs text-ink-muted">
              Quản lý nội dung tiêu đề, mô tả, nút hành động và hình ảnh Banner hiển thị trên trang
              Tổng quan
            </p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Chế độ chỉnh sửa Banner Dashboard"
          className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200"
        >
          <button
            type="button"
            role="tab"
            aria-selected={bannerTab === 'content'}
            onClick={() => onChangeBannerTab('content')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              bannerTab === 'content'
                ? 'bg-white text-brand shadow-sm'
                : 'text-slate-600 hover:text-ink'
            }`}
          >
            Nội dung
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={bannerTab === 'image'}
            onClick={() => onChangeBannerTab('image')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              bannerTab === 'image'
                ? 'bg-white text-brand shadow-sm'
                : 'text-slate-600 hover:text-ink'
            }`}
          >
            Hình ảnh
          </button>
        </div>
      </div>

      {bannerStatus && (
        <div
          role="status"
          className={`p-3.5 rounded-xl text-xs font-semibold ${
            bannerStatus.type === 'ok'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
              : 'bg-red-50 border border-red-200 text-red-700'
          }`}
        >
          {bannerStatus.text}
        </div>
      )}

      {bannerTab === 'content' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="banner-headline-input" className="text-xs font-bold text-slate-700">
                Tiêu đề chính (Headline)
              </label>
              {draftBannerHeadline && (
                <button
                  type="button"
                  onClick={() => onChangeDraftBannerHeadline('')}
                  className="text-[11px] font-semibold text-red-600 hover:underline"
                >
                  Xóa tiêu đề
                </button>
              )}
            </div>
            <input
              id="banner-headline-input"
              type="text"
              value={draftBannerHeadline}
              onChange={(e) => onChangeDraftBannerHeadline(e.target.value)}
              placeholder="Nhập tiêu đề chính cho Banner Dashboard (hoặc để trống để ẩn)"
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-slate-50/40 text-xs text-ink focus:bg-white focus:border-brand focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="banner-desc-input" className="text-xs font-bold text-slate-700">
                Mô tả ngắn (Description)
              </label>
              {draftBannerDescription && (
                <button
                  type="button"
                  onClick={() => onChangeDraftBannerDescription('')}
                  className="text-[11px] font-semibold text-red-600 hover:underline"
                >
                  Xóa mô tả
                </button>
              )}
            </div>
            <textarea
              id="banner-desc-input"
              rows={2}
              value={draftBannerDescription}
              onChange={(e) => onChangeDraftBannerDescription(e.target.value)}
              placeholder="Nhập mô tả ngắn cho Banner Dashboard (hoặc để trống để ẩn)"
              className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50/40 text-xs text-ink focus:bg-white focus:border-brand focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 pt-1">
            <label className="inline-flex items-center gap-2.5 text-xs font-bold text-ink cursor-pointer select-none">
              <input
                type="checkbox"
                checked={draftBannerShowButton}
                onChange={(e) => onChangeDraftBannerShowButton(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-brand focus:ring-brand"
              />
              <span>Hiển thị nút hành động trên Banner</span>
            </label>
          </div>

          {draftBannerShowButton && (
            <>
              <div>
                <label
                  htmlFor="banner-btn-label"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Nhãn nút hành động
                </label>
                <input
                  id="banner-btn-label"
                  type="text"
                  value={draftBannerButtonLabel}
                  onChange={(e) => onChangeDraftBannerButtonLabel(e.target.value)}
                  placeholder="Ví dụ: Khám phá 5 phân hệ"
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-slate-50/40 text-xs text-ink focus:bg-white focus:border-brand focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="banner-btn-href"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Đường dẫn đích (Link)
                </label>
                <input
                  id="banner-btn-href"
                  type="text"
                  value={draftBannerButtonHref}
                  onChange={(e) => onChangeDraftBannerButtonHref(e.target.value)}
                  placeholder="Ví dụ: /leads hoặc /reports"
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-slate-50/40 text-xs text-ink focus:bg-white focus:border-brand focus:outline-none"
                />
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={bannerInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onSelectBannerFile(file);
              }}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => bannerInputRef.current?.click()}
              className="h-9 px-3.5 rounded-xl bg-brand-soft hover:bg-blue-100 text-brand text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Thay ảnh Banner</span>
            </button>

            {draftBannerShowImage ? (
              <button
                type="button"
                onClick={onHideBannerImage}
                className="h-9 px-3.5 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-600 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Gỡ ảnh Banner</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onShowBannerImage}
                className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Hiển thị lại ảnh Banner</span>
              </button>
            )}

            {pendingBannerFile && (
              <span className="text-xs font-semibold text-brand">
                Bản nháp ảnh mới: {pendingBannerFile.name}
              </span>
            )}
          </div>

          <div>
            <label
              htmlFor="banner-image-alt"
              className="block text-xs font-bold text-slate-700 mb-1.5"
            >
              Mô tả hình ảnh Banner
            </label>
            <input
              id="banner-image-alt"
              type="text"
              value={draftBannerImageAlt}
              onChange={(e) => onChangeDraftBannerImageAlt(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl border border-slate-200 bg-slate-50/40 text-xs text-ink focus:bg-white focus:border-brand focus:outline-none"
            />
          </div>
        </div>
      )}

      <div className="space-y-2 pt-2">
        <div className="flex items-center justify-between text-xs">
          <strong className="font-bold text-ink">
            Xem trước trực tiếp Banner Dashboard (Bản nháp)
          </strong>
          <span className="text-slate-400">
            Chỉ cập nhật lên trang Tổng quan sau khi nhấn Lưu thay đổi
          </span>
        </div>

        <div className="relative rounded-2xl overflow-hidden bg-gradient-to-r from-[#143B85] via-[#1E53A3] to-[#2B6CB8] text-white shadow-card border border-blue-900/20">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div
              className={`${
                activeBannerDraftImageUrl ? 'lg:col-span-7' : 'lg:col-span-12'
              } p-6 sm:p-7 flex flex-col justify-center relative z-10`}
            >
              {draftBannerHeadline.trim() ? (
                <h3 className="font-display text-xl sm:text-2xl font-bold leading-tight break-words">
                  {draftBannerHeadline}
                </h3>
              ) : (
                <p className="text-xs italic text-sky-200/70">(Đã ẩn tiêu đề chính)</p>
              )}

              {draftBannerDescription.trim() && (
                <p className="text-xs text-sky-100/90 mt-2 max-w-xl leading-relaxed break-words">
                  {draftBannerDescription}
                </p>
              )}

              {draftBannerShowButton && draftBannerButtonLabel.trim() && (
                <div className="mt-4">
                  <span className="px-4 py-2 rounded-xl bg-white text-brand font-bold text-xs inline-flex items-center gap-2 shadow-sm">
                    <span>{draftBannerButtonLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              )}
            </div>

            {activeBannerDraftImageUrl && (
              <div className="hidden lg:block lg:col-span-5 relative min-h-[180px]">
                <img
                  src={activeBannerDraftImageUrl}
                  alt={draftBannerImageAlt}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = '/brand/showroom-toan-trung.webp';
                  }}
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#1E53A3] via-[#1E53A3]/45 to-transparent" />
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
        <button
          type="button"
          disabled={busySection === 'banner'}
          onClick={onCancelBannerDraft}
          className="h-10 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors"
        >
          Hủy
        </button>
        <button
          type="button"
          disabled={busySection === 'banner'}
          onClick={onSaveBannerChanges}
          className="h-10 px-5 rounded-xl bg-brand hover:bg-brand-deep text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-60"
        >
          <Check className="w-4 h-4" />
          <span>{busySection === 'banner' ? 'Đang lưu...' : 'Lưu thay đổi'}</span>
        </button>
      </div>
    </section>
  );
}
