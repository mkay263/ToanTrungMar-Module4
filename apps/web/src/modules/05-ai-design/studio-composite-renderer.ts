'use client';

import type { DesignRequestItemDto, QuadCoordinatesDto } from '@toantrung/contracts';
import {
  parseAspectRatioValue,
  resolveAssetUrl,
  type ProjectParameterFormState,
} from './ai-workspace-helpers';

export interface StudioLiveSpecs {
  w: number;
  h: number;
  areaM2: number;
  pitchMm: number;
  resW: number;
  resH: number;
  cabinetCols: number;
  cabinetRows: number;
  cabinetCount: number;
  moduleCount: number;
  avgKw: number;
  maxKw: number;
}

export interface StudioTouchPoint {
  id: string;
  label: string;
  x: number;
  y: number;
  edgeLengthM?: number;
}

export interface RenderRealPhotoCompositeParams {
  mode: '3d_led' | 'poster';
  promptText: string;
  paramForm: ProjectParameterFormState;
  currentProject: DesignRequestItemDto | null;
  activeProductPhotos: DesignRequestItemDto['photos'];
  sitePhotoUrl: string;
  ambientLightingMode: 'daylight' | 'night_glow' | 'stage_concert';
  ledScreenVisualTheme: 'gala_red' | 'corp_navy' | 'vivid_commercial' | 'factory_andon' | 'mapped_poster';
  ledBrightnessNits: number;
  touchPoints: StudioTouchPoint[];
  quad: QuadCoordinatesDto;
  computedLiveSpecs: StudioLiveSpecs;
}

/**
 * Render realistic 3D LED Composite or Poster directly onto HTML5 Canvas
 * (supports grafting Company Product Photos & CAD callouts).
 */
export async function renderRealPhotoAiCompositeCanvas({
  mode,
  promptText,
  paramForm,
  currentProject,
  activeProductPhotos,
  sitePhotoUrl,
  ambientLightingMode,
  ledScreenVisualTheme,
  ledBrightnessNits,
  touchPoints,
  quad,
  computedLiveSpecs,
}: RenderRealPhotoCompositeParams): Promise<string | null> {
  try {
    const canvas = document.createElement('canvas');
    const ratioNum = parseAspectRatioValue(paramForm.aspectRatio) || 16 / 9;
    const W = ratioNum >= 1 ? 1280 : Math.round(960 * ratioNum);
    const H = ratioNum >= 1 ? Math.round(1280 / ratioNum) : 960;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const cleanCaption =
      promptText
        .replace(
          /^\s*@(?:banner|baneer|tạobanner|poster|taoanhposter|taoposter|tao_anh_poster|taobanner|taoanhbanner|taoanh|tạoảnh|tao_anh|tao-anh|taojanh|draw|render)\s*:?\s*/i,
          '',
        )
        .trim() || currentProject?.projectName || 'THIẾT KẾ PHỐI CẢNH & ẤN PHẨM AI';

    const primaryProductPhoto = activeProductPhotos[0] || null;
    let productImg: HTMLImageElement | null = null;
    if (primaryProductPhoto) {
      const prodUrl = resolveAssetUrl(primaryProductPhoto.url);
      productImg = await new Promise<HTMLImageElement | null>((resolve) => {
        const img = new window.Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = prodUrl;
      });
    }

    if (mode === 'poster') {
      if (productImg) {
        const bgGrad = ctx.createLinearGradient(0, 0, W, H);
        bgGrad.addColorStop(0, '#0f172a');
        bgGrad.addColorStop(0.55, '#1e3a8a');
        bgGrad.addColorStop(1, '#0284c7');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, W, H);

        const spot = ctx.createRadialGradient(W * 0.72, H * 0.5, 30, W * 0.72, H * 0.5, W * 0.38);
        spot.addColorStop(0, 'rgba(56, 189, 248, 0.42)');
        spot.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.fillStyle = spot;
        ctx.fillRect(0, 0, W, H);

        const prodBoxW = Math.round(W * 0.42);
        const prodBoxH = Math.round(H * 0.72);
        const prodX = Math.round(W * 0.53);
        const prodY = Math.round((H - prodBoxH) / 2);

        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 32;
        ctx.shadowOffsetY = 12;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(prodX - 6, prodY - 6, prodBoxW + 12, prodBoxH + 12, 18);
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(prodX, prodY, prodBoxW, prodBoxH, 14);
        ctx.clip();
        ctx.drawImage(productImg, prodX, prodY, prodBoxW, prodBoxH);
        ctx.restore();

        ctx.save();
        ctx.fillStyle = '#38bdf8';
        ctx.font = `bold ${Math.max(13, Math.round(H * 0.024))}px sans-serif`;
        ctx.fillText('GIẢI PHÁP & SẢN PHẨM CHÍNH HÃNG TOÀN TRUNG', Math.round(W * 0.06), Math.round(H * 0.24));

        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${Math.max(22, Math.round(H * 0.052))}px sans-serif`;
        const titleText = (currentProject?.projectName || 'ẤN PHẨM QUẢNG CÁO SẢN PHẨM').slice(0, 28).toUpperCase();
        ctx.fillText(titleText, Math.round(W * 0.06), Math.round(H * 0.36));

        ctx.fillStyle = '#fde047';
        ctx.font = `bold ${Math.max(15, Math.round(H * 0.03))}px sans-serif`;
        ctx.fillText(cleanCaption.slice(0, 42), Math.round(W * 0.06), Math.round(H * 0.46));

        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.beginPath();
        ctx.roundRect(Math.round(W * 0.06), Math.round(H * 0.56), Math.round(W * 0.4), Math.round(H * 0.14), 12);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.font = `bold ${Math.max(13, Math.round(H * 0.024))}px sans-serif`;
        ctx.fillText(
          `Sản phẩm: ${primaryProductPhoto?.name.replace(/\.[^.]+$/, '') || 'Mẫu thiết bị công ty'}`,
          Math.round(W * 0.08),
          Math.round(H * 0.645),
        );
        ctx.restore();

        return canvas.toDataURL('image/jpeg', 0.92).split(',')[1] || null;
      }

      const promptLowerPoster = cleanCaption.toLowerCase();
      const isVietnamFlagTheme =
        /(?:lá\s*cờ|quốc\s*kỳ|cờ\s*đỏ|sao\s*vàng|việt\s*nam|quốc\s*khánh|tổ\s*quốc)/i.test(cleanCaption);
      const isExplicitNutifood = /nutifood/i.test(cleanCaption);

      if (isVietnamFlagTheme) {
        const flagGrad = ctx.createRadialGradient(
          W * 0.5,
          H * 0.48,
          Math.min(W, H) * 0.05,
          W * 0.5,
          H * 0.5,
          Math.max(W, H) * 0.75,
        );
        flagGrad.addColorStop(0, '#ef233c');
        flagGrad.addColorStop(0.55, '#da251d');
        flagGrad.addColorStop(1, '#991b1b');
        ctx.fillStyle = flagGrad;
        ctx.fillRect(0, 0, W, H);

        const cx = W * 0.5;
        const cy = H * 0.46;
        const outerR = Math.min(W, H) * 0.28;
        const innerR = outerR * 0.382;

        ctx.save();
        ctx.shadowColor = 'rgba(255, 255, 0, 0.55)';
        ctx.shadowBlur = 40;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? outerR : innerR;
          const angle = -Math.PI / 2 + (i * Math.PI) / 5;
          const sx = cx + Math.cos(angle) * r;
          const sy = cy + Math.sin(angle) * r;
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.fillStyle = '#ffff00';
        ctx.fill();
        ctx.restore();
      } else if (isExplicitNutifood) {
        try {
          const posterBg = await new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new window.Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('No poster bg'));
            img.src = '/brand/toantrung-nutifood-poster.jpg';
          });
          ctx.drawImage(posterBg, 0, 0, W, H);
        } catch {
          ctx.fillStyle = '#0284c7';
          ctx.fillRect(0, 0, W, H);
        }
      } else {
        const isEventRed = /khai\s*trương|sự\s*kiện|tết|chúc\s*mừng|lễ\s*kỷ\s*niệm|đỏ/i.test(promptLowerPoster);
        const bgGrad = ctx.createLinearGradient(0, 0, W, H);
        if (isEventRed) {
          bgGrad.addColorStop(0, '#7f1d1d');
          bgGrad.addColorStop(0.5, '#dc2626');
          bgGrad.addColorStop(1, '#b45309');
        } else {
          bgGrad.addColorStop(0, '#09152b');
          bgGrad.addColorStop(0.5, '#1e3a8a');
          bgGrad.addColorStop(1, '#0284c7');
        }
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, W, H);

        const glow = ctx.createRadialGradient(W * 0.5, H * 0.45, 20, W * 0.5, H * 0.45, W * 0.5);
        glow.addColorStop(0, 'rgba(253, 224, 71, 0.25)');
        glow.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, W, H);

        ctx.save();
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fde047';
        ctx.font = `bold ${Math.max(16, Math.round(H * 0.032))}px sans-serif`;
        ctx.fillText(
          (currentProject?.projectName || 'TRÌNH CHIẾU MÀN HÌNH LED TOÀN TRUNG').toUpperCase(),
          W * 0.5,
          H * 0.34,
        );

        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${Math.max(26, Math.round(H * 0.064))}px sans-serif`;
        const headline = cleanCaption
          .replace(/^tạo\s*banner\s*quảng\s*cáo[^:]*:\s*/i, '')
          .trim()
          .slice(0, 38)
          .toUpperCase();
        ctx.fillText(headline || 'ẤN PHẨM TRÌNH CHIẾU LED 4K', W * 0.5, H * 0.5);
        ctx.restore();
      }

      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.beginPath();
      ctx.roundRect(Math.max(20, W - 490), H - 118, Math.min(460, W - 40), 64, 14);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(cleanCaption.slice(0, 44).toUpperCase(), Math.max(36, W - 472), H - 88);
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(
        `CHUẨN ĐẦU RA: ${paramForm.bannerWidthPx}×${paramForm.bannerHeightPx}px (${paramForm.aspectRatio})`,
        Math.max(36, W - 472),
        H - 66,
      );
      ctx.restore();

      return canvas.toDataURL('image/jpeg', 0.92).split(',')[1] || null;
    }

    // MODE: PERSPECTIVE / PRODUCT COMPOSITE DIRECTLY ON USER'S SELECTED SITE PHOTO
    const baseImg = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new window.Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Fallback photo'));
      img.src = sitePhotoUrl;
    });
    ctx.drawImage(baseImg, 0, 0, W, H);

    if (ambientLightingMode === 'night_glow') {
      ctx.fillStyle = 'rgba(6, 12, 28, 0.38)';
      ctx.fillRect(0, 0, W, H);
    } else if (ambientLightingMode === 'stage_concert') {
      const stageGrad = ctx.createRadialGradient(W * 0.5, H * 0.45, 120, W * 0.5, H * 0.5, W * 0.75);
      stageGrad.addColorStop(0, 'rgba(15, 23, 42, 0.08)');
      stageGrad.addColorStop(1, 'rgba(9, 13, 28, 0.48)');
      ctx.fillStyle = stageGrad;
      ctx.fillRect(0, 0, W, H);
    }

    const pts =
      touchPoints.length >= 3
        ? touchPoints.map((p) => ({
            x: (p.x / 100) * W,
            y: (p.y / 100) * H,
            label: p.label,
            edgeLengthM: p.edgeLengthM,
          }))
        : [
            { x: (quad.topLeft.x / 100) * W, y: (quad.topLeft.y / 100) * H, label: 'A', edgeLengthM: paramForm.screenWidthM },
            { x: (quad.topRight.x / 100) * W, y: (quad.topRight.y / 100) * H, label: 'B', edgeLengthM: paramForm.screenHeightM },
            { x: (quad.bottomRight.x / 100) * W, y: (quad.bottomRight.y / 100) * H, label: 'C', edgeLengthM: paramForm.screenWidthM },
            { x: (quad.bottomLeft.x / 100) * W, y: (quad.bottomLeft.y / 100) * H, label: 'D', edgeLengthM: paramForm.screenHeightM },
          ];

    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));
    const boxW = Math.max(80, maxX - minX);
    const boxH = Math.max(50, maxY - minY);

    if (productImg) {
      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.58)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 6;
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(productImg, minX, minY, boxW, boxH);

      const sheen = ctx.createLinearGradient(minX, minY, maxX, maxY);
      sheen.addColorStop(0, 'rgba(255,255,255,0.12)');
      sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
      sheen.addColorStop(1, 'rgba(0,0,0,0.16)');
      ctx.fillStyle = sheen;
      ctx.fillRect(minX, minY, boxW, boxH);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)';
      ctx.stroke();
      ctx.restore();

      return canvas.toDataURL('image/jpeg', 0.92).split(',')[1] || null;
    }

    const promptLower = promptText.toLowerCase();
    const effectiveTheme =
      /áp\s*(?:mẫu\s*)?(?:banner|poster)|ghép\s*(?:banner|poster)|nutifood/i.test(promptText)
        ? 'mapped_poster'
        : /nhà\s*máy|andon|sản\s*xuất|bảng\s*điện\s*tử|xanh\s*lá/i.test(promptLower)
          ? 'factory_andon'
          : /hội\s*nghị|phòng\s*họp|xanh\s*navy|xanh\s*dương|doanh\s*nghiệp/i.test(promptLower)
            ? 'corp_navy'
            : /thương\s*mại|showroom|sân\s*khấu|concert|đa\s*sắc/i.test(promptLower)
              ? 'vivid_commercial'
              : ledScreenVisualTheme;

    const nitsFactor = Math.max(0.4, Math.min(1.4, ledBrightnessNits / 4500));
    const glowAlpha = Number((0.48 * nitsFactor + (ambientLightingMode !== 'daylight' ? 0.2 : 0)).toFixed(2));
    const glowColor =
      effectiveTheme === 'corp_navy'
        ? `rgba(37, 99, 235, ${glowAlpha})`
        : effectiveTheme === 'vivid_commercial'
          ? `rgba(6, 182, 212, ${glowAlpha})`
          : effectiveTheme === 'factory_andon'
            ? `rgba(16, 185, 129, ${glowAlpha})`
            : `rgba(220, 38, 38, ${glowAlpha})`;

    ctx.save();
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = Math.round(34 * nitsFactor + (ambientLightingMode !== 'daylight' ? 18 : 0));
    ctx.shadowOffsetY = 4;
    ctx.beginPath();
    pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.restore();

    const latestPosterVer = (currentProject?.assetVersions || []).findLast((v) =>
      /poster|banner|nutifood/i.test(v.promptUsed || ''),
    );

    let mappedPosterImg: HTMLImageElement | null = null;
    if (effectiveTheme === 'mapped_poster') {
      const posterSrc = latestPosterVer
        ? `/api/v1/design/asset/${latestPosterVer.id}`
        : '/brand/toantrung-nutifood-poster.jpg';
      mappedPosterImg = await new Promise<HTMLImageElement | null>((resolve) => {
        const img = new window.Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = posterSrc;
      });
    }

    ctx.save();
    ctx.beginPath();
    pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.clip();

    const isVietnamFlagOnScreen =
      /(?:lá\s*cờ|quốc\s*kỳ|cờ\s*đỏ|sao\s*vàng|việt\s*nam|quốc\s*khánh|tổ\s*quốc)/i.test(cleanCaption);

    if (isVietnamFlagOnScreen) {
      const flagGrad = ctx.createRadialGradient(
        minX + boxW * 0.5,
        minY + boxH * 0.5,
        Math.min(boxW, boxH) * 0.05,
        minX + boxW * 0.5,
        minY + boxH * 0.5,
        Math.max(boxW, boxH) * 0.7,
      );
      flagGrad.addColorStop(0, '#ef233c');
      flagGrad.addColorStop(0.6, '#da251d');
      flagGrad.addColorStop(1, '#991b1b');
      ctx.fillStyle = flagGrad;
      ctx.fillRect(minX, minY, boxW, boxH);

      const cx = minX + boxW * 0.5;
      const cy = minY + boxH * 0.5;
      const outerR = Math.min(boxW, boxH) * 0.3;
      const innerR = outerR * 0.382;
      ctx.save();
      ctx.shadowColor = 'rgba(255, 255, 0, 0.5)';
      ctx.shadowBlur = 20;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        const sx = cx + Math.cos(angle) * r;
        const sy = cy + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
      ctx.fillStyle = '#ffff00';
      ctx.fill();
      ctx.restore();
    } else if (mappedPosterImg) {
      ctx.drawImage(mappedPosterImg, minX, minY, boxW, boxH);
    } else if (effectiveTheme === 'corp_navy') {
      const ledGrad = ctx.createLinearGradient(minX, minY, maxX, maxY);
      ledGrad.addColorStop(0, '#09152b');
      ledGrad.addColorStop(0.5, '#1e3a8a');
      ledGrad.addColorStop(1, '#0284c7');
      ctx.fillStyle = ledGrad;
      ctx.fillRect(minX, minY, boxW, boxH);

      ctx.fillStyle = '#38bdf8';
      ctx.textAlign = 'left';
      ctx.font = `bold ${Math.max(10, Math.round(boxH * 0.085))}px monospace`;
      ctx.fillText('TOAN TRUNG TELECOM · ENTERPRISE LED DISPLAY 4K', minX + boxW * 0.06, minY + boxH * 0.22);

      ctx.fillStyle = '#ffffff';
      const titleFontPx = Math.max(15, Math.min(34, Math.round(boxH * 0.16)));
      ctx.font = `900 ${titleFontPx}px sans-serif`;
      ctx.fillText(
        (currentProject?.projectName || 'HỘI NGHỊ TRỰC TUYẾN & ĐIỀU HÀNH').slice(0, 34).toUpperCase(),
        minX + boxW * 0.06,
        minY + boxH * 0.44,
      );

      ctx.fillStyle = '#bae6fd';
      const subFontPx = Math.max(11, Math.min(19, Math.round(boxH * 0.095)));
      ctx.font = `bold ${subFontPx}px sans-serif`;
      ctx.fillText(cleanCaption.slice(0, 52).toUpperCase(), minX + boxW * 0.06, minY + boxH * 0.62);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.beginPath();
      ctx.roundRect(minX + boxW * 0.06, minY + boxH * 0.7, boxW * 0.52, boxH * 0.2, 6);
      ctx.fill();
      ctx.fillStyle = '#1e3a8a';
      ctx.font = `bold ${Math.max(10, Math.round(boxH * 0.08))}px sans-serif`;
      ctx.fillText(
        `LED ${paramForm.pixelPitch} · ${Math.round(paramForm.screenWidthM * 1000)}×${Math.round(paramForm.screenHeightM * 1000)}mm · ${computedLiveSpecs.resW}×${computedLiveSpecs.resH}px`,
        minX + boxW * 0.08,
        minY + boxH * 0.83,
      );
    } else if (effectiveTheme === 'vivid_commercial') {
      const ledGrad = ctx.createLinearGradient(minX, minY, maxX, maxY);
      ledGrad.addColorStop(0, '#3b0764');
      ledGrad.addColorStop(0.45, '#be185d');
      ledGrad.addColorStop(1, '#f59e0b');
      ctx.fillStyle = ledGrad;
      ctx.fillRect(minX, minY, boxW, boxH);

      ctx.fillStyle = '#fde047';
      ctx.textAlign = 'left';
      ctx.font = `bold ${Math.max(10, Math.round(boxH * 0.085))}px sans-serif`;
      ctx.fillText('HIGH-BRIGHTNESS COMMERCIAL LED WALL · TOÀN TRUNG', minX + boxW * 0.06, minY + boxH * 0.22);

      ctx.fillStyle = '#ffffff';
      const titleFontPx = Math.max(15, Math.min(34, Math.round(boxH * 0.165)));
      ctx.font = `900 ${titleFontPx}px sans-serif`;
      ctx.fillText(cleanCaption.slice(0, 38).toUpperCase(), minX + boxW * 0.06, minY + boxH * 0.46);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.beginPath();
      ctx.roundRect(minX + boxW * 0.06, minY + boxH * 0.66, boxW * 0.48, boxH * 0.22, 6);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.font = `bold ${Math.max(10, Math.round(boxH * 0.085))}px sans-serif`;
      ctx.fillText(
        `${paramForm.pixelPitch} UHD · ${computedLiveSpecs.cabinetCount} CABINET (${computedLiveSpecs.areaM2}m²)`,
        minX + boxW * 0.08,
        minY + boxH * 0.8,
      );
    } else if (effectiveTheme === 'factory_andon') {
      ctx.fillStyle = '#061a14';
      ctx.fillRect(minX, minY, boxW, boxH);

      ctx.strokeStyle = 'rgba(16, 185, 129, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(minX + 8, minY + 8, boxW - 16, boxH - 16);

      ctx.fillStyle = '#10b981';
      ctx.textAlign = 'left';
      ctx.font = `bold ${Math.max(12, Math.round(boxH * 0.12))}px monospace`;
      ctx.fillText('BẢNG ĐIỆN TỬ GIÁM SÁT SẢN XUẤT & AN TOÀN — TOÀN TRUNG', minX + boxW * 0.05, minY + boxH * 0.25);

      ctx.fillStyle = '#facc15';
      ctx.font = `bold ${Math.max(14, Math.round(boxH * 0.15))}px monospace`;
      ctx.fillText('MỤC TIÊU: 1,250 SP   |   THỰC ĐẠT: 1,248 SP (99.8%)', minX + boxW * 0.05, minY + boxH * 0.52);

      ctx.fillStyle = '#ef4444';
      ctx.font = `bold ${Math.max(11, Math.round(boxH * 0.1))}px monospace`;
      ctx.fillText(
        `CẤU HÌNH: ${paramForm.pixelPitch} · KÍCH THƯỚC ${Math.round(paramForm.screenWidthM * 1000)}×${Math.round(paramForm.screenHeightM * 1000)}MM`,
        minX + boxW * 0.05,
        minY + boxH * 0.78,
      );
    } else {
      const ledGrad = ctx.createLinearGradient(minX, minY, maxX, maxY);
      ledGrad.addColorStop(0, '#b91c1c');
      ledGrad.addColorStop(0.5, '#dc2626');
      ledGrad.addColorStop(1, '#991b1b');
      ctx.fillStyle = ledGrad;
      ctx.fillRect(minX, minY, boxW, boxH);

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      const titleFontPx = Math.max(15, Math.min(34, Math.round(boxH * 0.17)));
      ctx.font = `900 ${titleFontPx}px sans-serif`;
      ctx.fillText('MÀN HÌNH LED TOÀN TRUNG', minX + boxW * 0.06, minY + boxH * 0.36);

      const subFontPx = Math.max(11, Math.min(20, Math.round(boxH * 0.1)));
      ctx.fillStyle = '#fef08a';
      ctx.font = `bold ${subFontPx}px sans-serif`;
      ctx.fillText(cleanCaption.slice(0, 48).toUpperCase(), minX + boxW * 0.06, minY + boxH * 0.56);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.beginPath();
      ctx.roundRect(minX + boxW * 0.06, minY + boxH * 0.66, boxW * 0.42, boxH * 0.22, 6);
      ctx.fill();

      ctx.fillStyle = '#b91c1c';
      ctx.font = `bold ${Math.max(10, Math.round(boxH * 0.085))}px sans-serif`;
      ctx.fillText(
        `LED ${paramForm.pixelPitch} · ${Math.round(paramForm.screenWidthM * 1000)}×${Math.round(paramForm.screenHeightM * 1000)}mm · 4K UHD`,
        minX + boxW * 0.08,
        minY + boxH * 0.8,
      );
    }

    // Subtle LED Cabinet Grid Seams
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.lineWidth = 1;
    const gridCols = Math.min(16, Math.max(2, computedLiveSpecs.cabinetCols));
    const gridRows = Math.min(10, Math.max(2, computedLiveSpecs.cabinetRows));
    for (let c = 1; c < gridCols; c++) {
      const gx = minX + (c / gridCols) * boxW;
      ctx.beginPath();
      ctx.moveTo(gx, minY);
      ctx.lineTo(gx, maxY);
      ctx.stroke();
    }
    for (let r = 1; r < gridRows; r++) {
      const gy = minY + (r / gridRows) * boxH;
      ctx.beginPath();
      ctx.moveTo(minX, gy);
      ctx.lineTo(maxX, gy);
      ctx.stroke();
    }

    const sheen = ctx.createLinearGradient(minX, minY, maxX, minY);
    sheen.addColorStop(0, 'rgba(255,255,255,0.06)');
    sheen.addColorStop(0.28, 'rgba(255,255,255,0.22)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0.03)');
    sheen.addColorStop(0.75, 'rgba(255,255,255,0.18)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.18)');
    ctx.fillStyle = sheen;
    ctx.fillRect(minX, minY, boxW, boxH);
    ctx.restore();

    // Aluminum cabinet frame
    ctx.save();
    ctx.beginPath();
    pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#111827';
    ctx.stroke();
    ctx.restore();

    // Blue CAD Technical Dimension Callouts
    const isCloseUpTechnical = /cận\s*cảnh|chi\s*tiết|zoom/i.test(promptText);
    const shouldDrawCad = /đường\s*gióng|\bmm\b|bản\s*vẽ\s*kỹ\s*thuật/i.test(promptText);

    if (shouldDrawCad) {
      const widthMm = Math.round(paramForm.screenWidthM * 1000);
      const heightMm = Math.round(paramForm.screenHeightM * 1000);
      const customEdgeLengthsMm = pts
        .map((p) => (p.edgeLengthM && p.edgeLengthM > 0 ? Math.round(p.edgeLengthM * 1000) : null))
        .filter((v): v is number => v !== null);
      const widthFormulaText =
        customEdgeLengthsMm.length >= 2
          ? `(${customEdgeLengthsMm.join(' + ')})`
          : widthMm >= 15000
            ? '(4800 + 720 + 8000 + 720 + 4800)'
            : `${widthMm}`;

      const drawCadBadge = (cx: number, cy: number, text: string) => {
        ctx.save();
        ctx.font = 'bold 13px sans-serif';
        const tw = ctx.measureText(text).width + 14;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(cx - tw / 2, cy - 11, tw, 22, 5);
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#0284c7';
        ctx.stroke();
        ctx.fillStyle = '#0369a1';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, cx, cy);
        ctx.restore();
      };

      ctx.save();
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2;
      const topY = Math.max(24, minY - 22);
      ctx.beginPath();
      ctx.moveTo(minX, minY - 4);
      ctx.lineTo(minX, topY - 6);
      ctx.moveTo(maxX, minY - 4);
      ctx.lineTo(maxX, topY - 6);
      ctx.moveTo(minX, topY);
      ctx.lineTo(maxX, topY);
      ctx.stroke();

      if (widthFormulaText.startsWith('(')) {
        const segLabels =
          customEdgeLengthsMm.length >= 2
            ? customEdgeLengthsMm.map(String)
            : ['4800', '720', '8000', '720', '4800'];
        segLabels.forEach((lbl, idx) => {
          const sx = minX + ((idx + 0.5) / segLabels.length) * boxW;
          drawCadBadge(sx, topY, lbl);
        });
      } else {
        drawCadBadge((minX + maxX) / 2, topY, `${widthMm}`);
      }

      const rightX = Math.min(W - 60, maxX + 26);
      const rightTotalX = Math.min(W - 24, maxX + 62);
      const groundY = Math.min(H - 36, maxY + 140);
      ctx.beginPath();
      ctx.moveTo(maxX + 4, minY);
      ctx.lineTo(rightTotalX + 6, minY);
      ctx.moveTo(maxX + 4, maxY);
      ctx.lineTo(rightX + 6, maxY);
      ctx.moveTo(maxX + 4, groundY);
      ctx.lineTo(rightTotalX + 6, groundY);
      ctx.moveTo(rightX, minY);
      ctx.lineTo(rightX, maxY);
      ctx.moveTo(rightX, maxY);
      ctx.lineTo(rightX, groundY);
      ctx.moveTo(rightTotalX, minY);
      ctx.lineTo(rightTotalX, groundY);
      ctx.stroke();
      drawCadBadge(rightX, (minY + maxY) / 2, `${heightMm}`);
      drawCadBadge(rightX, (maxY + groundY) / 2, '1200');
      drawCadBadge(rightTotalX, (minY + groundY) / 2, `${heightMm + 1200}`);
      ctx.restore();

      if (isCloseUpTechnical) {
        const cropX = Math.max(0, minX - 75);
        const cropY = Math.max(0, topY - 36);
        const cropW = Math.min(W - cropX, boxW + 175);
        const cropH = Math.min(H - cropY, groundY - cropY + 28);
        const zoomCanvas = document.createElement('canvas');
        zoomCanvas.width = W;
        zoomCanvas.height = H;
        const zCtx = zoomCanvas.getContext('2d');
        if (zCtx && cropW > 120 && cropH > 80) {
          zCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, W, H);
          return zoomCanvas.toDataURL('image/jpeg', 0.92).split(',')[1] || null;
        }
      }

      ctx.save();
      const specBoxX = 32;
      const specBoxY = H - 106;
      const specBoxW = 660;
      const specBoxH = 84;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.beginPath();
      ctx.roundRect(specBoxX, specBoxY, specBoxW, specBoxH, 10);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#1e3a8a';
      ctx.stroke();

      ctx.fillStyle = '#1e3a8a';
      ctx.textAlign = 'left';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText(
        `PHƯƠNG ÁN KỸ THUẬT TOÀN TRUNG: MÀN HÌNH LED ${paramForm.pixelPitch} (${computedLiveSpecs.areaM2} m²)`,
        specBoxX + 16,
        specBoxY + 23,
      );
      ctx.font = 'bold 12px sans-serif';
      ctx.fillStyle = '#0f172a';
      ctx.fillText(
        `• KÍCH THƯỚC HIỂN THỊ: ${widthFormulaText} × ${heightMm} mm  |  ĐỘ PHÂN GIẢI: ${computedLiveSpecs.resW} × ${computedLiveSpecs.resH} px`,
        specBoxX + 16,
        specBoxY + 45,
      );
      ctx.fillStyle = '#334155';
      ctx.fillText(
        `• CẤU HÌNH CABINET: ${computedLiveSpecs.cabinetCols}×${computedLiveSpecs.cabinetRows} = ${computedLiveSpecs.cabinetCount} Cabin (640×480mm) · ${computedLiveSpecs.moduleCount} Module · Nguồn: ${computedLiveSpecs.avgKw}/${computedLiveSpecs.maxKw} kW`,
        specBoxX + 16,
        specBoxY + 66,
      );
      ctx.restore();
    }

    return canvas.toDataURL('image/jpeg', 0.92).split(',')[1] || null;
  } catch {
    return null;
  }
}
