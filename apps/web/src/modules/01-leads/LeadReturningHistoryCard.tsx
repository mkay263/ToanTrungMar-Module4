'use client';

import React from 'react';
import { PIPELINE_STATUS_LABELS, type LeadItemDto } from '@toantrung/contracts';
import {
  STATUS_BADGE_STYLES,
  formatCompactLeadCode,
  type FraudEvaluationResult,
} from './leads-helpers';

export interface LeadReturningHistoryCardProps {
  selectedLead: LeadItemDto;
  leads: LeadItemDto[];
  selectedFraud: FraudEvaluationResult;
  canEditSelectedLead: boolean;
  onInheritFromLead: (hist: LeadItemDto, includeProjectAndProducts: boolean) => void;
  onSelectLead: (leadId: number) => void;
}

function formatStatusTextVi(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/\bnew_lead\b/g, 'Vừa nhận thông tin')
    .replace(/\bquoting\b/g, 'Đang soạn báo giá')
    .replace(/\bquote_sent\b/g, 'Đã gửi báo giá')
    .replace(/\bwon\b/g, 'Chốt thành công')
    .replace(/\blost\b/g, 'Thất bại');
}

export function LeadReturningHistoryCard({
  selectedLead,
  leads,
  selectedFraud,
  canEditSelectedLead,
  onInheritFromLead,
  onSelectLead,
}: LeadReturningHistoryCardProps) {
  const cleanSelPhone = (selectedLead.phone || '').replace(/\D/g, '');
  const normSelEmail = (selectedLead.email || '').trim().toLowerCase();
  const normSelComp = (selectedLead.companyName || '').trim().toLowerCase();

  const relatedHistoryLeads = leads.filter((other) => {
    if (other.id === selectedLead.id || other.spamStatus !== 'NONE') return false;
    const otherPhone = (other.phone || '').replace(/\D/g, '');
    const phoneHit =
      cleanSelPhone.length >= 8 &&
      !cleanSelPhone.includes('*') &&
      otherPhone === cleanSelPhone;
    const emailHit =
      normSelEmail.length >= 5 &&
      !normSelEmail.includes('*') &&
      (other.email || '').trim().toLowerCase() === normSelEmail;
    const compHit =
      normSelComp.length >= 5 &&
      (other.companyName || '').trim().toLowerCase() === normSelComp;
    return phoneHit || emailHit || compHit;
  });

  const mergeOrReopenActivities = (selectedLead.activities || []).filter(
    (a) =>
      a.actionType === 'reopen_lead' ||
      Boolean(
        a.noteContent &&
          (a.noteContent.includes('[KHÁCH CŨ QUAY LẠI]') ||
            a.noteContent.includes('[KHÁCH QUAY LẠI HỎI MUA]') ||
            a.noteContent.includes('[TRÙNG SĐT')),
      ),
  );

  if (
    relatedHistoryLeads.length === 0 &&
    selectedFraud.duplicateScenario === 'NONE' &&
    mergeOrReopenActivities.length === 0
  ) {
    return null;
  }

  const hasWonBefore =
    selectedFraud.duplicateScenario === 'SCENARIO_2_WON_RETURNING' ||
    relatedHistoryLeads.some((h) => h.pipelineStatus === 'won') ||
    mergeOrReopenActivities.some(
      (a) =>
        a.fromStatus === 'won' ||
        Boolean(a.noteContent && a.noteContent.includes('[KHÁCH CŨ QUAY LẠI]')),
    );

  // KIỂU 1: KHÁCH ĐÃ MUA (CHỐT THÀNH CÔNG) — NAY QUAY LẠI MUA TIẾP
  if (hasWonBefore) {
    const wonHistoryLeads = relatedHistoryLeads.filter((h) => h.pipelineStatus === 'won');
    return (
      <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50/70 to-emerald-50/90 border border-emerald-300 text-emerald-950 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-extrabold tracking-wide shadow-2xs inline-flex items-center gap-1.5">
              <span>💎 KHÁCH ĐÃ MUA — QUAY LẠI MUA TIẾP</span>
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-white/90 border border-emerald-300 text-emerald-800 text-[11px] font-bold">
              Khách hàng thân thiết · SĐT {selectedLead.phone}
            </span>
          </div>
          <span className="text-[11px] font-semibold text-emerald-800">
            Đã từng chốt hợp đồng thành công trước đây
          </span>
        </div>

        {/* Khối so sánh: Đơn hàng đã mua trước đây -> Lần liên hệ mua tiếp hiện tại */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div className="p-3 rounded-xl bg-white border border-emerald-200 space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                ✅ Lần trước: Đã chốt thành công
              </span>
              <span className="text-slate-500 font-medium">
                {wonHistoryLeads[0]
                  ? new Date(wonHistoryLeads[0].contactedAt).toLocaleDateString('vi-VN')
                  : 'Hồ sơ đã mua'}
              </span>
            </div>
            <p className="text-xs font-bold text-slate-900">
              {wonHistoryLeads[0]
                ? `${wonHistoryLeads[0].leadCode} · ${wonHistoryLeads[0].projectName || wonHistoryLeads[0].companyName || selectedLead.companyName || selectedLead.phone}`
                : `${selectedLead.companyName || selectedLead.contactName || selectedLead.phone}`}
            </p>
            <p className="text-[11px] text-slate-600">
              Sản phẩm đã mua:{' '}
              <strong className="text-emerald-800">
                {(wonHistoryLeads[0]?.products?.length
                  ? wonHistoryLeads[0].products
                  : selectedLead.products
                )
                  .map((p) => p.productName)
                  .join(', ') || 'Màn hình LED / Bảng điện tử'}
              </strong>
            </p>
          </div>

          <div className="p-3 rounded-xl bg-white border border-teal-200 space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="px-2 py-0.5 rounded bg-teal-600 text-white font-bold">
                🚀 Lần này: Liên hệ mua tiếp dự án mới
              </span>
              <span className="text-slate-500 font-medium">
                {mergeOrReopenActivities[0]
                  ? new Date(mergeOrReopenActivities[0].createdAt).toLocaleString('vi-VN')
                  : new Date(selectedLead.contactedAt).toLocaleString('vi-VN')}
              </span>
            </div>
            <p className="text-xs font-semibold text-slate-800">
              {mergeOrReopenActivities[0]?.noteContent
                ? formatStatusTextVi(mergeOrReopenActivities[0].noteContent)
                : `Khách cũ liên hệ đặt mua thêm dự án: ${selectedLead.projectName || 'Dự án mới'}`}
            </p>
            <p className="text-[11px] text-teal-800 font-semibold">
              Trạng thái hiện tại: {PIPELINE_STATUS_LABELS[selectedLead.pipelineStatus]}
            </p>
          </div>
        </div>

        {relatedHistoryLeads.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {relatedHistoryLeads.map((hist) => (
              <div
                key={hist.id}
                className="p-2.5 rounded-xl bg-white/95 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="text-xs text-slate-700 min-w-0">
                  <span className="font-mono font-bold text-emerald-800 mr-2" title={hist.leadCode}>
                    {formatCompactLeadCode(hist.leadCode)}
                  </span>
                  <strong>{hist.companyName || hist.contactName || hist.phone}</strong>
                  {hist.projectName ? ` · Dự án cũ: ${hist.projectName}` : ''}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {canEditSelectedLead && (
                    <button
                      type="button"
                      onClick={() => onInheritFromLead(hist, false)}
                      className="h-7 px-2.5 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 text-xs font-bold transition"
                    >
                      ⚡ Kế thừa thông tin khách cũ
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectLead(hist.id)}
                    className="h-7 px-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition"
                  >
                    Xem đơn cũ {formatCompactLeadCode(hist.leadCode)} →
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // KIỂU 2: KHÁCH TỪNG THẤT BẠI (CHƯA CHỐT) HOẶC BỎ TRỐNG THỜI GIAN — SAU ĐÓ INBOX / LIÊN HỆ HỎI LẠI
  const latestReopenAct = mergeOrReopenActivities[0] || null;
  const priorHistLead = relatedHistoryLeads[0] || null;
  const priorLostReason =
    selectedLead.lostReason || latestReopenAct?.reason || priorHistLead?.lostReason || null;

  return (
    <div className="p-4 rounded-2xl bg-amber-50/75 border border-amber-300 text-slate-900 space-y-3 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-3 py-1 rounded-lg bg-amber-600 text-white text-xs font-extrabold tracking-wide shadow-2xs">
            🔄 KHÁCH TỪNG CHƯA CHỐT / GIÁN ĐOẠN — NAY INBOX HỎI LẠI
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-white border border-amber-300 text-amber-900 text-[11px] font-bold">
            Gộp 1 SĐT duy nhất: {selectedLead.phone}
          </span>
        </div>
      </div>

      {/* Tiến trình 2 bước rõ ràng: [1. Lần trước: Thất bại / Bỏ trống thời gian] ---> [2. Sau đó: Inbox hỏi lại] */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {/* Bước 1 */}
        <div className="p-3 rounded-xl bg-white border border-rose-200/90 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 font-bold">
              1. Lần trước: {priorLostReason ? 'Thất bại / Chưa chốt' : 'Tạm ngưng / Bỏ trống'}
            </span>
            <span className="text-slate-400 italic">
              {priorHistLead
                ? `Ngày hỏi cũ: ${new Date(priorHistLead.contactedAt).toLocaleDateString('vi-VN')}`
                : 'Thời gian trước: Bỏ trống / Gián đoạn'}
            </span>
          </div>
          <p className="text-xs font-bold text-rose-800">
            {priorLostReason
              ? `Lý do chưa chốt lần trước: ${priorLostReason}`
              : 'Khách từng hỏi thông tin nhưng bỏ trống một thời gian chưa chốt'}
          </p>
          {priorHistLead && (
            <p className="text-[11px] text-slate-600 truncate">
              Hồ sơ cũ:{' '}
              <strong className="font-mono" title={priorHistLead.leadCode}>
                {formatCompactLeadCode(priorHistLead.leadCode)}
              </strong>
              {priorHistLead.projectName ? ` · ${priorHistLead.projectName}` : ''}
            </p>
          )}
        </div>

        {/* Bước 2 */}
        <div className="p-3 rounded-xl bg-white border border-blue-200/90 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="px-2 py-0.5 rounded bg-[#1E3A8A] text-white font-bold">
              2. Sau đó: Khách Inbox / Liên hệ hỏi lại
            </span>
            <span className="text-slate-600 font-semibold">
              {latestReopenAct
                ? new Date(latestReopenAct.createdAt).toLocaleString('vi-VN')
                : new Date(selectedLead.contactedAt).toLocaleString('vi-VN')}
            </span>
          </div>
          <p className="text-xs font-semibold text-slate-800">
            {latestReopenAct?.noteContent
              ? formatStatusTextVi(latestReopenAct.noteContent)
              : 'Khách hàng liên hệ lại tiếp tục hỏi mua dự án trên cùng số điện thoại.'}
          </p>
          <p className="text-[11px] text-[#1E3A8A] font-bold">
            Tiến độ hiện tại: {PIPELINE_STATUS_LABELS[selectedLead.pipelineStatus]}
          </p>
        </div>
      </div>

      {relatedHistoryLeads.length > 0 && (
        <div className="space-y-1.5">
          {relatedHistoryLeads.map((hist) => (
            <div
              key={hist.id}
              className="p-2.5 rounded-xl bg-white border border-slate-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="text-xs text-slate-700 min-w-0">
                <span className="font-mono font-bold text-[#1E3A8A] mr-2" title={hist.leadCode}>
                  {formatCompactLeadCode(hist.leadCode)}
                </span>
                <span
                  className={`px-2 py-0.5 rounded border text-[10px] font-bold mr-2 ${
                    STATUS_BADGE_STYLES[hist.pipelineStatus]
                  }`}
                >
                  {PIPELINE_STATUS_LABELS[hist.pipelineStatus]}
                </span>
                <strong>{hist.companyName || hist.contactName || hist.phone}</strong>
                {hist.projectName ? ` · Dự án: ${hist.projectName}` : ''}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {canEditSelectedLead && (
                  <button
                    type="button"
                    onClick={() => onInheritFromLead(hist, true)}
                    className="h-7 px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold transition"
                  >
                    ⚡ Kế thừa thông tin cũ
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSelectLead(hist.id)}
                  className="h-7 px-2.5 rounded-lg bg-[#1E3A8A] hover:bg-blue-900 text-white text-xs font-bold transition"
                >
                  Xem hồ sơ {formatCompactLeadCode(hist.leadCode)} →
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
