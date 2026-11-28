'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Cpu,
  KeyRound,
  Loader2,
  XCircle,
} from 'lucide-react';
import type { AiProviderId } from '@toantrung/contracts';
import type { ProviderStatusInfo } from './ai-workspace-helpers';
import type { TestAiConnectionResult } from './hooks/useAiProviderConfig';
import {
  hasProviderStatusError,
  resolveStudioApiConnectionState,
} from './studio-api-status';

export interface StudioApiStatusPillProps {
  providerStatus: ProviderStatusInfo | null;
  selectedProviderId: AiProviderId;
  selectedModelId: string;
  consultantModelName: string;
  testingAiConnection: boolean;
  testAiResult: TestAiConnectionResult | null;
  onTestLiveConnection: (providerId: AiProviderId, modelId: string, apiEndpoint?: string) => Promise<void>;
  onOpenKeyConfig: (tab: 'select_ai' | 'setting_ai', providerId?: AiProviderId) => void;
}

export function StudioApiStatusPill({
  providerStatus,
  selectedProviderId,
  selectedModelId,
  consultantModelName,
  testingAiConnection,
  testAiResult,
  onTestLiveConnection,
  onOpenKeyConfig,
}: StudioApiStatusPillProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const resolved = useMemo(
    () =>
      resolveStudioApiConnectionState({
        providerStatus,
        selectedProviderId,
        selectedModelId,
        testAiResult: testAiResult
          ? {
              connected: testAiResult.connected,
              message: testAiResult.replyText,
              replyText: testAiResult.replyText,
              latencyMs: testAiResult.latencyMs,
              providerId: testAiResult.providerId,
              modelTested: testAiResult.modelTested,
            }
          : null,
      }),
    [providerStatus, selectedProviderId, selectedModelId, testAiResult],
  );

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const pillColors =
    resolved.health === 'connected'
      ? 'border-emerald-200 bg-emerald-50/75 text-emerald-950 hover:bg-emerald-100/80'
      : resolved.health === 'error'
        ? 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100/80'
        : 'border-amber-300 bg-amber-50/85 text-amber-950 hover:bg-amber-100/80';

  const pillShortLabel =
    resolved.health === 'connected'
      ? `API OK · ${consultantModelName && !consultantModelName.startsWith('Chưa kết nối') ? consultantModelName : resolved.activeModel}`
      : resolved.health === 'error'
        ? 'Lỗi API'
        : 'Chưa gắn API';

  const targetTestProviderId = (resolved.activeProviderId || selectedProviderId || 'google_imagen') as AiProviderId;
  const targetTestModelId = resolved.activeModel || selectedModelId || '';
  const targetEndpoint = resolved.activeProvider?.apiEndpoint;

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        data-testid="open-multi-ai-hub-btn"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold shadow-2xs transition max-w-[235px] ${pillColors}`}
        title={`${resolved.headline}: ${resolved.detail}`}
      >
        <span
          className={`h-2 w-2 rounded-full shrink-0 ${
            resolved.health === 'connected'
              ? 'bg-emerald-500'
              : resolved.health === 'error'
                ? 'bg-rose-500 animate-pulse'
                : 'bg-amber-500'
          }`}
        />
        <Cpu className="h-3.5 w-3.5 shrink-0 opacity-75" />
        <span className="truncate">{pillShortLabel}</span>
        <ChevronDown className={`h-3 w-3 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Chẩn đoán kết nối API AI Studio"
          className="absolute right-0 top-full mt-2 w-[360px] max-w-[calc(100vw-24px)] rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl z-50 space-y-3 text-left"
        >
          {/* Status summary header */}
          <div
            className={`rounded-xl border p-2.5 flex items-start gap-2.5 ${
              resolved.health === 'connected'
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                : resolved.health === 'error'
                  ? 'border-rose-200 bg-rose-50/80 text-rose-950'
                  : 'border-amber-200 bg-amber-50/80 text-amber-950'
            }`}
          >
            {resolved.health === 'connected' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : resolved.health === 'error' ? (
              <XCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">{resolved.headline}</span>
                {testAiResult && typeof testAiResult.latencyMs === 'number' && (
                  <span className="text-[11px] font-semibold tabular-nums opacity-80">
                    {testAiResult.latencyMs}ms
                  </span>
                )}
              </div>
              <p className="text-[11px] leading-relaxed break-words opacity-90">{resolved.detail}</p>
            </div>
          </div>

          {/* Cloud providers status list (excludes local_sandbox) */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Trạng thái các cổng Cloud AI
            </div>
            <div className="space-y-1 max-h-44 overflow-y-auto pr-0.5">
              {resolved.cloudProviders.length === 0 ? (
                <div className="text-xs text-slate-500 py-2">
                  Chưa có cấu hình Cloud Provider từ máy chủ.
                </div>
              ) : (
                resolved.cloudProviders.map((prov) => {
                  const hasErr = hasProviderStatusError(prov.statusLabel);
                  const dotClass = hasErr
                    ? 'bg-rose-500'
                    : prov.isConfigured
                      ? 'bg-emerald-500'
                      : 'bg-slate-300';
                  return (
                    <div
                      key={prov.providerId}
                      className="rounded-lg border border-slate-100 bg-slate-50/75 px-2.5 py-1.5 text-[11px] space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className={`h-2 w-2 rounded-full shrink-0 ${dotClass}`} />
                          <span className="font-bold text-slate-800 truncate">
                            {prov.providerName || prov.shortName || prov.providerId}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-slate-500 truncate max-w-[135px]">
                          {prov.activeModel || '—'}
                        </span>
                      </div>
                      <div
                        className={`text-[10.5px] truncate ${
                          hasErr
                            ? 'text-rose-700 font-semibold'
                            : prov.isConfigured
                              ? 'text-emerald-700'
                              : 'text-slate-500'
                        }`}
                        title={prov.statusLabel}
                      >
                        {prov.maskedApiKey ? `${prov.maskedApiKey} · ` : ''}
                        {prov.statusLabel || (prov.isConfigured ? 'Đã cấu hình' : 'Chưa gắn Key')}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Live test result banner inside popover if triggered */}
          {testAiResult && (
            <div
              className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
                testAiResult.connected
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}
            >
              <span className="font-bold">
                {testAiResult.connected ? 'Ping sống OK' : 'Ping thất bại'}:{' '}
              </span>
              <span className="break-words">{testAiResult.replyText}</span>
            </div>
          )}

          {/* Action buttons */}
          <div className="flex items-center gap-1.5 pt-1 border-t border-slate-100">
            <button
              type="button"
              disabled={testingAiConnection || resolved.configuredCount === 0}
              onClick={() => {
                void onTestLiveConnection(
                  targetTestProviderId,
                  targetTestModelId,
                  targetEndpoint,
                );
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 px-2.5 py-1.5 text-xs font-bold text-[#0F275C] transition disabled:opacity-50"
              title={
                resolved.configuredCount === 0
                  ? 'Cần gắn API Key trước khi ping trực tiếp'
                  : 'Gọi kiểm tra trực tiếp tới Cloud API đang chọn'
              }
            >
              {testingAiConnection ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Activity className="h-3.5 w-3.5" />
              )}
              <span>{testingAiConnection ? 'Đang ping...' : 'Kiểm tra kết nối ngay'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenKeyConfig('setting_ai', targetTestProviderId);
              }}
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 transition"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>Cài đặt Key</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
