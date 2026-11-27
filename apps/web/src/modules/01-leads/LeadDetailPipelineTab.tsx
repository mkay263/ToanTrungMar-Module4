'use client';

import React from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Ban,
  Calendar,
  Layers,
  Pencil,
  RefreshCw,
  ShieldAlert,
  Star,
  UserCheck,
} from 'lucide-react';
import {
  PIPELINE_STATUSES,
  PIPELINE_STATUS_LABELS,
  REASSIGN_REASONS,
  SPAM_REASONS,
  type LeadItemDto,
  type PipelineStatus,
  type SalesAssigneeOptionDto,
} from '@toantrung/contracts';
import { STATUS_BADGE_STYLES, type FraudEvaluationResult } from './leads-helpers';

export interface LeadDetailPipelineTabProps {
  selectedLead: LeadItemDto;
  selectedFraud: FraudEvaluationResult;
  canEditSelectedLead: boolean;
  canReassign: boolean;
  submitting: boolean;
  targetStatus: PipelineStatus;
  setTargetStatus: React.Dispatch<React.SetStateAction<PipelineStatus>>;
  statusReason: string;
  setStatusReason: React.Dispatch<React.SetStateAction<string>>;
  statusNote: string;
  setStatusNote: React.Dispatch<React.SetStateAction<string>>;
  markQuoteResponded: boolean;
  setMarkQuoteResponded: React.Dispatch<React.SetStateAction<boolean>>;
  bypassPriceCheckConfirmed: boolean;
  setBypassPriceCheckConfirmed: React.Dispatch<React.SetStateAction<boolean>>;
  priceCheckReason: string;
  setPriceCheckReason: React.Dispatch<React.SetStateAction<string>>;
  spamReason: (typeof SPAM_REASONS)[number];
  setSpamReason: React.Dispatch<React.SetStateAction<(typeof SPAM_REASONS)[number]>>;
  reassignCategory: (typeof REASSIGN_REASONS)[number];
  setReassignCategory: React.Dispatch<React.SetStateAction<(typeof REASSIGN_REASONS)[number]>>;
  reassignTargetId: number | '';
  setReassignTargetId: React.Dispatch<React.SetStateAction<number | ''>>;
  reassignDetail: string;
  setReassignDetail: React.Dispatch<React.SetStateAction<string>>;
  filteredSalesForReassign: SalesAssigneeOptionDto[];
  onTransitionPipeline: (e: React.FormEvent) => void | Promise<void>;
  onCreatePriceAlert: (e: React.FormEvent) => void | Promise<void>;
  onMarkSpam: (e: React.FormEvent) => void | Promise<void>;
  onReviewSpam: (decision: 'confirm_spam' | 'restore_lead') => void | Promise<void>;
  onReassignSales: (e: React.FormEvent) => void | Promise<void>;
}

export function LeadDetailPipelineTab({
  selectedLead,
  selectedFraud,
  canEditSelectedLead,
  canReassign,
  submitting,
  targetStatus,
  setTargetStatus,
  statusReason,
  setStatusReason,
  statusNote,
  setStatusNote,
  markQuoteResponded,
  setMarkQuoteResponded,
  bypassPriceCheckConfirmed,
  setBypassPriceCheckConfirmed,
  priceCheckReason,
  setPriceCheckReason,
  spamReason,
  setSpamReason,
  reassignCategory,
  setReassignCategory,
  reassignTargetId,
  setReassignTargetId,
  reassignDetail,
  setReassignDetail,
  filteredSalesForReassign,
  onTransitionPipeline,
  onCreatePriceAlert,
  onMarkSpam,
  onReviewSpam,
  onReassignSales,
}: LeadDetailPipelineTabProps) {
  return (
    <div className="space-y-4 text-xs sm:text-sm">
      {/* Thanh thông tin tóm tắt 4 cột trên cùng */}
      <div className="p-3.5 rounded-2xl border border-slate-200 bg-white grid grid-cols-2 lg:grid-cols-4 gap-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 shadow-2xs">
        <div className="flex items-center gap-2.5 pr-2">
          <span className="w-9 h-9 rounded-full bg-blue-50 border border-blue-100 text-[#1E3A8A] grid place-items-center shrink-0">
            <UserCheck className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <span className="text-[11px] text-slate-500 block">
              Nhân viên kinh doanh phụ trách
            </span>
            <strong className="text-slate-900 font-bold text-xs sm:text-sm truncate block">
              {selectedLead.assignedSalesName || 'Chưa phân công'}
            </strong>
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:pl-3 pt-2 sm:pt-0">
          <span className="w-9 h-9 rounded-full bg-violet-50 border border-violet-100 text-violet-700 grid place-items-center shrink-0">
            <Layers className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <span className="text-[11px] text-slate-500 block mb-0.5">Trạng thái Lead</span>
            <span
              className={`inline-block px-2.5 py-0.5 rounded-full border text-xs ${
                STATUS_BADGE_STYLES[selectedLead.pipelineStatus]
              }`}
            >
              {PIPELINE_STATUS_LABELS[selectedLead.pipelineStatus]}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 lg:pl-3 pt-2 lg:pt-0">
          <span className="w-9 h-9 rounded-full bg-slate-100 border border-slate-200 text-slate-700 grid place-items-center shrink-0">
            <Calendar className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <span className="text-[11px] text-slate-500 block">Ngày nhận</span>
            <strong className="text-slate-900 font-bold text-xs sm:text-sm block">
              {new Date(selectedLead.contactedAt).toLocaleDateString('vi-VN', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
              })}{' '}
              {new Date(selectedLead.contactedAt).toLocaleTimeString('vi-VN', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </strong>
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:pl-3 pt-2 lg:pt-0">
          <span className="w-9 h-9 rounded-full bg-amber-50 border border-amber-200 text-amber-600 grid place-items-center shrink-0">
            <Star className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <span className="text-[11px] text-slate-500 block mb-0.5">Mức độ ưu tiên</span>
            <span
              className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-bold ${
                selectedLead.projectName ||
                selectedLead.companyName ||
                selectedFraud.duplicateScenario === 'SCENARIO_2_WON_RETURNING'
                  ? 'bg-rose-50 border border-rose-200 text-rose-700'
                  : 'bg-blue-50 border border-blue-200 text-[#1E3A8A]'
              }`}
            >
              {selectedLead.projectName ||
              selectedLead.companyName ||
              selectedFraud.duplicateScenario === 'SCENARIO_2_WON_RETURNING'
                ? 'Cao'
                : 'Tiêu chuẩn'}
            </span>
          </div>
        </div>
      </div>

      {/* Lưới 2x2: Tiến độ Pipeline | Chuyển giao NVKD | Kiểm soát rủi ro */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* CỘT TRÁI (7/12): Tiến độ Pipeline + Kiểm soát rủi ro */}
        <div className="lg:col-span-7 space-y-4">
          {/* 1. Tiến độ Pipeline với thanh 5 bước trực quan */}
          <form
            onSubmit={(e) => void onTransitionPipeline(e)}
            className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/90 space-y-4 shadow-2xs"
          >
            <div className="flex items-center justify-between">
              <p className="font-bold text-slate-900 flex items-center gap-2 text-sm sm:text-base">
                <RefreshCw className="w-4 h-4 text-[#1E3A8A]" />
                <span>Tiến độ Pipeline</span>
              </p>
              <span className="text-[11px] text-slate-400">
                Phiên bản v{selectedLead.version}
              </span>
            </div>

            {/* Sơ đồ 5 bước ngang có thể bấm chọn trực tiếp */}
            <div className="relative pt-2 pb-1 px-2">
              <div className="absolute left-8 right-8 top-6 h-0.5 bg-slate-200" />
              <div className="relative grid grid-cols-5 gap-1">
                {PIPELINE_STATUSES.map((st, idx) => {
                  const isSelected = targetStatus === st;
                  const isCurrent = selectedLead.pipelineStatus === st;
                  const isWon = st === 'won';
                  const isLost = st === 'lost';
                  return (
                    <button
                      key={st}
                      type="button"
                      disabled={!canEditSelectedLead || submitting}
                      onClick={() => setTargetStatus(st)}
                      className="group flex flex-col items-center text-center focus:outline-none disabled:cursor-not-allowed"
                    >
                      <span
                        className={`w-8 h-8 rounded-full grid place-items-center text-xs font-bold border-2 transition shadow-2xs ${
                          isSelected
                            ? isLost
                              ? 'bg-rose-600 border-rose-600 text-white ring-4 ring-rose-100'
                              : isWon
                                ? 'bg-emerald-600 border-emerald-600 text-white ring-4 ring-emerald-100'
                                : 'bg-[#2563EB] border-[#2563EB] text-white ring-4 ring-blue-100'
                            : isCurrent
                              ? 'bg-blue-50 border-[#2563EB] text-[#1E3A8A]'
                              : isWon
                                ? 'bg-white border-emerald-400 text-emerald-600 group-hover:bg-emerald-50'
                                : isLost
                                  ? 'bg-white border-rose-400 text-rose-600 group-hover:bg-rose-50'
                                  : 'bg-white border-slate-300 text-slate-500 group-hover:border-blue-400'
                        }`}
                      >
                        {isWon ? '✓' : isLost ? '✕' : isSelected ? '●' : idx + 1}
                      </span>
                      <span
                        className={`mt-2 text-[11px] leading-tight px-1 ${
                          isSelected
                            ? 'font-bold text-[#1E3A8A]'
                            : isCurrent
                              ? 'font-semibold text-slate-800'
                              : 'font-medium text-slate-500'
                        }`}
                      >
                        {PIPELINE_STATUS_LABELS[st]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {targetStatus === 'quote_sent' && canEditSelectedLead && (
              <div className="space-y-2">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={markQuoteResponded}
                    onChange={(e) => setMarkQuoteResponded(e.target.checked)}
                  />
                  <span>
                    Đánh dấu khách hàng đã phản hồi báo giá (Tắt nhắc việc quá hạn)
                  </span>
                </label>

                {selectedLead.isPriceCheckSuspect && (
                  <div className="p-3 rounded-xl bg-orange-50 border border-orange-300 text-orange-950 space-y-1">
                    <p className="font-bold text-xs flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 text-orange-600 shrink-0" />
                      <span>
                        Chốt chặn Bảo mật Giá: Hồ sơ đang có cảnh báo Nghi khảo giá / dò giá
                      </span>
                    </p>
                    <label className="inline-flex items-start gap-2 cursor-pointer text-[11px] font-semibold">
                      <input
                        type="checkbox"
                        checked={bypassPriceCheckConfirmed}
                        onChange={(e) => setBypassPriceCheckConfirmed(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        Tôi xác nhận đã thẩm tra địa chỉ công trình thực tế hoặc đã được Quản lý duyệt gửi báo giá.
                      </span>
                    </label>
                  </div>
                )}
              </div>
            )}

            {/* Khi chọn Thất bại (hoặc mở lại từ Thất bại) */}
            {targetStatus === 'lost' || selectedLead.pipelineStatus === 'lost' ? (
              <div className="p-3 rounded-xl bg-rose-50/60 border border-rose-200/80 space-y-2 animate-in fade-in duration-150">
                <label className="block text-xs font-bold text-rose-900">
                  {targetStatus === 'lost'
                    ? 'Lý do thất bại *'
                    : 'Lý do mở lại hồ sơ Lead *'}
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <input
                    type="text"
                    required
                    disabled={!canEditSelectedLead}
                    value={statusReason}
                    onChange={(e) => setStatusReason(e.target.value)}
                    placeholder={
                      targetStatus === 'lost'
                        ? 'Nhập lý do thất bại...'
                        : 'Nhập lý do mở lại hồ sơ Lead...'
                    }
                    className="flex-1 h-9 px-3 rounded-xl border border-rose-300 bg-white text-xs text-slate-800 focus:outline-none focus:border-rose-600"
                  />
                  {canEditSelectedLead && (
                    <button
                      type="submit"
                      disabled={submitting}
                      className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 shadow-2xs transition"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Cập nhật Pipeline</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
                <div className="relative flex-1">
                  <Pencil className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    disabled={!canEditSelectedLead}
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    placeholder="Ghi chú tiến độ, nội dung trao đổi..."
                    className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-xs text-slate-800 focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>
                {canEditSelectedLead && (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-9 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1E3A8A] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 shadow-2xs transition"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Cập nhật Pipeline</span>
                  </button>
                )}
              </div>
            )}
          </form>

          {/* 3. Kiểm soát rủi ro (Cảnh báo nghi dò giá + Đánh dấu Spam) */}
          {canEditSelectedLead && (
            <div className="p-4 sm:p-5 rounded-2xl bg-orange-50/60 border border-orange-200/90 space-y-3.5 shadow-2xs">
              <p className="font-bold text-orange-950 flex items-center gap-2 text-sm sm:text-base">
                <ShieldAlert className="w-4 h-4 text-orange-600" />
                <span>Kiểm soát rủi ro</span>
              </p>

              {/* Cảnh báo nghi dò giá */}
              <form
                onSubmit={(e) => void onCreatePriceAlert(e)}
                className="space-y-1.5"
              >
                <label className="text-xs font-bold text-orange-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-orange-600" />
                  <span>Cảnh báo nghi dò giá</span>
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    required
                    value={priceCheckReason}
                    onChange={(e) => setPriceCheckReason(e.target.value)}
                    placeholder="Căn cứ xác định đối thủ khảo giá..."
                    className="flex-1 h-9 px-3 rounded-xl border border-orange-200 bg-white text-xs text-slate-800 focus:outline-none focus:border-orange-500"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-9 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shrink-0 shadow-2xs transition"
                  >
                    Phát cảnh báo
                  </button>
                </div>
              </form>

              {/* Đánh dấu Spam */}
              <form
                onSubmit={(e) => void onMarkSpam(e)}
                className="space-y-1.5 pt-2 border-t border-orange-200/60"
              >
                <label className="text-xs font-bold text-orange-900 flex items-center gap-1.5">
                  <Ban className="w-3.5 h-3.5 text-orange-600" />
                  <span>Đánh dấu Spam</span>
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <select
                    value={spamReason}
                    onChange={(e) =>
                      setSpamReason(e.target.value as (typeof SPAM_REASONS)[number])
                    }
                    className="flex-1 h-9 px-3 rounded-xl border border-orange-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:border-orange-500"
                  >
                    {SPAM_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-9 px-4 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold shrink-0 shadow-2xs transition"
                  >
                    Gắn cờ Spam
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  SĐT sai / Nhầm máy tự loại khỏi báo cáo Ads; Đối thủ khảo giá vào diện chờ xác nhận.
                </p>
              </form>

              {/* Duyệt Spam dành cho Quản lý / Admin nếu Lead đang có cờ Spam */}
              {selectedLead.spamStatus !== 'NONE' && canReassign && (
                <div className="p-3 rounded-xl bg-white border border-orange-300 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-amber-950">
                    <span className="font-bold block">
                      Đang gắn cờ Spam: {selectedLead.spamReason || 'Chưa rõ lý do'}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Quản lý duyệt loại khỏi báo cáo Ads hoặc khôi phục Lead
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void onReviewSpam('confirm_spam')}
                      className="h-8 px-3 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold"
                    >
                      Duyệt loại khỏi Ads
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void onReviewSpam('restore_lead')}
                      className="h-8 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
                    >
                      Khôi phục Lead
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* CỘT PHẢI (5/12): Chuyển giao Nhân viên kinh doanh */}
        <div className="lg:col-span-5 space-y-4">
          {canReassign && (
            <form
              onSubmit={(e) => void onReassignSales(e)}
              className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/90 space-y-3.5 shadow-2xs"
            >
              <p className="font-bold text-slate-900 flex items-center gap-2 text-sm sm:text-base">
                <ArrowRightLeft className="w-4 h-4 text-[#1E3A8A]" />
                <span>Chuyển giao Nhân viên kinh doanh</span>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Lý do chuyển <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={reassignCategory}
                    onChange={(e) =>
                      setReassignCategory(e.target.value as (typeof REASSIGN_REASONS)[number])
                    }
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800"
                  >
                    {REASSIGN_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    NVKD nhận <span className="text-rose-600">*</span>
                  </label>
                  <select
                    required
                    value={reassignTargetId}
                    onChange={(e) =>
                      setReassignTargetId(e.target.value ? Number(e.target.value) : '')
                    }
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800"
                  >
                    <option value="">-- Chọn nhân viên --</option>
                    {filteredSalesForReassign.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} ({s.activeLeadCount} Lead)
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <textarea
                  rows={2}
                  value={reassignDetail}
                  onChange={(e) => setReassignDetail(e.target.value)}
                  placeholder="Ghi chú bàn giao..."
                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-xs text-slate-800 focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || !reassignTargetId}
                className="w-full h-9 px-4 rounded-xl bg-[#1E3A8A] hover:bg-blue-900 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 shadow-2xs transition"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>Chuyển giao</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
