'use client';

import React, { useState } from 'react';
import { ArrowRightLeft, CheckSquare, Layers, Loader2, X } from 'lucide-react';
import {
  LOST_REASONS,
  PIPELINE_STATUSES,
  PIPELINE_STATUS_LABELS,
  REASSIGN_REASONS,
  type BulkLeadActionResultDto,
  type PipelineStatus,
  type SalesAssigneeOptionDto,
} from '@toantrung/contracts';
import { apiRequest, ApiClientError } from '@/core/http/client';

export interface LeadBulkActionBarProps {
  selectedIds: number[];
  canReassign: boolean;
  canUpdatePipeline: boolean;
  salesOptions: SalesAssigneeOptionDto[];
  csrfToken?: string;
  onClearSelection: () => void;
  onCompleted: (result: BulkLeadActionResultDto, summaryMessage: string) => Promise<void> | void;
  onError: (message: string) => void;
}

export function LeadBulkActionBar({
  selectedIds,
  canReassign,
  canUpdatePipeline,
  salesOptions,
  csrfToken,
  onClearSelection,
  onCompleted,
  onError,
}: LeadBulkActionBarProps) {
  const [mode, setMode] = useState<'none' | 'reassign' | 'status'>('none');
  const [targetSalesId, setTargetSalesId] = useState<string>('');
  const [reassignReason, setReassignReason] = useState<(typeof REASSIGN_REASONS)[number]>(
    'Không đúng thế mạnh',
  );
  const [targetStatus, setTargetStatus] = useState<PipelineStatus>('quoting');
  const [statusReason, setStatusReason] = useState<string>(LOST_REASONS[0]);
  const [submitting, setSubmitting] = useState(false);

  if (selectedIds.length === 0 || (!canReassign && !canUpdatePipeline)) {
    return null;
  }

  const runBulkReassign = async () => {
    const toSalesId = Number(targetSalesId);
    if (!Number.isInteger(toSalesId) || toSalesId <= 0) {
      onError('Vui lòng chọn Nhân viên Kinh doanh nhận bàn giao.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await apiRequest<BulkLeadActionResultDto>('/api/v1/leads/bulk', {
        method: 'POST',
        csrfToken,
        body: {
          action: 'reassign_sales',
          leadIds: selectedIds,
          toSalesId,
          reasonCategory: reassignReason,
        },
      });
      const targetName =
        salesOptions.find((s) => s.id === toSalesId)?.fullName || `Sales #${toSalesId}`;
      const skippedSummary =
        result.skipped.length > 0
          ? ` (Bỏ qua ${result.skipped.length} hồ sơ: ${result.skipped[0]?.reason})`
          : '';
      await onCompleted(
        result,
        `Đã chuyển giao ${result.succeededIds.length}/${result.totalRequested} hồ sơ cho ${targetName}.${skippedSummary}`,
      );
      setMode('none');
    } catch (err) {
      onError(
        err instanceof ApiClientError
          ? err.message
          : 'Không thể chuyển giao hàng loạt. Vui lòng thử lại.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const runBulkTransition = async () => {
    const trimmedReason = statusReason.trim();
    if (targetStatus === 'lost' && !trimmedReason) {
      onError('Bắt buộc chọn lý do khi chuyển trạng thái sang "Thất bại".');
      return;
    }
    setSubmitting(true);
    try {
      const result = await apiRequest<BulkLeadActionResultDto>('/api/v1/leads/bulk', {
        method: 'POST',
        csrfToken,
        body: {
          action: 'transition_pipeline',
          leadIds: selectedIds,
          toStatus: targetStatus,
          reason: targetStatus === 'lost' ? trimmedReason : undefined,
        },
      });
      const skippedSummary =
        result.skipped.length > 0
          ? ` (Bỏ qua ${result.skipped.length} hồ sơ: ${result.skipped[0]?.reason})`
          : '';
      await onCompleted(
        result,
        `Đã chuyển ${result.succeededIds.length}/${result.totalRequested} hồ sơ sang "${PIPELINE_STATUS_LABELS[targetStatus]}".${skippedSummary}`,
      );
      setMode('none');
    } catch (err) {
      onError(
        err instanceof ApiClientError
          ? err.message
          : 'Không thể chuyển trạng thái hàng loạt. Vui lòng thử lại.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Thanh thao tác hàng loạt Lead"
      className="rounded-xl border border-blue-200 bg-[#F0F5FF] px-3.5 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-2.5 py-1 text-xs font-semibold text-white">
          <CheckSquare className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Đã chọn {selectedIds.length} hồ sơ</span>
        </span>

        {canReassign && (
          <button
            type="button"
            disabled={submitting}
            onClick={() => setMode((prev) => (prev === 'reassign' ? 'none' : 'reassign'))}
            className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
              mode === 'reassign'
                ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                : 'bg-white text-slate-800 border-slate-200 hover:border-[#1E3A8A] hover:text-[#1E3A8A]'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Gán Sales hàng loạt</span>
          </button>
        )}

        {canUpdatePipeline && (
          <button
            type="button"
            disabled={submitting}
            onClick={() => setMode((prev) => (prev === 'status' ? 'none' : 'status'))}
            className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
              mode === 'status'
                ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                : 'bg-white text-slate-800 border-slate-200 hover:border-[#1E3A8A] hover:text-[#1E3A8A]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Đổi trạng thái Pipeline</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {mode === 'reassign' && canReassign && (
          <>
            <select
              aria-label="Chọn Sales nhận bàn giao"
              value={targetSalesId}
              onChange={(e) => setTargetSalesId(e.target.value)}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-[#1E3A8A] focus:outline-none"
            >
              <option value="">-- Chọn Sales nhận --</option>
              {salesOptions.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.fullName} ({s.activeLeadCount} Lead)
                </option>
              ))}
            </select>

            <select
              aria-label="Chọn lý do bàn giao"
              value={reassignReason}
              onChange={(e) => setReassignReason(e.target.value as (typeof REASSIGN_REASONS)[number])}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-[#1E3A8A] focus:outline-none"
            >
              {REASSIGN_REASONS.map((r) => (
                <option key={r} value={r}>
                  Lý do: {r}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={submitting || !targetSalesId}
              onClick={() => void runBulkReassign()}
              className="h-8 px-3 rounded-lg bg-[#1E3A8A] hover:bg-[#172D6E] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Xác nhận gán</span>
            </button>
          </>
        )}

        {mode === 'status' && canUpdatePipeline && (
          <>
            <select
              aria-label="Chọn trạng thái Pipeline mới"
              value={targetStatus}
              onChange={(e) => setTargetStatus(e.target.value as PipelineStatus)}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-[#1E3A8A] focus:outline-none"
            >
              {PIPELINE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {PIPELINE_STATUS_LABELS[st]}
                </option>
              ))}
            </select>

            {targetStatus === 'lost' && (
              <select
                aria-label="Chọn lý do thất bại"
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-[#1E3A8A] focus:outline-none"
              >
                {LOST_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={() => void runBulkTransition()}
              className="h-8 px-3 rounded-lg bg-[#1E3A8A] hover:bg-[#172D6E] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Áp dụng trạng thái</span>
            </button>
          </>
        )}

        <button
          type="button"
          disabled={submitting}
          onClick={() => {
            setMode('none');
            onClearSelection();
          }}
          className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 inline-flex items-center gap-1"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Bỏ chọn</span>
        </button>
      </div>
    </div>
  );
}
