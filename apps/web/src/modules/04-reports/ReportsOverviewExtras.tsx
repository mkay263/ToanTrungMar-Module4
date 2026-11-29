'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowUpRight, BookOpen, PenLine, Sparkles } from 'lucide-react';
import { METRIC_DICTIONARY, type M04ResultsReportDto } from '@toantrung/contracts';

export interface ReportsChannelPipelineCardProps {
  rightCardMode: 'channel' | 'pipeline';
  setRightCardMode: (m: 'channel' | 'pipeline') => void;
  channelChartRows: M04ResultsReportDto['tables']['byChannel'];
  maxChannelValid: number;
  data: M04ResultsReportDto;
}

export function ReportsChannelPipelineCard({
  rightCardMode,
  setRightCardMode,
  channelChartRows,
  maxChannelValid,
  data,
}: ReportsChannelPipelineCardProps) {
  return (
                    <div className="lg:col-span-4 rounded-[16px] border border-slate-200 bg-white p-4 shadow-xs flex flex-col">
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <h2 className="text-sm font-bold text-[#0F172A]">
                          {rightCardMode === 'channel' ? 'Kênh nguồn' : 'Trạng thái xử lý'}
                        </h2>
                        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
                          <button
                            type="button"
                            onClick={() => setRightCardMode('channel')}
                            className={`px-2 py-1 rounded-md transition ${
                              rightCardMode === 'channel'
                                ? 'bg-white text-slate-900 shadow-2xs'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            Kênh
                          </button>
                          <button
                            type="button"
                            onClick={() => setRightCardMode('pipeline')}
                            className={`px-2 py-1 rounded-md transition ${
                              rightCardMode === 'pipeline'
                                ? 'bg-white text-slate-900 shadow-2xs'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            Pipeline
                          </button>
                        </div>
                      </div>

                      <div className="flex-1 min-h-[244px] overflow-y-auto pr-1 flex flex-col justify-center">
                        {rightCardMode === 'channel' ? (
                          channelChartRows.length === 0 ? (
                            <div className="text-center text-xs text-slate-500 py-8">
                              Chưa phát sinh Lead hợp lệ trong phạm vi này.
                            </div>
                          ) : (
                            <div className="space-y-3">
                              {channelChartRows.map((ch) => {
                                const pctWidth = Math.max(
                                  4,
                                  Math.round((ch.validCount / maxChannelValid) * 100),
                                );
                                return (
                                  <div key={ch.channel} className="space-y-1">
                                    <div className="flex items-center justify-between text-xs">
                                      <span
                                        className="font-medium text-slate-800 truncate pr-2"
                                        title={ch.channel}
                                      >
                                        {ch.channel}
                                      </span>
                                      <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                                        {ch.validCount}
                                        {ch.shareOfValidPct !== null &&
                                        ch.shareOfValidPct !== undefined ? (
                                          <span className="text-slate-400 font-normal">
                                            {' '}
                                            ({ch.shareOfValidPct}%)
                                          </span>
                                        ) : null}
                                      </span>
                                    </div>
                                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                                      <div
                                        className="h-full rounded-full bg-[#1E3A8A] transition-all"
                                        style={{ width: `${pctWidth}%` }}
                                      />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )
                        ) : (data.charts.statusDistribution || []).length === 0 ? (
                          <div className="text-center text-xs text-slate-500 py-8">
                            Chưa có hồ sơ trong phạm vi này.
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            {(data.charts.statusDistribution || []).map((st) => {
                              const barColor =
                                st.statusKey === 'won'
                                  ? 'bg-emerald-600'
                                  : st.statusKey === 'lost' || st.statusKey === 'spam'
                                    ? 'bg-slate-400'
                                    : st.statusKey === 'quote_sent'
                                      ? 'bg-blue-600'
                                      : 'bg-[#1E3A8A]';
                              return (
                                <div key={st.statusKey} className="space-y-1">
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="font-medium text-slate-800 truncate pr-2">
                                      {st.label}
                                    </span>
                                    <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                                      {st.count}{' '}
                                      <span className="text-slate-400 font-normal">
                                        ({st.pctOfTotal}%)
                                      </span>
                                    </span>
                                  </div>
                                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${barColor} transition-all`}
                                      style={{
                                        width: `${Math.max(st.count > 0 ? 4 : 0, Math.round(st.pctOfTotal))}%`,
                                      }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
  );
}

export interface ReportsInsightsAndMethodologyProps {
  data: M04ResultsReportDto;
  canCreateSeoContent: boolean;
  canRequestDesignBrief: boolean;
  canCreateDesignDirect: boolean;
  designHrefFromScope: string;
  openBriefModal: () => void;
}

export function ReportsInsightsAndMethodology({
  data,
  canCreateSeoContent,
  canRequestDesignBrief,
  canCreateDesignDirect,
  designHrefFromScope,
  openBriefModal,
}: ReportsInsightsAndMethodologyProps) {
  return (
    <>
                  <div className="rounded-[16px] border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-sm font-bold text-[#0F172A]">Điểm cần chú ý</h2>
                      <div className="flex flex-wrap items-center gap-2">
                        {canCreateSeoContent && (
                          <Link
                            href={`/ads?tab=content&website=${encodeURIComponent(data.scope.domain || 'toantrung.com.vn')}`}
                            className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
                          >
                            <PenLine className="w-3.5 h-3.5 text-blue-700" />
                            <span>Đề xuất bài SEO</span>
                          </Link>
                        )}
                        {canRequestDesignBrief &&
                          (canCreateDesignDirect ? (
                            <Link
                              href={designHrefFromScope}
                              className="h-8 px-3 rounded-lg bg-[#0B1D48] hover:bg-[#172D6E] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>Tạo brief thiết kế</span>
                            </Link>
                          ) : (
                            <button
                              type="button"
                              onClick={openBriefModal}
                              className="h-8 px-3 rounded-lg bg-[#0B1D48] hover:bg-[#172D6E] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>Tạo brief thiết kế</span>
                            </button>
                          ))}
                      </div>
                    </div>

                    {data.marketingInsights && data.marketingInsights.summaryFindings.length > 0 ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {data.marketingInsights.summaryFindings.map((f) => (
                          <div
                            key={f.id}
                            className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col justify-between gap-2"
                          >
                            <div>
                              <div className="text-xs font-bold text-slate-900">{f.title}</div>
                              <p className="text-xs text-slate-600 mt-1">{f.evidenceText}</p>
                            </div>
                            {f.actionHref && f.actionLabel && (
                              <Link
                                href={f.actionHref}
                                className="text-xs font-semibold text-[#1E3A8A] hover:underline inline-flex items-center gap-1 self-start"
                              >
                                <span>{f.actionLabel}</span>
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              </Link>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">
                        Chưa ghi nhận điểm bất thường trong phạm vi đang chọn.
                      </p>
                    )}
                  </div>

                  {/* 1 mục đóng/mở gọn: Cách tính chỉ số */}
                  <details className="rounded-[14px] border border-slate-200 bg-white overflow-hidden">
                    <summary className="px-4 py-3 text-xs font-bold text-slate-800 cursor-pointer flex items-center justify-between hover:bg-slate-50">
                      <span className="inline-flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-[#1E3A8A]" />
                        Cách tính chỉ số
                      </span>
                      <span className="text-[11px] font-normal text-slate-500">Mở rộng</span>
                    </summary>
                    <div className="p-4 border-t border-slate-100 text-xs text-slate-600 space-y-2">
                      <div>
                        <strong>Phạm vi kỳ:</strong> {data.scope.cohortDefinition}
                      </div>
                      <div>
                        <strong>Tỷ lệ chốt:</strong> {data.metrics.winRateDefinition}
                      </div>
                      <div>
                        <strong>CPL quảng cáo hợp lệ:</strong> Chia chi phí quảng cáo thực tế cho số
                        Lead hợp lệ phát sinh từ quảng cáo, không chia bình quân cho toàn bộ Lead.
                      </div>
                      <div>
                        <strong>Lọc chất lượng:</strong>{' '}
                        {METRIC_DICTIONARY.validLeadCount?.formula || 'Loại trừ thư rác'} ·{' '}
                        {METRIC_DICTIONARY.effectiveLeadCount?.formula || 'Loại trừ trùng lặp'}
                      </div>
                      <div>
                        <strong>Phạm vi số liệu:</strong> Báo cáo chỉ hiển thị chi phí quảng cáo, CPL
                        và tỷ lệ chuyển đổi.
                      </div>
                    </div>
                  </details>
    </>
  );
}
