'use client';

import React from 'react';
import {
  Check,
  ChevronDown,
  Coins,
  FileArchive,
  FolderKanban,
  MessageSquare,
  Settings2,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { AiProviderId, DesignRequestItemDto } from '@toantrung/contracts';
import type { ProviderStatusInfo } from './ai-workspace-helpers';
import type { TestAiConnectionResult } from './hooks/useAiProviderConfig';
import { StudioApiStatusPill } from './StudioApiStatusPill';

export interface StudioTopToolbarProps {
  showProjectsPanel: boolean;
  onToggleProjectsPanel: () => void;
  currentProject: DesignRequestItemDto | null;
  activeWorkspaceArea: 'perspective' | 'specs' | 'assistant';
  onToggleSpecsArea: () => void;
  tabletDrawerOpen: boolean;
  onToggleTabletDrawer: () => void;
  liveTokenSummary: { monthTokens: number; monthCostUsdFormatted: string } | null;
  onOpenTokenFinOpsModal: () => void;
  onOpenModelRegistryModal: () => void;
  providerStatus: ProviderStatusInfo | null;
  selectedProviderId: AiProviderId;
  selectedModelId: string;
  consultantModelName: string;
  testingAiConnection: boolean;
  testAiResult: TestAiConnectionResult | null;
  onTestLiveConnection: (providerId: AiProviderId, modelId: string, apiEndpoint?: string) => Promise<void>;
  onOpenKeyConfig: (tab: 'select_ai' | 'setting_ai', pid?: AiProviderId) => void;
  canUseAiDesign: boolean;
  uploadingFinalFile: boolean;
  onClickUploadFinal: () => void;
  onDownloadProjectZip: () => void;
  currentVersionAvailable: boolean;
  savingFinal: boolean;
  onSaveFinished: () => void;
}

export function StudioTopToolbar({
  showProjectsPanel,
  onToggleProjectsPanel,
  currentProject,
  activeWorkspaceArea,
  onToggleSpecsArea,
  tabletDrawerOpen,
  onToggleTabletDrawer,
  liveTokenSummary,
  onOpenTokenFinOpsModal,
  onOpenModelRegistryModal,
  providerStatus,
  selectedProviderId,
  selectedModelId,
  consultantModelName,
  testingAiConnection,
  testAiResult,
  onTestLiveConnection,
  onOpenKeyConfig,
  canUseAiDesign,
  uploadingFinalFile,
  onClickUploadFinal,
  onDownloadProjectZip,
  currentVersionAvailable,
  savingFinal,
  onSaveFinished,
}: StudioTopToolbarProps) {
  return (
    <div className="relative z-40 flex min-h-12 w-full shrink-0 flex-nowrap items-center justify-between gap-2 overflow-visible border-b border-slate-200/90 bg-white/95 backdrop-blur-md px-3.5 py-1.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
      {/* Left Section: Dự án & Ảnh + Tên dự án đang mở + Thông số + Lead */}
      <div className="flex min-w-0 items-center gap-2">
        <div className="shrink-0">
          <button
            type="button"
            data-testid="toggle-projects-panel-btn"
            onClick={onToggleProjectsPanel}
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
            <span
              className="truncate text-xs font-bold text-slate-800"
              title={currentProject.projectName}
            >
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
            onClick={onToggleSpecsArea}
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
          onClick={onToggleTabletDrawer}
          className="xl:hidden hidden md:inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-[#1E3A8A] shadow-2xs transition hover:bg-indigo-100"
          title="Thu gọn / mở rộng bảng Trợ lý AI trên màn hình Tablet"
        >
          <MessageSquare className="h-3.5 w-3.5" />
          <span>{tabletDrawerOpen ? 'Ẩn Trợ lý AI' : 'Mở Trợ lý AI'}</span>
        </button>

        <button
          type="button"
          data-testid="open-m05-token-finops-btn"
          onClick={onOpenTokenFinOpsModal}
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
          onClick={onOpenModelRegistryModal}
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
          onTestLiveConnection={onTestLiveConnection}
          onOpenKeyConfig={onOpenKeyConfig}
        />

        {/* Grouped Secondary File Actions */}
        <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 gap-0.5">
          {canUseAiDesign && (
            <button
              type="button"
              onClick={onClickUploadFinal}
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
            onClick={onDownloadProjectZip}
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
            onClick={onSaveFinished}
            disabled={!currentProject || !currentVersionAvailable || savingFinal}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm shadow-emerald-600/20 transition hover:from-emerald-700 hover:to-teal-700 disabled:opacity-45"
            title="Phê duyệt phiên bản đang chọn và tự động bàn giao sang hồ sơ Lead cho Sales"
          >
            <Check className="h-3.5 w-3.5 stroke-[2.5]" />
            <span>{savingFinal ? 'Đang duyệt...' : 'Duyệt & Bàn giao'}</span>
          </button>
        )}
      </div>
    </div>
  );
}
