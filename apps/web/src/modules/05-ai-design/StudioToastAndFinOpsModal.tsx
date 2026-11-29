'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { CheckCircle2, Coins, ShieldAlert, X } from 'lucide-react';
import type { SessionUserDto } from '@toantrung/contracts';

const AiFinOpsControlPanel = dynamic(
  () => import('@/core/components/common/AiFinOpsControlPanel'),
  { ssr: false },
);

export function StudioToastsAndMobileSwitcher(props: {
  successToast: string | null;
  error: string | null;
  setSuccessToast: (v: string | null) => void;
  setError: (v: string | null) => void;
  mobilePane: 'projects' | 'canvas' | 'assistant';
  setMobilePane: (p: 'projects' | 'canvas' | 'assistant') => void;
}) {
  const { successToast, error, setSuccessToast, setError, mobilePane, setMobilePane } = props;
  return (
    <>
      {/* SLEEK FLOATING WEB NOTIFICATION STACK (Success & Error Toasts) */}
      {(successToast || error) && (
        <div className="fixed right-5 top-16 z-50 flex flex-col gap-2 max-w-md w-full pointer-events-none px-4 sm:px-0">
          {successToast && (
            <div
              role="status"
              data-testid="studio-toast-notification"
              className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-emerald-200/90 bg-white/95 p-3.5 shadow-xl backdrop-blur-md ring-1 ring-emerald-500/10 transition-all"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200/70">
                <CheckCircle2 className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-slate-900">Đã cập nhật thành công</div>
                <div className="mt-0.5 text-xs text-slate-600 leading-relaxed">{successToast}</div>
              </div>
              <button
                type="button"
                onClick={() => setSuccessToast(null)}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                Đóng
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-red-200/90 bg-white/95 p-3.5 shadow-xl backdrop-blur-md ring-1 ring-red-500/10 transition-all"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 border border-red-200/70">
                <ShieldAlert className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-red-900">Thông báo hệ thống</div>
                <div className="mt-0.5 text-xs text-red-700 leading-relaxed">{error}</div>
              </div>
              <button
                type="button"
                onClick={() => setError(null)}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                Đóng
              </button>
            </div>
          )}
        </div>
      )}

      {/* Mobile Switcher (<768px) */}
      <div className="md:hidden grid grid-cols-3 gap-1 bg-white border-b border-slate-200 px-3 py-1.5 shrink-0 text-xs font-bold">
        {[
          { id: 'projects' as const, label: 'Dự án & Kho ảnh' },
          { id: 'canvas' as const, label: 'Phối cảnh' },
          { id: 'assistant' as const, label: 'Trợ lý & Thông số' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobilePane(tab.id)}
            className={`py-1.5 rounded-lg text-center transition ${
              mobilePane === tab.id ? 'bg-[#1E3A8A] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

    </>
  );
}

export function StudioTokenFinOpsModal(props: {
  showTokenFinOpsModal: boolean;
  setShowTokenFinOpsModal: (b: boolean) => void;
  user: SessionUserDto | null;
  setLiveTokenSummary: (
    s: { monthTokens: number; monthCalls: number; monthCostUsdFormatted: string } | null
  ) => void;
}) {
  const { showTokenFinOpsModal, setShowTokenFinOpsModal, user, setLiveTokenSummary } = props;
  return (
    <>
      {showTokenFinOpsModal && (
        <div
          data-testid="m05-token-finops-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-3 sm:p-6"
          onClick={() => setShowTokenFinOpsModal(false)}
        >
          <div
            className="w-full max-w-5xl max-h-[90vh] overflow-y-auto rounded-2xl bg-slate-50 border border-slate-200 shadow-2xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Coins className="w-4 h-4 text-purple-700" />
                <span className="font-bold text-sm text-slate-900">
                  Bảng Theo Dõi Tiêu Thụ Token &amp; Chi Phí AI — Studio Thiết Kế M05
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowTokenFinOpsModal(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                <X className="w-3.5 h-3.5" />
                <span>Đóng</span>
              </button>
            </div>
            <AiFinOpsControlPanel
              user={user}
              defaultModule="05-ai-design"
              showRecentLogs
              onSummaryLoaded={(res) => setLiveTokenSummary(res.myStats)}
            />
          </div>
        </div>
      )}

    </>
  );
}
