'use client';

import type { DesignRequestItemDto, QuadCoordinatesDto } from '@toantrung/contracts';
import type { ProjectParameterFormState } from './ai-workspace-helpers';
import type { StudioLiveSpecs } from './studio-composite-renderer';

/**
 * Render 2D CAD Cabinet Matrix & BOM Blueprint Sheet to PNG base64 string.
 */
export function renderCadBlueprintCanvasBase64(params: {
  currentProject: DesignRequestItemDto;
  paramForm: ProjectParameterFormState;
  computedLiveSpecs: StudioLiveSpecs;
}): string {
  const { currentProject, paramForm, computedLiveSpecs } = params;
  const canvas = document.createElement('canvas');
  const W = 1280;
  const H = 720;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không thể khởi tạo Canvas bản vẽ kỹ thuật.');

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y < H; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(28, 24, W - 56, 68);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(28, 24, W - 56, 68);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(
    `BẢN VẼ SƠ ĐỒ GHÉP CABINET & BÓC TÁCH VẬT TƯ LED TOÀN TRUNG — ${currentProject.projectName.toUpperCase()}`,
    48,
    54,
  );
  ctx.fillStyle = '#bae6fd';
  ctx.font = 'bold 13px monospace';
  ctx.fillText(
    `MÃ DỰ ÁN: DA-${String(currentProject.id).padStart(4, '0')}  |  DÒNG LED: ${paramForm.pixelPitch}  |  KÍCH THƯỚC: ${Math.round(paramForm.screenWidthM * 1000)} × ${Math.round(paramForm.screenHeightM * 1000)} mm (${computedLiveSpecs.areaM2} m²)`,
    48,
    76,
  );

  const diagX = 48;
  const diagY = 126;
  const diagW = 700;
  const diagH = 440;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.fillRect(diagX, diagY, diagW, diagH);
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 2;
  ctx.strokeRect(diagX, diagY, diagW, diagH);

  const cols = Math.min(14, Math.max(1, computedLiveSpecs.cabinetCols));
  const rows = Math.min(10, Math.max(1, computedLiveSpecs.cabinetRows));
  const pad = 42;
  const gridW = diagW - pad * 2;
  const gridH = diagH - pad * 2;
  const cellW = gridW / cols;
  const cellH = gridH / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = diagX + pad + c * cellW;
      const cy = diagY + pad + r * cellH;
      ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(30, 58, 138, 0.65)' : 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(cx, cy, cellW, cellH);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(cx, cy, cellW, cellH);

      ctx.fillStyle = '#e0f2fe';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`C${r + 1}-${c + 1}`, cx + cellW / 2, cy + cellH / 2 + 3);
    }
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 14px monospace';
  ctx.fillText(
    `← NGANG: ${Math.round(paramForm.screenWidthM * 1000)} mm (${computedLiveSpecs.cabinetCols} Cột × 640mm) →`,
    diagX + diagW / 2,
    diagY + 24,
  );
  ctx.fillText(
    `CAO: ${Math.round(paramForm.screenHeightM * 1000)} mm (${computedLiveSpecs.cabinetRows} Hàng × 480mm) · Tổng ${computedLiveSpecs.cabinetCount} Cabinet`,
    diagX + diagW / 2,
    diagY + diagH - 14,
  );

  const bomX = 772;
  const bomY = 126;
  const bomW = W - bomX - 28;
  const bomH = 440;

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(bomX, bomY, bomW, bomH);
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(bomX, bomY, bomW, bomH);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('BẢNG BÓC TÁCH KHỐI LƯỢNG VẬT TƯ (BOM)', bomX + 18, bomY + 30);

  const spareModules = Math.max(2, Math.ceil(computedLiveSpecs.moduleCount * 0.02));
  const powerSupplies = Math.max(2, computedLiveSpecs.cabinetCount * 2);
  const bomRows = [
    ['1. Tấm Module LED (320×160mm)', `${computedLiveSpecs.moduleCount} tấm (+${spareModules} dự phòng)`],
    ['2. Khung Cabinet nhôm đúc (640×480)', `${computedLiveSpecs.cabinetCount} bộ (${computedLiveSpecs.cabinetCols}×${computedLiveSpecs.cabinetRows})`],
    ['3. Card thu tín hiệu Novastar MRV328', `${computedLiveSpecs.cabinetCount} cái (1 card/cabin)`],
    ['4. Nguồn chuyên dụng Meanwell 5V-40A', `${powerSupplies} bộ`],
    ['5. Bộ xử lý hình ảnh trung tâm', computedLiveSpecs.resW * computedLiveSpecs.resH > 2300000 ? '01 bộ Novastar VX1000 (4K)' : '01 bộ Novastar VX600'],
    ['6. Độ phân giải điểm ảnh thực tế', `${computedLiveSpecs.resW} × ${computedLiveSpecs.resH} px`],
    ['7. Công suất điện (TB / Cực đại)', `${computedLiveSpecs.avgKw} kW / ${computedLiveSpecs.maxKw} kW (3 Pha)`],
    ['8. Khung sắt mạ kẽm & Viền Alu', `${computedLiveSpecs.areaM2} m² hoàn thiện`],
  ];

  bomRows.forEach(([label, val], idx) => {
    const ry = bomY + 64 + idx * 45;
    ctx.fillStyle = idx % 2 === 0 ? 'rgba(15, 23, 42, 0.55)' : 'rgba(30, 41, 59, 0.55)';
    ctx.fillRect(bomX + 12, ry - 18, bomW - 24, 38);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '12px sans-serif';
    ctx.fillText(label, bomX + 20, ry + 4);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(val, bomX + bomW - 20, ry + 4);
    ctx.textAlign = 'left';
  });

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(28, 588, W - 56, 104);
  ctx.strokeStyle = '#334155';
  ctx.strokeRect(28, 588, W - 56, 104);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText(
    `VỊ TRÍ LẮP ĐẶT: ${paramForm.installationInfo || 'Theo khảo sát thực tế công trình'}  |  KHÁCH HÀNG: ${paramForm.contactName || currentProject.leadProjectLabel || 'Dự án Toàn Trung'}`,
    48,
    618,
  );
  ctx.fillStyle = '#94a3b8';
  ctx.font = '13px sans-serif';
  ctx.fillText(
    '• Tiêu chuẩn thi công: Khung thép hộp mạ kẽm 40×40mm, ốp viền nhôm anot đen chống lóa, hệ thống tiếp địa an toàn < 4Ω, bảo hành chính hãng Toàn Trung.',
    48,
    646,
  );
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText(
    `• Xuất tự động từ Toàn Trung AI Studio · Ngày lập: ${new Date().toLocaleDateString('vi-VN')}`,
    48,
    672,
  );

  return canvas.toDataURL('image/png').split(',')[1] || '';
}

/**
 * Render Real-Photo 4-Corner Perspective Composite to PNG base64 string.
 */
export async function renderLiveCompositeCanvasBase64(params: {
  sitePhotoUrl: string;
  versionImageUrl: string;
  quad: QuadCoordinatesDto;
  live3dTheme: 'ai_version' | 'conference_navy' | 'ocean_4k' | 'gala_stage' | 'factory_andon';
  paramForm: ProjectParameterFormState;
  computedLiveSpecs: StudioLiveSpecs;
}): Promise<string> {
  const { sitePhotoUrl, versionImageUrl, quad, live3dTheme, paramForm, computedLiveSpecs } = params;
  const canvas = document.createElement('canvas');
  const W = 1280;
  const H = 720;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ HTML5 Canvas.');

  const baseImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Không thể tải ảnh hiện trạng gốc để ghép.'));
    img.src = sitePhotoUrl;
  });
  ctx.drawImage(baseImg, 0, 0, W, H);

  const tl = { x: (quad.topLeft.x / 100) * W, y: (quad.topLeft.y / 100) * H };
  const tr = { x: (quad.topRight.x / 100) * W, y: (quad.topRight.y / 100) * H };
  const br = { x: (quad.bottomRight.x / 100) * W, y: (quad.bottomRight.y / 100) * H };
  const bl = { x: (quad.bottomLeft.x / 100) * W, y: (quad.bottomLeft.y / 100) * H };

  ctx.save();
  ctx.shadowColor =
    live3dTheme === 'gala_stage'
      ? 'rgba(245, 158, 11, 0.55)'
      : live3dTheme === 'factory_andon'
        ? 'rgba(16, 185, 129, 0.45)'
        : 'rgba(37, 99, 235, 0.55)';
  ctx.shadowBlur = 32;
  ctx.beginPath();
  ctx.moveTo(tl.x, tl.y);
  ctx.lineTo(tr.x, tr.y);
  ctx.lineTo(br.x, br.y);
  ctx.lineTo(bl.x, bl.y);
  ctx.closePath();
  ctx.fillStyle = '#090d16';
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(tl.x, tl.y);
  ctx.lineTo(tr.x, tr.y);
  ctx.lineTo(br.x, br.y);
  ctx.lineTo(bl.x, bl.y);
  ctx.closePath();
  ctx.clip();

  const minX = Math.min(tl.x, bl.x);
  const maxX = Math.max(tr.x, br.x);
  const minY = Math.min(tl.y, tr.y);
  const maxY = Math.max(bl.y, br.y);
  const boxW = Math.max(40, maxX - minX);
  const boxH = Math.max(30, maxY - minY);

  if (live3dTheme === 'ai_version' && versionImageUrl) {
    try {
      const aiImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new window.Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Fallback'));
        img.src = versionImageUrl;
      });
      ctx.drawImage(aiImg, minX, minY, boxW, boxH);
    } catch {
      const grad = ctx.createLinearGradient(minX, minY, maxX, maxY);
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(1, '#1d4ed8');
      ctx.fillStyle = grad;
      ctx.fillRect(minX, minY, boxW, boxH);
    }
  } else {
    const grad = ctx.createLinearGradient(minX, minY, maxX, maxY);
    if (live3dTheme === 'conference_navy') {
      grad.addColorStop(0, '#0a192f');
      grad.addColorStop(0.5, '#1e3a8a');
      grad.addColorStop(1, '#1d4ed8');
    } else if (live3dTheme === 'ocean_4k') {
      grad.addColorStop(0, '#083344');
      grad.addColorStop(0.5, '#0284c7');
      grad.addColorStop(1, '#22d3ee');
    } else if (live3dTheme === 'gala_stage') {
      grad.addColorStop(0, '#31102f');
      grad.addColorStop(0.5, '#7c2d12');
      grad.addColorStop(1, '#f59e0b');
    } else {
      grad.addColorStop(0, '#064e3b');
      grad.addColorStop(0.5, '#0f172a');
      grad.addColorStop(1, '#047857');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(minX, minY, boxW, boxH);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.font = `bold ${Math.max(14, Math.round(boxH * 0.11))}px sans-serif`;
    ctx.textAlign = 'center';
    const titleText =
      live3dTheme === 'conference_navy'
        ? 'TOÀN TRUNG LED · HỘI NGHỊ & SỰ KIỆN'
        : live3dTheme === 'ocean_4k'
          ? 'TOÀN TRUNG DISPLAY · ULTRA HD 4K'
          : live3dTheme === 'gala_stage'
            ? 'GALA STAGE LED · HIGH BRIGHTNESS'
            : 'BẢNG ĐIỆN TỬ NĂNG SUẤT · ANDON SYSTEM';
    ctx.fillText(titleText, minX + boxW / 2, minY + boxH * 0.46);

    ctx.fillStyle = 'rgba(191, 219, 254, 0.92)';
    ctx.font = `600 ${Math.max(11, Math.round(boxH * 0.075))}px monospace`;
    ctx.fillText(
      `${paramForm.pixelPitch} · ${paramForm.screenWidthM}m × ${paramForm.screenHeightM}m (${computedLiveSpecs.resW}×${computedLiveSpecs.resH}px)`,
      minX + boxW / 2,
      minY + boxH * 0.64,
    );
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    ctx.beginPath();
    ctx.moveTo(tl.x + (tr.x - tl.x) * t, tl.y + (tr.y - tl.y) * t);
    ctx.lineTo(bl.x + (br.x - bl.x) * t, bl.y + (br.y - bl.y) * t);
    ctx.stroke();
  }
  for (let j = 1; j < 4; j++) {
    const t = j / 4;
    ctx.beginPath();
    ctx.moveTo(tl.x + (bl.x - tl.x) * t, tl.y + (bl.y - tl.y) * t);
    ctx.lineTo(tr.x + (br.x - tr.x) * t, tr.y + (br.y - tr.y) * t);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(tl.x, tl.y);
  ctx.lineTo(tr.x, tr.y);
  ctx.lineTo(br.x, br.y);
  ctx.lineTo(bl.x, bl.y);
  ctx.closePath();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#1e293b';
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(147, 197, 253, 0.75)';
  ctx.stroke();
  ctx.restore();

  return canvas.toDataURL('image/png').split(',')[1] || '';
}

/**
 * Build printable A4 HTML Technical Proposal Dossier for LED projects.
 */
export function buildTechnicalDossierHtml(params: {
  currentProject: DesignRequestItemDto;
  paramForm: ProjectParameterFormState;
  computedLiveSpecs: StudioLiveSpecs;
  ledBrightnessNits: number;
  beforeSrc: string;
  afterSrc: string;
  versionNumber: number;
}): string {
  const {
    currentProject,
    paramForm,
    computedLiveSpecs,
    ledBrightnessNits,
    beforeSrc,
    afterSrc,
    versionNumber,
  } = params;
  const spareModules = Math.max(4, Math.ceil(computedLiveSpecs.moduleCount * 0.03));
  const powerSupplies = Math.max(2, computedLiveSpecs.cabinetCount * 2);

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>Ho-So-Phuong-An-LED-${currentProject.projectName}</title>
  <style>
    * { box-sizing: border-box; font-family: 'Segoe UI', Roboto, Arial, sans-serif; }
    body { margin: 0; padding: 24px; color: #0f172a; background: #fff; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #1553A2; padding-bottom: 12px; margin-bottom: 16px; }
    .brand { font-size: 18px; font-weight: 800; color: #1553A2; text-transform: uppercase; }
    .sub { font-size: 12px; color: #475569; margin-top: 2px; }
    .badge { background: #1553A2; color: #fff; font-weight: 700; font-size: 12px; padding: 6px 12px; border-radius: 6px; }
    .meta-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; margin-bottom: 16px; font-size: 12px; }
    .meta-item strong { display: block; color: #64748b; font-size: 10px; text-transform: uppercase; }
    .meta-item span { font-weight: 700; color: #0f172a; font-size: 13px; }
    .photos { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 18px; }
    .photo-box { border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; background: #0f172a; }
    .photo-title { background: #1e293b; color: #fff; font-size: 11px; font-weight: 700; padding: 6px 10px; text-transform: uppercase; }
    .photo-box img { width: 100%; height: 240px; object-fit: cover; display: block; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 16px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
    th { background: #eff6ff; color: #1e3a8a; font-weight: 800; text-transform: uppercase; font-size: 11px; }
    .sign-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px; margin-top: 24px; text-align: center; font-size: 12px; }
    @media print { body { padding: 10px; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="no-print" style="margin-bottom:14px;text-align:right;">
    <button onclick="window.print()" style="background:#1553A2;color:#fff;border:none;padding:8px 18px;border-radius:6px;font-weight:700;cursor:pointer;">🖨️ In Hồ Sơ / Lưu thành PDF (A4)</button>
  </div>
  <div class="header">
    <div>
      <div class="brand">CÔNG TY CỔ PHẦN ĐIỆN TỬ VIỄN THÔNG TOÀN TRUNG</div>
      <div class="sub">Hồ sơ Phương án Phối cảnh 3D &amp; Bóc tách Khối lượng Vật tư Màn hình LED (BOM)</div>
    </div>
    <div class="badge">MÃ HỒ SƠ: DA-${String(currentProject.id).padStart(4, '0')}${currentProject.leadCode ? ` · ${currentProject.leadCode}` : ''}</div>
  </div>
  <div class="meta-grid">
    <div class="meta-item"><strong>Tên Dự án / Công trình</strong><span>${currentProject.projectName}</span></div>
    <div class="meta-item"><strong>Khách hàng / Liên hệ</strong><span>${paramForm.contactName || currentProject.leadProjectLabel || 'Khách hàng dự án'}</span></div>
    <div class="meta-item"><strong>Chủng loại &amp; Kích thước LED</strong><span>${paramForm.pixelPitch} · ${Math.round(computedLiveSpecs.w * 1000)}×${Math.round(computedLiveSpecs.h * 1000)} mm (${computedLiveSpecs.areaM2} m²)</span></div>
    <div class="meta-item"><strong>Vị trí lắp đặt</strong><span>${paramForm.installationInfo || 'Theo khảo sát thực tế'}</span></div>
  </div>
  <div class="photos">
    <div class="photo-box">
      <div class="photo-title">1. Ảnh hiện trạng khảo sát trước khi lắp đặt</div>
      ${beforeSrc ? `<img src="${beforeSrc}" alt="Hiện trạng" />` : '<div style="height:240px;color:#fff;display:flex;align-items:center;justify-content:center;">Chưa có ảnh hiện trạng</div>'}
    </div>
    <div class="photo-box">
      <div class="photo-title">2. Phối cảnh 3D LED sau khi lắp đặt (Phiên bản v${versionNumber})</div>
      ${afterSrc ? `<img src="${afterSrc}" alt="Phối cảnh AI" />` : '<div style="height:240px;color:#fff;display:flex;align-items:center;justify-content:center;">Chưa có ảnh phối cảnh</div>'}
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:45px;">STT</th>
        <th>Hạng mục Vật tư &amp; Thông số Kỹ thuật</th>
        <th>Quy cách / Đơn vị</th>
        <th>Khối lượng đề xuất</th>
      </tr>
    </thead>
    <tbody>
      <tr><td>01</td><td>Tấm Module LED ${paramForm.pixelPitch} chính hãng Toàn Trung</td><td>320 × 160 mm</td><td><strong>${computedLiveSpecs.moduleCount} tấm</strong> (+ ${spareModules} tấm dự phòng bảo hành)</td></tr>
      <tr><td>02</td><td>Khung Cabinet nhôm đúc định hình CNC</td><td>640 × 480 mm</td><td><strong>${computedLiveSpecs.cabinetCount} Cabin</strong> (${computedLiveSpecs.cabinetCols} cột ngang × ${computedLiveSpecs.cabinetRows} hàng cao)</td></tr>
      <tr><td>03</td><td>Độ phân giải hiển thị thực tế</td><td>Pixel (Điểm ảnh)</td><td><strong>${computedLiveSpecs.resW} × ${computedLiveSpecs.resH} px</strong> (Tỷ lệ ${paramForm.aspectRatio})</td></tr>
      <tr><td>04</td><td>Card thu tín hiệu &amp; Bộ nguồn công nghiệp</td><td>Novastar MRV328 + 5V-40A</td><td><strong>${computedLiveSpecs.cabinetCount} Card thu · ${powerSupplies} Nguồn Meanwell/CL</strong></td></tr>
      <tr><td>05</td><td>Bộ xử lý hình ảnh trung tâm (Video Processor)</td><td>Chuẩn HDMI / LAN</td><td><strong>01 Bộ ${computedLiveSpecs.resW * computedLiveSpecs.resH > 2300000 ? 'Novastar VX1000 (4K)' : 'Novastar VX600'}</strong></td></tr>
      <tr><td>06</td><td>Công suất tiêu thụ điện (Trung bình / Cực đại)</td><td>Nguồn 3 Pha 380V</td><td><strong>${computedLiveSpecs.avgKw} kW / ${computedLiveSpecs.maxKw} kW</strong> (Độ sáng ~${ledBrightnessNits} nits)</td></tr>
      <tr><td>07</td><td>Khung thép mạ kẽm 40×40mm &amp; Ốp viền Alu đen</td><td>Hoàn thiện trọn gói</td><td><strong>${computedLiveSpecs.areaM2} m²</strong> (Tiếp địa an toàn &lt; 4Ω)</td></tr>
    </tbody>
  </table>
  <div class="sign-grid">
    <div><strong>ĐẠI DIỆN KHÁCH HÀNG</strong><br/><span style="color:#64748b;font-size:11px;">(Ký duyệt phương án phối cảnh)</span><br/><br/><br/>........................................</div>
    <div><strong>PHÒNG KỸ THUẬT &amp; THIẾT KẾ 3D</strong><br/><span style="color:#64748b;font-size:11px;">(${currentProject.assignedDesignerName || 'Designer Toàn Trung'})</span><br/><br/><br/>........................................</div>
    <div><strong>PHÒNG KINH DOANH TOÀN TRUNG</strong><br/><span style="color:#64748b;font-size:11px;">(Ngày lập: ${new Date().toLocaleDateString('vi-VN')})</span><br/><br/><br/>........................................</div>
  </div>
</body>
</html>`;
}
