'use client';

import React from 'react';
import Link from 'next/link';
import type { M02TrafficInteractionDto } from '@toantrung/contracts';

export interface AdsBreakdownsSectionProps {
  ads: M02TrafficInteractionDto['googleAds'] | null | undefined;
  searchTerm: string;
  refreshing: boolean;
  onReloadManual: () => void;
}

export function AdsBreakdownsSection({
  ads,
  searchTerm,
  refreshing,
  onReloadManual,
}: AdsBreakdownsSectionProps) {
  return (
    <div className="space-y-4">
      {ads && ads.status !== 'CONNECTED' && (
        <div className="rounded-[12px] border bg-amber-50/80 border-amber-200 px-4 py-3 text-xs text-amber-900 flex items-center justify-between gap-2">
          <span>{ads.statusMessage}</span>
          <Link href="/settings" className="font-semibold text-[#1E3A8A] hover:underline shrink-0">
            Kiểm tra kết nối →
          </Link>
        </div>
      )}

      {/* Bảng Nhóm quảng cáo */}
      <section className="bg-white border border-slate-200/90 rounded-[12px] shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            Nhóm quảng cáo ({ads?.breakdowns.adGroups.length ?? 0})
          </h3>
        </div>
        <div
          tabIndex={0}
          role="region"
          aria-label="Bảng Nhóm quảng cáo Google Ads"
          className="overflow-x-auto"
        >
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th scope="col" className="py-2.5 px-4 font-semibold">
                  Nhóm quảng cáo
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold">
                  Chiến dịch
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold text-right">
                  Chi phí
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold text-right">
                  Hiển thị
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold text-right">
                  Click
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold text-right">
                  Chuyển đổi
                </th>
                <th scope="col" className="py-2.5 px-4 font-semibold text-right">
                  CPA
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(ads?.breakdowns.adGroups || []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-slate-600">
                    <div role="status" aria-live="polite" className="max-w-xl mx-auto space-y-2">
                      <p>
                        {ads?.breakdowns.adGroupAvailabilityNote ||
                          'Chưa có dữ liệu nhóm quảng cáo chi tiết trong phạm vi đang chọn.'}
                      </p>
                      {ads?.breakdowns.dataState === 'SYNCING' && (
                        <button
                          type="button"
                          onClick={onReloadManual}
                          disabled={refreshing}
                          className="px-3 py-1.5 rounded-lg bg-[#1E3A8A] text-white text-xs font-semibold hover:bg-[#172E6E] disabled:opacity-60 transition"
                        >
                          {refreshing ? 'Đang tải lại…' : 'Tải lại dữ liệu'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                (ads?.breakdowns.adGroups || [])
                  .filter(
                    (ag) =>
                      !searchTerm ||
                      ag.adGroupName.toLowerCase().includes(searchTerm) ||
                      ag.campaignName.toLowerCase().includes(searchTerm),
                  )
                  .map((ag) => (
                    <tr key={ag.adGroupId} className="hover:bg-slate-50/70">
                      <th scope="row" className="py-2.5 px-4 font-semibold text-slate-900">
                        {ag.adGroupName}
                      </th>
                      <td className="py-2.5 px-3 text-slate-600">{ag.campaignName}</td>
                      <td className="py-2.5 px-3 text-right font-semibold tabular-nums">
                        {Math.round(ag.cost).toLocaleString('vi-VN')} ₫
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-600 tabular-nums">
                        {ag.impressions.toLocaleString('vi-VN')}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700 font-medium tabular-nums">
                        {ag.clicks.toLocaleString('vi-VN')}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700 tabular-nums">
                        {Number.isInteger(ag.conversions)
                          ? ag.conversions.toLocaleString('vi-VN')
                          : ag.conversions.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-700 tabular-nums">
                        {ag.cpa !== null ? `${Math.round(ag.cpa).toLocaleString('vi-VN')} ₫` : '—'}
                      </td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bảng Từ khóa quảng cáo */}
      <section className="bg-white border border-slate-200/90 rounded-[12px] shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            Từ khóa quảng cáo ({ads?.breakdowns.keywords.length ?? 0})
          </h3>
        </div>
        <div
          tabIndex={0}
          role="region"
          aria-label="Bảng Từ khóa quảng cáo Google Ads"
          className="overflow-x-auto"
        >
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th scope="col" className="py-2.5 px-4 font-semibold">
                  Từ khóa
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold">
                  Đối sánh
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold">
                  Nhóm QC / Chiến dịch
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold text-right">
                  Hiển thị
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold text-right">
                  Click
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold text-right">
                  CTR
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold text-right">
                  Chi phí
                </th>
                <th scope="col" className="py-2.5 px-4 font-semibold text-right">
                  Chuyển đổi
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(ads?.breakdowns.keywords || []).length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 px-4 text-center text-slate-600">
                    <div role="status" aria-live="polite" className="max-w-xl mx-auto space-y-2">
                      <p>
                        {ads?.breakdowns.keywordAvailabilityNote ||
                          'Chưa có dữ liệu từ khóa chi tiết trong phạm vi đang chọn.'}
                      </p>
                      {ads?.breakdowns.dataState === 'SYNCING' && (
                        <button
                          type="button"
                          onClick={onReloadManual}
                          disabled={refreshing}
                          className="px-3 py-1.5 rounded-lg bg-[#1E3A8A] text-white text-xs font-semibold hover:bg-[#172E6E] disabled:opacity-60 transition"
                        >
                          {refreshing ? 'Đang tải lại…' : 'Tải lại dữ liệu'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                (ads?.breakdowns.keywords || [])
                  .filter(
                    (kw) =>
                      !searchTerm ||
                      kw.keywordText.toLowerCase().includes(searchTerm) ||
                      kw.campaignName.toLowerCase().includes(searchTerm),
                  )
                  .map((kw, idx) => (
                    <tr
                      key={`${kw.campaignName}-${kw.adGroupName}-${kw.keywordText}-${idx}`}
                      className="hover:bg-slate-50/70"
                    >
                      <th scope="row" className="py-2.5 px-4 font-semibold text-slate-900">
                        {kw.keywordText}
                      </th>
                      <td className="py-2.5 px-3 text-slate-600">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-[11px] font-medium">
                          {kw.matchType}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        <div className="font-medium text-slate-800">{kw.adGroupName}</div>
                        <div className="text-[11px] text-slate-500">{kw.campaignName}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-600 tabular-nums">
                        {kw.impressions.toLocaleString('vi-VN')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold tabular-nums">
                        {kw.clicks.toLocaleString('vi-VN')}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-600 tabular-nums">
                        {kw.ctrPct !== null ? `${kw.ctrPct.toFixed(2)}%` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold tabular-nums">
                        {Math.round(kw.cost).toLocaleString('vi-VN')} ₫
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums">
                        {Number.isInteger(kw.conversions)
                          ? kw.conversions.toLocaleString('vi-VN')
                          : kw.conversions.toFixed(2)}
                      </td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Thiết bị Google Ads</h3>
            <span className="text-[11px] font-semibold text-slate-500">
              {(ads?.breakdowns.devices || []).length} loại thiết bị
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-100 text-[11px] font-bold text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Thiết bị</th>
                  <th className="px-3 py-2.5 text-right">Hiển thị</th>
                  <th className="px-3 py-2.5 text-right">Nhấp chuột</th>
                  <th className="px-4 py-2.5 text-right">Chi phí</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {(ads?.breakdowns.devices || []).length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                      Chưa có dữ liệu thiết bị Google Ads.
                    </td>
                  </tr>
                ) : (
                  (ads?.breakdowns.devices || []).map((dev, idx) => {
                    const deviceLabels: Record<string, string> = {
                      MOBILE: 'Di động',
                      DESKTOP: 'Máy tính',
                      TABLET: 'Máy tính bảng',
                      CONNECTED_TV: 'TV kết nối',
                    };
                    const label =
                      deviceLabels[String(dev.device || '').toUpperCase()] || dev.device || 'Khác';
                    return (
                      <tr key={`${dev.device}-${idx}`} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-semibold text-slate-800">{label}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">
                          {Number(dev.impressions || 0).toLocaleString('vi-VN')}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums font-medium text-slate-800">
                          {Number(dev.clicks || 0).toLocaleString('vi-VN')}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums font-bold text-slate-900">
                          {Math.round(Number(dev.cost || 0)).toLocaleString('vi-VN')} ₫
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Khung giờ hiệu quả</h3>
            <span className="text-[11px] font-semibold text-slate-500">
              {(ads?.breakdowns.timeSchedule || []).length} khung giờ
            </span>
          </div>
          <div className="overflow-auto max-h-[320px]">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-100 text-[11px] font-bold text-slate-500 uppercase sticky top-0">
                <tr>
                  <th className="px-4 py-2.5">Thời điểm</th>
                  <th className="px-3 py-2.5 text-right">Hiển thị</th>
                  <th className="px-3 py-2.5 text-right">Nhấp chuột</th>
                  <th className="px-3 py-2.5 text-right">Chi phí</th>
                  <th className="px-4 py-2.5 text-right">Chuyển đổi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {(ads?.breakdowns.timeSchedule || []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      Chưa có dữ liệu khung giờ Google Ads.
                    </td>
                  </tr>
                ) : (
                  (ads?.breakdowns.timeSchedule || []).map((slot, idx) => {
                    const dayMap: Record<string, string> = {
                      MONDAY: 'Thứ 2',
                      TUESDAY: 'Thứ 3',
                      WEDNESDAY: 'Thứ 4',
                      THURSDAY: 'Thứ 5',
                      FRIDAY: 'Thứ 6',
                      SATURDAY: 'Thứ 7',
                      SUNDAY: 'CN',
                    };
                    const dayLabel =
                      dayMap[String(slot.dayOfWeek || '').toUpperCase()] || slot.dayOfWeek || '—';
                    const conv = Number(slot.conversions || 0);
                    return (
                      <tr
                        key={`${slot.dayOfWeek}-${slot.hour}-${idx}`}
                        className="hover:bg-slate-50/70"
                      >
                        <td className="px-4 py-2.5 font-semibold text-slate-800 whitespace-nowrap">
                          {dayLabel} · {String(slot.hour ?? 0).padStart(2, '0')}:00
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">
                          {Number(slot.impressions || 0).toLocaleString('vi-VN')}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums font-medium text-slate-800">
                          {Number(slot.clicks || 0).toLocaleString('vi-VN')}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums font-bold text-slate-900">
                          {Math.round(Number(slot.cost || 0)).toLocaleString('vi-VN')} ₫
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-emerald-700">
                          {Number.isInteger(conv) ? conv.toLocaleString('vi-VN') : conv.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
