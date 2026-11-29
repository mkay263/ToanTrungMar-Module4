'use client';

import React from 'react';
import { ArrowRightLeft, Bell, CheckCircle2, Send, X } from 'lucide-react';
import type { LeadItemDto } from '@toantrung/contracts';
import { formatCompactLeadCode } from './leads-helpers';

export interface LeadTransferShareState {
  leadId: number;
  leadCode: string;
  targetSalesName: string;
  projectOrCompany: string;
  reason: string;
  copied: boolean;
}

export interface LeadTransferBannersProps {
  pendingTransferredToMeLeads: LeadItemDto[];
  pendingTransferredByMeLeads: LeadItemDto[];
  lastTransferShare: LeadTransferShareState | null;
  submitting: boolean;
  formatWaitingDuration: (mins: number) => string;
  onOpenLeadDetail: (leadId: number, tab: 'info' | 'pipeline' | 'attachments' | 'history') => void;
  onConfirmReceive: (lead: LeadItemDto) => void;
  onSendReminderNudge: (lead: LeadItemDto, reason: string) => void;
  onCopyTransferZaloText: () => void;
  onDismissTransferShare: () => void;
}

export function LeadTransferBanners({
  pendingTransferredToMeLeads,
  pendingTransferredByMeLeads,
  lastTransferShare,
  submitting,
  formatWaitingDuration,
  onOpenLeadDetail,
  onConfirmReceive,
  onSendReminderNudge,
  onCopyTransferZaloText,
  onDismissTransferShare,
}: LeadTransferBannersProps) {
  return (
    <>
      {(pendingTransferredToMeLeads.length > 0 || pendingTransferredByMeLeads.length > 0) && (
        <div
          role="region"
          aria-label="Theo dõi chuyển giao Lead 2 chiều"
          className={`grid grid-cols-1 ${
            pendingTransferredToMeLeads.length > 0 && pendingTransferredByMeLeads.length > 0
              ? 'xl:grid-cols-2'
              : ''
          } gap-3`}
        >
          {pendingTransferredToMeLeads.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/85 px-4 py-3 shadow-2xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-amber-950">
                  <Bell className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Chờ bạn tiếp nhận ({pendingTransferredToMeLeads.length} Lead):</span>
                </div>
                <span className="text-[11px] text-amber-800 font-medium">
                  Bấm xác nhận để bắt đầu chăm sóc
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                {pendingTransferredToMeLeads.slice(0, 3).map((tLead) => {
                  const transferAct = (tLead.activities || []).find(
                    (a) => a.actionType === 'reassign_sales' || a.actionType === 'auto_reassign',
                  );
                  const waitMins = Math.max(
                    0,
                    Math.floor(
                      (Date.now() -
                        new Date(
                          transferAct?.createdAt || tLead.createdAt || tLead.contactedAt,
                        ).getTime()) /
                        60_000,
                    ),
                  );
                  const slaBadge =
                    waitMins >= 240
                      ? 'bg-rose-100 text-rose-800 border-rose-200'
                      : waitMins >= 120
                        ? 'bg-amber-100 text-amber-900 border-amber-300'
                        : 'bg-blue-50 text-[#1E3A8A] border-blue-200';
                  return (
                    <div
                      key={tLead.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span
                          className="font-mono font-extrabold text-[#1E3A8A]"
                          title={tLead.leadCode}
                        >
                          {formatCompactLeadCode(tLead.leadCode)}
                        </span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="font-semibold text-slate-900">
                          {tLead.projectName || tLead.companyName || tLead.phone}
                        </span>
                        <span
                          className={`ml-2 px-1.5 py-0.5 rounded border text-[10px] font-bold ${slaBadge}`}
                        >
                          {formatWaitingDuration(waitMins)}
                        </span>
                        {transferAct && (
                          <span className="ml-2 text-slate-600">
                            (Từ <strong>{transferAct.actorName}</strong>
                            {transferAct.reason ? ` · ${transferAct.reason}` : ''})
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenLeadDetail(tLead.id, 'info')}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 font-semibold"
                        >
                          Mở hồ sơ
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => onConfirmReceive(tLead)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Xác nhận nhận</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {pendingTransferredByMeLeads.length > 0 && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/60 px-4 py-3 shadow-2xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#0F275C]">
                  <ArrowRightLeft className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                  <span>
                    Bạn đã chuyển — Đang chờ nhận ({pendingTransferredByMeLeads.length} Lead):
                  </span>
                </div>
                <span className="text-[11px] text-slate-500">Theo dõi 2 chiều</span>
              </div>
              <div className="flex flex-col gap-1.5">
                {pendingTransferredByMeLeads.slice(0, 3).map((oLead) => {
                  const transferAct = (oLead.activities || []).find(
                    (a) => a.actionType === 'reassign_sales',
                  );
                  const waitMins = Math.max(
                    0,
                    Math.floor(
                      (Date.now() -
                        new Date(
                          transferAct?.createdAt || oLead.createdAt || oLead.contactedAt,
                        ).getTime()) /
                        60_000,
                    ),
                  );
                  const slaBadge =
                    waitMins >= 240
                      ? 'bg-rose-100 text-rose-800 border-rose-200'
                      : waitMins >= 120
                        ? 'bg-amber-100 text-amber-900 border-amber-300'
                        : 'bg-slate-100 text-slate-700 border-slate-200';
                  return (
                    <div
                      key={oLead.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200/80 bg-white px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span
                          className="font-mono font-bold text-[#1E3A8A]"
                          title={oLead.leadCode}
                        >
                          {formatCompactLeadCode(oLead.leadCode)}
                        </span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="font-semibold text-slate-900">
                          {oLead.companyName || oLead.contactName || oLead.phone}
                        </span>
                        <span className="ml-2 text-slate-600">
                          → Chờ <strong>{oLead.assignedSalesName || 'NVKD'}</strong>
                        </span>
                        <span
                          className={`ml-2 px-1.5 py-0.5 rounded border text-[10px] font-bold ${slaBadge}`}
                        >
                          {formatWaitingDuration(waitMins)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenLeadDetail(oLead.id, 'info')}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold"
                        >
                          Mở
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() =>
                            onSendReminderNudge(oLead, 'Nhắc tiếp nhận Lead chuyển giao')
                          }
                          className="px-2.5 py-1 rounded-lg border border-blue-300 bg-blue-50 hover:bg-blue-100 text-[#1E3A8A] font-bold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Send className="w-3 h-3" />
                          <span>Nhắc nhẹ</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {lastTransferShare && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 text-emerald-950 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="truncate">
              Đã chuyển giao <strong>{lastTransferShare.leadCode}</strong> cho{' '}
              <strong>{lastTransferShare.targetSalesName}</strong> (đã gửi thông báo trên CRM).
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onCopyTransferZaloText}
              className={`px-3 py-1.5 rounded-lg font-bold inline-flex items-center gap-1.5 transition ${
                lastTransferShare.copied
                  ? 'bg-emerald-700 text-white'
                  : 'bg-[#1E3A8A] hover:bg-[#1553A2] text-white'
              }`}
            >
              <span>
                {lastTransferShare.copied
                  ? '✓ Đã copy! Dán gửi Zalo/Chat ngay'
                  : '📋 Copy tin nhắn & link gửi Zalo'}
              </span>
            </button>
            <button
              type="button"
              onClick={onDismissTransferShare}
              className="p-1 text-emerald-700 hover:text-emerald-950 font-bold"
              title="Đóng"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
