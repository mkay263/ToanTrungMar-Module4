'use client';

import React from 'react';
import { ExternalLink, Layers, X } from 'lucide-react';
import type { M02CampaignRowDto, M02TrafficInteractionDto } from '@toantrung/contracts';

export interface CampaignDetailModalProps {
  campaign: M02CampaignRowDto | null;
  ads: M02TrafficInteractionDto['googleAds'] | null | undefined;
  onClose: () => void;
}

export function CampaignDetailModal({ campaign, ads, onClose }: CampaignDetailModalProps) {
  if (!campaign) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Chi tiết chiến dịch ${campaign.campaignName}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[88vh] rounded-2xl bg-white shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
      >
        <div className="px-5 py-4 bg-slate-50/80 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {campaign.campaignName}
              </h2>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  campaign.status === 'ENABLED'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                }`}
              >
                {campaign.status === 'ENABLED' ? 'Đang chạy' : 'Tạm dừng'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">{campaign.attributionNote}</p>
          </div>
          <button
            type="button"
            aria-label="Đóng chi tiết chiến dịch"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 shrink-0"
          >
            <X aria-hidden="true" className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <div className="text-slate-500">Chi phí thực tế</div>
              <div className="text-base sm:text-lg font-extrabold text-slate-900 mt-1 tabular-nums">
                {campaign.cost.toLocaleString('vi-VN')} ₫
              </div>
            </div>
            <div className="rounded-xl bg-blue-50/60 border border-blue-200/80 p-3.5">
              <div className="text-slate-600">Lead CRM hợp lệ</div>
              <div className="text-base sm:text-lg font-extrabold text-[#0F275C] mt-1 tabular-nums">
                {campaign.validAttributedLeadCount}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <div className="text-slate-500">CPL thực tế</div>
              <div className="text-base sm:text-lg font-extrabold text-slate-900 mt-1 tabular-nums">
                {campaign.costPerValidLead !== null
                  ? `${campaign.costPerValidLead.toLocaleString('vi-VN')} ₫`
                  : 'Chưa đủ đối soát'}
              </div>
            </div>
          </div>

          <div>
            <h3 className="font-bold text-slate-900 mb-2 flex items-center gap-1.5">
              <ExternalLink aria-hidden="true" className="w-4 h-4 text-[#1E3A8A]" />
              Link đích chiến dịch (
              {campaign.finalUrls?.length || (campaign.primaryDestinationUrl ? 1 : 0)})
            </h3>
            {campaign.finalUrls && campaign.finalUrls.length > 0 ? (
              <div className="space-y-1.5 rounded-xl bg-blue-50/50 border border-blue-200/80 p-3.5 max-h-52 overflow-y-auto">
                {campaign.finalUrls.map((u) => (
                  <a
                    key={u}
                    href={u}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between gap-2 text-[#1E3A8A] font-mono text-[11px] hover:underline break-all"
                  >
                    <span>{u}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                ))}
              </div>
            ) : campaign.primaryDestinationUrl ? (
              <a
                href={campaign.primaryDestinationUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-slate-700 font-mono text-[11px] hover:underline"
              >
                <span>{campaign.primaryDestinationUrl}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            ) : (
              <p className="text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3">
                Chưa có URL đích chi tiết từ chiến dịch này.
              </p>
            )}
          </div>

          <div>
            <h3 className="font-bold text-slate-900 mb-2 flex items-center gap-1.5">
              <Layers aria-hidden="true" className="w-4 h-4 text-[#1E3A8A]" />
              Nhóm quảng cáo &amp; từ khóa
            </h3>
            {(ads?.breakdowns.adGroups || []).filter(
              (ag) => ag.campaignName === campaign.campaignName,
            ).length === 0 ? (
              <p className="text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3">
                {ads?.breakdowns.adGroupAvailabilityNote ||
                  'Chưa có dữ liệu nhóm quảng cáo phát sinh cho chiến dịch này trong kỳ đang chọn.'}
              </p>
            ) : (
              <ul role="list" className="space-y-2">
                {(ads?.breakdowns.adGroups || [])
                  .filter((ag) => ag.campaignName === campaign.campaignName)
                  .map((ag) => (
                    <li
                      key={ag.adGroupId}
                      className="rounded-xl border border-slate-200 p-3 flex items-center justify-between hover:bg-slate-50/70 transition"
                    >
                      <span className="font-semibold text-slate-800">{ag.adGroupName}</span>
                      <span className="tabular-nums text-slate-600 font-medium">
                        {ag.clicks} click · {ag.cost.toLocaleString('vi-VN')} ₫
                      </span>
                    </li>
                  ))}
              </ul>
            )}
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
