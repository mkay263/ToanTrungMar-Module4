import { prisma } from '@toantrung/database';
import {
  type SessionUserDto,
} from '@toantrung/contracts';
import {
  buildStandardXlsxBuffer,
  sanitizeForFormulaInjection,
} from '../../core/export/xlsx-builder';
import { formatVietnamDateTime } from '../../core/reporting-dates';
import { getM04ResultsReportSpec } from './m04-spec.service';
import { getScopedReportsDashboard } from './service';

function escapeCsvCell(val: string | number): string {
  const s = sanitizeForFormulaInjection(String(val ?? ''));
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function generateScopedReportExportBuffer(
  user: SessionUserDto,
  rawQuery: unknown,
  format: 'xlsx' | 'csv' = 'xlsx',
  options?: { mode?: 'report' | 'template'; granularity?: string | null },
): Promise<{ buffer: Buffer; fileName: string; mimeType: string }> {
  const qObj = (rawQuery && typeof rawQuery === 'object' ? rawQuery : {}) as Record<string, unknown>;
  const reqGranularity =
    options?.granularity ??
    (typeof qObj.granularity === 'string' ? qObj.granularity : undefined);
  const reqMode =
    options?.mode ?? (qObj.mode === 'template' ? 'template' : 'report');

  const [dashboard, m04Spec] = await Promise.all([
    getScopedReportsDashboard(user, rawQuery),
    getM04ResultsReportSpec(user, {
      websiteId: typeof qObj.websiteId === 'string' ? qObj.websiteId : 'all',
      preset: typeof qObj.preset === 'string' ? qObj.preset.toUpperCase() : '30D',
      from: typeof qObj.fromDate === 'string' ? qObj.fromDate : typeof qObj.from === 'string' ? qObj.from : undefined,
      to: typeof qObj.toDate === 'string' ? qObj.toDate : typeof qObj.to === 'string' ? qObj.to : undefined,
      granularity: reqGranularity,
    }),
  ]);
  const dateStamp = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const fullCatalogRows = m04Spec.tables.byProductCatalog || m04Spec.tables.byProduct || [];

  if (reqMode === 'template') {
    const periodTag = `${m04Spec.scope.startDate} → ${m04Spec.scope.endDate}`;
    const templateBuffer = buildStandardXlsxBuffer([
      {
        name: 'MauImportSanPham',
        title: `FILE MẪU IMPORT ĐỐI SOÁT 25 MẶT HÀNG TOÀN TRUNG (${periodTag})`,
        metadata: [
          { label: 'Kỳ đối chiếu mẫu', value: periodTag },
          { label: 'Quy tắc BA', value: 'Giữ nguyên cột Mã SP (25 mã chuẩn) · Không nhập cột Doanh thu / ROAS (Q08)' },
        ],
        columns: [
          { header: 'ma_san_pham', key: 'ma_san_pham', width: 22, type: 'string' },
          { header: 'nhom_nganh', key: 'nhom_nganh', width: 20, type: 'string' },
          { header: 'ten_san_pham', key: 'ten_san_pham', width: 34, type: 'string' },
          { header: 'dvt', key: 'dvt', width: 10, type: 'string' },
          { header: 'ky_bao_cao', key: 'ky_bao_cao', width: 22, type: 'string' },
          { header: 'tong_lead', key: 'tong_lead', width: 14, type: 'number', summaryAgg: 'sum' },
          { header: 'lead_hop_le', key: 'lead_hop_le', width: 14, type: 'number', summaryAgg: 'sum' },
          { header: 'da_bao_gia', key: 'da_bao_gia', width: 14, type: 'number', summaryAgg: 'sum' },
          { header: 'chot_thanh_cong', key: 'chot_thanh_cong', width: 16, type: 'number', summaryAgg: 'sum' },
          { header: 'chi_phi_ads_vnd', key: 'chi_phi_ads_vnd', width: 20, type: 'currency', summaryAgg: 'sum' },
          { header: 'ghi_chu', key: 'ghi_chu', width: 32, type: 'string' },
        ],
        rows: fullCatalogRows
          .filter((p) => !p.isUnclassifiedProduct)
          .map((p) => ({
            ma_san_pham: p.productCode || `SP_${p.productId}`,
            nhom_nganh: p.categoryLabel || '',
            ten_san_pham: p.productName,
            dvt: p.unit || 'bộ',
            ky_bao_cao: periodTag,
            tong_lead: p.leadCount,
            lead_hop_le: p.validCount,
            da_bao_gia: p.quotedCount,
            chot_thanh_cong: p.wonCount,
            chi_phi_ads_vnd: 0,
            ghi_chu: '',
          })),
        summaryRow: {
          ma_san_pham: 'TỔNG CỘNG',
          nhom_nganh: '',
          ten_san_pham: `${fullCatalogRows.filter((p) => !p.isUnclassifiedProduct).length} mặt hàng chuẩn`,
          dvt: '',
          ky_bao_cao: '',
          tong_lead: fullCatalogRows.filter((p) => !p.isUnclassifiedProduct).reduce((s, p) => s + p.leadCount, 0),
          lead_hop_le: fullCatalogRows.filter((p) => !p.isUnclassifiedProduct).reduce((s, p) => s + p.validCount, 0),
          da_bao_gia: fullCatalogRows.filter((p) => !p.isUnclassifiedProduct).reduce((s, p) => s + p.quotedCount, 0),
          chot_thanh_cong: fullCatalogRows.filter((p) => !p.isUnclassifiedProduct).reduce((s, p) => s + p.wonCount, 0),
          chi_phi_ads_vnd: 0,
          ghi_chu: '',
        },
        footerNotes: [
          'Chỉnh sửa số liệu ở các cột số rồi tải tệp .xlsx này lên mục Import Excel trong Module 04 để hệ thống tự kiểm tra và đối chiếu chênh lệch với CRM.',
        ],
      },
      {
        name: 'HuongDanImport',
        title: 'HƯỚNG DẪN ĐIỀN FILE MẪU IMPORT ĐỐI SOÁT MODULE 04',
        columns: [
          { header: 'Hạng mục', key: 'item', width: 28, type: 'string' },
          { header: 'Quy định chuẩn', key: 'rule', width: 70, type: 'string' },
        ],
        rows: [
          { item: '1. Mã sản phẩm (ma_san_pham)', rule: 'Dùng đúng 1 trong 25 mã sản phẩm Toàn Trung (LED_INDOOR, LED_OUTDOOR, BOARD_MARATHON...) hoặc CHUA_GAN_MA.' },
          { item: '2. Kỳ báo cáo (ky_bao_cao)', rule: 'Ghi rõ ngày (YYYY-MM-DD), tuần (YYYY-Www), tháng (YYYY-MM), năm (YYYY) hoặc khoảng ngày.' },
          { item: '3. Bảo mật & Q08', rule: 'Không đưa cột SĐT/Email khách hàng hay Doanh thu/Giá bán/ROAS vào file đối soát (hệ thống tự loại bỏ theo BA).' },
          { item: '4. An toàn dữ liệu gốc', rule: 'Bản Import được lưu riêng vào kho đối soát M04 + AuditLog, không ghi đè dữ liệu Lead gốc của Module 01.' },
        ],
      },
    ]);

    return {
      buffer: templateBuffer,
      fileName: `Mau_Import_DoiSoat_25_SanPham_ToanTrung_${dateStamp}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  await prisma.auditLog.create({
    data: {
      actorUserId: user.id,
      action: 'REPORT_EXPORTED',
      targetType: 'ReportExport',
      targetId: `${dashboard.scopeRole}_${dashboard.websiteId || 'all'}_${dashboard.fromDate}_${dashboard.toDate}_${format}`,
      detailsJson: JSON.stringify({
        scopeRole: dashboard.scopeRole,
        websiteId: dashboard.websiteId || 'all',
        fromDate: dashboard.fromDate,
        toDate: dashboard.toDate,
        granularity: m04Spec.periodBreakdown?.granularity || 'day',
        format,
        leadCount: dashboard.detailedLeads.length,
      }),
    },
  });

  if (format === 'csv') {
    const cplLabel =
      m04Spec.metrics.costPerValidAdLead !== null
        ? `${Math.round(m04Spec.metrics.costPerValidAdLead).toLocaleString('vi-VN')} VND`
        : 'Chưa đủ dữ liệu';
    const adCostLabel =
      m04Spec.metrics.attributedAdCost !== null && m04Spec.metrics.attributedAdCost !== undefined
        ? `${m04Spec.metrics.attributedAdCost.toLocaleString('vi-VN')} VND`
        : 'Chưa kết nối/chưa tách riêng';
    const lines: string[] = [
      `Hiệu quả Marketing Toàn Trung - ${dashboard.scopeDescription}`,
      `Kỳ báo cáo,${m04Spec.scope.startDate} đến ${m04Spec.scope.endDate}`,
      `Website nguồn,${m04Spec.scope.websiteLabel}`,
      `Chi phí quảng cáo,${adCostLabel},Lead tiếp nhận,${m04Spec.metrics.receivedLeadCount ?? m04Spec.metrics.totalLeadCount},Lead hợp lệ,${m04Spec.metrics.validLeadCount},CPL quảng cáo hợp lệ,${cplLabel},Chốt thành công,${m04Spec.metrics.wonLeadCount},Tỷ lệ chốt,${m04Spec.metrics.winRatePct !== null ? `${m04Spec.metrics.winRatePct}%` : '—'}`,
      '',
      [
        'STT',
        'Mã Lead',
        'Ngày nhận',
        'Sales phụ trách',
        'Khách hàng / dự án',
        'Số điện thoại',
        'Website nguồn',
        'Hình thức liên hệ',
        'Kênh marketing',
        'Sản phẩm',
        'Trạng thái bán hàng',
        'Ghi chú',
      ]
        .map(escapeCsvCell)
        .join(','),
    ];

    for (const row of dashboard.detailedLeads) {
      lines.push(
        [
          row.stt,
          row.leadCode,
          formatVietnamDateTime(row.receivedAt),
          row.assignedSalesName,
          row.companyOrCustomer,
          row.phone,
          row.sourceWebsite,
          row.contactChannel,
          row.marketingSource,
          row.productsText,
          row.pipelineStatusLabel,
          row.noteOrReason,
        ]
          .map(escapeCsvCell)
          .join(','),
      );
    }

    const csvContent = '\uFEFF' + lines.join('\r\n');
    return {
      buffer: Buffer.from(csvContent, 'utf8'),
      fileName: `BaoCao_HieuQuaMarketing_${dashboard.websiteId || 'all'}_${dateStamp}.csv`,
      mimeType: 'text/csv; charset=utf-8',
    };
  }

  const attributionLabels: Record<string, string> = {
    SINGLE_WEBSITE: 'Riêng 1 website',
    MULTI_WEBSITE_UNSPLIT: 'Đa website (chưa tách)',
    UNATTRIBUTED: 'Chưa xác định domain',
  };

  const xlsxBuffer = buildStandardXlsxBuffer([
    {
      name: 'HieuQuaMarketing',
      title: `HIỆU QUẢ MARKETING — ${m04Spec.scope.websiteLabel} (${m04Spec.scope.startDate} → ${m04Spec.scope.endDate})`,
      metadata: [
        { label: 'Kỳ báo cáo', value: `${m04Spec.scope.startDate} đến ${m04Spec.scope.endDate} (Asia/Ho_Chi_Minh)` },
        { label: 'Phạm vi website', value: m04Spec.scope.websiteLabel },
      ],
      kpiSummary: [
        {
          label: 'Chi phí Ads',
          value:
            m04Spec.metrics.attributedAdCost !== null && m04Spec.metrics.attributedAdCost !== undefined
              ? `${m04Spec.metrics.attributedAdCost.toLocaleString('vi-VN')} ₫`
              : 'Chưa tách riêng',
        },
        {
          label: 'Lead L1 / Hợp lệ',
          value: `${m04Spec.metrics.receivedLeadCount ?? m04Spec.metrics.totalLeadCount} / ${m04Spec.metrics.validLeadCount}`,
        },
        {
          label: 'CPL Ads hợp lệ',
          value:
            m04Spec.metrics.costPerValidAdLead !== null
              ? `${Math.round(m04Spec.metrics.costPerValidAdLead).toLocaleString('vi-VN')} ₫`
              : 'Chưa đủ dữ liệu',
        },
        {
          label: 'Chốt Won / Tỷ lệ',
          value: `${m04Spec.metrics.wonLeadCount} (${m04Spec.metrics.winRatePct !== null ? `${m04Spec.metrics.winRatePct}%` : '—'})`,
        },
      ],
      columns: [
        { header: 'Website', key: 'website', width: 26, type: 'string' },
        { header: 'Lead tiếp nhận', key: 'leadCount', width: 16, type: 'number', summaryAgg: 'sum' },
        { header: 'Lead hợp lệ', key: 'validCount', width: 16, type: 'number', summaryAgg: 'sum' },
        { header: 'Lead từ Ads', key: 'adLeadCount', width: 16, type: 'number', summaryAgg: 'sum' },
        { header: 'Chi phí Ads (VNĐ)', key: 'adCost', width: 22, type: 'currency', summaryAgg: 'sum' },
        {
          header: 'CPL Ads (VNĐ)',
          key: 'cpl',
          width: 20,
          type: 'currency',
          rowFormula: ({ rowNum, colLetters }) =>
            `IF(${colLetters.adLeadCount}${rowNum}>0,ROUND(${colLetters.adCost}${rowNum}/${colLetters.adLeadCount}${rowNum},0),"")`,
          summaryAgg: ({ summaryRowNum, colLetters }) =>
            `IF(${colLetters.adLeadCount}${summaryRowNum}>0,ROUND(${colLetters.adCost}${summaryRowNum}/${colLetters.adLeadCount}${summaryRowNum},0),"")`,
        },
        { header: 'Chốt thành công', key: 'wonCount', width: 16, type: 'number', summaryAgg: 'sum' },
        {
          header: 'Tỷ lệ chốt (%)',
          key: 'winRate',
          width: 16,
          type: 'percent',
          rowFormula: ({ rowNum, colLetters }) =>
            `IFERROR(${colLetters.wonCount}${rowNum}/${colLetters.validCount}${rowNum},0)`,
          summaryAgg: ({ summaryRowNum, colLetters }) =>
            `IFERROR(${colLetters.wonCount}${summaryRowNum}/${colLetters.validCount}${summaryRowNum},0)`,
        },
      ],
      rows: m04Spec.tables.byWebsite.map((w) => ({
        website: w.website,
        leadCount: w.leadCount,
        validCount: w.validCount,
        adLeadCount: w.adLeadCount,
        adCost: w.adCost ?? 0,
        cpl: w.cpl !== null && w.cpl !== undefined ? Math.round(w.cpl) : null,
        wonCount: w.wonCount,
        winRate: w.validCount > 0 ? Number((w.wonCount / w.validCount).toFixed(4)) : 0,
      })),
      summaryRow: {
        website: 'TỔNG CỘNG TOÀN PHẠM VI',
        leadCount: m04Spec.tables.byWebsite.reduce((s, w) => s + w.leadCount, 0),
        validCount: m04Spec.tables.byWebsite.reduce((s, w) => s + w.validCount, 0),
        adLeadCount: m04Spec.tables.byWebsite.reduce((s, w) => s + w.adLeadCount, 0),
        adCost: m04Spec.tables.byWebsite.reduce((s, w) => s + (w.adCost ?? 0), 0),
        cpl: m04Spec.metrics.costPerValidAdLead !== null ? Math.round(m04Spec.metrics.costPerValidAdLead) : null,
        wonCount: m04Spec.tables.byWebsite.reduce((s, w) => s + w.wonCount, 0),
        winRate: m04Spec.metrics.winRatePct !== null ? Number((m04Spec.metrics.winRatePct / 100).toFixed(4)) : 0,
      },
      footerNotes: [
        'Công thức Excel tự động tính lại trực tiếp khi chỉnh sửa số liệu: CPL = Chi phí / Lead từ Ads; Tỷ lệ chốt = Won / Lead hợp lệ.',
      ],
    },
    {
      name: 'ChuoiThoiGian',
      title: `CHUỖI SỐ LIỆU CHỐT KỲ (${m04Spec.periodBreakdown?.granularityLabel || 'Theo Ngày'}) — ${m04Spec.scope.websiteLabel}`,
      metadata: [
        { label: 'Kỳ báo cáo', value: `${m04Spec.scope.startDate} đến ${m04Spec.scope.endDate} (Asia/Ho_Chi_Minh)` },
        { label: 'Cấp tổng hợp', value: m04Spec.periodBreakdown?.granularityLabel || 'Theo Ngày' },
      ],
      columns: [
        { header: 'Mốc thời gian', key: 'label', width: 28, type: 'string' },
        { header: 'Từ ngày', key: 'bucketStart', width: 13, type: 'string' },
        { header: 'Đến ngày', key: 'bucketEnd', width: 13, type: 'string' },
        { header: 'Tiếp nhận', key: 'receivedLeadCount', width: 13, type: 'number', summaryAgg: 'sum' },
        { header: 'Hợp lệ', key: 'validLeadCount', width: 13, type: 'number', summaryAgg: 'sum' },
        { header: 'Đã báo giá', key: 'quotedLeadCount', width: 14, type: 'number', summaryAgg: 'sum' },
        { header: 'Chốt thành công', key: 'wonLeadCount', width: 16, type: 'number', summaryAgg: 'sum' },
        {
          header: 'Tỷ lệ chốt (%)',
          key: 'winRate',
          width: 15,
          type: 'percent',
          rowFormula: ({ rowNum, colLetters }) =>
            `IFERROR(${colLetters.wonLeadCount}${rowNum}/${colLetters.validLeadCount}${rowNum},0)`,
          summaryAgg: ({ summaryRowNum, colLetters }) =>
            `IFERROR(${colLetters.wonLeadCount}${summaryRowNum}/${colLetters.validLeadCount}${summaryRowNum},0)`,
        },
        { header: 'Chi phí Ads (VNĐ)', key: 'adCost', width: 20, type: 'currency', summaryAgg: 'sum' },
        { header: 'Lead từ Ads', key: 'adLeadCount', width: 14, type: 'number', summaryAgg: 'sum' },
        {
          header: 'CPL Ads (VNĐ)',
          key: 'cpl',
          width: 18,
          type: 'currency',
          rowFormula: ({ rowNum, colLetters }) =>
            `IF(${colLetters.adLeadCount}${rowNum}>0,ROUND(${colLetters.adCost}${rowNum}/${colLetters.adLeadCount}${rowNum},0),"")`,
          summaryAgg: ({ summaryRowNum, colLetters }) =>
            `IF(${colLetters.adLeadCount}${summaryRowNum}>0,ROUND(${colLetters.adCost}${summaryRowNum}/${colLetters.adLeadCount}${summaryRowNum},0),"")`,
        },
      ],
      rows: (m04Spec.periodBreakdown?.buckets || []).map((b) => ({
        label: b.isPreliminary ? `${b.label} (Chưa chốt)` : b.label,
        bucketStart: b.bucketStart,
        bucketEnd: b.bucketEnd,
        receivedLeadCount: b.receivedLeadCount,
        validLeadCount: b.validLeadCount,
        quotedLeadCount: b.quotedLeadCount,
        wonLeadCount: b.wonLeadCount,
        winRate: b.validLeadCount > 0 ? Number((b.wonLeadCount / b.validLeadCount).toFixed(4)) : 0,
        adCost: b.adCost ?? 0,
        adLeadCount: b.adLeadCount,
        cpl: b.cpl !== null ? Math.round(b.cpl) : null,
      })),
      summaryRow: {
        label: 'TỔNG CỘNG KHỚP KỲ',
        bucketStart: m04Spec.scope.startDate,
        bucketEnd: m04Spec.scope.endDate,
        receivedLeadCount: m04Spec.periodBreakdown?.totals.receivedLeadCount ?? 0,
        validLeadCount: m04Spec.periodBreakdown?.totals.validLeadCount ?? 0,
        quotedLeadCount: m04Spec.periodBreakdown?.totals.quotedLeadCount ?? 0,
        wonLeadCount: m04Spec.periodBreakdown?.totals.wonLeadCount ?? 0,
        winRate:
          (m04Spec.periodBreakdown?.totals.validLeadCount ?? 0) > 0
            ? Number(
                (
                  (m04Spec.periodBreakdown?.totals.wonLeadCount ?? 0) /
                  (m04Spec.periodBreakdown?.totals.validLeadCount ?? 1)
                ).toFixed(4),
              )
            : 0,
        adCost: m04Spec.periodBreakdown?.totals.adCost ?? 0,
        adLeadCount: m04Spec.periodBreakdown?.totals.adLeadCount ?? 0,
        cpl:
          m04Spec.periodBreakdown?.totals.cpl !== null &&
          m04Spec.periodBreakdown?.totals.cpl !== undefined
            ? Math.round(m04Spec.periodBreakdown.totals.cpl)
            : null,
      },
      footerNotes: [
        'Cộng tổng toàn bộ mốc thời gian khớp 100% với tổng số liệu kỳ đang lọc (múi giờ Asia/Ho_Chi_Minh UTC+7).',
      ],
    },
    {
      name: 'KenhVaChienDich',
      title: `ĐỐI CHIẾU HIỆU QUẢ THEO CHIẾN DỊCH — ${m04Spec.scope.websiteLabel}`,
      metadata: [
        { label: 'Kỳ báo cáo', value: `${m04Spec.scope.startDate} đến ${m04Spec.scope.endDate}` },
        { label: 'Ghi chú đối soát Ads', value: m04Spec.metrics.adReconciliationNote || 'Chuẩn Lead hợp lệ CRM' },
      ],
      columns: [
        { header: 'Chiến dịch', key: 'campaignName', width: 34, type: 'string' },
        { header: 'Website gắn', key: 'websiteDomain', width: 22, type: 'string' },
        { header: 'Phân bổ', key: 'attributionStatus', width: 24, type: 'string' },
        { header: 'Chi phí (VNĐ)', key: 'adCost', width: 22, type: 'currency', summaryAgg: 'sum' },
        { header: 'Clicks', key: 'clicks', width: 14, type: 'number', summaryAgg: 'sum' },
        {
          header: 'CPC (VNĐ)',
          key: 'cpc',
          width: 18,
          type: 'currency',
          rowFormula: ({ rowNum, colLetters }) =>
            `IFERROR(ROUND(${colLetters.adCost}${rowNum}/${colLetters.clicks}${rowNum},0),0)`,
          summaryAgg: ({ summaryRowNum, colLetters }) =>
            `IFERROR(ROUND(${colLetters.adCost}${summaryRowNum}/${colLetters.clicks}${summaryRowNum},0),0)`,
        },
        { header: 'Lead từ quảng cáo', key: 'validAdLeads', width: 18, type: 'number', summaryAgg: 'sum' },
        {
          header: 'CPL (VNĐ)',
          key: 'cpl',
          width: 20,
          type: 'currency',
          rowFormula: ({ rowNum, colLetters }) =>
            `IF(${colLetters.validAdLeads}${rowNum}>0,ROUND(${colLetters.adCost}${rowNum}/${colLetters.validAdLeads}${rowNum},0),"")`,
          summaryAgg: ({ summaryRowNum, colLetters }) =>
            `IF(${colLetters.validAdLeads}${summaryRowNum}>0,ROUND(${colLetters.adCost}${summaryRowNum}/${colLetters.validAdLeads}${summaryRowNum},0),"")`,
        },
      ],
      rows: (m04Spec.tables.byCampaign || []).map((c) => ({
        campaignName: c.campaignName,
        websiteDomain: c.websiteDomain || 'Chung/Chưa tách',
        attributionStatus: attributionLabels[c.attributionStatus] || c.attributionStatus,
        adCost: c.adCost ?? 0,
        clicks: c.clicks,
        cpc: c.clicks > 0 && c.adCost ? Math.round(c.adCost / c.clicks) : 0,
        validAdLeads: c.validAttributedAdLeadCount,
        cpl:
          c.costPerValidAdLead !== null && c.costPerValidAdLead !== undefined
            ? Math.round(c.costPerValidAdLead)
            : null,
      })),
      summaryRow: {
        campaignName: `TỔNG (${(m04Spec.tables.byCampaign || []).length} chiến dịch)`,
        websiteDomain: '',
        attributionStatus: '',
        adCost: (m04Spec.tables.byCampaign || []).reduce((s, c) => s + (c.adCost ?? 0), 0),
        clicks: (m04Spec.tables.byCampaign || []).reduce((s, c) => s + c.clicks, 0),
        cpc: 0,
        validAdLeads: (m04Spec.tables.byCampaign || []).reduce((s, c) => s + c.validAttributedAdLeadCount, 0),
        cpl: null,
      },
    },
    {
      name: 'TongHopSales',
      title: `TỔNG HỢP XỬ LÝ THEO SALES — ${dashboard.scopeDescription}`,
      metadata: [
        { label: 'Kỳ báo cáo', value: `${dashboard.fromDate} đến ${dashboard.toDate}` },
        { label: 'Lead tiếp nhận / Hợp lệ', value: `${dashboard.overview.totalLeadsL1} / ${dashboard.overview.validLeadsL2}` },
      ],
      columns: [
        { header: 'Nhân sự / Nhóm đối soát', key: 'salesName', width: 34, type: 'string' },
        { header: 'Lead hợp lệ', key: 'totalLeads', width: 15, type: 'number', summaryAgg: 'sum' },
        { header: 'Vừa nhận thông tin', key: 'newLeads', width: 18, type: 'number', summaryAgg: 'sum' },
        { header: 'Đang soạn báo giá', key: 'quotingLeads', width: 18, type: 'number', summaryAgg: 'sum' },
        { header: 'Đã gửi báo giá', key: 'quoteSentLeads', width: 16, type: 'number', summaryAgg: 'sum' },
        { header: 'Quá hạn >7 ngày', key: 'overdue7d', width: 16, type: 'number', summaryAgg: 'sum' },
        { header: 'Chốt thành công', key: 'wonLeads', width: 16, type: 'number', summaryAgg: 'sum' },
        {
          header: 'Tỷ lệ chốt (%)',
          key: 'winRate',
          width: 16,
          type: 'percent',
          rowFormula: ({ rowNum, colLetters }) =>
            `IFERROR(${colLetters.wonLeads}${rowNum}/${colLetters.totalLeads}${rowNum},0)`,
          summaryAgg: ({ summaryRowNum, colLetters }) =>
            `IFERROR(${colLetters.wonLeads}${summaryRowNum}/${colLetters.totalLeads}${summaryRowNum},0)`,
        },
      ],
      rows: dashboard.salesPerformance.map((sp) => ({
        salesName: sp.salesFullName,
        totalLeads: sp.totalLeads,
        newLeads: sp.newLeads,
        quotingLeads: sp.quotingLeads,
        quoteSentLeads: sp.quoteSentLeads,
        overdue7d: sp.unansweredOverdue7d,
        wonLeads: sp.wonLeads,
        winRate: sp.totalLeads > 0 ? Number((sp.wonLeads / sp.totalLeads).toFixed(4)) : 0,
      })),
      summaryRow: {
        salesName: 'TỔNG CỘNG ĐỘI NGŨ SALES',
        totalLeads: dashboard.salesPerformance.reduce((s, sp) => s + sp.totalLeads, 0),
        newLeads: dashboard.salesPerformance.reduce((s, sp) => s + sp.newLeads, 0),
        quotingLeads: dashboard.salesPerformance.reduce((s, sp) => s + sp.quotingLeads, 0),
        quoteSentLeads: dashboard.salesPerformance.reduce((s, sp) => s + sp.quoteSentLeads, 0),
        overdue7d: dashboard.salesPerformance.reduce((s, sp) => s + sp.unansweredOverdue7d, 0),
        wonLeads: dashboard.salesPerformance.reduce((s, sp) => s + sp.wonLeads, 0),
        winRate: 0,
      },
    },
    {
      name: 'NhuCauSanPham',
      title: `PHÂN TÍCH ĐỦ ${fullCatalogRows.filter((p) => !p.isUnclassifiedProduct).length} MẶT HÀNG TOÀN TRUNG — ${m04Spec.scope.websiteLabel}`,
      metadata: [
        { label: 'Kỳ báo cáo', value: `${m04Spec.scope.startDate} đến ${m04Spec.scope.endDate}` },
        {
          label: 'Phân nhóm chuẩn',
          value: `Màn hình LED (${fullCatalogRows.filter((p) => p.categoryGroup === 'led_screen').length}) · Bảng điện tử (${fullCatalogRows.filter((p) => p.categoryGroup === 'electronic_board').length}) · Nhu cầu khác (${fullCatalogRows.filter((p) => p.categoryGroup === 'other').length}) + Tách riêng Chưa gắn mã`,
        },
      ],
      columns: [
        { header: 'Mã SP', key: 'productCode', width: 22, type: 'string' },
        { header: 'Nhóm ngành', key: 'categoryLabel', width: 20, type: 'string' },
        { header: 'Tên mặt hàng', key: 'productName', width: 34, type: 'string' },
        { header: 'ĐVT', key: 'unit', width: 10, type: 'string' },
        { header: 'Lead quan tâm', key: 'leadCount', width: 15, type: 'number', summaryAgg: 'sum' },
        { header: 'Lead hợp lệ', key: 'validCount', width: 14, type: 'number', summaryAgg: 'sum' },
        { header: 'Đang soạn BG', key: 'quotingCount', width: 14, type: 'number', summaryAgg: 'sum' },
        { header: 'Đã báo giá', key: 'quotedCount', width: 14, type: 'number', summaryAgg: 'sum' },
        { header: 'Quá hạn >7 ngày', key: 'overdueCount', width: 15, type: 'number', summaryAgg: 'sum' },
        { header: 'Chốt thành công', key: 'wonCount', width: 15, type: 'number', summaryAgg: 'sum' },
        { header: 'Thất bại', key: 'lostCount', width: 12, type: 'number', summaryAgg: 'sum' },
        {
          header: 'Tỷ lệ chốt (%)',
          key: 'winRate',
          width: 15,
          type: 'percent',
          rowFormula: ({ rowNum, colLetters }) =>
            `IFERROR(${colLetters.wonCount}${rowNum}/${colLetters.validCount}${rowNum},0)`,
          summaryAgg: ({ summaryRowNum, colLetters }) =>
            `IFERROR(${colLetters.wonCount}${summaryRowNum}/${colLetters.validCount}${summaryRowNum},0)`,
        },
      ],
      rows: fullCatalogRows.map((p) => ({
        productCode: p.productCode || (p.isUnclassifiedProduct ? 'CHUA_GAN_MA' : `SP_${p.productId}`),
        categoryLabel: p.categoryLabel || (p.isUnclassifiedProduct ? 'Chưa gắn mã sản phẩm' : ''),
        productName: p.productName,
        unit: p.unit || 'bộ',
        leadCount: p.leadCount,
        validCount: p.validCount,
        quotingCount: p.quotingCount ?? 0,
        quotedCount: p.quotedCount,
        overdueCount: p.overdueCount ?? 0,
        wonCount: p.wonCount,
        lostCount: p.lostCount ?? 0,
        winRate: p.validCount > 0 ? Number((p.wonCount / p.validCount).toFixed(4)) : 0,
      })),
      summaryRow: {
        productCode: 'TỔNG CỘNG',
        categoryLabel: '',
        productName: `${fullCatalogRows.length} dòng (${fullCatalogRows.filter((p) => !p.isUnclassifiedProduct).length} mã chuẩn + chưa phân loại)`,
        unit: '',
        leadCount: fullCatalogRows.reduce((s, p) => s + p.leadCount, 0),
        validCount: fullCatalogRows.reduce((s, p) => s + p.validCount, 0),
        quotingCount: fullCatalogRows.reduce((s, p) => s + (p.quotingCount ?? 0), 0),
        quotedCount: fullCatalogRows.reduce((s, p) => s + p.quotedCount, 0),
        overdueCount: fullCatalogRows.reduce((s, p) => s + (p.overdueCount ?? 0), 0),
        wonCount: fullCatalogRows.reduce((s, p) => s + p.wonCount, 0),
        lostCount: fullCatalogRows.reduce((s, p) => s + (p.lostCount ?? 0), 0),
        winRate: 0,
      },
      footerNotes: [
        `Dòng CHUA_GAN_MA tách riêng các hồ sơ chưa chọn mã sản phẩm trên lead_products để đảm bảo số liệu ${fullCatalogRows.filter((p) => !p.isUnclassifiedProduct).length} mặt hàng chính xác tuyệt đối.`,
      ],
    },
    {
      name: 'ChiTietLead',
      title: `DANH SÁCH CHI TIẾT LEAD CÙNG PHẠM VI — ${dashboard.scopeDescription}`,
      metadata: [
        { label: 'Kỳ báo cáo', value: `${dashboard.fromDate} đến ${dashboard.toDate}` },
        { label: 'Website nguồn', value: dashboard.websiteLabel || 'Tất cả website' },
        { label: 'Tổng bản ghi xuất', value: String(dashboard.detailedLeads.length) },
      ],
      columns: [
        { header: 'STT', key: 'stt', width: 8, type: 'number' },
        { header: 'Mã Lead', key: 'leadCode', width: 16, type: 'string' },
        { header: 'Ngày nhận', key: 'receivedAt', width: 20, type: 'string' },
        { header: 'Sales phụ trách', key: 'assignedSalesName', width: 24, type: 'string' },
        { header: 'Khách hàng / công ty', key: 'companyOrCustomer', width: 32, type: 'string' },
        { header: 'Số điện thoại', key: 'phone', width: 16, type: 'string' },
        { header: 'Website nguồn', key: 'sourceWebsite', width: 20, type: 'string' },
        { header: 'Hình thức liên hệ', key: 'contactChannel', width: 18, type: 'string' },
        { header: 'Kênh marketing', key: 'marketingSource', width: 20, type: 'string' },
        { header: 'Sản phẩm', key: 'productsText', width: 28, type: 'string' },
        { header: 'Trạng thái bán hàng', key: 'pipelineStatusLabel', width: 22, type: 'string' },
        { header: 'Ghi chú / dự án', key: 'noteOrReason', width: 34, type: 'string' },
      ],
      rows: dashboard.detailedLeads.map((r) => ({
        stt: r.stt,
        leadCode: r.leadCode,
        receivedAt: formatVietnamDateTime(r.receivedAt),
        assignedSalesName: r.assignedSalesName,
        companyOrCustomer: r.companyOrCustomer,
        phone: r.phone,
        sourceWebsite: r.sourceWebsite,
        contactChannel: r.contactChannel,
        marketingSource: r.marketingSource,
        productsText: r.productsText,
        pipelineStatusLabel: r.pipelineStatusLabel,
        noteOrReason: r.noteOrReason,
      })),
    },
    {
      name: 'MauImportDoiSoat',
      title: `MẪU ĐỐI SOÁT 25 MẶT HÀNG (SỬA SỐ LIỆU & IMPORT LẠI VÀO M04)`,
      columns: [
        { header: 'ma_san_pham', key: 'ma_san_pham', width: 22, type: 'string' },
        { header: 'nhom_nganh', key: 'nhom_nganh', width: 20, type: 'string' },
        { header: 'ten_san_pham', key: 'ten_san_pham', width: 34, type: 'string' },
        { header: 'ky_bao_cao', key: 'ky_bao_cao', width: 24, type: 'string' },
        { header: 'tong_lead', key: 'tong_lead', width: 14, type: 'number', summaryAgg: 'sum' },
        { header: 'lead_hop_le', key: 'lead_hop_le', width: 14, type: 'number', summaryAgg: 'sum' },
        { header: 'da_bao_gia', key: 'da_bao_gia', width: 14, type: 'number', summaryAgg: 'sum' },
        { header: 'chot_thanh_cong', key: 'chot_thanh_cong', width: 16, type: 'number', summaryAgg: 'sum' },
        { header: 'ghi_chu', key: 'ghi_chu', width: 30, type: 'string' },
      ],
      rows: fullCatalogRows
        .filter((p) => !p.isUnclassifiedProduct)
        .map((p) => ({
          ma_san_pham: p.productCode || `SP_${p.productId}`,
          nhom_nganh: p.categoryLabel || '',
          ten_san_pham: p.productName,
          ky_bao_cao: `${m04Spec.scope.startDate} → ${m04Spec.scope.endDate}`,
          tong_lead: p.leadCount,
          lead_hop_le: p.validCount,
          da_bao_gia: p.quotedCount,
          chot_thanh_cong: p.wonCount,
          ghi_chu: '',
        })),
    },
  ]);

  return {
    buffer: xlsxBuffer,
    fileName: `BaoCao_HieuQuaMarketing_${dashboard.websiteId || 'all'}_${dateStamp}.xlsx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}

