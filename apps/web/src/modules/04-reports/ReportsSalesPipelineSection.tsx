'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import type { M04ResultsReportDto } from '@toantrung/contracts';

function normalizeSearch(value: string) {
  return value.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
}

export interface ReportsSalesPipelineSectionProps {
  data: M04ResultsReportDto;
  sortedSales: M04ResultsReportDto['tables']['bySales'];
  salesSortCol: string;
  salesSortDir: 'asc' | 'desc';
  getAriaSort: (
    col: string,
    activeCol: string,
    dir: 'asc' | 'desc',
  ) => 'ascending' | 'descending' | 'none';
  handleSalesSortClick: (col: string) => void;
  renderSortIcon: (col: string, activeCol: string, dir: 'asc' | 'desc') => React.ReactNode;
  buildLeadsDrilldownHref: (extra: Record<string, string | undefined>) => string;
  pendingPage: number;
  totalPendingPages: number;
  onPrevPendingPage: () => void;
  onNextPendingPage: () => void;
}

export function ReportsSalesPipelineSection({
  data,
  sortedSales,
  salesSortCol,
  salesSortDir,
  getAriaSort,
  handleSalesSortClick,
  renderSortIcon,
  buildLeadsDrilldownHref,
  pendingPage,
  totalPendingPages,
  onPrevPendingPage,
  onNextPendingPage,
}: ReportsSalesPipelineSectionProps) {
  const [salesSearch, setSalesSearch] = useState('');
  const [followUpFilter, setFollowUpFilter] = useState<'all' | 'waiting' | 'overdue'>('all');
  const query = normalizeSearch(salesSearch.trim());
  const visibleSales = sortedSales.filter((sales) => {
    const matches = !query || normalizeSearch(`${sales.salesName} ${sales.roleLabel || ''}`).includes(query);
    return matches && (followUpFilter === 'all' || (followUpFilter === 'waiting' ? sales.waitingCount > 0 : sales.overdueCount > 0));
  });
  return (
    <div className="space-y-4">
      {data.periodActivity && (
        <section className="rounded-[16px] border border-slate-200 bg-white p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#0F172A]">Hoạt động xử lý trong kỳ</h2>
            <span className="text-xs text-slate-500">{data.periodActivity.definitionNote}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <div className="text-[11px] font-medium text-slate-500">Tiếp nhận</div>
              <div className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                {data.periodActivity.receivedInPeriodCount}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <div className="text-[11px] font-medium text-slate-500">Gửi báo giá</div>
              <div className="mt-1 text-lg font-bold text-indigo-700 tabular-nums">
                {data.periodActivity.quotedInPeriodCount}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <div className="text-[11px] font-medium text-slate-500">Chốt đơn</div>
              <div className="mt-1 text-lg font-bold text-emerald-700 tabular-nums">
                {data.periodActivity.wonInPeriodCount}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <div className="text-[11px] font-medium text-slate-500">Đóng / Trượt</div>
              <div className="mt-1 text-lg font-bold text-slate-700 tabular-nums">
                {data.periodActivity.lostInPeriodCount}
              </div>
            </div>
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
              <div className="text-[11px] font-medium text-amber-800">Từ kỳ trước chuyển sang</div>
              <div className="mt-1 text-lg font-bold text-amber-900 tabular-nums">
                {data.periodActivity.fromPriorCohortCount}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Bảng hiệu suất Sales */}
      <section className="rounded-[16px] border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
          <div>
            <h2 className="text-sm font-bold text-[#0F172A]">Hiệu suất theo nhân sự Kinh doanh</h2>
            <p aria-live="polite" className="mt-1 text-xs text-slate-500 tabular-nums">
              Hiển thị {visibleSales.length} / {sortedSales.length} nhân sự hoặc nhóm
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label>
              <span className="sr-only">Tìm nhân sự kinh doanh trong bảng</span>
              <input type="search" value={salesSearch} onChange={(event) => setSalesSearch(event.target.value)} placeholder="Tìm nhân sự..." className="h-9 w-44 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
            </label>
            <label>
              <span className="sr-only">Lọc nhân sự theo tình trạng báo giá</span>
              <select value={followUpFilter} onChange={(event) => setFollowUpFilter(event.target.value as 'all' | 'waiting' | 'overdue')} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100">
                <option value="all">Tất cả nhân sự</option>
                <option value="waiting">Có hồ sơ chờ phản hồi</option>
                <option value="overdue">Có hồ sơ chờ từ 7 ngày</option>
              </select>
            </label>
            {(salesSearch || followUpFilter !== 'all') && (
              <button type="button" onClick={() => { setSalesSearch(''); setFollowUpFilter('all'); }} className="h-9 rounded-lg px-3 text-xs font-semibold text-blue-700 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600">
                Xóa bộ lọc
              </button>
            )}
          </div>
        </div>
        {(salesSearch || followUpFilter !== 'all') && (
          <p className="border-b border-slate-100 px-4 py-2 text-xs text-slate-500">Chỉ lọc bảng nhân sự trên màn hình; không thay đổi phạm vi xuất báo cáo.</p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left tabular-nums">
            <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Sales phụ trách</th>
                <th
                  className="px-3 py-2.5 text-right"
                  aria-sort={getAriaSort('leadCount', salesSortCol, salesSortDir)}
                >
                  <button
                    type="button"
                    onClick={() => handleSalesSortClick('leadCount')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Tiếp nhận</span>
                    {renderSortIcon('leadCount', salesSortCol, salesSortDir)}
                  </button>
                </th>
                <th
                  className="px-3 py-2.5 text-right"
                  aria-sort={getAriaSort('validCount', salesSortCol, salesSortDir)}
                >
                  <button
                    type="button"
                    onClick={() => handleSalesSortClick('validCount')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Hợp lệ</span>
                    {renderSortIcon('validCount', salesSortCol, salesSortDir)}
                  </button>
                </th>
                <th
                  className="px-3 py-2.5 text-right"
                  aria-sort={getAriaSort('quotedCount', salesSortCol, salesSortDir)}
                >
                  <button
                    type="button"
                    onClick={() => handleSalesSortClick('quotedCount')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Đã báo giá</span>
                    {renderSortIcon('quotedCount', salesSortCol, salesSortDir)}
                  </button>
                </th>
                <th
                  className="px-3 py-2.5 text-right"
                  aria-sort={getAriaSort('waitingCount', salesSortCol, salesSortDir)}
                >
                  <button
                    type="button"
                    onClick={() => handleSalesSortClick('waitingCount')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Chờ phản hồi</span>
                    {renderSortIcon('waitingCount', salesSortCol, salesSortDir)}
                  </button>
                </th>
                <th
                  className="px-3 py-2.5 text-right"
                  aria-sort={getAriaSort('overdueCount', salesSortCol, salesSortDir)}
                >
                  <button
                    type="button"
                    onClick={() => handleSalesSortClick('overdueCount')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Chờ từ 7 ngày</span>
                    {renderSortIcon('overdueCount', salesSortCol, salesSortDir)}
                  </button>
                </th>
                <th
                  className="px-3 py-2.5 text-right"
                  aria-sort={getAriaSort('wonCount', salesSortCol, salesSortDir)}
                >
                  <button
                    type="button"
                    onClick={() => handleSalesSortClick('wonCount')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Chốt / Tỷ lệ</span>
                    {renderSortIcon('wonCount', salesSortCol, salesSortDir)}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleSales.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    {sortedSales.length === 0 ? 'Chưa có dữ liệu nhân sự trong kỳ chọn.' : 'Không có nhân sự phù hợp với tìm kiếm hoặc bộ lọc.'}
                  </td>
                </tr>
              ) : (
                visibleSales.map((s) => {
                  const rate =
                    s.validCount > 0 ? `${((s.wonCount / s.validCount) * 100).toFixed(1)}%` : '—';
                  return (
                    <tr key={s.salesId} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-medium text-slate-800">
                        {s.salesName}
                        {s.roleLabel ? (
                          <span className="text-slate-400 ml-1">({s.roleLabel})</span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 text-right">{s.leadCount}</td>
                      <td className="px-3 py-2.5 text-right font-semibold text-indigo-700">
                        {s.validCount}
                      </td>
                      <td className="px-3 py-2.5 text-right">{s.quotedCount}</td>
                      <td className="px-3 py-2.5 text-right">{s.waitingCount}</td>
                      <td className="px-3 py-2.5 text-right text-amber-700 font-semibold">
                        {s.overdueCount}
                      </td>
                      <td className="px-4 py-2.5 text-right text-emerald-700 font-semibold">
                        {s.wonCount} <span className="text-slate-500 font-normal">({rate})</span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bảng hồ sơ báo giá chờ phản hồi */}
      <section className="rounded-[16px] border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/70">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-bold text-[#0F172A]">
              Hồ sơ đã gửi báo giá chờ phản hồi ({data.tables.pendingActionLeads.totalRows})
            </h2>
          </div>
          <Link
            href={buildLeadsDrilldownHref({ status: 'quote_sent' })}
            className="text-xs font-semibold text-blue-700 hover:underline"
          >
            Xem trên trang Lead →
          </Link>
        </div>
        {data.tables.pendingActionLeads.rows.length > 0 && (
          <p className="border-b border-slate-100 px-4 py-2 text-xs text-slate-500">Hồ sơ đã chờ từ 7 ngày được đánh dấu màu đỏ.</p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left tabular-nums">
            <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Mã Lead</th>
                <th className="px-3 py-2.5">Khách hàng / Dự án</th>
                <th className="px-3 py-2.5">Sales</th>
                <th className="px-3 py-2.5">Website</th>
                <th className="px-4 py-2.5 text-right">Đã chờ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.tables.pendingActionLeads.rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Không có hồ sơ báo giá chờ phản hồi trong phạm vi đang chọn.
                  </td>
                </tr>
              ) : (
                data.tables.pendingActionLeads.rows.map((p) => (
                  <tr key={p.leadId} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-semibold text-[#1E3A8A]">
                      <Link
                        href={buildLeadsDrilldownHref({ highlightLeadId: String(p.leadId) })}
                        className="hover:underline"
                      >
                        {p.leadCode}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 text-slate-800">{p.customerLabel}</td>
                    <td className="px-3 py-2.5 text-slate-600">{p.assignedSalesName}</td>
                    <td className="px-3 py-2.5 text-slate-600">{p.website}</td>
                    <td className="px-4 py-2.5 text-right font-semibold">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[11px] ${
                          p.waitingDays >= 7
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {p.waitingDays} ngày
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {totalPendingPages > 1 && (
          <div className="px-4 py-2.5 border-t border-slate-100 flex items-center justify-end gap-2 text-xs">
            <button
              type="button"
              disabled={pendingPage <= 1}
              onClick={onPrevPendingPage}
              className="p-1.5 rounded border border-slate-200 disabled:opacity-40"
              aria-label="Trang trước"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="tabular-nums">
              Trang {pendingPage}/{totalPendingPages}
            </span>
            <button
              type="button"
              disabled={pendingPage >= totalPendingPages}
              onClick={onNextPendingPage}
              className="p-1.5 rounded border border-slate-200 disabled:opacity-40"
              aria-label="Trang sau"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
