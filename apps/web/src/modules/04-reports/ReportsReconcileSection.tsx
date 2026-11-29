'use client';

import React from 'react';
import { Calculator, Search } from 'lucide-react';
import type { M04ResultsReportDto } from '@toantrung/contracts';

export type ReconcileTabKey = 'website' | 'channel' | 'campaign';

export interface RatioMetricOption {
  key: string;
  label: string;
  kind: 'vnd' | 'count';
}

export const RECONCILE_TABS: Array<{ key: ReconcileTabKey; label: string }> = [
  { key: 'website', label: 'Theo Website' },
  { key: 'channel', label: 'Theo Kênh Marketing' },
  { key: 'campaign', label: 'Theo Chiến dịch' },
];

export interface ReportsReconcileSectionProps {
  data: M04ResultsReportDto;
  reconcileSearch: string;
  setReconcileSearch: (val: string) => void;
  ratioCalcOpen: boolean;
  setRatioCalcOpen: React.Dispatch<React.SetStateAction<boolean>>;
  tabListId: string;
  activeTab: ReconcileTabKey;
  tabRefs: React.MutableRefObject<Record<ReconcileTabKey, HTMLButtonElement | null>>;
  handleSelectReconcileTab: (key: ReconcileTabKey) => void;
  handleTabKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => void;
  selectedNumOpt: RatioMetricOption;
  selectedDenOpt: RatioMetricOption;
  setRatioNumKey: (val: string) => void;
  setRatioDenKey: (val: string) => void;
  ratioOptions: RatioMetricOption[];
  ratioAsPercent: boolean;
  setRatioAsPercent: (val: boolean) => void;
  getAriaSort: (col: string) => 'ascending' | 'descending' | 'none';
  handleSortClick: (col: string) => void;
  renderSortIcon: (col: string) => React.ReactNode;
  sortedWebsites: M04ResultsReportDto['tables']['byWebsite'];
  sortedChannels: M04ResultsReportDto['tables']['byChannel'];
  sortedCampaigns: M04ResultsReportDto['tables']['byCampaign'];
  handleQuickFilterWebsite: (website: string) => void;
  formatVnd: (val: number) => string;
  computeRowRatioLabel: (row: Record<string, unknown>) => string;
}

export function ReportsReconcileSection(props: ReportsReconcileSectionProps) {
  const {
    data,
    reconcileSearch,
    setReconcileSearch,
    ratioCalcOpen,
    setRatioCalcOpen,
    tabListId,
    activeTab,
    tabRefs,
    handleSelectReconcileTab,
    handleTabKeyDown,
    selectedNumOpt,
    selectedDenOpt,
    setRatioNumKey,
    setRatioDenKey,
    ratioOptions,
    ratioAsPercent,
    setRatioAsPercent,
    getAriaSort,
    handleSortClick,
    renderSortIcon,
    sortedWebsites,
    sortedChannels,
    sortedCampaigns,
    handleQuickFilterWebsite,
    formatVnd,
    computeRowRatioLabel,
  } = props;

  return (
                <div className="rounded-[16px] border border-slate-200 bg-white shadow-xs overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 bg-slate-50/70">
                    <div>
                      <h2 className="text-sm font-bold text-[#0F172A]">Đối chiếu nguồn &amp; hiệu quả</h2>
                      {data.metrics.adReconciliationNote && (
                        <p className="text-xs text-slate-500 mt-0.5">
                          {data.metrics.adReconciliationNote}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={reconcileSearch}
                          onChange={(e) => setReconcileSearch(e.target.value)}
                          placeholder="Tìm website, kênh, chiến dịch..."
                          className="h-8 pl-8 pr-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-400 w-48 sm:w-56"
                        />
                      </div>

                      <button
                        type="button"
                        aria-pressed={ratioCalcOpen}
                        onClick={() => setRatioCalcOpen((v) => !v)}
                        className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                          ratioCalcOpen
                            ? 'bg-emerald-600 border-emerald-600 text-white shadow-2xs'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Calculator className="w-3.5 h-3.5" />
                        <span>{ratioCalcOpen ? 'Đang bật Tính Nhanh' : 'Tính Nhanh'}</span>
                      </button>

                      <div
                        role="tablist"
                        aria-labelledby={tabListId}
                        className="flex flex-wrap gap-1"
                      >
                        <span id={tabListId} className="sr-only">
                          Chọn nhóm đối chiếu
                        </span>
                        {RECONCILE_TABS.map((t, idx) => {
                          const selected = activeTab === t.key;
                          return (
                            <button
                              key={t.key}
                              ref={(el) => {
                                tabRefs.current[t.key] = el;
                              }}
                              type="button"
                              role="tab"
                              id={`reconcile-tab-${t.key}`}
                              aria-selected={selected}
                              aria-controls={`reconcile-panel-${t.key}`}
                              tabIndex={selected ? 0 : -1}
                              onClick={() => handleSelectReconcileTab(t.key)}
                              onKeyDown={(e) => handleTabKeyDown(e, idx)}
                              className={`h-8 px-3 rounded-lg text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                                selected
                                  ? 'bg-[#0B1D48] text-white'
                                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {t.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Thanh tính tỷ lệ A ÷ B */}
                  {ratioCalcOpen && (
                    <div className="px-4 py-2.5 bg-blue-50/60 border-b border-blue-100 flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[#1E3A8A]">Cột tính thêm:</span>
                      <select
                        value={selectedNumOpt.key}
                        onChange={(e) => setRatioNumKey(e.target.value)}
                        aria-label="Tử số A"
                        className="h-8 px-2 rounded-lg border border-blue-200 bg-white text-slate-800 font-medium"
                      >
                        {ratioOptions.map((opt) => (
                          <option key={opt.key} value={opt.key}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <span className="font-bold text-slate-500">÷</span>
                      <select
                        value={selectedDenOpt.key}
                        onChange={(e) => setRatioDenKey(e.target.value)}
                        aria-label="Mẫu số B"
                        className="h-8 px-2 rounded-lg border border-blue-200 bg-white text-slate-800 font-medium"
                      >
                        {ratioOptions.map((opt) => (
                          <option key={opt.key} value={opt.key}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <label className="inline-flex items-center gap-1.5 ml-1 px-2 py-1 rounded-lg bg-white border border-blue-200 cursor-pointer font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={ratioAsPercent}
                          onChange={(e) => setRatioAsPercent(e.target.checked)}
                        />
                        <span>Hiển thị %</span>
                      </label>
                    </div>
                  )}

                  <div
                    role="tabpanel"
                    id={`reconcile-panel-${activeTab}`}
                    aria-labelledby={`reconcile-tab-${activeTab}`}
                    tabIndex={0}
                    className="overflow-x-auto focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-300"
                  >
                    {activeTab === 'website' && (
                      <table className="w-full text-sm text-left">
                        <thead className="bg-slate-50 text-xs uppercase text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="px-4 py-2.5">Website nguồn</th>
                            <th className="px-3 py-2.5 text-right" aria-sort={getAriaSort('adCost')}>
                              <button
                                type="button"
                                onClick={() => handleSortClick('adCost')}
                                className="inline-flex items-center gap-1 hover:text-slate-900"
                              >
                                <span>Chi phí Ads</span>
                                {renderSortIcon('adCost')}
                              </button>
                            </th>
                            <th className="px-3 py-2.5 text-right" aria-sort={getAriaSort('lead')}>
                              <button
                                type="button"
                                onClick={() => handleSortClick('lead')}
                                className="inline-flex items-center gap-1 hover:text-slate-900"
                              >
                                <span>Tiếp nhận</span>
                                {renderSortIcon('lead')}
                              </button>
                            </th>
                            <th className="px-3 py-2.5 text-right" aria-sort={getAriaSort('valid')}>
                              <button
                                type="button"
                                onClick={() => handleSortClick('valid')}
                                className="inline-flex items-center gap-1 hover:text-slate-900"
                              >
                                <span>Hợp lệ</span>
                                {renderSortIcon('valid')}
                              </button>
                            </th>
                            <th className="px-3 py-2.5 text-right">Lead từ Ads</th>
                            <th className="px-3 py-2.5 text-right" aria-sort={getAriaSort('cpl')}>
                              <button
                                type="button"
                                onClick={() => handleSortClick('cpl')}
                                className="inline-flex items-center gap-1 hover:text-slate-900"
                              >
                                <span>CPL Ads</span>
                                {renderSortIcon('cpl')}
                              </button>
                            </th>
                            <th className="px-3 py-2.5 text-right" aria-sort={getAriaSort('won')}>
                              <button
                                type="button"
                                onClick={() => handleSortClick('won')}
                                className="inline-flex items-center gap-1 hover:text-slate-900"
                              >
                                <span>Chốt / Tỷ lệ</span>
                                {renderSortIcon('won')}
                              </button>
                            </th>
                            {ratioCalcOpen && (
                              <th className="px-3 py-2.5 text-right text-[#1E3A8A]">
                                {selectedNumOpt.label} ÷ {selectedDenOpt.label}
                              </th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 tabular-nums">
                          {sortedWebsites.length === 0 ? (
                            <tr>
                              <td
                                colSpan={ratioCalcOpen ? 8 : 7}
                                className="px-4 py-8 text-center text-xs text-slate-500"
                              >
                                Không có dữ liệu website khớp bộ lọc.
                              </td>
                            </tr>
                          ) : (
                            sortedWebsites.map((w) => (
                              <tr key={w.website} className="hover:bg-slate-50">
                                <td className="px-4 py-2.5 font-medium text-slate-800">
                                  {!w.isUnclassifiedWebsite ? (
                                    <button
                                      type="button"
                                      onClick={() => handleQuickFilterWebsite(w.website)}
                                      className="hover:text-blue-700 hover:underline text-left"
                                      title="Lọc nhanh báo cáo theo website này"
                                    >
                                      {w.website}
                                    </button>
                                  ) : (
                                    <span>{w.website}</span>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-right text-slate-700">
                                  {w.adCost !== null && w.adCost !== undefined
                                    ? formatVnd(w.adCost)
                                    : '—'}
                                </td>
                                <td className="px-3 py-2.5 text-right text-slate-700">
                                  {w.leadCount}
                                </td>
                                <td className="px-3 py-2.5 text-right font-semibold text-indigo-700">
                                  {w.validCount}
                                </td>
                                <td className="px-3 py-2.5 text-right text-slate-700">
                                  {w.adLeadCount}
                                </td>
                                <td className="px-3 py-2.5 text-right font-semibold text-blue-700">
                                  {w.cpl !== null ? formatVnd(w.cpl) : '—'}
                                </td>
                                <td className="px-3 py-2.5 text-right font-semibold text-emerald-700">
                                  {w.wonCount}
                                  <span className="text-xs font-normal text-slate-500 ml-1">
                                    (
                                    {w.winRatePct !== null && w.winRatePct !== undefined
                                      ? `${w.winRatePct}%`
                                      : '—'}
                                    )
                                  </span>
                                </td>
                                {ratioCalcOpen && (
                                  <td className="px-3 py-2.5 text-right font-bold text-[#1E3A8A] bg-blue-50/40">
                                    {computeRowRatioLabel(w as unknown as Record<string, unknown>)}
                                  </td>
                                )}
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    )}

                    {activeTab === 'channel' && (
                      <table className="w-full text-sm text-left">
                        <thead className="bg-slate-50 text-xs uppercase text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="px-4 py-2.5">Kênh Marketing</th>
                            <th className="px-3 py-2.5 text-right" aria-sort={getAriaSort('lead')}>
                              <button
                                type="button"
                                onClick={() => handleSortClick('lead')}
                                className="inline-flex items-center gap-1 hover:text-slate-900"
                              >
                                <span>Tiếp nhận</span>
                                {renderSortIcon('lead')}
                              </button>
                            </th>
                            <th className="px-3 py-2.5 text-right" aria-sort={getAriaSort('valid')}>
                              <button
                                type="button"
                                onClick={() => handleSortClick('valid')}
                                className="inline-flex items-center gap-1 hover:text-slate-900"
                              >
                                <span>Hợp lệ</span>
                                {renderSortIcon('valid')}
                              </button>
                            </th>
                            <th className="px-3 py-2.5 text-right">Tỷ trọng hợp lệ</th>
                            <th className="px-3 py-2.5 text-right" aria-sort={getAriaSort('quoted')}>
                              <button
                                type="button"
                                onClick={() => handleSortClick('quoted')}
                                className="inline-flex items-center gap-1 hover:text-slate-900"
                              >
                                <span>Đã báo giá</span>
                                {renderSortIcon('quoted')}
                              </button>
                            </th>
                            <th className="px-3 py-2.5 text-right" aria-sort={getAriaSort('won')}>
                              <button
                                type="button"
                                onClick={() => handleSortClick('won')}
                                className="inline-flex items-center gap-1 hover:text-slate-900"
                              >
                                <span>Chốt / Tỷ lệ</span>
                                {renderSortIcon('won')}
                              </button>
                            </th>
                            {ratioCalcOpen && (
                              <th className="px-3 py-2.5 text-right text-[#1E3A8A]">
                                {selectedNumOpt.label} ÷ {selectedDenOpt.label}
                              </th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 tabular-nums">
                          {sortedChannels.length === 0 ? (
                            <tr>
                              <td
                                colSpan={ratioCalcOpen ? 7 : 6}
                                className="px-4 py-8 text-center text-xs text-slate-500"
                              >
                                Không có dữ liệu kênh Marketing khớp bộ lọc.
                              </td>
                            </tr>
                          ) : (
                            sortedChannels.map((c) => (
                              <tr key={c.channel} className="hover:bg-slate-50">
                                <td className="px-4 py-2.5 font-medium text-slate-800">
                                  {c.channel}
                                </td>
                                <td className="px-3 py-2.5 text-right text-slate-700">
                                  {c.leadCount}
                                </td>
                                <td className="px-3 py-2.5 text-right font-semibold text-indigo-700">
                                  {c.validCount}
                                </td>
                                <td className="px-3 py-2.5 text-right text-slate-600">
                                  {c.shareOfValidPct !== null && c.shareOfValidPct !== undefined
                                    ? `${c.shareOfValidPct}%`
                                    : '—'}
                                </td>
                                <td className="px-3 py-2.5 text-right text-slate-700">
                                  {c.quotedCount}
                                </td>
                                <td className="px-3 py-2.5 text-right font-semibold text-emerald-700">
                                  {c.wonCount}
                                  <span className="text-xs font-normal text-slate-500 ml-1">
                                    (
                                    {c.winRatePct !== null && c.winRatePct !== undefined
                                      ? `${c.winRatePct}%`
                                      : '—'}
                                    )
                                  </span>
                                </td>
                                {ratioCalcOpen && (
                                  <td className="px-3 py-2.5 text-right font-bold text-[#1E3A8A] bg-blue-50/40">
                                    {computeRowRatioLabel(c as unknown as Record<string, unknown>)}
                                  </td>
                                )}
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    )}

                    {activeTab === 'campaign' && (
                      <table className="w-full text-sm text-left">
                        <thead className="bg-slate-50 text-xs uppercase text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="px-4 py-2.5">Chiến dịch</th>
                            <th className="px-3 py-2.5">Website gắn</th>
                            <th className="px-3 py-2.5 text-right" aria-sort={getAriaSort('adCost')}>
                              <button
                                type="button"
                                onClick={() => handleSortClick('adCost')}
                                className="inline-flex items-center gap-1 hover:text-slate-900"
                              >
                                <span>Chi phí</span>
                                {renderSortIcon('adCost')}
                              </button>
                            </th>
                            <th className="px-3 py-2.5 text-right" aria-sort={getAriaSort('clicks')}>
                              <button
                                type="button"
                                onClick={() => handleSortClick('clicks')}
                                className="inline-flex items-center gap-1 hover:text-slate-900"
                              >
                                <span>Clicks</span>
                                {renderSortIcon('clicks')}
                              </button>
                            </th>
                            <th className="px-3 py-2.5 text-right" aria-sort={getAriaSort('valid')}>
                              <button
                                type="button"
                                onClick={() => handleSortClick('valid')}
                                className="inline-flex items-center gap-1 hover:text-slate-900"
                              >
                                <span>Lead từ Ads</span>
                                {renderSortIcon('valid')}
                              </button>
                            </th>
                            <th className="px-3 py-2.5 text-right" aria-sort={getAriaSort('cpl')}>
                              <button
                                type="button"
                                onClick={() => handleSortClick('cpl')}
                                className="inline-flex items-center gap-1 hover:text-slate-900"
                              >
                                <span>CPL Ads</span>
                                {renderSortIcon('cpl')}
                              </button>
                            </th>
                            <th className="px-3 py-2.5 text-right" aria-sort={getAriaSort('won')}>
                              <button
                                type="button"
                                onClick={() => handleSortClick('won')}
                                className="inline-flex items-center gap-1 hover:text-slate-900"
                              >
                                <span>Chốt</span>
                                {renderSortIcon('won')}
                              </button>
                            </th>
                            {ratioCalcOpen && (
                              <th className="px-3 py-2.5 text-right text-[#1E3A8A]">
                                {selectedNumOpt.label} ÷ {selectedDenOpt.label}
                              </th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 tabular-nums">
                          {(sortedCampaigns ?? []).length === 0 ? (
                            <tr>
                              <td
                                colSpan={ratioCalcOpen ? 8 : 7}
                                className="px-4 py-8 text-center text-xs text-slate-500"
                              >
                                Không có chiến dịch phù hợp trong phạm vi đang chọn.
                              </td>
                            </tr>
                          ) : (
                            (sortedCampaigns ?? []).map((camp) => (
                              <tr key={camp.campaignId} className="hover:bg-slate-50">
                                <td className="px-4 py-2.5">
                                  <div className="font-medium text-slate-800">
                                    {camp.campaignName}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {camp.attributionStatus === 'MULTI_WEBSITE_UNSPLIT'
                                      ? 'Chạy chung nhiều website'
                                      : camp.attributionStatus === 'UNATTRIBUTED'
                                        ? 'Chưa rõ tên miền đích'
                                        : camp.platform === 'google_ads'
                                          ? 'Google Ads'
                                          : camp.platform}
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-xs text-slate-600">
                                  {camp.websiteDomain || 'Dùng chung'}
                                </td>
                                <td className="px-3 py-2.5 text-right font-semibold text-slate-900">
                                  {camp.adCost !== null ? formatVnd(camp.adCost) : '—'}
                                </td>
                                <td className="px-3 py-2.5 text-right text-slate-700">
                                  {camp.clicks.toLocaleString('vi-VN')}
                                </td>
                                <td className="px-3 py-2.5 text-right font-semibold text-indigo-700">
                                  {camp.validAttributedAdLeadCount}
                                </td>
                                <td className="px-3 py-2.5 text-right font-semibold text-blue-700">
                                  {camp.costPerValidAdLead !== null
                                    ? formatVnd(camp.costPerValidAdLead)
                                    : '—'}
                                </td>
                                <td className="px-3 py-2.5 text-right font-semibold text-emerald-700">
                                  {camp.wonLeadCount}
                                </td>
                                {ratioCalcOpen && (
                                  <td className="px-3 py-2.5 text-right font-bold text-[#1E3A8A] bg-blue-50/40">
                                    {computeRowRatioLabel(
                                      camp as unknown as Record<string, unknown>,
                                    )}
                                  </td>
                                )}
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
  );
}
