'use client';

import React from 'react';
import { X } from 'lucide-react';
import {
  formatSafePeriodComparison,
  type M03SeoWorkspaceDto,
} from '@toantrung/contracts';
import { MktSpreadsheetCalcBar } from '@/components/common/MktSpreadsheetCalcBar';

export interface SeoContentTabSectionProps {
  rows: NonNullable<M03SeoWorkspaceDto['tables']['content']>['rows'];
  formatWorkflowStatus: (raw: string) => string;
  onScoreArticle: (articleId: number) => void;
}

export function SeoContentTabSection({
  rows,
  formatWorkflowStatus,
  onScoreArticle,
}: SeoContentTabSectionProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <th scope="col" className="py-2.5 px-4 text-left font-semibold">
              Tiêu đề bài viết
            </th>
            <th scope="col" className="py-2.5 px-3 text-left font-semibold">
              Từ khóa mục tiêu
            </th>
            <th scope="col" className="py-2.5 px-3 text-left font-semibold">
              Website nguồn
            </th>
            <th scope="col" className="py-2.5 px-3 text-left font-semibold">
              Người phụ trách
            </th>
            <th scope="col" className="py-2.5 px-3 text-left font-semibold">
              Trạng thái bài viết
            </th>
            <th scope="col" className="py-2.5 px-4 text-right font-semibold">
              Cập nhật gần nhất
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={6} className="py-10 text-center text-slate-400">
                Chưa có bài viết SEO nào trong danh sách cho phạm vi website đang chọn.
              </td>
            </tr>
          ) : (
            rows.map((art) => (
              <tr key={art.contentId} className="hover:bg-slate-50/70">
                <td className="py-2.5 px-4 font-medium text-slate-900 max-w-[340px]">
                  <div className="truncate" title={art.title}>
                    {art.title}
                  </div>
                  {art.targetUrl && (
                    <div
                      className="text-[11px] font-mono text-slate-400 truncate"
                      title={art.targetUrl}
                    >
                      {art.targetUrl}
                    </div>
                  )}
                </td>
                <td className="py-2.5 px-3 text-slate-700">{art.targetQuery}</td>
                <td className="py-2.5 px-3 text-slate-600">
                  {art.targetWebsite || 'Chưa phân loại'}
                </td>
                <td className="py-2.5 px-3 text-slate-600">{art.owner}</td>
                <td className="py-2.5 px-3">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${
                      art.workflowStatus === 'published'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : art.publishError
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-slate-100 text-slate-700 border border-slate-200'
                    }`}
                  >
                    {formatWorkflowStatus(art.workflowStatus)}
                  </span>
                </td>
                <td className="py-2.5 px-4 text-right text-slate-500 tabular-nums">
                  <div className="inline-flex items-center justify-end gap-2">
                    <span>{new Date(art.updatedAt).toLocaleDateString('vi-VN')}</span>
                    <button
                      type="button"
                      onClick={() => onScoreArticle(art.contentId)}
                      className="px-2 py-1 rounded-lg border border-blue-200 bg-blue-50 hover:bg-[#0F275C] hover:text-white text-[11px] font-bold text-[#0F275C] transition"
                    >
                      Chấm điểm B2B
                    </button>
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export interface SeoDevicesCountriesSectionProps {
  rows: NonNullable<M03SeoWorkspaceDto['tables']['deviceCountry']>;
}

export function SeoDevicesCountriesSection({ rows }: SeoDevicesCountriesSectionProps) {
  const deviceRows = rows.filter((r) => r.dimensionType === 'DEVICE');
  const countryRows = rows.filter((r) => r.dimensionType === 'COUNTRY');

  const renderDimTable = (
    title: string,
    subtitle: string,
    tableRows: typeof rows,
    emptyMsg: string,
  ) => (
    <section className="rounded-xl border border-slate-200 overflow-hidden bg-white">
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
        <h3 className="text-xs font-bold text-slate-900">{title}</h3>
        <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>
      </div>
      <div className="overflow-x-auto max-h-[380px]">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
              <th scope="col" className="py-2 px-4 text-left font-semibold">
                Phân loại
              </th>
              <th scope="col" className="py-2 px-3 text-right font-semibold">
                Click
              </th>
              <th scope="col" className="py-2 px-3 text-right font-semibold">
                Hiển thị
              </th>
              <th scope="col" className="py-2 px-3 text-right font-semibold">
                CTR
              </th>
              <th scope="col" className="py-2 px-4 text-right font-semibold">
                Vị trí TB
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {tableRows.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-400">
                  {emptyMsg}
                </td>
              </tr>
            ) : (
              tableRows.map((r) => (
                <tr key={`${r.dimensionType}-${r.dimensionKey}`} className="hover:bg-slate-50/70">
                  <th scope="row" className="py-2.5 px-4 font-semibold text-slate-900 text-left">
                    {r.dimensionKey}
                  </th>
                  <td className="py-2.5 px-3 text-right font-semibold text-slate-900 tabular-nums">
                    {r.clicks.toLocaleString('vi-VN')}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-600 tabular-nums">
                    {r.impressions.toLocaleString('vi-VN')}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-600 tabular-nums">
                    {r.ctrPct !== null ? `${r.ctrPct}%` : '—'}
                  </td>
                  <td className="py-2.5 px-4 text-right text-slate-600 tabular-nums">
                    {r.averagePosition !== null ? r.averagePosition : '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );

  return (
    <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
      {renderDimTable(
        `Theo Thiết bị (${deviceRows.length})`,
        'Tìm kiếm theo Desktop, Mobile, Tablet',
        deviceRows,
        'Chưa có dữ liệu thiết bị trong kỳ đang chọn.',
      )}
      {renderDimTable(
        `Theo Quốc gia (${countryRows.length})`,
        'Quốc gia phát sinh lượt tìm kiếm',
        countryRows,
        'Chưa có dữ liệu quốc gia trong kỳ đang chọn.',
      )}
    </div>
  );
}

export interface SeoPagesTabSectionProps {
  crossFilterQuery: string | null;
  onClearCrossFilterQuery: () => void;
  queryPageLinksCount: number;
  pageRowsFiltered: M03SeoWorkspaceDto['tables']['pages']['rows'];
  seoExcelCalc: {
    excelMode: boolean;
    toggleExcelMode: () => void;
    stats: { count: number; sum: number; avg: number; min: number; max: number };
    clearSelection: () => void;
    toggleCell: (cellKey: string, label: string, val: number | null) => void;
    cellClass: (cellKey: string) => string;
  };
  onJumpToPageQueries: (pageKey: string) => void;
}

export function SeoPagesTabSection({
  crossFilterQuery,
  onClearCrossFilterQuery,
  queryPageLinksCount,
  pageRowsFiltered,
  seoExcelCalc,
  onJumpToPageQueries,
}: SeoPagesTabSectionProps) {
  return (
    <div className="space-y-0">
      {crossFilterQuery && (
        <div className="px-4 py-2.5 bg-emerald-50/80 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold shrink-0">Đang lọc trang đích cho từ khóa:</span>
            <span className="font-semibold bg-white px-2 py-0.5 rounded border border-emerald-200 truncate max-w-[460px]">
              &ldquo;{crossFilterQuery}&rdquo;
            </span>
          </div>
          <button
            type="button"
            onClick={onClearCrossFilterQuery}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-emerald-200 hover:bg-emerald-100 text-[11px] font-semibold text-emerald-900 shrink-0"
          >
            <X className="w-3 h-3" />
            <span>Xóa lọc</span>
          </button>
        </div>
      )}
      <MktSpreadsheetCalcBar
        title="Bảng Trang đích SEO"
        excelMode={seoExcelCalc.excelMode}
        onToggleExcelMode={seoExcelCalc.toggleExcelMode}
        stats={seoExcelCalc.stats}
        onClear={seoExcelCalc.clearSelection}
      />
      <div
        tabIndex={0}
        role="region"
        aria-label="Bảng trang đích SEO"
        className="overflow-x-auto max-h-[68vh]"
      >
        <table className="w-full text-xs border-separate border-spacing-0 [&_td]:border-r [&_td]:border-b [&_td]:border-slate-200/80 [&_th]:border-r [&_th]:border-b [&_th]:border-slate-200">
          <thead className="bg-slate-100 text-slate-700 sticky top-0 z-10">
            <tr className="bg-slate-200/75 text-[10px] font-mono font-bold text-slate-500 select-none">
              {(queryPageLinksCount > 0
                ? ['A', 'B', 'C', 'D', 'E', 'F', 'G']
                : ['A', 'B', 'C', 'D', 'E', 'F']
              ).map((l) => (
                <th key={`pg-col-${l}`} scope="col" className="py-1 px-2 text-center">
                  {l}
                </th>
              ))}
            </tr>
            <tr className="border-b border-slate-200">
              <th scope="col" className="py-2.5 px-4 text-left font-semibold">
                URL trang đích
              </th>
              <th scope="col" className="py-2.5 px-3 text-right font-semibold">
                Click tìm kiếm
              </th>
              <th scope="col" className="py-2.5 px-3 text-right font-semibold">
                Hiển thị tìm kiếm
              </th>
              <th scope="col" className="py-2.5 px-3 text-right font-semibold">
                CTR
              </th>
              <th scope="col" className="py-2.5 px-3 text-right font-semibold">
                Vị trí trung bình
              </th>
              <th scope="col" className="py-2.5 px-3 text-right font-semibold">
                So kỳ trước
              </th>
              {queryPageLinksCount > 0 && (
                <th scope="col" className="py-2.5 px-4 text-right font-semibold">
                  Từ khóa
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {pageRowsFiltered.length === 0 ? (
              <tr>
                <td
                  colSpan={queryPageLinksCount > 0 ? 7 : 6}
                  className="py-10 text-center text-slate-400"
                >
                  Không có dữ liệu trang đích trong phạm vi đang chọn.
                </td>
              </tr>
            ) : (
              pageRowsFiltered.map((r) => {
                const cmp = formatSafePeriodComparison(r.clicks, r.previousClicks);
                return (
                  <tr key={r.key} className="odd:bg-white even:bg-slate-50/40 hover:bg-blue-50/30">
                    <td
                      className="py-2.5 px-4 font-mono text-[11px] text-slate-800 max-w-[420px] truncate"
                      title={r.key}
                    >
                      {r.key}
                    </td>
                    <td
                      onClick={() => seoExcelCalc.toggleCell(`p:${r.key}:clicks`, 'Click', r.clicks)}
                      className={`py-2.5 px-3 text-right font-semibold text-slate-900 tabular-nums ${seoExcelCalc.cellClass(`p:${r.key}:clicks`)}`}
                    >
                      {r.clicks.toLocaleString('vi-VN')}
                    </td>
                    <td
                      onClick={() =>
                        seoExcelCalc.toggleCell(`p:${r.key}:impr`, 'Hiển thị', r.impressions)
                      }
                      className={`py-2.5 px-3 text-right text-slate-600 tabular-nums ${seoExcelCalc.cellClass(`p:${r.key}:impr`)}`}
                    >
                      {r.impressions.toLocaleString('vi-VN')}
                    </td>
                    <td
                      onClick={() => seoExcelCalc.toggleCell(`p:${r.key}:ctr`, 'CTR', r.ctrPct)}
                      className={`py-2.5 px-3 text-right text-slate-600 tabular-nums ${seoExcelCalc.cellClass(`p:${r.key}:ctr`)}`}
                    >
                      {r.ctrPct !== null ? `${r.ctrPct}%` : '—'}
                    </td>
                    <td
                      onClick={() =>
                        seoExcelCalc.toggleCell(`p:${r.key}:pos`, 'Vị trí TB', r.averagePosition)
                      }
                      className={`py-2.5 px-3 text-right text-slate-600 tabular-nums ${seoExcelCalc.cellClass(`p:${r.key}:pos`)}`}
                    >
                      {r.averagePosition !== null ? r.averagePosition : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-[11px] text-slate-600 tabular-nums">
                      {cmp.label}
                    </td>
                    {queryPageLinksCount > 0 && (
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onJumpToPageQueries(r.key)}
                          className="text-[11px] font-semibold text-[#1E3A8A] hover:underline"
                          title="Xem từ khóa kéo traffic vào trang này"
                        >
                          Từ khóa →
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
          {pageRowsFiltered.length > 0 &&
            (() => {
              const totalClicks = pageRowsFiltered.reduce((s, r) => s + r.clicks, 0);
              const totalImpr = pageRowsFiltered.reduce((s, r) => s + r.impressions, 0);
              const aggCtr = totalImpr > 0 ? ((totalClicks / totalImpr) * 100).toFixed(2) : null;
              const posRows = pageRowsFiltered.filter((r) => r.averagePosition !== null);
              const avgPos =
                posRows.length > 0
                  ? (
                      posRows.reduce((s, r) => s + (r.averagePosition || 0), 0) / posRows.length
                    ).toFixed(1)
                  : null;
              return (
                <tfoot className="bg-blue-50/90 border-t-2 border-[#1E3A8A]/40 font-bold text-[#0F275C] sticky bottom-0">
                  <tr>
                    <td className="py-2.5 px-4">Σ TỔNG ({pageRowsFiltered.length} trang đích)</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {totalClicks.toLocaleString('vi-VN')}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {totalImpr.toLocaleString('vi-VN')}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {aggCtr !== null ? `${aggCtr}%` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{avgPos ?? '—'}</td>
                    <td className="py-2.5 px-3 text-right text-slate-400 font-normal">—</td>
                    {queryPageLinksCount > 0 && <td className="py-2.5 px-4" />}
                  </tr>
                </tfoot>
              );
            })()}
        </table>
      </div>
    </div>
  );
}
