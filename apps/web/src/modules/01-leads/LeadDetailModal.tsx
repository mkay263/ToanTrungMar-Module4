'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import {
  Activity,
  Ban,
  Crown,
  History,
  Info,
  Paperclip,
  Pencil,
  Phone,
  UserCheck,
  X,
} from 'lucide-react';
import {
  CONTACT_CHANNEL_LABELS,
  PIPELINE_STATUS_LABELS,
  type LeadItemDto,
  type PriceCheckAlertDto,
  type SessionUserDto,
} from '@toantrung/contracts';
import {
  STATUS_BADGE_STYLES,
  evaluateLeadFraudCriteria,
  formatCompactLeadCode,
  getB2bFollowUpHorizon,
  type FraudEvaluationResult,
} from './leads-helpers';
import { LeadDetailInfoTab, type LeadDetailInfoTabProps } from './LeadDetailInfoTab';
import { LeadDetailPipelineTab, type LeadDetailPipelineTabProps } from './LeadDetailPipelineTab';
import {
  LeadDetailAttachmentsTab,
  type LeadDetailAttachmentsTabProps,
} from './LeadDetailAttachmentsTab';

const LeadActivityTimeline = dynamic(
  () => import('./LeadActivityTimeline').then((m) => m.LeadActivityTimeline),
  {
    ssr: false,
    loading: () => <div className="h-32 rounded-xl bg-slate-50 border border-slate-100 animate-pulse" />,
  },
);

export type LeadDetailTabKey = 'info' | 'pipeline' | 'attachments' | 'activity';

export interface LeadDetailModalProps {
  user: SessionUserDto | null;
  selectedLead: LeadItemDto;
  leads: LeadItemDto[];
  priceCheckAlerts: PriceCheckAlertDto[];
  fraudByLeadId: Map<number, FraudEvaluationResult>;
  leadDetailTab: LeadDetailTabKey;
  setLeadDetailTab: React.Dispatch<React.SetStateAction<LeadDetailTabKey>>;
  canEditSelectedLead: boolean;
  canReassign: boolean;
  canUploadAttachment: boolean;
  submitting: boolean;
  errorMsg: string | null;
  setErrorMsg: React.Dispatch<React.SetStateAction<string | null>>;
  feedbackMsg: string | null;
  setFeedbackMsg: React.Dispatch<React.SetStateAction<string | null>>;
  isDetailDirtyRef: React.MutableRefObject<boolean>;
  onConfirmReceive: (lead: LeadItemDto) => void | Promise<void>;
  onClose: () => void;
  infoTabProps: Omit<
    LeadDetailInfoTabProps,
    'user' | 'selectedLead' | 'leads' | 'selectedFraud' | 'selectedHorizon' | 'canEditSelectedLead' | 'submitting'
  >;
  pipelineTabProps: Omit<
    LeadDetailPipelineTabProps,
    'selectedLead' | 'selectedFraud' | 'canEditSelectedLead' | 'canReassign' | 'submitting'
  >;
  attachmentsTabProps: Omit<
    LeadDetailAttachmentsTabProps,
    'selectedLead' | 'canUploadAttachment' | 'submitting'
  >;
}

export function LeadDetailModal({
  user,
  selectedLead,
  leads,
  priceCheckAlerts,
  fraudByLeadId,
  leadDetailTab,
  setLeadDetailTab,
  canEditSelectedLead,
  canReassign,
  canUploadAttachment,
  submitting,
  errorMsg,
  setErrorMsg,
  feedbackMsg,
  setFeedbackMsg,
  isDetailDirtyRef,
  onConfirmReceive,
  onClose,
  infoTabProps,
  pipelineTabProps,
  attachmentsTabProps,
}: LeadDetailModalProps) {
  const selectedHorizon = getB2bFollowUpHorizon(selectedLead);
  const selectedFraud =
    fraudByLeadId.get(selectedLead.id) ||
    evaluateLeadFraudCriteria(selectedLead, leads, priceCheckAlerts);

  const tabs = [
    {
      id: 'info' as const,
      label: 'Thông tin chung',
      icon: canEditSelectedLead ? Pencil : Info,
      count: null as number | null,
    },
    ...(canEditSelectedLead ||
    canReassign ||
    (selectedLead.spamStatus !== 'NONE' &&
      ['SALES_LEAD', 'MKT_LEAD', 'BOD', 'ADMIN'].includes(user?.roleCode || ''))
      ? [
          {
            id: 'pipeline' as const,
            label: 'Tiến độ & Phối hợp',
            icon: Activity,
            count: null as number | null,
          },
        ]
      : []),
    ...(canUploadAttachment && !selectedLead.isAnonymized
      ? [
          {
            id: 'attachments' as const,
            label: 'Tệp đính kèm',
            icon: Paperclip,
            count: selectedLead.attachments?.length || 0,
          },
        ]
      : []),
    {
      id: 'activity' as const,
      label: 'Lịch sử',
      icon: History,
      count: selectedLead.activities?.length || 0,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-hidden">
      <div className="bg-white w-full max-w-4xl max-h-[90vh] rounded-2xl shadow-xl border border-slate-200 flex flex-col overflow-hidden text-sm animate-in fade-in zoom-in-95 duration-150">
        {/* Header Gọn Sạch */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-white shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-mono text-xs font-bold text-[#1E3A8A]"
                  title={`Mã hồ sơ đầy đủ: ${selectedLead.leadCode}`}
                >
                  {formatCompactLeadCode(selectedLead.leadCode)}
                </span>
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate max-w-[440px]">
                  {selectedLead.companyName || selectedLead.contactName || selectedLead.phone}
                </h2>
                <span
                  className={`px-2.5 py-0.5 rounded-full border text-xs shrink-0 ${
                    STATUS_BADGE_STYLES[selectedLead.pipelineStatus]
                  }`}
                >
                  {PIPELINE_STATUS_LABELS[selectedLead.pipelineStatus]}
                </span>
                {selectedFraud.isCustomerWonVIP && (
                  <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1 shadow-2xs shrink-0">
                    <Crown className="w-3.5 h-3.5 fill-slate-950 text-slate-950" />
                    <span>👑 VIP · ĐÃ TỪNG MUA THÀNH CÔNG</span>
                  </span>
                )}
                {selectedLead.spamStatus !== 'NONE' && (
                  <span
                    title={selectedLead.spamReason ? `Lý do: ${selectedLead.spamReason}` : undefined}
                    className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                  >
                    <Ban className="w-3 h-3" />
                    <span>
                      {selectedLead.spamStatus === 'CONFIRMED' ? 'Đã loại trừ Spam' : 'Spam chờ duyệt'}
                      {selectedLead.spamReason ? ` (${selectedLead.spamReason})` : ''}
                    </span>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                {selectedLead.projectName && (
                  <span className="font-medium text-slate-700 truncate max-w-[300px]">
                    Dự án: {selectedLead.projectName}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-700">
                  <Phone className="w-3 h-3 text-slate-400" />
                  {selectedLead.phone}
                </span>
                <span>
                  Nguồn:{' '}
                  <strong className="text-slate-700 font-medium">
                    {selectedLead.tracking?.marketingSource ||
                      CONTACT_CHANNEL_LABELS[selectedLead.contactChannel] ||
                      selectedLead.contactChannel}
                  </strong>
                </span>
                <span>
                  Phụ trách:{' '}
                  <strong className="text-slate-700 font-medium">
                    {selectedLead.assignedSalesName || 'Chưa phân bổ'}
                  </strong>
                </span>
                {selectedFraud.transferredFromSalesName && (
                  <span className="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 font-semibold">
                    Chuyển từ {selectedFraud.transferredFromSalesName}
                    {selectedFraud.transferCount > 1 ? ` (${selectedFraud.transferCount} lần)` : ''}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {canEditSelectedLead && !selectedLead.receivedConfirmedAt && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void onConfirmReceive(selectedLead)}
                  className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Xác nhận tiếp nhận</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng chi tiết Lead"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Thanh Tab gọn nhẹ */}
        <div
          role="tablist"
          aria-label="Chi tiết hồ sơ Lead"
          className="flex items-center justify-between px-5 border-b border-slate-200 bg-slate-50/60 shrink-0 gap-2 overflow-x-auto"
        >
          <div className="flex items-center gap-1">
            {tabs.map((tab) => {
              const isActive = leadDetailTab === tab.id;
              const TabIcon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setLeadDetailTab(tab.id)}
                  className={`relative inline-flex items-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition ${
                    isActive ? 'text-[#1E3A8A]' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <TabIcon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                  {tab.count !== null && tab.count > 0 && (
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[11px] font-semibold ${
                        isActive ? 'bg-blue-100 text-[#1E3A8A]' : 'bg-slate-200/70 text-slate-600'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                  {isActive && (
                    <span className="absolute left-2 right-2 -bottom-px h-0.5 rounded-full bg-[#1E3A8A]" />
                  )}
                </button>
              );
            })}
          </div>

          <span className="hidden sm:inline-flex items-center gap-1 text-xs text-slate-500">
            {canEditSelectedLead ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span>Cho phép sửa trực tiếp</span>
              </>
            ) : (
              <span>Chế độ chỉ xem ({user?.roleName})</span>
            )}
          </span>
        </div>

        {/* Nội dung cuộn */}
        <div
          onInputCapture={() => {
            isDetailDirtyRef.current = true;
          }}
          onChangeCapture={() => {
            isDetailDirtyRef.current = true;
          }}
          className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 bg-slate-50/40"
        >
          {/* Hiển thị thông báo lỗi / thành công ngay trong Modal */}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center justify-between gap-2">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="text-rose-500 hover:text-rose-800 font-bold"
              >
                ×
              </button>
            </div>
          )}
          {feedbackMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between gap-2">
              <span>{feedbackMsg}</span>
              <button
                type="button"
                onClick={() => setFeedbackMsg(null)}
                className="text-emerald-600 hover:text-emerald-900 font-bold"
              >
                ×
              </button>
            </div>
          )}

          {/* TAB 1: THÔNG TIN CHUNG */}
          {leadDetailTab === 'info' && (
            <LeadDetailInfoTab
              user={user}
              selectedLead={selectedLead}
              leads={leads}
              selectedFraud={selectedFraud}
              selectedHorizon={selectedHorizon}
              canEditSelectedLead={canEditSelectedLead}
              submitting={submitting}
              {...infoTabProps}
            />
          )}

          {/* TAB 2: TIẾN ĐỘ PIPELINE & PHỐI HỢP */}
          {leadDetailTab === 'pipeline' && (
            <LeadDetailPipelineTab
              selectedLead={selectedLead}
              selectedFraud={selectedFraud}
              canEditSelectedLead={canEditSelectedLead}
              canReassign={canReassign}
              submitting={submitting}
              {...pipelineTabProps}
            />
          )}

          {/* TAB 3: TỆP ĐÍNH KÈM */}
          {leadDetailTab === 'attachments' && (
            <LeadDetailAttachmentsTab
              selectedLead={selectedLead}
              canUploadAttachment={canUploadAttachment}
              submitting={submitting}
              {...attachmentsTabProps}
            />
          )}

          {/* TAB 4: LỊCH SỬ */}
          {leadDetailTab === 'activity' && (
            <LeadActivityTimeline activities={selectedLead.activities || []} />
          )}
        </div>
      </div>
    </div>
  );
}
