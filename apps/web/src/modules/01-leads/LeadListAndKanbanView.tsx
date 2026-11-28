'use client';

import React from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Crown,
  FolderPlus,
  Phone,
} from 'lucide-react';
import {
  CONTACT_CHANNEL_LABELS,
  PIPELINE_STATUSES,
  PIPELINE_STATUS_LABELS,
  UI_VOCABULARY,
  formatContactChannelClean,
  formatLeadLocationLabel,
  type LeadItemDto,
  type PriceCheckAlertDto,
} from '@toantrung/contracts';
import {
  KANBAN_COLUMN_THEMES,
  STATUS_BADGE_STYLES,
  STATUS_ROW_ACCENTS,
  evaluateLeadFraudCriteria,
  formatCompactLeadCode,
  getB2bFollowUpHorizon,
  type FraudEvaluationResult,
} from './leads-helpers';

export interface LeadListAndKanbanViewProps {
  mode: 'table' | 'kanban';
  leads: LeadItemDto[];
  displayedLeads: LeadItemDto[];
  paginatedLeads: LeadItemDto[];
  priceCheckAlerts: PriceCheckAlertDto[];
  fraudByLeadId: Map<number, FraudEvaluationResult>;
  safePage: number;
  pageSize: number;
  totalPages: number;
  totalFilteredCount: number;
  setPageSize: React.Dispatch<React.SetStateAction<number>>;
  setCurrentPage: React.Dispatch<React.SetStateAction<number>>;
  onOpenLeadDetail: (leadId: number) => void;
  onSelectLeadDirect: (leadId: number) => void;
  onOpenInvestigative: (lead: LeadItemDto) => void;
  selectionEnabled?: boolean;
  selectedLeadIds?: number[];
  onToggleLeadSelect?: (leadId: number) => void;
  onToggleSelectAllVisible?: (leadIds: number[]) => void;
}

export function LeadListAndKanbanView({
  mode,
  leads,
  displayedLeads,
  paginatedLeads,
  priceCheckAlerts,
  fraudByLeadId,
  safePage,
  pageSize,
  totalPages,
  totalFilteredCount,
  setPageSize,
  setCurrentPage,
  onOpenLeadDetail,
  onSelectLeadDirect,
  onOpenInvestigative,
  selectionEnabled = false,
  selectedLeadIds = [],
  onToggleLeadSelect,
  onToggleSelectAllVisible,
}: LeadListAndKanbanViewProps) {
  const selectedIdSet = React.useMemo(() => new Set(selectedLeadIds), [selectedLeadIds]);
  const visibleIds = React.useMemo(() => paginatedLeads.map((l) => l.id), [paginatedLeads]);
  const allVisibleSelected =
    selectionEnabled &&
    visibleIds.length > 0 &&
    visibleIds.every((id) => selectedIdSet.has(id));
  const someVisibleSelected =
    selectionEnabled &&
    !allVisibleSelected &&
    visibleIds.some((id) => selectedIdSet.has(id));
  if (mode === 'table') {
    return (
      <>
        {/* Mobile Card-View Alternative (< 768px) */}
        <div className="md:hidden space-y-2.5">
          {paginatedLeads.map((lead) => {
            const cleanDigits = lead.phone.replace(/\D/g, '');
            const fraud =
              fraudByLeadId.get(lead.id) || evaluateLeadFraudCriteria(lead, leads, priceCheckAlerts);
            const primaryProduct = lead.products[0];
            const extraProductsCount = Math.max(0, lead.products.length - 1);

            return (
              <div
                key={lead.id}
                onClick={() => onSelectLeadDirect(lead.id)}
                className={`rounded-2xl border p-3.5 shadow-xs transition active:scale-[0.99] space-y-2.5 ${
                  lead.spamStatus !== 'NONE'
                    ? 'bg-red-50/70 border-red-300 border-l-4 border-l-red-600'
                    : `bg-white border-slate-200/90 ${STATUS_ROW_ACCENTS[lead.pipelineStatus]}`
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-slate-900 text-sm truncate">
                      {(lead.companyName || lead.contactName || 'Khách hàng mới').replace(
                        /\s*\(nghi (dò|khảo) giá\)/i,
                        '',
                      )}
                    </h3>
                    <p className="text-[13px] text-slate-600 truncate mt-0.5">
                      {lead.projectName ? `Dự án: ${lead.projectName}` : 'Chưa cập nhật tên dự án'}
                    </p>
                    <span className="font-mono text-xs text-slate-500 mt-0.5 block">
                      Mã hồ sơ: {lead.leadCode}
                    </span>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg border text-xs shrink-0 ${
                      STATUS_BADGE_STYLES[lead.pipelineStatus]
                    }`}
                  >
                    {PIPELINE_STATUS_LABELS[lead.pipelineStatus]}
                  </span>
                </div>

                {/* Separated Warning Badges */}
                <div className="flex flex-wrap gap-1.5">
                  {lead.spamStatus !== 'NONE' &&
                    !(
                      fraud.hasPriceProbeBehavior &&
                      lead.spamStatus === 'PENDING_REVIEW' &&
                      (!lead.spamReason ||
                        lead.spamReason.toLowerCase().includes('khảo giá') ||
                        lead.spamReason.toLowerCase().includes('dò giá'))
                    ) && (
                      <span className="px-2 py-0.5 rounded-md bg-red-600 text-white text-xs font-semibold inline-flex items-center gap-1">
                        <Ban className="w-3 h-3" />
                        Spam · {lead.spamStatus === 'CONFIRMED' ? 'Đã xác nhận' : 'Chờ duyệt'}
                      </span>
                    )}
                  {fraud.hasPriceProbeBehavior && (
                    <span className="px-2 py-0.5 rounded-md bg-orange-50 border border-orange-200 text-orange-800 text-xs font-semibold">
                      Nghi dò giá
                    </span>
                  )}
                  {(lead.isDuplicateAlert || fraud.hasDuplicatePhone || fraud.duplicateProjectName) && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                      Trùng lặp ({fraud.duplicateProjectName ? 'Dự án' : 'SĐT'})
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700">
                  <div className="flex items-center gap-1.5 font-mono font-semibold text-slate-900">
                    <Phone className="w-4 h-4 text-[#1E3A8A]" />
                    <span>{lead.phone}</span>
                  </div>
                  <span className="text-xs text-slate-500">
                    Sales: <strong className="text-slate-800">{lead.assignedSalesName || 'Chưa giao'}</strong>
                  </span>
                </div>

                {/* Main Product + +N Indicator */}
                {primaryProduct && (
                  <div className="flex items-center gap-1.5">
                    <span className="px-2.5 py-1 rounded-md bg-blue-50 text-[#1E3A8A] border border-blue-200 text-xs font-medium truncate">
                      {primaryProduct.productName}
                    </span>
                    {extraProductsCount > 0 && (
                      <span className="px-2 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold shrink-0">
                        +{extraProductsCount}
                      </span>
                    )}
                  </div>
                )}

                {!lead.isAnonymized && cleanDigits.length >= 9 && (
                  <div
                    className="pt-2.5 border-t border-slate-100 flex items-center justify-end gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <a
                      href={`tel:${cleanDigits}`}
                      className="h-8 px-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Gọi</span>
                    </a>
                    <a
                      href={`https://zalo.me/${cleanDigits}`}
                      target="_blank"
                      rel="noreferrer"
                      className="h-8 px-2.5 rounded-xl bg-blue-50 border border-blue-200 text-[#1E3A8A] text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <span>Zalo</span>
                    </a>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Bảng 7 cột gọn (Khách hàng / dự án · Liên hệ & nguồn · Sản phẩm · Trạng thái / lịch theo dõi · Sales phụ trách · Ngày nhận · Thao tác) */}
        <div className="hidden md:block bg-white border border-slate-200/90 rounded-[12px] overflow-hidden shadow-2xs">
          <div
            tabIndex={0}
            role="region"
            aria-label="Bảng danh sách Lead"
            className="overflow-x-auto"
          >
            <table className="w-full min-w-[980px] xl:min-w-0 xl:table-fixed text-left border-collapse text-sm">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 text-xs font-semibold sticky top-0 z-10">
                <tr>
                  {selectionEnabled && (
                    <th scope="col" className="py-2.5 pl-3 pr-1 w-[40px]">
                      <input
                        type="checkbox"
                        aria-label="Chọn tất cả hồ sơ trên trang này"
                        checked={allVisibleSelected}
                        ref={(el) => {
                          if (el) el.indeterminate = someVisibleSelected;
                        }}
                        onChange={() => onToggleSelectAllVisible?.(visibleIds)}
                        className="w-4 h-4 rounded border-slate-300 text-[#1E3A8A] focus:ring-[#1E3A8A] cursor-pointer"
                      />
                    </th>
                  )}
                  <th scope="col" className="py-2.5 px-3 w-[25%]">Khách hàng / dự án</th>
                  <th scope="col" className="py-2.5 px-2.5 w-[15%]">Liên hệ &amp; nguồn</th>
                  <th scope="col" className="py-2.5 px-2.5 w-[15%]">Sản phẩm</th>
                  <th scope="col" className="py-2.5 px-2.5 w-[16%]">Trạng thái / lịch theo dõi</th>
                  <th scope="col" className="py-2.5 px-2.5 w-[13%]">Sales phụ trách</th>
                  <th scope="col" className="py-2.5 px-2 w-[92px]">Ngày nhận</th>
                  <th scope="col" className="py-2.5 px-3 text-right w-[128px]">Liên hệ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedLeads.length === 0 ? (
                  <tr>
                    <td
                      colSpan={selectionEnabled ? 8 : 7}
                      className="py-12 px-4 text-center text-slate-500 text-sm"
                    >
                      Không có hồ sơ Lead nào khớp bộ lọc đang chọn.
                    </td>
                  </tr>
                ) : (
                  paginatedLeads.map((lead) => {
                    const cleanDigits = lead.phone.replace(/\D/g, '');
                    const fraud =
                      fraudByLeadId.get(lead.id) ||
                      evaluateLeadFraudCriteria(lead, leads, priceCheckAlerts);
                    const primaryProduct = lead.products[0];
                    const extraProducts = lead.products.slice(1);
                    const horizon = getB2bFollowUpHorizon(lead);

                    const isPriceShoppingReasonOnly =
                      fraud.hasPriceProbeBehavior &&
                      lead.spamStatus === 'PENDING_REVIEW' &&
                      (!lead.spamReason ||
                        lead.spamReason.toLowerCase().includes('khảo giá') ||
                        lead.spamReason.toLowerCase().includes('dò giá'));
                    const showSpamBadge = lead.spamStatus !== 'NONE' && !isPriceShoppingReasonOnly;

                    // C06: Không lặp tên khách hàng ở nhiều cột
                    const hasCompany = Boolean(lead.companyName && lead.companyName.trim());
                    const primaryCustomerLabel = (
                      lead.companyName ||
                      lead.contactName ||
                      'Khách hàng chưa cập nhật tên'
                    ).replace(/\s*\(nghi (dò|khảo) giá\)/i, '');

                    const secondaryProjectLine = lead.projectName
                      ? lead.projectName
                      : lead.province || lead.hcmDistrict
                        ? formatLeadLocationLabel(lead)
                        : null;

                    // Nhãn cảnh báo chất lượng gọn, đúng mức đã xác minh (C03 & C06)
                    let qualityBadge: { label: string; className: string } | null = null;
                    if (showSpamBadge) {
                      qualityBadge = {
                        label: UI_VOCABULARY.qualityFlags.suspectedSpam,
                        className: 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100',
                      };
                    } else if (
                      fraud.duplicateScenario === 'SCENARIO_1_ACTIVE_DUP' ||
                      fraud.duplicateScenario === 'SCENARIO_3_MULTI_CONTRACTOR' ||
                      (fraud.duplicateScenario === 'NONE' && (lead.isDuplicateAlert || fraud.hasDuplicatePhone))
                    ) {
                      qualityBadge = {
                        label: UI_VOCABULARY.qualityFlags.suspectedDuplicate,
                        className: 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100',
                      };
                    } else if (
                      fraud.duplicateScenario === 'SCENARIO_2_WON_RETURNING' ||
                      fraud.duplicateScenario === 'SCENARIO_2_LOST_RETURNING'
                    ) {
                      qualityBadge = {
                        label: UI_VOCABULARY.qualityFlags.returningCustomer,
                        className: 'bg-sky-50 border-sky-200 text-sky-800 hover:bg-sky-100',
                      };
                    } else if (
                      fraud.hasPriceProbeBehavior ||
                      lead.hasMissingSubjectContent ||
                      !lead.isPhoneNormalized
                    ) {
                      qualityBadge = {
                        label: UI_VOCABULARY.qualityFlags.needsReview,
                        className: 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100',
                      };
                    }

                    const mktChannel =
                      lead.tracking?.marketingSource &&
                      lead.tracking.marketingSource !== 'Chưa xác định'
                        ? lead.tracking.marketingSource
                        : null;
                    const webShort = lead.sourceWebsite
                      ? lead.sourceWebsite.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/.*$/, '')
                      : null;
                    const compactSourceLabel = webShort
                      ? mktChannel
                        ? `Web ${webShort} · ${mktChannel}`
                        : `Web ${webShort}`
                      : lead.contactChannel === 'zalo'
                        ? 'Zalo'
                        : lead.contactChannel === 'hotline'
                          ? 'SĐT / Hotline'
                          : lead.contactChannel === 'email'
                            ? 'Email'
                            : lead.contactChannel === 'fanpage'
                              ? 'Fanpage'
                              : lead.contactChannel === 'google_lead_form'
                                ? 'Form Google Ads'
                                : lead.contactChannel === 'form_web'
                                  ? 'Biểu mẫu web'
                                  : mktChannel || formatContactChannelClean(lead.contactChannel);
                    const receivedDateObj = new Date(lead.createdAt || lead.contactedAt);

                    const isRowSelected = selectionEnabled && selectedIdSet.has(lead.id);

                    return (
                      <tr
                        key={lead.id}
                        onClick={() => onOpenLeadDetail(lead.id)}
                        className={`group cursor-pointer transition-colors min-h-[68px] ${
                          isRowSelected ? 'bg-blue-50/70' : 'hover:bg-blue-50/45'
                        } ${STATUS_ROW_ACCENTS[lead.pipelineStatus]}`}
                      >
                        {selectionEnabled && (
                          <td
                            className="py-3 pl-3 pr-1 align-middle"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              aria-label={`Chọn hồ sơ ${lead.leadCode}`}
                              checked={isRowSelected}
                              onChange={() => onToggleLeadSelect?.(lead.id)}
                              className="w-4 h-4 rounded border-slate-300 text-[#1E3A8A] focus:ring-[#1E3A8A] cursor-pointer"
                            />
                          </td>
                        )}
                        {/* Cột 1: Khách hàng / dự án + dấu hiệu Nghi trùng / Quay lại ngay tại tên khách & mã gọn */}
                        <th scope="row" className={`sticky start-0 z-[1] bg-white group-hover:bg-blue-50/45 py-3 px-3 align-middle font-normal ${STATUS_ROW_ACCENTS[lead.pipelineStatus]}`}>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenLeadDetail(lead.id);
                              }}
                              className="font-semibold text-slate-900 group-hover:text-[#1E3A8A] hover:underline truncate text-left block focus-visible:outline-2 focus-visible:outline-[#1E3A8A]"
                            >
                              {primaryCustomerLabel}
                            </button>
                            {qualityBadge && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenInvestigative(lead);
                                }}
                                className={`inline-flex items-center whitespace-nowrap gap-1 shrink-0 min-h-5 px-2 py-0.5 rounded-full border text-[11px] font-semibold transition-colors ${qualityBadge.className}`}
                              >
                                <AlertTriangle aria-hidden="true" className="w-3 h-3 shrink-0" />
                                <span>{qualityBadge.label}</span>
                              </button>
                            )}
                          </div>
                          {secondaryProjectLine ? (
                            <div className="text-xs text-slate-600 truncate max-w-full mt-0.5">
                              {secondaryProjectLine}
                            </div>
                          ) : lead.hasMissingSubjectContent ? (
                            <div className="text-[11px] text-amber-700 truncate max-w-full mt-0.5">
                              Thiếu tiêu đề nội dung biểu mẫu
                            </div>
                          ) : null}
                          <div
                            className="text-[11px] font-mono text-slate-500 truncate max-w-full mt-0.5"
                            title={`Mã hồ sơ đầy đủ: ${lead.leadCode}`}
                          >
                            {formatCompactLeadCode(lead.leadCode)}
                          </div>
                        </th>

                        {/* Cột 2: Liên hệ & Nguồn gộp gọn (SĐT + Web toantrung.com.vn / bangled.vn / Zalo / SĐT...) */}
                        <td className="py-3 px-2.5 align-middle">
                          <div className="font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            {lead.phone}
                          </div>
                          {hasCompany && lead.contactName && (
                            <div className="text-xs text-slate-600 truncate max-w-full mt-0.5">
                              {lead.contactName}
                            </div>
                          )}
                          <div
                            className="inline-flex items-center mt-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-medium max-w-full truncate"
                            title={compactSourceLabel}
                          >
                            {compactSourceLabel}
                          </div>
                        </td>

                        {/* Cột 3: Sản phẩm ("Chưa phân loại" thay câu dài lặp) */}
                        <td className="py-3 px-2.5 align-middle">
                          {primaryProduct ? (
                            <div className="flex items-center gap-1 flex-wrap">
                              <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#1E3A8A] border border-blue-200/80 text-xs font-medium truncate max-w-full">
                                {primaryProduct.productName}
                              </span>
                              {extraProducts.length > 0 && (
                                <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold">
                                  +{extraProducts.length}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">
                              {UI_VOCABULARY.fallbacks.unclassified}
                            </span>
                          )}
                        </td>

                        {/* Cột 4: Trạng thái / lịch theo dõi */}
                        <td className="py-3 px-2.5 align-middle">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center whitespace-nowrap min-h-6 px-2.5 py-0.5 rounded-full border text-xs ${STATUS_BADGE_STYLES[lead.pipelineStatus]}`}
                            >
                              {PIPELINE_STATUS_LABELS[lead.pipelineStatus]}
                            </span>
                          </div>
                          {horizon.scheduledDate ? (
                            <div className="text-[11px] text-slate-500 mt-1">
                              Hẹn liên hệ: {horizon.scheduledDate}
                            </div>
                          ) : lead.isQuoteOverdue7Days ? (
                            <div className="text-[11px] text-amber-700 font-medium mt-1">
                              Báo giá quá 7 ngày chưa phản hồi
                            </div>
                          ) : null}
                        </td>

                        {/* Cột 5: Sales phụ trách */}
                        <td className="py-3 px-2.5 align-middle">
                          <div className="text-xs font-semibold text-slate-900 truncate max-w-full">
                            {lead.assignedSalesName || 'Chưa phân bổ'}
                          </div>
                          <div className="mt-0.5">
                            {lead.receivedConfirmedAt ? (
                              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                                <CheckCircle2 aria-hidden="true" className="w-3 h-3 shrink-0" />
                                <span>{UI_VOCABULARY.acceptanceStatus.accepted}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 font-medium">
                                <Clock aria-hidden="true" className="w-3 h-3 shrink-0" />
                                <span>{UI_VOCABULARY.acceptanceStatus.pending}</span>
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Cột 6: Ngày nhận */}
                        <td className="py-3 px-2 align-middle whitespace-nowrap tabular-nums">
                          <div className="text-xs font-medium text-slate-800">
                            {receivedDateObj.toLocaleDateString('vi-VN')}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {receivedDateObj.toLocaleTimeString('vi-VN', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </td>

                        {/* Cột 7: Liên hệ nhanh */}
                        <td
                          className="py-3 px-2.5 align-middle text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {!lead.isAnonymized && cleanDigits.length >= 9 ? (
                            <div className="inline-flex items-center justify-end gap-1">
                              <a
                                href={`tel:${cleanDigits}`}
                                aria-label={`Gọi ${lead.phone}`}
                                className="min-h-8 px-1.5 rounded-lg bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 border border-slate-200 text-xs font-medium inline-flex items-center gap-1 transition-colors"
                              >
                                <Phone aria-hidden="true" className="w-3 h-3" />
                                <span>Gọi</span>
                              </a>
                              <a
                                href={`https://zalo.me/${cleanDigits}`}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`Mở Zalo ${lead.phone}`}
                                className="min-h-8 px-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-[#1E3A8A] border border-slate-200 text-xs font-medium inline-flex items-center transition-colors"
                              >
                                <span>Zalo</span>
                              </a>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Phân trang mặc định 20 dòng/trang */}
          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-3">
              <span>
                Hiển thị{' '}
                <strong className="text-slate-900 tabular-nums">
                  {displayedLeads.length === 0 ? 0 : (safePage - 1) * pageSize + 1}
                </strong>
                –
                <strong className="text-slate-900 tabular-nums">
                  {Math.min(safePage * pageSize, displayedLeads.length)}
                </strong>{' '}
                trong tổng số{' '}
                <strong className="text-[#1E3A8A] tabular-nums">{totalFilteredCount}</strong> Lead
              </span>

              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                <span>Mỗi trang:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="min-h-7 px-2 rounded-lg border border-slate-200 bg-white text-slate-800 font-semibold"
                >
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </label>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="min-h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 font-semibold text-slate-700 disabled:opacity-40"
              >
                Trang trước
              </button>
              <span className="px-2.5 py-1 font-semibold text-slate-700 tabular-nums">
                Trang {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="min-h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 font-semibold text-slate-700 disabled:opacity-40"
              >
                Trang sau
              </button>
            </div>
          </div>
        </div>
      </>
    );
  }

  /* UI-04: Standardized Kanban 5-Column View with Distinct Color Themes */
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 pb-3">
      {PIPELINE_STATUSES.map((statusKey) => {
        const colLeads = displayedLeads.filter((l) => l.pipelineStatus === statusKey);
        const theme = KANBAN_COLUMN_THEMES[statusKey];
        return (
          <div
            key={statusKey}
            className={`min-w-0 border rounded-2xl p-3 flex flex-col gap-2.5 min-h-[520px] ${theme.wrap}`}
          >
            <div
              className={`flex items-center justify-between px-3 py-2 rounded-xl ${theme.headerBg}`}
            >
              <span className="text-sm font-extrabold">
                {PIPELINE_STATUS_LABELS[statusKey]}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold shadow-2xs ${theme.badge}`}
              >
                {colLeads.length}
              </span>
            </div>

            <div className="space-y-2.5 flex-1 flex flex-col">
              {colLeads.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-slate-400 border border-dashed border-slate-300/80 rounded-xl bg-white/60">
                  <FolderPlus className="w-8 h-8 text-slate-300 mb-1.5" />
                  <p className="text-sm font-semibold text-slate-500">Chưa có hồ sơ</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Không có Lead ở giai đoạn này
                  </p>
                </div>
              ) : (
                colLeads.map((lead) => {
                  const primaryProduct = lead.products[0];
                  const extraCount = Math.max(0, lead.products.length - 1);
                  const fraud =
                    fraudByLeadId.get(lead.id) ||
                    evaluateLeadFraudCriteria(lead, leads, priceCheckAlerts);
                  const isPriceShoppingReasonOnly =
                    fraud.hasPriceProbeBehavior &&
                    lead.spamStatus === 'PENDING_REVIEW' &&
                    (!lead.spamReason ||
                      lead.spamReason.toLowerCase().includes('khảo giá') ||
                      lead.spamReason.toLowerCase().includes('dò giá'));
                  const showSpamBadge = lead.spamStatus !== 'NONE' && !isPriceShoppingReasonOnly;

                  return (
                    <div
                      key={lead.id}
                      onClick={() => onSelectLeadDirect(lead.id)}
                      className={`cursor-pointer rounded-xl p-3.5 border shadow-2xs hover:shadow-md transition-all flex flex-col justify-between min-h-[172px] ${
                        showSpamBadge
                          ? 'bg-red-50/70 border-red-300 border-l-4 border-l-red-600 hover:border-red-500'
                          : `bg-white border-slate-200/90 ${STATUS_ROW_ACCENTS[lead.pipelineStatus]} hover:border-[#1E3A8A]`
                      }`}
                    >
                      {/* Card Region 1: Header (Code & Contact Channel) */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-[#1E3A8A]">
                            {lead.leadCode}
                          </span>
                          <span className="text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">
                            {CONTACT_CHANNEL_LABELS[lead.contactChannel]}
                          </span>
                        </div>

                        {/* Card Region 2: Primary Customer & Secondary Project */}
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 line-clamp-1">
                            {(lead.companyName || lead.contactName || lead.phone).replace(
                              /\s*\(nghi (dò|khảo) giá\)/i,
                              '',
                            )}
                          </h3>
                          <p className="text-xs text-slate-600 line-clamp-1 mt-0.5 min-h-[16px]">
                            {lead.projectName
                              ? `Dự án: ${lead.projectName}`
                              : formatLeadLocationLabel(lead)}
                          </p>
                        </div>

                        {/* Card Region 3: Product + Warnings */}
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          {fraud.isCustomerWonVIP && (
                            <span className="text-xs px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 font-extrabold inline-flex items-center gap-1 shadow-2xs">
                              <Crown className="w-3 h-3 fill-slate-950 text-slate-950" />
                              <span>VIP ĐÃ MUA</span>
                            </span>
                          )}
                          {primaryProduct && (
                            <span className="text-xs px-2 py-0.5 rounded-md bg-blue-50 text-[#1E3A8A] border border-blue-200/80 font-semibold truncate max-w-[190px]">
                              {primaryProduct.productName}
                            </span>
                          )}
                          {extraCount > 0 && (
                            <span className="text-xs px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 font-bold">
                              +{extraCount}
                            </span>
                          )}
                          {showSpamBadge && (
                            <span className="text-xs px-2 py-0.5 rounded-md bg-red-600 text-white font-semibold inline-flex items-center gap-1">
                              <Ban className="w-3 h-3" />
                              Spam
                            </span>
                          )}
                          {fraud.hasPriceProbeBehavior && (
                            <span className="text-xs px-2 py-0.5 rounded-md bg-orange-50 text-orange-800 border border-orange-200 font-semibold">
                              Nghi dò giá
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Card Region 4: Aligned Footer */}
                      <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="truncate font-semibold text-slate-700">
                          {lead.assignedSalesName || 'Chưa phân bổ'}
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-[#1E3A8A]">
                          <span>Chi tiết</span>
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
