import {
  isL2Valid,
  sanitizeProjectOrSubjectText,
  type M04PeriodBucketRowDto,
  type M04ProductCatalogRowDto,
  type M04ProductCategoryGroup,
  type M04ProductCategorySummaryDto,
  type M04ReportGranularity,
  type M04UnclassifiedProductHintDto,
} from '@toantrung/contracts';

export function maskPhoneForReportSpec(phone: string | null): string {
  if (!phone || phone.length < 7) return '***';
  return `${phone.slice(0, 4)}***${phone.slice(-3)}`;
}

export const CATEGORY_GROUP_LABELS: Record<M04ProductCategoryGroup, string> = {
  led_screen: 'Màn hình LED',
  electronic_board: 'Bảng điện tử',
  other: 'Nhu cầu khác',
  unclassified: 'Chưa gắn mã sản phẩm',
};

export const GRANULARITY_LABELS: Record<M04ReportGranularity, string> = {
  day: 'Theo Ngày',
  week: 'Theo Tuần',
  month: 'Theo Tháng',
  year: 'Theo Năm',
};

export function normalizeProductCategoryGroup(raw?: string | null): M04ProductCategoryGroup {
  if (raw === 'led_screen') return 'led_screen';
  if (raw === 'electronic_board') return 'electronic_board';
  if (raw === 'other') return 'other';
  return 'unclassified';
}

export function resolveEffectiveGranularity(
  rawGranularity: string | null | undefined,
  totalCalendarDays: number,
): M04ReportGranularity {
  const clean = String(rawGranularity || '').trim().toLowerCase();
  if (clean === 'day' || clean === 'week' || clean === 'month' || clean === 'year') {
    return clean;
  }
  if (totalCalendarDays <= 31) return 'day';
  if (totalCalendarDays <= 120) return 'week';
  if (totalCalendarDays <= 730) return 'month';
  return 'year';
}

export function getIsoWeekBucket(ymd: string): { key: string; start: string; end: string; label: string } {
  const dt = new Date(`${ymd}T00:00:00Z`);
  const dow = dt.getUTCDay() || 7; // 1=Mon..7=Sun
  const mon = new Date(dt.getTime() - (dow - 1) * 86_400_000);
  const sun = new Date(mon.getTime() + 6 * 86_400_000);
  const thu = new Date(mon.getTime() + 3 * 86_400_000);
  const isoYear = thu.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(((thu.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  const startStr = mon.toISOString().slice(0, 10);
  const endStr = sun.toISOString().slice(0, 10);
  const ww = String(weekNo).padStart(2, '0');
  return {
    key: `${isoYear}-W${ww}`,
    start: startStr,
    end: endStr,
    label: `Tuần ${ww}/${isoYear} (${startStr.slice(8, 10)}/${startStr.slice(5, 7)} – ${endStr.slice(8, 10)}/${endStr.slice(5, 7)})`,
  };
}

export function getBucketMetaForYmd(
  ymd: string,
  granularity: M04ReportGranularity,
): { key: string; start: string; end: string; label: string } {
  if (granularity === 'day') {
    return {
      key: ymd,
      start: ymd,
      end: ymd,
      label: `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}`,
    };
  }
  if (granularity === 'week') {
    return getIsoWeekBucket(ymd);
  }
  if (granularity === 'month') {
    const ym = ymd.slice(0, 7);
    const y = Number(ym.slice(0, 4));
    const m = Number(ym.slice(5, 7));
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return {
      key: ym,
      start: `${ym}-01`,
      end: `${ym}-${String(lastDay).padStart(2, '0')}`,
      label: `Tháng ${ym.slice(5, 7)}/${ym.slice(0, 4)}`,
    };
  }
  const yr = ymd.slice(0, 4);
  return {
    key: yr,
    start: `${yr}-01-01`,
    end: `${yr}-12-31`,
    label: `Năm ${yr}`,
  };
}

export function enumeratePeriodBuckets(
  startDateStr: string,
  endDateStr: string,
  granularity: M04ReportGranularity,
): Array<{ key: string; start: string; end: string; label: string }> {
  const ordered: Array<{ key: string; start: string; end: string; label: string }> = [];
  const seen = new Set<string>();
  const cursor = new Date(`${startDateStr}T00:00:00Z`);
  const endDt = new Date(`${endDateStr}T00:00:00Z`);
  let safety = 0;
  const maxSteps = granularity === 'day' ? 400 : 1850;
  while (cursor <= endDt && safety < maxSteps) {
    safety += 1;
    const ymd = cursor.toISOString().slice(0, 10);
    const meta = getBucketMetaForYmd(ymd, granularity);
    if (!seen.has(meta.key)) {
      seen.add(meta.key);
      ordered.push({
        key: meta.key,
        start: meta.start < startDateStr ? startDateStr : meta.start,
        end: meta.end > endDateStr ? endDateStr : meta.end,
        label: meta.label,
      });
    }
    if (granularity === 'year') {
      cursor.setUTCFullYear(cursor.getUTCFullYear() + 1, 0, 1);
    } else if (granularity === 'month') {
      cursor.setUTCMonth(cursor.getUTCMonth() + 1, 1);
    } else if (granularity === 'week') {
      cursor.setUTCDate(cursor.getUTCDate() + 7);
    } else {
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  }
  // Ensure the final boundary date's bucket is always present
  const endMeta = getBucketMetaForYmd(endDateStr, granularity);
  if (!seen.has(endMeta.key)) {
    ordered.push({
      key: endMeta.key,
      start: endMeta.start < startDateStr ? startDateStr : endMeta.start,
      end: endMeta.end > endDateStr ? endDateStr : endMeta.end,
      label: endMeta.label,
    });
  }
  return ordered;
}

export function inferUnclassifiedProductHint(projectName: string | null | undefined): {
  hintKey: string;
  suggestedProductCode: string | null;
  suggestedProductName: string;
} {
  const clean = (projectName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
  if (!clean || clean === 'xxxx' || clean.length <= 3) {
    return {
      hintKey: 'NO_PROJECT_TEXT',
      suggestedProductCode: null,
      suggestedProductName: 'Chưa có mô tả dự án (cần Sales gọi xác minh)',
    };
  }
  if (clean.includes('marathon')) {
    return { hintKey: 'BOARD_MARATHON', suggestedProductCode: 'BOARD_MARATHON', suggestedProductName: 'Bảng Marathon' };
  }
  if (clean.includes('nang suat') || clean.includes('dem so') || clean.includes('thu tu')) {
    return { hintKey: 'BOARD_PRODUCTIVITY', suggestedProductCode: 'BOARD_PRODUCTIVITY', suggestedProductName: 'Bảng Năng suất' };
  }
  if (clean.includes('dong ho')) {
    return { hintKey: 'BOARD_CLOCK', suggestedProductCode: 'BOARD_CLOCK', suggestedProductName: 'Đồng hồ LED' };
  }
  if (clean.includes('gia vang')) {
    return { hintKey: 'BOARD_GOLD_PRICE', suggestedProductCode: 'BOARD_GOLD_PRICE', suggestedProductName: 'Bảng LED giá vàng' };
  }
  if (clean.includes('an toan')) {
    return { hintKey: 'BOARD_SAFETY', suggestedProductCode: 'BOARD_SAFETY', suggestedProductName: 'Bảng An toàn lao động' };
  }
  if (clean.includes('ngoai troi') || clean.includes('outdoor') || clean.includes('p4') || clean.includes('p5') || clean.includes('p6')) {
    return { hintKey: 'LED_OUTDOOR', suggestedProductCode: 'LED_OUTDOOR', suggestedProductName: 'Màn hình LED Outdoor' };
  }
  if (clean.includes('trong nha') || clean.includes('indoor') || clean.includes('p2') || clean.includes('p1.') || clean.includes('p3')) {
    return { hintKey: 'LED_INDOOR', suggestedProductCode: 'LED_INDOOR', suggestedProductName: 'Màn hình LED Indoor' };
  }
  if (clean.includes('cob')) {
    return { hintKey: 'LED_COB', suggestedProductCode: 'LED_COB', suggestedProductName: 'Màn hình COB' };
  }
  if (clean.includes('gob')) {
    return { hintKey: 'LED_GOB', suggestedProductCode: 'LED_GOB', suggestedProductName: 'Màn hình GOB' };
  }
  if (clean.includes('bang led')) {
    return { hintKey: 'BOARD_GENERIC', suggestedProductCode: null, suggestedProductName: 'Nhóm Bảng điện tử LED (cần chọn mã cụ thể)' };
  }
  if (clean.includes('man hinh led') || clean.includes('den led') || clean.includes('led')) {
    return { hintKey: 'LED_OTHER', suggestedProductCode: 'LED_OTHER', suggestedProductName: 'Khác (Màn hình LED)' };
  }
  return {
    hintKey: 'MANUAL_REVIEW',
    suggestedProductCode: null,
    suggestedProductName: 'Nhu cầu khác / cần đối chiếu thủ công',
  };
}


export interface M04LeadForProductAgg {
  id: number;
  pipelineStatus: string;
  isSpam: boolean;
  spamReviewStatus?: string | null;
  projectName: string | null;
  firstQuoteSentAt: Date | null;
  updatedAt: Date;
  createdAt: Date;
  leadProducts: Array<{
    productId: number;
    requestedDimension?: string | null;
    product: {
      id: number;
      productCode: string;
      productName: string;
      categoryGroup: string | null;
      unit: string | null;
    };
  }>;
}

export interface M04ActiveProductRow {
  id: number;
  productCode: string;
  productName: string;
  categoryGroup: string | null;
  unit: string | null;
}

export function aggregateM04ProductCatalog<T extends M04LeadForProductAgg>(params: {
  leads: T[];
  allActiveProducts: M04ActiveProductRow[];
  nowMs: number;
  anonymized: boolean;
  hasQuoteEvidence: (l: T) => boolean;
}) {
  const { leads, allActiveProducts, nowMs, anonymized, hasQuoteEvidence } = params;
  let unclassifiedProductLeadCount = 0;
  let multiProductLeadCount = 0;
  type InternalProdAgg = {
    productId: number;
    productCode: string;
    productName: string;
    categoryGroup: M04ProductCategoryGroup;
    categoryLabel: string;
    unit: string;
    isUnclassifiedProduct: boolean;
    leadCount: number;
    validCount: number;
    newLeadCount: number;
    quotingCount: number;
    quotedCount: number;
    quoteSentCount: number;
    overdueCount: number;
    wonCount: number;
    lostCount: number;
    dimensions: Set<string>;
  };

  const prodMap = new Map<number, InternalProdAgg>();
  for (const catProd of allActiveProducts) {
    const cg = normalizeProductCategoryGroup(catProd.categoryGroup);
    prodMap.set(catProd.id, {
      productId: catProd.id,
      productCode: catProd.productCode,
      productName: catProd.productName,
      categoryGroup: cg,
      categoryLabel: CATEGORY_GROUP_LABELS[cg],
      unit: catProd.unit || 'bộ',
      isUnclassifiedProduct: false,
      leadCount: 0,
      validCount: 0,
      newLeadCount: 0,
      quotingCount: 0,
      quotedCount: 0,
      quoteSentCount: 0,
      overdueCount: 0,
      wonCount: 0,
      lostCount: 0,
      dimensions: new Set<string>(),
    });
  }

  const hintAggMap = new Map<
    string,
    {
      hintKey: string;
      suggestedProductCode: string | null;
      suggestedProductName: string;
      leadCount: number;
      samples: Set<string>;
    }
  >();

  const applyLeadMetricsToProductBucket = (
    bucket: InternalProdAgg,
    leadRow: (typeof leads)[number],
    requestedDimension?: string | null,
  ) => {
    bucket.leadCount += 1;
    if (requestedDimension && requestedDimension.trim()) {
      bucket.dimensions.add(requestedDimension.trim());
    }
    if (isL2Valid(leadRow)) {
      bucket.validCount += 1;
      if (leadRow.pipelineStatus === 'new_lead') bucket.newLeadCount += 1;
      if (leadRow.pipelineStatus === 'quoting') bucket.quotingCount += 1;
      if (hasQuoteEvidence(leadRow)) bucket.quotedCount += 1;
      if (leadRow.pipelineStatus === 'quote_sent') {
        bucket.quoteSentCount += 1;
        const refMs = (leadRow.firstQuoteSentAt || leadRow.updatedAt || leadRow.createdAt).getTime();
        if ((nowMs - refMs) / (1000 * 60 * 60 * 24) >= 7) {
          bucket.overdueCount += 1;
        }
      }
      if (leadRow.pipelineStatus === 'won') bucket.wonCount += 1;
      if (leadRow.pipelineStatus === 'lost') bucket.lostCount += 1;
    }
  };

  for (const l of leads) {
    const uniqueProds = Array.from(
      new Map(l.leadProducts.map((lp) => [lp.productId, lp])).values(),
    );
    if (uniqueProds.length === 0) {
      unclassifiedProductLeadCount += 1;
      const unclass = prodMap.get(0) || {
        productId: 0,
        productCode: 'CHUA_GAN_MA',
        productName: 'Chưa phân loại sản phẩm',
        categoryGroup: 'unclassified' as M04ProductCategoryGroup,
        categoryLabel: CATEGORY_GROUP_LABELS.unclassified,
        unit: 'hồ sơ',
        isUnclassifiedProduct: true,
        leadCount: 0,
        validCount: 0,
        newLeadCount: 0,
        quotingCount: 0,
        quotedCount: 0,
        quoteSentCount: 0,
        overdueCount: 0,
        wonCount: 0,
        lostCount: 0,
        dimensions: new Set<string>(),
      };
      applyLeadMetricsToProductBucket(unclass, l);
      prodMap.set(0, unclass);

      // Read-only hint strictly for data cleanup (never mixed into official product totals)
      const hint = inferUnclassifiedProductHint(l.projectName);
      const existingHint = hintAggMap.get(hint.hintKey) || {
        ...hint,
        leadCount: 0,
        samples: new Set<string>(),
      };
      existingHint.leadCount += 1;
      const cleanProj = sanitizeProjectOrSubjectText(l.projectName);
      if (cleanProj && existingHint.samples.size < 4 && !anonymized) {
        existingHint.samples.add(cleanProj.slice(0, 48));
      }
      hintAggMap.set(hint.hintKey, existingHint);
      continue;
    }

    if (uniqueProds.length > 1) {
      multiProductLeadCount += 1;
    }
    for (const lp of uniqueProds) {
      const cg = normalizeProductCategoryGroup(lp.product.categoryGroup);
      const cur = prodMap.get(lp.productId) || {
        productId: lp.productId,
        productCode: lp.product.productCode || `SP_${lp.productId}`,
        productName: lp.product.productName,
        categoryGroup: cg,
        categoryLabel: CATEGORY_GROUP_LABELS[cg],
        unit: lp.product.unit || 'bộ',
        isUnclassifiedProduct: false,
        leadCount: 0,
        validCount: 0,
        newLeadCount: 0,
        quotingCount: 0,
        quotedCount: 0,
        quoteSentCount: 0,
        overdueCount: 0,
        wonCount: 0,
        lostCount: 0,
        dimensions: new Set<string>(),
      };
      applyLeadMetricsToProductBucket(cur, l, lp.requestedDimension);
      prodMap.set(lp.productId, cur);
    }
  }

  const totalClassifiedLeadHits = Array.from(prodMap.values())
    .filter((p) => !p.isUnclassifiedProduct)
    .reduce((sum, p) => sum + p.leadCount, 0);

  const toCatalogRow = (p: InternalProdAgg): M04ProductCatalogRowDto => ({
    productId: p.productId,
    productCode: p.productCode,
    productName: p.productName,
    categoryGroup: p.categoryGroup,
    categoryLabel: p.categoryLabel,
    unit: p.unit,
    isUnclassifiedProduct: p.isUnclassifiedProduct,
    leadCount: p.leadCount,
    validCount: p.validCount,
    newLeadCount: p.newLeadCount,
    quotingCount: p.quotingCount,
    quotedCount: p.quotedCount,
    quoteSentCount: p.quoteSentCount,
    overdueCount: p.overdueCount,
    wonCount: p.wonCount,
    lostCount: p.lostCount,
    winRatePct: p.validCount > 0 ? Number(((p.wonCount / p.validCount) * 100).toFixed(1)) : null,
    shareOfClassifiedPct:
      !p.isUnclassifiedProduct && totalClassifiedLeadHits > 0
        ? Number(((p.leadCount / totalClassifiedLeadHits) * 100).toFixed(1))
        : null,
    requestedDimensions: Array.from(p.dimensions).slice(0, 5),
  });

  const allCatalogMappedRows = Array.from(prodMap.values())
    .filter((p) => !p.isUnclassifiedProduct)
    .map(toCatalogRow);

  const categorySortOrder: Record<M04ProductCategoryGroup, number> = {
    led_screen: 1,
    electronic_board: 2,
    other: 3,
    unclassified: 4,
  };

  allCatalogMappedRows.sort(
    (a, b) =>
      categorySortOrder[a.categoryGroup] - categorySortOrder[b.categoryGroup] ||
      b.leadCount - a.leadCount ||
      a.productId - b.productId,
  );

  const unclassifiedCatalogRow = prodMap.get(0) ? toCatalogRow(prodMap.get(0)!) : null;
  const byProductCatalog: M04ProductCatalogRowDto[] = [
    ...allCatalogMappedRows,
    ...(unclassifiedCatalogRow ? [unclassifiedCatalogRow] : []),
  ];

  const classifiedProductRows = allCatalogMappedRows
    .filter((p) => p.leadCount > 0)
    .sort((a, b) => b.leadCount - a.leadCount);

  const byProduct = [
    ...classifiedProductRows,
    ...(unclassifiedCatalogRow ? [unclassifiedCatalogRow] : []),
  ];

  const productCategorySummaries: M04ProductCategorySummaryDto[] = (
    ['led_screen', 'electronic_board', 'other'] as M04ProductCategoryGroup[]
  ).map((cg) => {
    const groupRows = allCatalogMappedRows.filter((r) => r.categoryGroup === cg);
    const gLeads = groupRows.reduce((s, r) => s + r.leadCount, 0);
    const gValid = groupRows.reduce((s, r) => s + r.validCount, 0);
    const gQuoted = groupRows.reduce((s, r) => s + r.quotedCount, 0);
    const gOverdue = groupRows.reduce((s, r) => s + r.overdueCount, 0);
    const gWon = groupRows.reduce((s, r) => s + r.wonCount, 0);
    return {
      categoryGroup: cg,
      categoryLabel: CATEGORY_GROUP_LABELS[cg],
      catalogProductCount: groupRows.length,
      activeProductCount: groupRows.filter((r) => r.leadCount > 0).length,
      leadCount: gLeads,
      validCount: gValid,
      quotedCount: gQuoted,
      overdueCount: gOverdue,
      wonCount: gWon,
      winRatePct: gValid > 0 ? Number(((gWon / gValid) * 100).toFixed(1)) : null,
    };
  });

  if (unclassifiedCatalogRow) {
    productCategorySummaries.push({
      categoryGroup: 'unclassified',
      categoryLabel: CATEGORY_GROUP_LABELS.unclassified,
      catalogProductCount: 0,
      activeProductCount: 1,
      leadCount: unclassifiedCatalogRow.leadCount,
      validCount: unclassifiedCatalogRow.validCount,
      quotedCount: unclassifiedCatalogRow.quotedCount,
      overdueCount: unclassifiedCatalogRow.overdueCount,
      wonCount: unclassifiedCatalogRow.wonCount,
      winRatePct: unclassifiedCatalogRow.winRatePct,
    });
  }

  const unclassifiedProductHints: M04UnclassifiedProductHintDto[] = Array.from(hintAggMap.values())
    .map((h) => ({
      hintKey: h.hintKey,
      suggestedProductCode: h.suggestedProductCode,
      suggestedProductName: h.suggestedProductName,
      leadCount: h.leadCount,
      sampleProjects: Array.from(h.samples),
    }))
    .sort((a, b) => b.leadCount - a.leadCount);

  // Đối soát đầy đủ theo nhân sự (C04 & C09: cộng khớp 100% với receivedLeadCount, làm rõ giao ngoài nhóm Sales / chưa giao / ngưng hoạt động)
  return {
    unclassifiedProductLeadCount,
    multiProductLeadCount,
    totalClassifiedLeadHits,
    allCatalogMappedRows,
    unclassifiedCatalogRow,
    classifiedProductRows,
    byProduct,
    byProductCatalog,
    productCategorySummaries,
    unclassifiedProductHints,
  };
}
