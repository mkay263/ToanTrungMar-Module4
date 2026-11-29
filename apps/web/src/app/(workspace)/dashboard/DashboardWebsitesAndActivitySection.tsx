'use client';

import React from 'react';
import Link from 'next/link';
import { Activity, ArrowRight, Clock, Globe, Users } from 'lucide-react';
import type { ScopedReportsDashboardDto } from '@toantrung/contracts';
import { formatCompactLeadCode } from '@/modules/01-leads/leads-helpers';

export interface DashboardRecentActivity {
  id: number;
  leadId: number;
  leadCode: string;
  customerLabel: string;
  actionType: string;
  actorName: string;
  summary: string;
  createdAt: string;
}

export interface DashboardWebsiteMatrixRow {
  websiteId: string;
  shortName: string;
  domain: string;
  pageViews: number | null;
  gscClicks: number | null;
  totalLeadsL1: number;
  sharePct: number;
  isDirectOrUnmapped: boolean;
}

export interface DashboardWebsitesAndActivitySectionProps {
  isLoading: boolean;
  hasReport: boolean;
  websiteRows: DashboardWebsiteMatrixRow[];
  scopeQueryForLinks: string;
  canViewLeads: boolean;
  totalSystemPageViews: number | null;
  totalSystemGscClicks: number | null;
  rightCardTab: 'activity' | 'team';
  onChangeRightCardTab: (tab: 'activity' | 'team') => void;
  recentActivities: DashboardRecentActivity[];
  salesRows: ScopedReportsDashboardDto['salesPerformance'];
  maxSalesLeads: number;
  getActivityDotColor: (actionType: string) => string;
  formatVnTime: (iso: string) => string;
  getInitials: (name: string) => string;
}

export function DashboardWebsitesAndActivitySection({
  isLoading,
  hasReport,
  websiteRows,
  scopeQueryForLinks,
  canViewLeads,
  totalSystemPageViews,
  totalSystemGscClicks,
  rightCardTab,
  onChangeRightCardTab,
  recentActivities,
  salesRows,
  maxSalesLeads,
  getActivityDotColor,
  formatVnTime,
  getInitials,
}: DashboardWebsitesAndActivitySectionProps) {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
      <section
        aria-labelledby="dashboard-websites-matrix-heading"
        className="xl:col-span-7 rounded-2xl bg-white border border-slate-200/75 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden flex flex-col justify-between"
      >
        <div>
          <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe aria-hidden="true" className="w-4 h-4 text-[#1E3A8A]" />
              <h2
                id="dashboard-websites-matrix-heading"
                className="text-sm font-bold text-slate-900"
              >
                Hiệu suất 4 Website &amp; Mạch Ads ↔ Lead
              </h2>
            </div>
            <Link
              href={`/reports?${scopeQueryForLinks}`}
              className="text-xs font-semibold text-[#1E3A8A] hover:underline inline-flex items-center gap-1"
            >
              <span>Báo cáo chi tiết</span>
              <ArrowRight aria-hidden="true" className="w-3.5 h-3.5" />
            </Link>
          </div>

          {isLoading && !hasReport ? (
            <div className="p-4 space-y-2.5">
              {[1, 2, 3, 4].map((k) => (
                <div key={k} className="h-12 rounded-xl bg-slate-50 animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[11px] text-slate-400 uppercase tracking-wider border-b border-slate-100 bg-slate-50/40">
                  <tr>
                    <th className="py-2.5 pl-4 pr-3 font-semibold">Website</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Xem trang</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Click SEO</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Lead</th>
                    <th className="py-2.5 pl-3 pr-4 font-semibold text-right">Đi nhanh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {websiteRows.map((ws) => {
                    const showDomain =
                      ws.domain &&
                      ws.shortName.toLowerCase().trim() !== ws.domain.toLowerCase().trim();
                    return (
                      <tr key={ws.websiteId} className="hover:bg-slate-50/75 transition-colors">
                        <td className="py-3 pl-4 pr-3">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900">{ws.shortName}</span>
                            {showDomain && (
                              <span className="text-[11px] font-mono text-slate-400 hidden sm:inline">
                                {ws.domain}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex items-center gap-2">
                            <div className="w-24 h-1 rounded-full bg-slate-100 overflow-hidden">
                              {ws.sharePct > 0 && (
                                <div
                                  style={{ width: `${Math.min(100, ws.sharePct)}%` }}
                                  className="h-full rounded-full bg-gradient-to-r from-[#1E3A8A] to-sky-400"
                                />
                              )}
                            </div>
                            <span className="text-[10px] text-slate-400 tabular-nums">
                              {ws.sharePct}%
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-slate-700 tabular-nums">
                          {ws.pageViews !== null ? ws.pageViews.toLocaleString('vi-VN') : '—'}
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-emerald-700 tabular-nums">
                          {ws.gscClicks !== null ? ws.gscClicks.toLocaleString('vi-VN') : '—'}
                        </td>
                        <td className="py-3 px-3 text-right font-extrabold text-[#0F275C] tabular-nums">
                          {ws.totalLeadsL1}
                        </td>
                        <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                          {!ws.isDirectOrUnmapped ? (
                            <div className="inline-flex items-center gap-1">
                              <Link
                                href={`/tracking?websiteId=${encodeURIComponent(ws.websiteId)}&${scopeQueryForLinks}`}
                                className="px-2 py-1 rounded-lg bg-slate-100/80 hover:bg-blue-50 text-slate-600 hover:text-[#1E3A8A] text-[11px] font-semibold transition"
                              >
                                Ads/GA4
                              </Link>
                              <Link
                                href={`/ads?websiteId=${encodeURIComponent(ws.websiteId)}&${scopeQueryForLinks}`}
                                className="px-2 py-1 rounded-lg bg-slate-100/80 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 text-[11px] font-semibold transition"
                              >
                                SEO
                              </Link>
                            </div>
                          ) : (
                            <Link
                              href={
                                canViewLeads
                                  ? `/leads?missingWebsite=1&${scopeQueryForLinks}`
                                  : '/reports'
                              }
                              className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-semibold transition"
                            >
                              Gắn web
                            </Link>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 bg-slate-50/60 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Tổng lượt xem:{' '}
            <strong className="text-slate-900 tabular-nums">
              {totalSystemPageViews !== null ? totalSystemPageViews.toLocaleString('vi-VN') : '—'}
            </strong>
          </span>
          <span>
            Tổng Click SEO:{' '}
            <strong className="text-emerald-700 tabular-nums">
              {totalSystemGscClicks !== null ? totalSystemGscClicks.toLocaleString('vi-VN') : '—'}
            </strong>
          </span>
        </div>
      </section>

      <section
        aria-labelledby="dashboard-team-activity-heading"
        className="xl:col-span-5 rounded-2xl bg-white border border-slate-200/75 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col"
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="inline-flex rounded-xl bg-slate-100/90 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => onChangeRightCardTab('activity')}
              className={`px-3 py-1 rounded-lg font-semibold inline-flex items-center gap-1.5 transition ${
                rightCardTab === 'activity'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Hoạt động mới</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeRightCardTab('team')}
              className={`px-3 py-1 rounded-lg font-semibold inline-flex items-center gap-1.5 transition ${
                rightCardTab === 'team'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Đội ngũ Sales</span>
            </button>
          </div>
          <h2 id="dashboard-team-activity-heading" className="sr-only">
            Hoạt động mới và Đội ngũ Kinh doanh
          </h2>
          <Link
            href={rightCardTab === 'activity' ? '/leads' : '/profile'}
            className="text-xs font-semibold text-[#1E3A8A] hover:underline"
          >
            {rightCardTab === 'activity' ? 'Xem tất cả →' : 'Thành viên →'}
          </Link>
        </div>

        {rightCardTab === 'activity' ? (
          <div className="relative flex-1 min-h-0 space-y-2 max-h-[380px] overflow-y-auto [scrollbar-width:thin] pr-1 before:content-[''] before:absolute before:left-[11px] before:top-3 before:bottom-3 before:w-px before:bg-slate-100">
            {recentActivities.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">
                Chưa có hoạt động gần đây.
              </p>
            ) : (
              recentActivities.slice(0, 8).map((act) => {
                const hasDistinctCustomer =
                  Boolean(act.customerLabel) &&
                  act.customerLabel.trim() !== act.leadCode.trim() &&
                  !act.customerLabel.includes(act.leadCode);
                return (
                  <Link
                    key={act.id}
                    href={canViewLeads ? `/leads?highlight=${act.leadId}` : '/reports'}
                    className="relative pl-7 pr-2 py-1.5 rounded-xl hover:bg-slate-50/90 flex items-start justify-between gap-2 transition"
                  >
                    <span
                      aria-hidden="true"
                      className={`absolute left-[7px] top-3 w-2.5 h-2.5 rounded-full ring-4 ring-white ${getActivityDotColor(
                        act.actionType,
                      )}`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-slate-800 leading-snug truncate">
                        <strong className="font-semibold text-slate-900">{act.actorName}</strong>{' '}
                        <span className="text-slate-500">{act.summary}</span>
                      </p>
                      <p className="text-[11px] text-slate-400 truncate mt-0.5">
                        <span
                          className="font-mono text-[#1E3A8A] font-medium"
                          title={act.leadCode}
                        >
                          {formatCompactLeadCode(act.leadCode)}
                        </span>
                        {hasDistinctCustomer ? ` · ${act.customerLabel}` : ''}
                      </p>
                    </div>
                    <span className="text-[10px] text-slate-400 whitespace-nowrap inline-flex items-center gap-0.5 shrink-0 pt-0.5 tabular-nums">
                      <Clock className="w-3 h-3" />
                      {formatVnTime(act.createdAt)}
                    </span>
                  </Link>
                );
              })
            )}
          </div>
        ) : (
          <div className="flex-1 min-h-0 space-y-2.5 max-h-[380px] overflow-y-auto [scrollbar-width:thin] pr-1">
            {salesRows.slice(0, 6).map((sp) => (
              <div
                key={sp.salesUserId}
                className="p-2.5 rounded-xl hover:bg-slate-50/90 transition space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {sp.avatarUrl ? (
                      <img
                        src={sp.avatarUrl}
                        alt={sp.salesFullName}
                        className="w-7 h-7 rounded-full object-cover ring-1 ring-slate-200 shrink-0"
                      />
                    ) : (
                      <span className="w-7 h-7 rounded-full bg-blue-50 text-[#0F275C] font-bold text-[10px] grid place-items-center shrink-0">
                        {getInitials(sp.salesFullName)}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {sp.salesFullName}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Báo giá {sp.quotingLeads + sp.quoteSentLeads} · Chốt{' '}
                        <strong className="text-emerald-700">{sp.wonLeads}</strong>
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-extrabold text-slate-900 tabular-nums shrink-0">
                    {sp.totalLeads} hồ sơ
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    style={{
                      width: `${Math.max(6, Math.round((sp.totalLeads / maxSalesLeads) * 100))}%`,
                    }}
                    className="h-full rounded-full bg-gradient-to-r from-[#1E3A8A] to-sky-400"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
