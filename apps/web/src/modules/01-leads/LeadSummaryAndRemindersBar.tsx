'use client';

import React from 'react';
import {
  AlertTriangle,
  Bell,
  Calculator,
  Calendar,
  Clock,
  Columns2,
  Download,
  FolderUp,
  Kanban,
  Layers,
  Plus,
  Send,
  ShieldAlert,
  Table2,
  UserCheck,
} from 'lucide-react';
import {
  PIPELINE_STATUS_LABELS,
  UI_VOCABULARY,
  hasBaPermission,
  type LeadItemDto,
  type PriceCheckAlertDto,
  type ProductCatalogDto,
  type SalesAssigneeOptionDto,
  type SessionUserDto,
} from '@toantrung/contracts';
import {
  StandardDateRangeDropdown,
  type StandardDatePreset,
} from '@/components/common/StandardDateRangeDropdown';

export type LeadViewMode = 'table' | 'kanban' | 'split' | 'reminders';
export type LeadSpecialAlertFilter =
  | 'none'
  | 'all_alerts'
  | 'active_dup'
  | 'won_returning'
  | 'lost_returning'
  | 'spam_probe';
export type LeadReminderFilter =
  | 'none'
  | 'all_reminders'
  | 'unreceived'
  | 'stagnant_3d'
  | 'quote_unresponded'
  | 'scheduled_due';

export interface LeadSummaryCounts {
  validTotal: number;
  spamExcludedCount: number;
  newLeadCount: number;
  quotingCount: number;
  quoteSentCount: number;
  wonCount: number;
  lostCount: number;
  activeDupCount: number;
  wonReturningCount: number;
  lostReturningCount: number;
  returningTotalCount: number;
  spamProbeCount: number;
  alertAllCount: number;
}

export interface LeadReminderStats {
  unreceived: number;
  stagnant3d: number;
  quoteUnresponded: number;
  quote1d: number;
  quote7d: number;
  quote30d: number;
  scheduledDue: number;
  totalLeadsWithReminder: number;
}

export interface LeadSummaryAndRemindersBarProps {
  user: SessionUserDto | null;
  canCreate: boolean;
  isReceivingLeads: boolean;
  onToggleReceivingStatus: () => void | Promise<void>;
  exportHref: string;
  selectedLead: LeadItemDto | null;
  products: ProductCatalogDto[];
  salesOptions: SalesAssigneeOptionDto[];
  priceCheckAlerts: PriceCheckAlertDto[];
  b2bSummaryCounts: LeadSummaryCounts;
  reminderStats: LeadReminderStats;
  unreceivedCount: number;
  overdueCount: number;
  viewMode: LeadViewMode;
  setViewMode: React.Dispatch<React.SetStateAction<LeadViewMode>>;
  statusFilter: string;
  setStatusFilter: React.Dispatch<React.SetStateAction<string>>;
  specialAlertFilter: LeadSpecialAlertFilter;
  setSpecialAlertFilter: React.Dispatch<React.SetStateAction<LeadSpecialAlertFilter>>;
  reminderFilter: LeadReminderFilter;
  setReminderFilter: React.Dispatch<React.SetStateAction<LeadReminderFilter>>;
  b2bHorizonFilter: string;
  setB2bHorizonFilter: React.Dispatch<React.SetStateAction<string>>;
  sourceWebsiteFilter: string;
  setSourceWebsiteFilter: React.Dispatch<React.SetStateAction<string>>;
  dateRangePreset: StandardDatePreset;
  setDateRangePreset: React.Dispatch<React.SetStateAction<StandardDatePreset>>;
  customStartDate: string;
  setCustomStartDate: React.Dispatch<React.SetStateAction<string>>;
  customEndDate: string;
  setCustomEndDate: React.Dispatch<React.SetStateAction<string>>;
  searchQuery: string;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  missingProductOnly: boolean;
  setMissingProductOnly: React.Dispatch<React.SetStateAction<boolean>>;
  salesIdFilter: string;
  setSalesIdFilter: React.Dispatch<React.SetStateAction<string>>;
  productIdFilter: string;
  setProductIdFilter: React.Dispatch<React.SetStateAction<string>>;
  overdueOnly: boolean;
  setOverdueOnly: React.Dispatch<React.SetStateAction<boolean>>;
  unreceivedOnly: boolean;
  setUnreceivedOnly: React.Dispatch<React.SetStateAction<boolean>>;
  validOnly: boolean;
  setValidOnly: React.Dispatch<React.SetStateAction<boolean>>;
  setIncludeSpam: React.Dispatch<React.SetStateAction<boolean>>;
  setCurrentPage: React.Dispatch<React.SetStateAction<number>>;
  hasAnyActiveFilter: boolean;
  onResetAllFilters: () => void;
  onOpenLedSpec: (targetLead: LeadItemDto | null) => void;
  onOpenImportModal: () => void;
  onOpenCreateModal: () => void;
  onOpenProductCatalogModal: () => void;
  onOpenPriceAlertDirectory: () => void;
}

export function LeadSummaryAndRemindersBar({
  user,
  canCreate,
  isReceivingLeads,
  onToggleReceivingStatus,
  exportHref,
  selectedLead,
  products,
  salesOptions,
  priceCheckAlerts,
  b2bSummaryCounts,
  reminderStats,
  unreceivedCount,
  overdueCount,
  viewMode,
  setViewMode,
  statusFilter,
  setStatusFilter,
  specialAlertFilter,
  setSpecialAlertFilter,
  reminderFilter,
  setReminderFilter,
  b2bHorizonFilter,
  setB2bHorizonFilter,
  sourceWebsiteFilter,
  setSourceWebsiteFilter,
  dateRangePreset,
  setDateRangePreset,
  customStartDate,
  setCustomStartDate,
  customEndDate,
  setCustomEndDate,
  searchQuery,
  setSearchQuery,
  missingProductOnly,
  setMissingProductOnly,
  salesIdFilter,
  setSalesIdFilter,
  productIdFilter,
  setProductIdFilter,
  overdueOnly,
  setOverdueOnly,
  unreceivedOnly,
  setUnreceivedOnly,
  validOnly,
  setValidOnly,
  setIncludeSpam,
  setCurrentPage,
  hasAnyActiveFilter,
  onResetAllFilters,
  onOpenLedSpec,
  onOpenImportModal,
  onOpenCreateModal,
  onOpenProductCatalogModal,
  onOpenPriceAlertDirectory,
}: LeadSummaryAndRemindersBarProps) {
  return (
    <>
      {/* C06: Sáu ô tổng hợp chuẩn BA (Tổng Lead hợp lệ + 5 trạng thái bán hàng; ghi rõ bao gồm/loại trừ; không đánh số 1..6) */}
      <section aria-label="Tổng hợp trạng thái Lead" className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() => {
            if (viewMode === 'reminders') setViewMode('table');
            setStatusFilter('all');
            setSpecialAlertFilter('none');
            setReminderFilter('none');
            setB2bHorizonFilter('all');
            setMissingProductOnly(false);
            setOverdueOnly(false);
            setUnreceivedOnly(false);
            setCurrentPage(1);
          }}
          className={`min-h-[104px] text-left rounded-[12px] p-3.5 border flex flex-col justify-between transition-colors shadow-2xs focus-visible:outline-2 focus-visible:outline-[#1E3A8A] ${
            viewMode !== 'reminders' &&
            statusFilter === 'all' &&
            specialAlertFilter === 'none' &&
            reminderFilter === 'none' &&
            b2bHorizonFilter === 'all' &&
            !missingProductOnly &&
            !overdueOnly &&
            !unreceivedOnly
              ? 'bg-blue-50/60 border-[#1E3A8A] ring-1 ring-[#1E3A8A]/20'
              : 'bg-white border-slate-200/90 hover:border-slate-300'
          }`}
        >
          <span className="text-xs font-medium text-slate-600 block">
            Tổng Lead trong bộ lọc
          </span>
          <span className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {b2bSummaryCounts.validTotal}
          </span>
          <span className="text-[11px] text-slate-500 mt-1 leading-snug">
            Đã trừ {b2bSummaryCounts.spamExcludedCount} spam
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (viewMode === 'reminders') setViewMode('table');
            setStatusFilter('new_lead');
            setSpecialAlertFilter('none');
            setReminderFilter('none');
            setB2bHorizonFilter('all');
            setOverdueOnly(false);
            setUnreceivedOnly(false);
            setCurrentPage(1);
          }}
          className={`min-h-[104px] text-left rounded-[12px] p-3.5 border flex flex-col justify-between transition-colors shadow-2xs focus-visible:outline-2 focus-visible:outline-[#1E3A8A] ${
            viewMode !== 'reminders' &&
            statusFilter === 'new_lead' &&
            specialAlertFilter === 'none' &&
            reminderFilter === 'none'
              ? 'bg-violet-50/60 border-violet-400 ring-1 ring-violet-500/20'
              : 'bg-white border-slate-200/90 hover:border-slate-300'
          }`}
        >
          <span className="text-xs font-medium text-slate-600 block">
            {PIPELINE_STATUS_LABELS.new_lead}
          </span>
          <span className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {b2bSummaryCounts.newLeadCount}
          </span>
          <span className="text-[11px] text-violet-700 font-medium mt-1">
            {unreceivedCount} chờ tiếp nhận
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (viewMode === 'reminders') setViewMode('table');
            setStatusFilter('quoting');
            setSpecialAlertFilter('none');
            setReminderFilter('none');
            setB2bHorizonFilter('all');
            setOverdueOnly(false);
            setUnreceivedOnly(false);
            setCurrentPage(1);
          }}
          className={`min-h-[104px] text-left rounded-[12px] p-3.5 border flex flex-col justify-between transition-colors shadow-2xs focus-visible:outline-2 focus-visible:outline-[#1E3A8A] ${
            viewMode !== 'reminders' &&
            statusFilter === 'quoting' &&
            specialAlertFilter === 'none' &&
            reminderFilter === 'none'
              ? 'bg-blue-50/60 border-blue-400 ring-1 ring-blue-500/20'
              : 'bg-white border-slate-200/90 hover:border-slate-300'
          }`}
        >
          <span className="text-xs font-medium text-slate-600 block">
            {PIPELINE_STATUS_LABELS.quoting}
          </span>
          <span className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {b2bSummaryCounts.quotingCount}
          </span>
          <span className="text-[11px] text-slate-500 mt-1">
            Đang lập báo giá
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (viewMode === 'reminders') setViewMode('table');
            setStatusFilter('quote_sent');
            setSpecialAlertFilter('none');
            setReminderFilter('none');
            setB2bHorizonFilter('all');
            setOverdueOnly(false);
            setUnreceivedOnly(false);
            setCurrentPage(1);
          }}
          className={`min-h-[104px] text-left rounded-[12px] p-3.5 border flex flex-col justify-between transition-colors shadow-2xs focus-visible:outline-2 focus-visible:outline-[#1E3A8A] ${
            viewMode !== 'reminders' &&
            statusFilter === 'quote_sent' &&
            specialAlertFilter === 'none' &&
            reminderFilter === 'none'
              ? 'bg-amber-50/60 border-amber-400 ring-1 ring-amber-500/20'
              : 'bg-white border-slate-200/90 hover:border-slate-300'
          }`}
        >
          <span className="text-xs font-medium text-slate-600 block">
            {PIPELINE_STATUS_LABELS.quote_sent}
          </span>
          <span className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {b2bSummaryCounts.quoteSentCount}
          </span>
          <span className="text-[11px] text-amber-800 font-medium mt-1">
            {overdueCount > 0 ? `${overdueCount} quá hạn >7 ngày` : 'Chờ phản hồi'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (viewMode === 'reminders') setViewMode('table');
            setStatusFilter('won');
            setSpecialAlertFilter('none');
            setReminderFilter('none');
            setB2bHorizonFilter('all');
            setOverdueOnly(false);
            setUnreceivedOnly(false);
            setCurrentPage(1);
          }}
          className={`min-h-[104px] text-left rounded-[12px] p-3.5 border flex flex-col justify-between transition-colors shadow-2xs focus-visible:outline-2 focus-visible:outline-[#1E3A8A] ${
            viewMode !== 'reminders' &&
            statusFilter === 'won' &&
            specialAlertFilter === 'none' &&
            reminderFilter === 'none'
              ? 'bg-emerald-50/60 border-emerald-400 ring-1 ring-emerald-500/20'
              : 'bg-white border-slate-200/90 hover:border-slate-300'
          }`}
        >
          <span className="text-xs font-medium text-slate-600 block">
            {PIPELINE_STATUS_LABELS.won}
          </span>
          <span className="text-2xl font-bold text-emerald-700 tabular-nums mt-1">
            {b2bSummaryCounts.wonCount}
          </span>
          <span className="text-[11px] text-slate-500 mt-1">
            Đã chốt
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (viewMode === 'reminders') setViewMode('table');
            setStatusFilter('lost');
            setSpecialAlertFilter('none');
            setReminderFilter('none');
            setB2bHorizonFilter('all');
            setOverdueOnly(false);
            setUnreceivedOnly(false);
            setCurrentPage(1);
          }}
          className={`min-h-[104px] text-left rounded-[12px] p-3.5 border flex flex-col justify-between transition-colors shadow-2xs focus-visible:outline-2 focus-visible:outline-[#1E3A8A] ${
            viewMode !== 'reminders' &&
            statusFilter === 'lost' &&
            specialAlertFilter === 'none' &&
            reminderFilter === 'none'
              ? 'bg-slate-100 border-slate-400'
              : 'bg-white border-slate-200/90 hover:border-slate-300'
          }`}
        >
          <span className="text-xs font-medium text-slate-600 block">
            {PIPELINE_STATUS_LABELS.lost}
          </span>
          <span className="text-2xl font-bold text-slate-700 tabular-nums mt-1">
            {b2bSummaryCounts.lostCount}
          </span>
          <span className="text-[11px] text-slate-500 mt-1">
            Đã đóng
          </span>
        </button>
      </section>

      {/* Toolbar 1 hàng trải sát 2 bên: Trái (Website · Thời gian · Chế độ xem) | Giữa (Xuất/Nhập Excel · Tạo Lead) | Phải (Tìm kiếm · Cần kiểm tra · Nhắc việc) */}
      <div className="rounded-[12px] bg-white text-slate-900 px-2.5 py-2 shadow-2xs border border-slate-200/90 flex flex-wrap 2xl:flex-nowrap items-center justify-between gap-1.5">
        {/* Cụm Trái: Bộ lọc phạm vi */}
        <div className="flex flex-wrap 2xl:flex-nowrap items-center gap-1.5 shrink-0">
          <select
            aria-label="Lọc theo website nguồn"
            value={sourceWebsiteFilter}
            onChange={(e) => {
              setSourceWebsiteFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="min-h-8 max-w-[146px] 2xl:max-w-[185px] px-2 rounded-[10px] border border-slate-200 bg-white text-xs font-semibold text-slate-700 truncate focus-visible:outline-2 focus-visible:outline-[#1E3A8A]"
          >
            <option value="all">Tất cả website</option>
            <option value="toantrung.com.vn">Website Toàn Trung (toantrung.com.vn)</option>
            <option value="bangled.vn">Chuyên trang Bảng LED (bangled.vn)</option>
            <option value="manhinhled.net.vn">Chuyên trang Màn hình LED (manhinhled.net.vn)</option>
            <option value="bangdientu.com.vn">Chuyên trang Bảng điện tử (bangdientu.com.vn)</option>
            <option value="__unresolved__">Chưa xác định website</option>
          </select>

          <StandardDateRangeDropdown
            preset={dateRangePreset}
            customStartDate={customStartDate}
            customEndDate={customEndDate}
            onChangePreset={(p) => {
              setDateRangePreset(p);
              setCustomStartDate('');
              setCustomEndDate('');
              setCurrentPage(1);
            }}
            onChangeCustomRange={(start, end) => {
              setCustomStartDate(start);
              setCustomEndDate(end);
              if (start || end) {
                setDateRangePreset('CUSTOM');
              }
              setCurrentPage(1);
            }}
            include90Days={true}
            size="sm"
          />

          {/* Danh sách / Kanban */}
          <div className="inline-flex rounded-[10px] border border-slate-200 bg-slate-100 p-0.5 shrink-0">
            <button
              type="button"
              aria-pressed={viewMode === 'table' && reminderFilter === 'none'}
              onClick={() => {
                setViewMode('table');
                setReminderFilter('none');
              }}
              className={`min-h-7 px-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition ${
                viewMode === 'table' && reminderFilter === 'none'
                  ? 'bg-white text-[#0F275C] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Danh sách</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'kanban'}
              onClick={() => {
                setViewMode('kanban');
                setReminderFilter('none');
              }}
              className={`min-h-7 px-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition ${
                viewMode === 'kanban'
                  ? 'bg-white text-[#0F275C] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Kanban aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Kanban</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'split'}
              onClick={() => {
                setViewMode('split');
                setReminderFilter('none');
              }}
              title="Chế độ Duyệt Liên Hoàn 2 Cột (Lướt nhanh bằng phím ↑/↓)"
              className={`min-h-7 px-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition ${
                viewMode === 'split'
                  ? 'bg-white text-[#0F275C] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Columns2 aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Duyệt 2 cột</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => onOpenLedSpec(selectedLead)}
            title="Lập Phiếu Đề Xuất Cấu Hình Kỹ Thuật Màn Hình LED B2B (Xuất Word/PDF)"
            className="min-h-8 px-2.5 rounded-[10px] border border-blue-200 bg-blue-50/75 hover:bg-blue-100 text-[#0F275C] text-xs font-semibold inline-flex items-center gap-1 transition whitespace-nowrap"
          >
            <Calculator aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Phiếu Kỹ thuật LED</span>
          </button>
        </div>

        {/* Cụm Giữa: Xuất/Nhập Excel + Tạo Lead */}
        <div className="flex items-center justify-center gap-1.5 shrink-0">
          {user?.roleCode === 'SALES' && (
            <button
              type="button"
              onClick={() => void onToggleReceivingStatus()}
              className={`min-h-8 px-2 rounded-[10px] border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                isReceivingLeads
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-slate-100 border-slate-200 text-slate-600'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isReceivingLeads ? 'bg-emerald-500' : 'bg-slate-400'
                }`}
              />
              <span>{isReceivingLeads ? 'Đang nhận' : 'Tạm ngưng'}</span>
            </button>
          )}

          {((user && hasBaPermission(user.roleCode, 'EXPORT_DATA')) || canCreate) && (
            <div className="inline-flex min-h-8 items-center rounded-[10px] border border-slate-200 bg-white overflow-hidden">
              {user && hasBaPermission(user.roleCode, 'EXPORT_DATA') && (
                <a
                  href={exportHref}
                  className="min-h-8 px-2.5 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <Download aria-hidden="true" className="w-3.5 h-3.5 text-slate-500" />
                  <span>{UI_VOCABULARY.actions.exportExcel}</span>
                </a>
              )}
              {user && hasBaPermission(user.roleCode, 'EXPORT_DATA') && canCreate && (
                <span className="h-4 w-px bg-slate-200" aria-hidden="true" />
              )}
              {canCreate && (
                <button
                  type="button"
                  onClick={onOpenImportModal}
                  className="min-h-8 px-2.5 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <FolderUp aria-hidden="true" className="w-3.5 h-3.5 text-slate-500" />
                  <span>{UI_VOCABULARY.actions.importExcel}</span>
                </button>
              )}
            </div>
          )}

          {canCreate && (
            <button
              type="button"
              onClick={onOpenCreateModal}
              className="min-h-8 px-2.5 rounded-[10px] bg-[#0F275C] hover:bg-[#1E3A8A] text-white text-xs font-semibold inline-flex items-center gap-1 shadow-2xs transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A8A]"
            >
              <Plus aria-hidden="true" className="w-3.5 h-3.5" />
              <span>{UI_VOCABULARY.actions.createLead}</span>
            </button>
          )}
          {user && hasBaPermission(user.roleCode, 'SYSTEM_USER_ADMIN') && (
            <button
              type="button"
              onClick={onOpenProductCatalogModal}
              className="min-h-8 px-2.5 rounded-[10px] border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-[#1E3A8A] text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              title="Quản lý danh mục sản phẩm & thêm nhóm sản phẩm mới (Dành cho Admin)"
            >
              <Layers aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Danh mục SP</span>
            </button>
          )}
        </div>

        {/* Cụm Phải: Cần kiểm tra + Nhắc việc (ô Tìm kiếm đã đặt duy nhất trên Topbar để tránh lặp 2 ô tìm kiếm) */}
        <div className="flex items-center gap-1.5 min-w-0">
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('tt-lead-search', { detail: '' }));
                }
              }}
              className="min-h-8 px-2.5 rounded-[10px] bg-blue-50 border border-blue-200 text-[#0F275C] text-xs font-semibold inline-flex items-center gap-1.5 max-w-[200px]"
            >
              <span className="truncate">Tìm: &ldquo;{searchQuery}&rdquo;</span>
              <span className="font-bold">×</span>
            </button>
          )}

          <button
            type="button"
            aria-pressed={specialAlertFilter !== 'none'}
            onClick={() => {
              setViewMode('table');
              setStatusFilter('all');
              setReminderFilter('none');
              setSpecialAlertFilter(specialAlertFilter === 'none' ? 'all_alerts' : 'none');
              setCurrentPage(1);
            }}
            className={`min-h-8 px-2 rounded-[10px] border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
              specialAlertFilter !== 'none'
                ? 'bg-amber-100 border-amber-400 text-amber-900'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-amber-50/50'
            }`}
          >
            <AlertTriangle aria-hidden="true" className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>{UI_VOCABULARY.qualityFlags.needsReview}</span>
            <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold tabular-nums">
              {b2bSummaryCounts.alertAllCount}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={reminderFilter !== 'none'}
            onClick={() => {
              setViewMode('table');
              setSpecialAlertFilter('none');
              setStatusFilter('all');
              setReminderFilter((prev) => (prev === 'none' ? 'all_reminders' : 'none'));
              setCurrentPage(1);
            }}
            className={`min-h-8 px-2 rounded-[10px] border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
              reminderFilter !== 'none'
                ? 'bg-rose-50 border-rose-300 text-rose-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Bell aria-hidden="true" className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            <span>Nhắc việc</span>
            <span className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold tabular-nums">
              {reminderStats.totalLeadsWithReminder}
            </span>
          </button>

          {missingProductOnly && (
            <button
              type="button"
              onClick={() => setMissingProductOnly(false)}
              className="min-h-8 px-2 rounded-[10px] bg-blue-50 border border-blue-200 text-[#1E3A8A] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Chưa gắn SP</span>
              <span>×</span>
            </button>
          )}
          {salesIdFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setSalesIdFilter('all')}
              className="min-h-8 px-2 rounded-[10px] bg-blue-50 border border-blue-200 text-[#1E3A8A] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>
                Sales:{' '}
                {salesIdFilter === 'unassigned'
                  ? 'Chưa phân bổ'
                  : salesOptions.find((s) => String(s.id) === salesIdFilter)?.fullName ||
                    `#${salesIdFilter}`}
              </span>
              <span>×</span>
            </button>
          )}
          {productIdFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setProductIdFilter('all')}
              className="min-h-8 px-2 rounded-[10px] bg-blue-50 border border-blue-200 text-[#1E3A8A] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>
                SP:{' '}
                {products.find((p) => String(p.id) === productIdFilter)?.productName ||
                  `#${productIdFilter}`}
              </span>
              <span>×</span>
            </button>
          )}
          {overdueOnly && (
            <button
              type="button"
              onClick={() => setOverdueOnly(false)}
              className="min-h-8 px-2 rounded-[10px] bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Quá hạn &gt;7 ngày</span>
              <span>×</span>
            </button>
          )}
          {unreceivedOnly && (
            <button
              type="button"
              onClick={() => setUnreceivedOnly(false)}
              className="min-h-8 px-2 rounded-[10px] bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Chờ tiếp nhận</span>
              <span>×</span>
            </button>
          )}
          {validOnly && (
            <button
              type="button"
              onClick={() => {
                setValidOnly(false);
                setIncludeSpam(true);
              }}
              className="min-h-8 px-2 rounded-[10px] bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Chỉ Lead hợp lệ (L2)</span>
              <span>×</span>
            </button>
          )}
          {hasAnyActiveFilter && (
            <button
              type="button"
              onClick={onResetAllFilters}
              className="min-h-8 px-2.5 rounded-[10px] border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
            >
              <span>Đặt lại bộ lọc</span>
            </button>
          )}
        </div>
      </div>

      {/* Khối Nhắc Việc Tự Động (4 quy tắc tự động: Chưa tiếp nhận, Lead đứng yên > 3 ngày, Báo giá chưa phản hồi 1d/1w/>1m, Đến lịch hẹn) */}
      {reminderFilter !== 'none' && (
        <div className="rounded-2xl bg-white border border-rose-200 p-4 space-y-3 shadow-xs animate-in fade-in duration-150">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 grid place-items-center">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display font-bold text-slate-900 text-sm">
                    Nhắc việc tự động
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-bold">
                    {reminderStats.totalLeadsWithReminder}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Các hồ sơ Lead cần xử lý theo quy tắc tự động (bấm từng thẻ để lọc danh sách bên dưới)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setReminderFilter('all_reminders');
                  setCurrentPage(1);
                }}
                className={`h-8 px-3 rounded-lg text-xs font-semibold transition ${
                  reminderFilter === 'all_reminders'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Tất cả nhắc việc ({reminderStats.totalLeadsWithReminder})
              </button>
              <button
                type="button"
                onClick={() => setReminderFilter('none')}
                className="h-8 px-2.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-900"
              >
                Đóng ×
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* 1. Chưa tiếp nhận */}
            <button
              type="button"
              onClick={() => {
                setReminderFilter(reminderFilter === 'unreceived' ? 'all_reminders' : 'unreceived');
                setCurrentPage(1);
              }}
              className={`text-left p-3.5 rounded-xl border transition flex items-start justify-between gap-2 ${
                reminderFilter === 'unreceived'
                  ? 'bg-rose-50 border-rose-400 ring-2 ring-rose-500/20'
                  : 'bg-rose-50/40 border-rose-200/80 hover:border-rose-300'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-rose-100 text-rose-600 grid place-items-center shrink-0 mt-0.5">
                  <UserCheck className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <span className="font-bold text-slate-900 text-xs sm:text-sm block">
                    Chưa tiếp nhận
                  </span>
                  <span className="text-[11px] text-slate-600 block mt-0.5">
                    Lead mới quá 2 giờ chưa xác nhận tiếp nhận
                  </span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-xs font-bold shrink-0">
                {reminderStats.unreceived}
              </span>
            </button>

            {/* 2. Lead đứng yên */}
            <button
              type="button"
              onClick={() => {
                setReminderFilter(
                  reminderFilter === 'stagnant_3d' ? 'all_reminders' : 'stagnant_3d',
                );
                setCurrentPage(1);
              }}
              className={`text-left p-3.5 rounded-xl border transition flex items-start justify-between gap-2 ${
                reminderFilter === 'stagnant_3d'
                  ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-500/20'
                  : 'bg-amber-50/40 border-amber-200/80 hover:border-amber-300'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 grid place-items-center shrink-0 mt-0.5">
                  <Clock className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <span className="font-bold text-slate-900 text-xs sm:text-sm block">
                    Lead đứng yên
                  </span>
                  <span className="text-[11px] text-slate-600 block mt-0.5">
                    Không có tiến triển &gt; 3 ngày
                  </span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-xs font-bold shrink-0">
                {reminderStats.stagnant3d}
              </span>
            </button>

            {/* 3. Báo giá chưa phản hồi */}
            <button
              type="button"
              onClick={() => {
                setReminderFilter(
                  reminderFilter === 'quote_unresponded' ? 'all_reminders' : 'quote_unresponded',
                );
                setCurrentPage(1);
              }}
              className={`text-left p-3.5 rounded-xl border transition flex items-start justify-between gap-2 ${
                reminderFilter === 'quote_unresponded'
                  ? 'bg-blue-50 border-blue-400 ring-2 ring-blue-500/20'
                  : 'bg-blue-50/40 border-blue-200/80 hover:border-blue-300'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-blue-100 text-[#1E3A8A] grid place-items-center shrink-0 mt-0.5">
                  <Send className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <span className="font-bold text-slate-900 text-xs sm:text-sm block">
                    Báo giá chưa phản hồi
                  </span>
                  <span className="text-[11px] text-slate-600 block mt-0.5">
                    Đã gửi báo giá: 1 ngày ({reminderStats.quote1d}) · 1 tuần ({reminderStats.quote7d}) · &gt; 1 tháng ({reminderStats.quote30d})
                  </span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-xs font-bold shrink-0">
                {reminderStats.quoteUnresponded}
              </span>
            </button>

            {/* 4. Đến lịch hẹn */}
            <button
              type="button"
              onClick={() => {
                setReminderFilter(
                  reminderFilter === 'scheduled_due' ? 'all_reminders' : 'scheduled_due',
                );
                setCurrentPage(1);
              }}
              className={`text-left p-3.5 rounded-xl border transition flex items-start justify-between gap-2 ${
                reminderFilter === 'scheduled_due'
                  ? 'bg-violet-50 border-violet-400 ring-2 ring-violet-500/20'
                  : 'bg-violet-50/40 border-violet-200/80 hover:border-violet-300'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-violet-100 text-violet-700 grid place-items-center shrink-0 mt-0.5">
                  <Calendar className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <span className="font-bold text-slate-900 text-xs sm:text-sm block">
                    Đến lịch hẹn
                  </span>
                  <span className="text-[11px] text-slate-600 block mt-0.5">
                    Có lịch chăm sóc &amp; theo dõi dự án B2B
                  </span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-violet-600 text-white text-xs font-bold shrink-0">
                {reminderStats.scheduledDue}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Sub-Filter Bar khi chọn ô Trùng / Spam / Quay lại */}
      {specialAlertFilter !== 'none' && (
        <div className="rounded-xl bg-amber-50/70 border border-amber-200/90 p-3 flex flex-wrap items-center justify-between gap-2.5 shadow-2xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-amber-900 mr-1 inline-flex items-center gap-1">
              <ShieldAlert className="w-4 h-4 text-amber-700" />
              Bộ lọc Trùng &amp; Cảnh báo:
            </span>
            <button
              type="button"
              onClick={() => {
                setSpecialAlertFilter('all_alerts');
                setCurrentPage(1);
              }}
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 ${
                specialAlertFilter === 'all_alerts'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>Tất cả ({b2bSummaryCounts.alertAllCount})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSpecialAlertFilter('active_dup');
                setCurrentPage(1);
              }}
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 ${
                specialAlertFilter === 'active_dup'
                  ? 'bg-amber-600 text-white shadow-2xs'
                  : 'bg-white border border-amber-300 text-amber-900 hover:bg-amber-50'
              }`}
            >
              <span>⚠️ Cảnh báo trùng Lead ({b2bSummaryCounts.activeDupCount})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSpecialAlertFilter('won_returning');
                setCurrentPage(1);
              }}
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 ${
                specialAlertFilter === 'won_returning'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50'
              }`}
            >
              <span>💎 Khách cũ quay lại · Đã mua ({b2bSummaryCounts.wonReturningCount})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSpecialAlertFilter('lost_returning');
                setCurrentPage(1);
              }}
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 ${
                specialAlertFilter === 'lost_returning'
                  ? 'bg-sky-600 text-white shadow-2xs'
                  : 'bg-white border border-sky-300 text-sky-800 hover:bg-sky-50'
              }`}
            >
              <span>🔄 Khách quay lại hỏi mua · Chưa chốt ({b2bSummaryCounts.lostReturningCount})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSpecialAlertFilter('spam_probe');
                setCurrentPage(1);
              }}
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition inline-flex items-center gap-1.5 ${
                specialAlertFilter === 'spam_probe'
                  ? 'bg-rose-600 text-white shadow-2xs'
                  : 'bg-white border border-rose-300 text-rose-800 hover:bg-rose-50'
              }`}
            >
              <span>🚫 Spam / Số ảo / Nghi dò giá ({b2bSummaryCounts.spamProbeCount})</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenPriceAlertDirectory}
              className="h-8 px-3 rounded-lg bg-white hover:bg-orange-50 border border-orange-300 text-orange-800 text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-orange-600" />
              <span>
                Sổ đen Nghi dò giá ({priceCheckAlerts.filter((a) => a.status === 'ACTIVE').length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSpecialAlertFilter('none')}
              className="h-8 px-2.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              Đóng lọc ×
            </button>
          </div>
        </div>
      )}
    </>
  );
}
