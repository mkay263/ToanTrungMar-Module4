'use client';

import type React from 'react';
import { useCallback } from 'react';
import type { QuadCoordinatesDto } from '@toantrung/contracts';

export interface TouchPointItem {
  id: string;
  label: string;
  x: number;
  y: number;
  edgeLengthM?: number;
}

export function useStudioGeometryTools(params: {
  screenWidthM: number;
  screenHeightM: number;
  showHandles: boolean;
  draggingPointIdx: number | null;
  draggingHandle: keyof QuadCoordinatesDto | null;
  canvasContainerRef: React.RefObject<HTMLDivElement>;
  setQuad: React.Dispatch<React.SetStateAction<QuadCoordinatesDto>>;
  setTouchPoints: React.Dispatch<React.SetStateAction<TouchPointItem[]>>;
  setShowHandles: (b: boolean) => void;
  setViewMode: (m: 'original' | 'result' | 'live_3d' | 'compare' | 'bom') => void;
}) {
  const {
    screenWidthM,
    screenHeightM,
    showHandles,
    draggingPointIdx,
    draggingHandle,
    canvasContainerRef,
    setQuad,
    setTouchPoints,
    setShowHandles,
    setViewMode,
  } = params;
  const paramForm = { screenWidthM, screenHeightM };

  const syncQuadFromTouchPoints = useCallback(
    (pts: Array<{ id: string; label: string; x: number; y: number; edgeLengthM?: number }>) => {
      if (pts.length < 3) return;
      if (pts.length === 4) {
        setQuad({
          topLeft: { x: pts[0].x, y: pts[0].y },
          topRight: { x: pts[1].x, y: pts[1].y },
          bottomRight: { x: pts[2].x, y: pts[2].y },
          bottomLeft: { x: pts[3].x, y: pts[3].y },
        });
        return;
      }
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      setQuad({
        topLeft: { x: minX, y: minY },
        topRight: { x: maxX, y: minY },
        bottomRight: { x: maxX, y: maxY },
        bottomLeft: { x: minX, y: maxY },
      });
    },
    []
  );

  // Preset multi-point templates when user clicks a preset button
  const applyPresetTouchPoints = useCallback(
    (preset: '4_rect' | '6_lshape' | '8_polygon') => {
      let nextPts: Array<{ id: string; label: string; x: number; y: number; edgeLengthM?: number }> = [];
      if (preset === '4_rect') {
        nextPts = [
          { id: 'pt-A', label: 'A', x: 56, y: 26, edgeLengthM: paramForm.screenWidthM },
          { id: 'pt-B', label: 'B', x: 88, y: 18, edgeLengthM: paramForm.screenHeightM },
          { id: 'pt-C', label: 'C', x: 88, y: 66, edgeLengthM: paramForm.screenWidthM },
          { id: 'pt-D', label: 'D', x: 56, y: 62, edgeLengthM: paramForm.screenHeightM },
        ];
      } else if (preset === '6_lshape') {
        nextPts = [
          { id: 'pt-A', label: 'A', x: 46, y: 24, edgeLengthM: 2.4 },
          { id: 'pt-B', label: 'B', x: 68, y: 20, edgeLengthM: 2.4 },
          { id: 'pt-C', label: 'C', x: 90, y: 28, edgeLengthM: 2.7 },
          { id: 'pt-D', label: 'D', x: 90, y: 68, edgeLengthM: 2.4 },
          { id: 'pt-E', label: 'E', x: 68, y: 60, edgeLengthM: 2.4 },
          { id: 'pt-F', label: 'F', x: 46, y: 64, edgeLengthM: 2.7 },
        ];
      } else {
        nextPts = [
          { id: 'pt-A', label: 'A', x: 44, y: 28, edgeLengthM: 1.6 },
          { id: 'pt-B', label: 'B', x: 58, y: 23, edgeLengthM: 1.6 },
          { id: 'pt-C', label: 'C', x: 74, y: 22, edgeLengthM: 1.6 },
          { id: 'pt-D', label: 'D', x: 89, y: 27, edgeLengthM: 2.7 },
          { id: 'pt-E', label: 'E', x: 89, y: 66, edgeLengthM: 1.6 },
          { id: 'pt-F', label: 'F', x: 74, y: 62, edgeLengthM: 1.6 },
          { id: 'pt-G', label: 'G', x: 58, y: 62, edgeLengthM: 1.6 },
          { id: 'pt-H', label: 'H', x: 44, y: 66, edgeLengthM: 2.7 },
        ];
      }
      setTouchPoints(nextPts);
      setShowHandles(true);
      syncQuadFromTouchPoints(nextPts);
      setViewMode('original');
    },
    [paramForm.screenWidthM, paramForm.screenHeightM, syncQuadFromTouchPoints]
  );

  // Click anywhere on canvas when showHandles is active to place a new point (A, B, C, D, E, F...)
  const handleCanvasClickToAddPoint = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!showHandles || draggingPointIdx !== null || draggingHandle) return;
      if (!canvasContainerRef.current) return;
      const rect = canvasContainerRef.current.getBoundingClientRect();
      const x = Number(Math.max(2, Math.min(98, ((e.clientX - rect.left) / rect.width) * 100)).toFixed(1));
      const y = Number(Math.max(2, Math.min(98, ((e.clientY - rect.top) / rect.height) * 100)).toFixed(1));

      setTouchPoints((prev) => {
        const nextIndex = prev.length;
        const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        const label =
          nextIndex < alphabet.length
            ? alphabet[nextIndex]
            : `P${nextIndex + 1}`;
        const nextPts = [
          ...prev,
          {
            id: `pt-${Date.now()}-${nextIndex}`,
            label,
            x,
            y,
          },
        ];
        if (nextPts.length >= 3) {
          syncQuadFromTouchPoints(nextPts);
        }
        return nextPts;
      });
    },
    [showHandles, draggingPointIdx, draggingHandle, syncQuadFromTouchPoints]
  );


  return {
    syncQuadFromTouchPoints,
    applyPresetTouchPoints,
    handleCanvasClickToAddPoint,
  };
}
