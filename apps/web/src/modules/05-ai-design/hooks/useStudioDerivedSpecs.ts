'use client';

import { useMemo } from 'react';
import type { DesignRequestItemDto, QuadCoordinatesDto } from '@toantrung/contracts';
import { resolveAssetUrl, type ProjectParameterFormState } from '../ai-workspace-helpers';

export interface UseStudioDerivedSpecsParams {
  requests: DesignRequestItemDto[];
  currentProject: DesignRequestItemDto | null;
  currentVersion: DesignRequestItemDto['assetVersions'][number] | null;
  searchProject: string;
  collapseProjectList: boolean;
  photoVaultTab: 'site_photos' | 'company_products';
  attachedProductPhotoIds: string[];
  quad: QuadCoordinatesDto;
  unmeasuredMode: boolean;
  paramForm: ProjectParameterFormState;
  canvasRatioMode: '16:9' | 'fit_image';
  naturalImageRatio: number | null;
}

export function useStudioDerivedSpecs(params: UseStudioDerivedSpecsParams) {
  const {
    requests,
    currentProject,
    currentVersion,
    searchProject,
    collapseProjectList,
    photoVaultTab,
    attachedProductPhotoIds,
    quad,
    unmeasuredMode,
    paramForm,
    canvasRatioMode,
    naturalImageRatio,
  } = params;

  const currentSitePhotos = useMemo(() => {
    const base = (currentProject?.photos || []).filter(
      (p) => p.photoRole !== 'product_reference' && !/^\[Sản phẩm\]/i.test(p.name)
    );
    const q = searchProject.trim().toLowerCase();
    if (!q || !collapseProjectList) return base;
    return base.filter((p) => p.name.toLowerCase().includes(q));
  }, [currentProject, searchProject, collapseProjectList]);

  const companyProductVaultPhotos = useMemo(() => {
    const map = new Map<string, DesignRequestItemDto['photos'][number]>();
    for (const req of requests) {
      for (const p of req.photos || []) {
        if (p.photoRole === 'product_reference' || /^\[Sản phẩm\]/i.test(p.name)) {
          const dedupeKey = p.url || p.id;
          if (!map.has(dedupeKey)) {
            map.set(dedupeKey, p);
          }
        }
      }
    }
    const all = Array.from(map.values());
    const q = searchProject.trim().toLowerCase();
    if (!q || photoVaultTab !== 'company_products') return all;
    return all.filter((p) => p.name.toLowerCase().includes(q));
  }, [requests, searchProject, photoVaultTab]);

  const selectedPhoto = useMemo(
    () =>
      currentSitePhotos.find((p) => p.selected) ||
      currentSitePhotos[0] ||
      currentProject?.photos.find((p) => p.selected) ||
      currentProject?.photos[0] ||
      null,
    [currentSitePhotos, currentProject]
  );

  const activeProductPhotos = useMemo(() => {
    const idSet = new Set(attachedProductPhotoIds);
    const combined = new Map<string, DesignRequestItemDto['photos'][number]>();
    for (const p of companyProductVaultPhotos) {
      if (idSet.has(p.id)) {
        combined.set(p.id, p);
      }
    }
    for (const p of currentProject?.photos || []) {
      if (idSet.has(p.id) || (combined.size === 0 && p.photoRole === 'product_reference')) {
        combined.set(p.id, p);
      }
    }
    return Array.from(combined.values());
  }, [companyProductVaultPhotos, currentProject, attachedProductPhotoIds]);

  const sitePhotoUrl = resolveAssetUrl(selectedPhoto?.url || currentProject?.sitePhotoDownloadUrl);
  const versionImageUrl =
    currentVersion && currentVersion.fileAvailable !== false
      ? `/api/v1/design/asset/${currentVersion.id}`
      : sitePhotoUrl;

  const quadEstimatedSpecs = useMemo(() => {
    const topW = Math.hypot(quad.topRight.x - quad.topLeft.x, (quad.topRight.y - quad.topLeft.y) * 0.56);
    const botW = Math.hypot(quad.bottomRight.x - quad.bottomLeft.x, (quad.bottomRight.y - quad.bottomLeft.y) * 0.56);
    const leftH = Math.hypot((quad.bottomLeft.x - quad.topLeft.x) * 1.77, quad.bottomLeft.y - quad.topLeft.y);
    const rightH = Math.hypot((quad.bottomRight.x - quad.topRight.x) * 1.77, quad.bottomRight.y - quad.topRight.y);

    const avgSpanW = Math.max(6, (topW + botW) / 2);
    const avgSpanH = Math.max(6, (leftH + rightH) / 2);

    const cabinetCols = Math.max(2, Math.min(30, Math.round((avgSpanW / 100) * 18)));
    const cabinetRows = Math.max(2, Math.min(20, Math.round((avgSpanH / 100) * 12)));
    const estWidthM = Number((cabinetCols * 0.64).toFixed(2));
    const estHeightM = Number((cabinetRows * 0.48).toFixed(2));
    const visualRatio = Number((estWidthM / Math.max(0.48, estHeightM)).toFixed(2));

    let nearestStandardRatio = '16:9';
    if (Math.abs(visualRatio - 16 / 9) <= 0.25) nearestStandardRatio = '16:9';
    else if (Math.abs(visualRatio - 4 / 3) <= 0.22) nearestStandardRatio = '4:3';
    else if (Math.abs(visualRatio - 21 / 9) <= 0.35) nearestStandardRatio = '21:9';
    else if (Math.abs(visualRatio - 1) <= 0.2) nearestStandardRatio = '1:1';
    else if (visualRatio > 2.7) nearestStandardRatio = '32:9';

    return {
      cabinetCols,
      cabinetRows,
      totalCabinets: cabinetCols * cabinetRows,
      estWidthM,
      estHeightM,
      nearestStandardRatio,
    };
  }, [quad]);

  const computedLiveSpecs = useMemo(() => {
    const w = unmeasuredMode
      ? quadEstimatedSpecs.estWidthM
      : Math.max(0.2, Number(paramForm.screenWidthM) || 4.8);
    const h = unmeasuredMode
      ? quadEstimatedSpecs.estHeightM
      : Math.max(0.2, Number(paramForm.screenHeightM) || 2.7);
    const areaM2 = Number((w * h).toFixed(2));
    const pitchMm = Number(paramForm.pixelPitch.replace(/[^0-9.]/g, '')) || 2.5;
    const resW = Math.round((w * 1000) / pitchMm);
    const resH = Math.round((h * 1000) / pitchMm);
    const cabinetCols = Math.max(1, Math.round((w * 1000) / 640));
    const cabinetRows = Math.max(1, Math.round((h * 1000) / 480));
    const cabinetCount = cabinetCols * cabinetRows;
    const moduleCount = cabinetCount * 6;
    const avgKw = Number(((areaM2 * 250) / 1000).toFixed(2));
    const maxKw = Number(((areaM2 * 600) / 1000).toFixed(2));
    return {
      w,
      h,
      areaM2,
      pitchMm,
      resW,
      resH,
      cabinetCols,
      cabinetRows,
      cabinetCount,
      moduleCount,
      avgKw,
      maxKw,
    };
  }, [unmeasuredMode, quadEstimatedSpecs, paramForm.screenWidthM, paramForm.screenHeightM, paramForm.pixelPitch]);

  const projectAspectRatio = (() => {
    const [w, h] = String(currentProject?.aspectRatio || '16:9').split(':').map(Number);
    return w > 0 && h > 0 ? w / h : 16 / 9;
  })();
  const canvasRatio = canvasRatioMode === '16:9' ? 16 / 9 : (naturalImageRatio || projectAspectRatio);

  return {
    currentSitePhotos,
    companyProductVaultPhotos,
    selectedPhoto,
    activeProductPhotos,
    sitePhotoUrl,
    versionImageUrl,
    quadEstimatedSpecs,
    computedLiveSpecs,
    canvasRatio,
  };
}
