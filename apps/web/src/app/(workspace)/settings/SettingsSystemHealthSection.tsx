'use client';

import React from 'react';
import { DatabaseBackup, Globe, HardDrive, History, ShieldCheck } from 'lucide-react';

export interface SettingsAuditItem {
  id: number;
  actorName: string;
  action: string;
  targetType: string;
  targetId: string | null;
  createdAt: string;
}

export interface SettingsBackupHistoryItem {
  backupId: string;
  fileName: string;
  fileSizeBytes: number;
  createdAt: string;
  restoreVerified: boolean;
}

export interface SettingsStorageMetrics {
  dbSizeBytes: number;
  storageFilesBytes: number;
  totalUsedBytes: number;
  storageFileCount: number;
}

export interface SettingsSystemHealthSectionProps {
  backingUp: boolean;
  onOneClickBackup: () => void;
  lastBackupTime: string;
  backupNotice: string | null;
  onDismissBackupNotice: () => void;
  storageMetrics: SettingsStorageMetrics | null;
  backupHistory: SettingsBackupHistoryItem[];
  audits: SettingsAuditItem[];
}

export function SettingsSystemHealthSection({
  backingUp,
  onOneClickBackup,
  lastBackupTime,
  backupNotice,
  onDismissBackupNotice,
  storageMetrics,
  backupHistory,
  audits,
}: SettingsSystemHealthSectionProps) {
  return (
    <div className="space-y-6">
      <section className="bg-white rounded-xl border border-slate-200/80 p-6 shadow-xs space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200 text-[#1E3A8A] grid place-items-center shrink-0">
              <HardDrive className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold text-slate-900">
                Lưu trữ &amp; Sao lưu dữ liệu
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Dung lượng cơ sở dữ liệu, tệp đính kèm và bản sao lưu dự phòng.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:items-end gap-1">
            <button
              type="button"
              disabled={backingUp}
              onClick={onOneClickBackup}
              className="h-10 px-5 rounded-xl bg-[#1E3A8A] hover:bg-[#2563EB] text-white text-xs font-bold inline-flex items-center gap-2 shadow-sm transition-colors disabled:opacity-60"
            >
              <DatabaseBackup className="w-4 h-4" />
              <span>{backingUp ? 'Đang tạo bản sao lưu...' : 'Tạo bản sao lưu'}</span>
            </button>
            <span className="text-[11px] text-slate-500">
              Bản gần nhất: <strong className="text-slate-700">{lastBackupTime}</strong>
            </span>
          </div>
        </div>

        {backupNotice && (
          <div
            role="status"
            className={`p-3.5 rounded-xl text-xs font-semibold flex items-center justify-between ${
              backupNotice.startsWith('Lỗi') || backupNotice.startsWith('Không thể')
                ? 'bg-red-50 border border-red-200 text-red-700'
                : 'bg-emerald-50 border border-emerald-200 text-emerald-800'
            }`}
          >
            <span>{backupNotice}</span>
            <button type="button" onClick={onDismissBackupNotice} className="font-bold underline ml-3">
              Đóng
            </button>
          </div>
        )}

        <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <HardDrive className="w-4 h-4 text-[#2563EB]" />
              <span>Dung lượng đã dùng</span>
            </div>
            <strong className="font-mono text-sm font-extrabold text-[#1E3A8A]">
              {storageMetrics
                ? `${(storageMetrics.totalUsedBytes / (1024 * 1024)).toFixed(2)} MB · ${storageMetrics.storageFileCount} tệp`
                : 'Đang kiểm tra...'}
            </strong>
          </div>

          <div className="w-full h-3 rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#1E3A8A] to-[#2563EB]"
              style={{
                width: storageMetrics
                  ? `${Math.max(4, Math.min(100, (storageMetrics.totalUsedBytes / (100 * 1024 * 1024)) * 100))}%`
                  : '5%',
              }}
            />
          </div>

          {storageMetrics && (
            <div className="text-[11px] text-slate-500">
              Cơ sở dữ liệu: {(storageMetrics.dbSizeBytes / 1024).toFixed(1)} KB · Kho tệp &amp;
              sao lưu: {(storageMetrics.storageFilesBytes / 1024).toFixed(1)} KB
            </div>
          )}
        </div>

        {backupHistory.length > 0 && (
          <div className="rounded-xl border border-slate-200/80 overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200/80 text-xs font-bold text-slate-800">
              Lịch sử sao lưu ({backupHistory.length})
            </div>
            <div className="divide-y divide-slate-100 max-h-44 overflow-y-auto">
              {backupHistory.slice(0, 5).map((b) => (
                <div
                  key={b.backupId}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-900">{b.fileName}</span>
                    <span className="text-slate-500 ml-2">
                      ({(b.fileSizeBytes / 1024).toFixed(1)} KB)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {b.restoreVerified && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                        Đã kiểm tra
                      </span>
                    )}
                    <span className="text-slate-500">
                      {new Date(b.createdAt).toLocaleString('vi-VN')}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-white border border-slate-200/80 flex items-center justify-between">
            <div>
              <span className="text-slate-400 block">Ngôn ngữ &amp; Múi giờ</span>
              <strong className="font-bold text-slate-900 mt-0.5 block">
                Tiếng Việt · GMT+7
              </strong>
            </div>
            <Globe className="w-5 h-5 text-[#2563EB]" />
          </div>
          <div className="p-4 rounded-xl bg-white border border-slate-200/80 flex items-center justify-between">
            <div>
              <span className="text-slate-400 block">Quyền truy cập tệp</span>
              <strong className="font-bold text-slate-900 mt-0.5 block">
                Nội bộ theo vai trò
              </strong>
            </div>
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
          </div>
        </div>
      </section>

      <section className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-xs">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2.5">
          <History className="w-4 h-4 text-brand" />
          <h3 className="font-display text-sm font-bold text-ink">
            Nhật ký hoạt động quản trị gần đây
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 text-slate-500 border-b border-slate-200/80">
                <th className="py-3 px-5 font-bold">Thời điểm</th>
                <th className="py-3 px-5 font-bold">Người thực hiện</th>
                <th className="py-3 px-5 font-bold">Hoạt động</th>
                <th className="py-3 px-5 font-bold">Đối tượng</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {audits.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-400">
                    Chưa có bản ghi hoạt động nào.
                  </td>
                </tr>
              ) : (
                audits.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3 px-5 text-slate-500 whitespace-nowrap">
                      {new Date(a.createdAt).toLocaleString('vi-VN')}
                    </td>
                    <td className="py-3 px-5 font-semibold text-ink">{a.actorName}</td>
                    <td className="py-3 px-5">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-brand font-semibold text-[11px]">
                        {a.action}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-slate-600">
                      {a.targetType} {a.targetId ? `(${a.targetId})` : ''}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
