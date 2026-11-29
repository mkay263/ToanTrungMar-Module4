'use client';

import React from 'react';
import { CheckCircle2, Send, X } from 'lucide-react';

export interface ReportDesignBriefModalProps {
  dialogRef: React.RefObject<HTMLDialogElement | null>;
  websiteLabel?: string;
  startDate?: string;
  endDate?: string;
  briefTitle: string;
  onChangeBriefTitle: (val: string) => void;
  briefObjective: string;
  onChangeBriefObjective: (val: string) => void;
  briefChannel: string;
  onChangeBriefChannel: (val: string) => void;
  briefFormat: string;
  onChangeBriefFormat: (val: string) => void;
  briefHeadline: string;
  onChangeBriefHeadline: (val: string) => void;
  briefCta: string;
  onChangeBriefCta: (val: string) => void;
  briefErrorMsg: string | null;
  briefResultMsg: string | null;
  briefSubmitting: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export function ReportDesignBriefModal({
  dialogRef,
  websiteLabel,
  startDate,
  endDate,
  briefTitle,
  onChangeBriefTitle,
  briefObjective,
  onChangeBriefObjective,
  briefChannel,
  onChangeBriefChannel,
  briefFormat,
  onChangeBriefFormat,
  briefHeadline,
  onChangeBriefHeadline,
  briefCta,
  onChangeBriefCta,
  briefErrorMsg,
  briefResultMsg,
  briefSubmitting,
  onSubmit,
  onClose,
}: ReportDesignBriefModalProps) {
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="reports-brief-dialog-title"
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, unknown>)}
      className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl p-0 backdrop:bg-slate-900/45 backdrop:backdrop-blur-xs overscroll-contain"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
        <div>
          <h2 id="reports-brief-dialog-title" className="text-sm font-bold text-[#0F172A]">
            Tạo Brief thiết kế
          </h2>
          <p className="text-xs text-slate-500">
            Kèm số liệu kỳ đang chọn ({websiteLabel} · {startDate} → {endDate})
          </p>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70"
          aria-label="Đóng"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <form onSubmit={onSubmit} className="p-5 space-y-3 text-xs">
        <div>
          <label htmlFor="reports-brief-title" className="block font-semibold text-slate-700 mb-1">
            Tên yêu cầu / ấn phẩm *
          </label>
          <input
            id="reports-brief-title"
            type="text"
            required
            autoFocus
            value={briefTitle}
            onChange={(e) => onChangeBriefTitle(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label
            htmlFor="reports-brief-objective"
            className="block font-semibold text-slate-700 mb-1"
          >
            Mục tiêu chiến dịch
          </label>
          <textarea
            id="reports-brief-objective"
            rows={2}
            value={briefObjective}
            onChange={(e) => onChangeBriefObjective(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="reports-brief-channel"
              className="block font-semibold text-slate-700 mb-1"
            >
              Kênh sử dụng
            </label>
            <input
              id="reports-brief-channel"
              type="text"
              value={briefChannel}
              onChange={(e) => onChangeBriefChannel(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label
              htmlFor="reports-brief-format"
              className="block font-semibold text-slate-700 mb-1"
            >
              Định dạng &amp; kích thước
            </label>
            <input
              id="reports-brief-format"
              type="text"
              value={briefFormat}
              onChange={(e) => onChangeBriefFormat(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="reports-brief-headline"
              className="block font-semibold text-slate-700 mb-1"
            >
              Tiêu đề chính
            </label>
            <input
              id="reports-brief-headline"
              type="text"
              value={briefHeadline}
              onChange={(e) => onChangeBriefHeadline(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor="reports-brief-cta" className="block font-semibold text-slate-700 mb-1">
              Nút kêu gọi hành động
            </label>
            <input
              id="reports-brief-cta"
              type="text"
              value={briefCta}
              onChange={(e) => onChangeBriefCta(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
        </div>

        {briefErrorMsg && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-red-700">
            {briefErrorMsg}
          </div>
        )}
        {briefResultMsg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{briefResultMsg}</span>
          </div>
        )}

        <div className="pt-2 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold"
          >
            Đóng
          </button>
          <button
            type="submit"
            disabled={briefSubmitting}
            className="h-9 px-4 rounded-lg bg-[#0B1D48] hover:bg-[#172D6E] text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{briefSubmitting ? 'Đang gửi...' : 'Gửi yêu cầu thiết kế'}</span>
          </button>
        </div>
      </form>
    </dialog>
  );
}
