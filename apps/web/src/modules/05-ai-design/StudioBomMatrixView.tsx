'use client';

import React from 'react';
import { FileSpreadsheet } from 'lucide-react';
import type { DesignRequestItemDto } from '@toantrung/contracts';
import type { ProjectParameterFormState } from './ai-workspace-helpers';
import type { StudioLiveSpecs } from './studio-composite-renderer';

export interface StudioBomMatrixViewProps {
  currentProject: DesignRequestItemDto | null;
  paramForm: ProjectParameterFormState;
  computedLiveSpecs: StudioLiveSpecs;
  exportingBlueprint: boolean;
  onExportCadBlueprintVersion: () => void | Promise<void>;
}

export function StudioBomMatrixView({
  currentProject,
  paramForm,
  computedLiveSpecs,
  exportingBlueprint,
  onExportCadBlueprintVersion,
}: StudioBomMatrixViewProps) {
  return (
    <div className="flex h-full w-full flex-col overflow-y-auto bg-slate-950 p-4 text-white">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-4 py-2.5">
        <div>
          <div className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
            BẢN VẼ KỸ THUẬT SƠ ĐỒ GHÉP CABIN &amp; BÓC TÁCH VẬT TƯ LED TOÀN TRUNG
          </div>
          <div className="mt-0.5 text-xs text-slate-300">
            Dự án: <strong className="text-white">{currentProject?.projectName}</strong> · Chủng loại:{' '}
            <strong className="text-cyan-300">{paramForm.pixelPitch}</strong> · Kích thước:{' '}
            <strong className="text-emerald-300">
              {Math.round(computedLiveSpecs.w * 1000)} × {Math.round(computedLiveSpecs.h * 1000)} mm (
              {computedLiveSpecs.areaM2} m²)
            </strong>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exportingBlueprint || !currentProject}
            onClick={() => void onExportCadBlueprintVersion()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0BAF7C] px-3.5 py-2 text-xs font-extrabold text-white shadow-md hover:bg-emerald-700 disabled:opacity-50 transition"
            title="Kết xuất sơ đồ Cabin 2D & Bảng vật tư BOM thành 1 Phiên bản Ảnh kỹ thuật để đính kèm báo giá và bàn giao Sales"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>
              {exportingBlueprint
                ? 'Đang xuất bản vẽ...'
                : '📸 Xuất Bản Vẽ Sơ Đồ Cabin & BOM thành Phiên bản AI'}
            </span>
          </button>
        </div>
      </div>

      <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left 7 cols: Interactive 2D Cabinet Grid Matrix */}
        <div className="lg:col-span-7 flex flex-col items-center justify-center rounded-xl border border-slate-800 bg-[#0B1528] p-4 relative">
          <div className="mb-2 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-950/70 px-3 py-0.5 text-[11px] font-extrabold text-cyan-300">
              <span>
                NGANG: {Math.round(computedLiveSpecs.w * 1000)} mm ({computedLiveSpecs.cabinetCols} Cột Cabin × 640mm)
              </span>
            </span>
          </div>

          <div className="flex items-center gap-3 w-full justify-center">
            <div className="hidden sm:flex flex-col items-center justify-center rounded-lg border border-cyan-400/30 bg-cyan-950/50 px-2 py-3 text-[11px] font-extrabold text-cyan-300 [writing-mode:vertical-rl] rotate-180">
              CAO: {Math.round(computedLiveSpecs.h * 1000)} mm ({computedLiveSpecs.cabinetRows} Hàng × 480mm)
            </div>

            <div
              className="grid gap-1 rounded-lg border-2 border-amber-400/80 bg-slate-950 p-2 shadow-xl max-w-full overflow-auto"
              style={{
                gridTemplateColumns: `repeat(${Math.min(14, computedLiveSpecs.cabinetCols)}, minmax(34px, 1fr))`,
              }}
            >
              {Array.from({
                length:
                  Math.min(14, computedLiveSpecs.cabinetCols) *
                  Math.min(10, computedLiveSpecs.cabinetRows),
              }).map((_, idx) => {
                const c = (idx % Math.min(14, computedLiveSpecs.cabinetCols)) + 1;
                const r = Math.floor(idx / Math.min(14, computedLiveSpecs.cabinetCols)) + 1;
                return (
                  <div
                    key={`cab-${r}-${c}`}
                    className="flex flex-col items-center justify-center rounded border border-cyan-500/40 bg-gradient-to-br from-blue-950/90 to-slate-900 px-1.5 py-2 text-center hover:border-amber-400 transition"
                    title={`Cabin C${r}-${c} (640×480mm · 6 Module 320×160mm)`}
                  >
                    <span className="text-[10px] font-extrabold text-cyan-200">
                      C{r}-{c}
                    </span>
                    <span className="text-[8px] font-semibold text-slate-400">640×480</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-300">
            <span className="rounded-md bg-slate-800 px-2.5 py-1 font-bold text-amber-300">
              Tổng: {computedLiveSpecs.cabinetCount} Cabin nhôm đúc (640×480mm)
            </span>
            <span className="rounded-md bg-slate-800 px-2.5 py-1 font-bold text-emerald-300">
              Tổng Module: {computedLiveSpecs.moduleCount} tấm (320×160mm)
            </span>
            <span className="rounded-md bg-slate-800 px-2.5 py-1 font-bold text-cyan-300">
              Độ phân giải: {computedLiveSpecs.resW} × {computedLiveSpecs.resH} px
            </span>
          </div>
        </div>

        {/* Right 5 cols: Bill of Materials (BOM) Table */}
        <div className="lg:col-span-5 flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/90 p-4">
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-400 mb-2.5">
              BẢNG BÓC TÁCH KHỐI LƯỢNG VẬT TƯ CHÍNH (BOM)
            </h4>
            <div className="divide-y divide-slate-800 text-xs">
              {[
                {
                  label: '1. Chủng loại Module LED',
                  val: `${paramForm.pixelPitch} (${paramForm.screenStyle === 'curved' ? 'Màn cong' : paramForm.screenStyle === 'corner_90' ? 'Góc 90°' : 'Màn phẳng'})`,
                },
                {
                  label: '2. Kích thước hiển thị (W×H)',
                  val: `${Math.round(computedLiveSpecs.w * 1000)} × ${Math.round(computedLiveSpecs.h * 1000)} mm (${computedLiveSpecs.areaM2} m²)`,
                },
                {
                  label: '3. Số lượng Cabin (640×480mm)',
                  val: `${computedLiveSpecs.cabinetCols} cột × ${computedLiveSpecs.cabinetRows} hàng = ${computedLiveSpecs.cabinetCount} Cabin`,
                },
                {
                  label: '4. Số lượng Module (320×160mm)',
                  val: `${computedLiveSpecs.moduleCount} Module (+ ${Math.max(4, Math.ceil(computedLiveSpecs.moduleCount * 0.03))} Module dự phòng)`,
                },
                {
                  label: '5. Độ phân giải điểm ảnh',
                  val: `${computedLiveSpecs.resW} × ${computedLiveSpecs.resH} px (${((computedLiveSpecs.resW * computedLiveSpecs.resH) / 1_000_000).toFixed(2)} MP)`,
                },
                {
                  label: '6. Bộ nguồn 5V-60A & Card thu',
                  val: `${computedLiveSpecs.cabinetCount} Nguồn CL · ${computedLiveSpecs.cabinetCount} Card thu Novastar`,
                },
                {
                  label: '7. Công suất điện (TB / Max)',
                  val: `${computedLiveSpecs.avgKw} kW / ${computedLiveSpecs.maxKw} kW (Tủ điện 3 pha)`,
                },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-2 py-2">
                  <span className="text-slate-400 font-medium">{item.label}</span>
                  <span className="font-extrabold text-white text-right">{item.val}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-950/40 p-2.5 text-[11px] text-emerald-200">
            💡 <strong>Mẹo kỹ thuật:</strong> Bấm nút{' '}
            <strong className="text-white">&ldquo;📸 Xuất Bản Vẽ Sơ Đồ Cabin &amp; BOM&rdquo;</strong>{' '}
            ở góc trên để lưu sơ đồ này vào danh sách Phiên bản của dự án và tự động gửi kèm sang Hồ sơ Lead cho Sales báo giá!
          </div>
        </div>
      </div>
    </div>
  );
}
