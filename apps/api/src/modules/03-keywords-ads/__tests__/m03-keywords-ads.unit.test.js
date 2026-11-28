'use strict';

/**
 * Module 03 — Ads & Keywords / SEO Analysis Unit Test Suite (Nhóm 3 — Nguyễn Anh Quân)
 * Pure, deterministic tests covering canonical CPL calculation (T10), Google Trends
 * CSV auto-detection (timeline & geomap), Ads read-only RBAC (UC05 A4), SEO period
 * comparison deltas & weighted metrics, AI claim grounding validation, and Zod schemas.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const V2_ROOT = path.resolve(__dirname, '../../../../../..');
process.env.DATABASE_URL =
  process.env.DATABASE_URL ||
  `file:${path.join(V2_ROOT, 'packages/database/prisma/independent_v2.db').replace(/\\/g, '/')}`;

if (!require.extensions['.ts']) {
  require.extensions['.ts'] = function compileTs(mod, filename) {
    const source = fs.readFileSync(filename, 'utf8');
    const transpiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
        resolveJsonModule: true,
      },
      fileName: filename,
    });
    mod._compile(transpiled.outputText, filename);
  };
}

if (!require.extensions['.m03stub']) {
  require.extensions['.m03stub'] = function compileStub(mod) {
    mod.exports = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === '__esModule') return true;
          return () => null;
        },
      },
    );
  };
}

const origResolve = Module._resolveFilename;
Module._resolveFilename = function resolveM03(request, parent, isMain, options) {
  if (request === '@toantrung/contracts') {
    return path.join(V2_ROOT, 'packages/contracts/src/common/index.ts');
  }
  if (request.startsWith('@toantrung/contracts/')) {
    const sub = request.slice('@toantrung/contracts/'.length);
    return path.join(V2_ROOT, 'packages/contracts/src', sub, 'index.ts');
  }
  if (request === '@toantrung/database') {
    return path.join(V2_ROOT, 'packages/database/src/index.ts');
  }
  try {
    return origResolve.call(this, request, parent, isMain, options);
  } catch (err) {
    if (request.startsWith('.') && parent && parent.filename) {
      const candidateTs = path.resolve(path.dirname(parent.filename), `${request}.ts`);
      if (fs.existsSync(candidateTs)) return candidateTs;
      const candidateIndexTs = path.resolve(path.dirname(parent.filename), request, 'index.ts');
      if (fs.existsSync(candidateIndexTs)) return candidateIndexTs;
      // Allow isolated student-branch execution when sibling modules (02-tracking-sync, 05-ai-design) are absent
      if (/^\.\.\/0[1245]-/.test(request)) {
        return path.resolve(path.dirname(parent.filename), `${request}.m03stub`);
      }
    }
    throw err;
  }
};

const { computeCostPerValidAdLead } = require('../m03-spec.service.ts');
const { parseGoogleTrendsCsvAuto } = require('../google-trends.service.ts');
const { isAdsReadOnlyRole, assertMarketingEditorRole } = require('../service.ts');
const {
  computeSeoComparisonDelta,
  computePeriodMetricsFromRows,
  validateAiClaimsAgainstSnapshot,
  exportSeoReportPrintableHtml,
} = require('../seo-report.service.ts');
const {
  CreateSeoKeywordSchema,
  GenerateSeoDraftByAiSchema,
  UpdateSeoArticleDraftSchema,
  ApproveAndScheduleSeoArticleSchema,
} = require('@toantrung/contracts/03-keywords-ads');

test('M03-01: computeCostPerValidAdLead calculates integer VND CPL and returns null when invalid', () => {
  assert.equal(computeCostPerValidAdLead(1_000_000, 3), 333_333);
  assert.equal(computeCostPerValidAdLead(2_500_000, 5), 500_000);
  assert.equal(computeCostPerValidAdLead(0, 4), 0);
  assert.equal(computeCostPerValidAdLead(null, 4), null);
  assert.equal(computeCostPerValidAdLead(1_000_000, 0), null);
  assert.equal(computeCostPerValidAdLead(1_000_000, -2), null);
  assert.equal(computeCostPerValidAdLead(Number.NaN, 2), null);
});

test('M03-02: parseGoogleTrendsCsvAuto parses Vietnamese multiTimeline.csv with BOM and <1 values', () => {
  const csv = [
    '\uFEFFDanh mục: Tất cả danh mục',
    '',
    'Ngày,màn hình led p2.5: (Việt Nam),bảng điện tử: (Việt Nam)',
    '2026-11-01,85,<1',
    '2026-11-02,100,42',
  ].join('\n');

  const parsed = parseGoogleTrendsCsvAuto(csv);
  assert.equal(parsed.detectedType, 'timeline');
  assert.deepEqual(parsed.terms, ['màn hình led p2.5', 'bảng điện tử']);
  assert.equal(parsed.timelinePoints.length, 4);
  assert.deepEqual(parsed.timelinePoints[1], {
    date: '2026-11-01',
    term: 'bảng điện tử',
    value: 1,
  });
  assert.deepEqual(parsed.timelinePoints[2], {
    date: '2026-11-02',
    term: 'màn hình led p2.5',
    value: 100,
  });
});

test('M03-03: parseGoogleTrendsCsvAuto parses geoMap.csv regional interest table', () => {
  const csv = [
    'Khu vực,màn hình led: (1/11/26 - 28/11/26)',
    'TP. Hồ Chí Minh,100%',
    'Hà Nội,78%',
    'Đà Nẵng,<1%',
  ].join('\n');

  const parsed = parseGoogleTrendsCsvAuto(csv);
  assert.equal(parsed.detectedType, 'geomap');
  assert.deepEqual(parsed.terms, ['màn hình led']);
  assert.equal(parsed.regionRows.length, 3);
  assert.deepEqual(parsed.regionRows[0], {
    regionName: 'TP. Hồ Chí Minh',
    term: 'màn hình led',
    interestValue: 100,
  });
  assert.equal(parsed.regionRows[2].interestValue, 1);
});

test('M03-04: parseGoogleTrendsCsvAuto throws clear error on malformed CSV without valid header', () => {
  assert.throws(() => parseGoogleTrendsCsvAuto('foo,bar\n1,2'), /tiêu đề hợp lệ/);
});

test('M03-05: isAdsReadOnlyRole & assertMarketingEditorRole enforce UC05 A4 read-only restriction for ADS', () => {
  assert.equal(isAdsReadOnlyRole('ADS'), true);
  assert.equal(isAdsReadOnlyRole('MKT_STAFF'), false);
  assert.equal(isAdsReadOnlyRole('MKT_LEAD'), false);
  assert.equal(isAdsReadOnlyRole('ADMIN'), false);

  assert.throws(
    () => assertMarketingEditorRole({ id: 4, roleCode: 'ADS' }),
    /UC05/,
  );
  assert.doesNotThrow(() => assertMarketingEditorRole({ id: 2, roleCode: 'MKT_LEAD' }));
  assert.doesNotThrow(() => assertMarketingEditorRole({ id: 1, roleCode: 'ADMIN' }));
});

test('M03-06: computeSeoComparisonDelta formats percentage deltas and guards zero/missing previous period', () => {
  assert.deepEqual(computeSeoComparisonDelta(125, 100, 30), {
    delta: 25,
    deltaPct: 25,
    label: '+25.0%',
  });
  assert.deepEqual(computeSeoComparisonDelta(50, 100, 30), {
    delta: -50,
    deltaPct: -50,
    label: '-50.0%',
  });
  assert.deepEqual(computeSeoComparisonDelta(40, 0, 0), {
    delta: 40,
    deltaPct: null,
    label: 'Thiếu dữ liệu kỳ trước',
  });
  assert.deepEqual(computeSeoComparisonDelta(15, 0, 30), {
    delta: 15,
    deltaPct: null,
    label: 'Kỳ trước bằng 0',
  });
});

test('M03-07: computePeriodMetricsFromRows computes aggregate CTR and impression-weighted avgPosition', () => {
  const metrics = computePeriodMetricsFromRows(
    [
      { metricDate: '2026-11-01', clicks: 10, impressions: 100, avgPosition: 2.0 },
      { metricDate: '2026-11-02', clicks: 30, impressions: 900, avgPosition: 10.0 },
    ],
    '2026-11-01',
    '2026-11-02',
  );
  assert.equal(metrics.daysWithData, 2);
  assert.equal(metrics.totalClicks, 40);
  assert.equal(metrics.totalImpressions, 1000);
  // Aggregate CTR = 40/1000 = 4.0%, NOT average of (10% + 3.33%)/2 = 6.67%
  assert.equal(metrics.overallCtrPct, 4);
  // Impression-weighted avgPosition = (2*100 + 10*900)/1000 = 9.2
  assert.equal(metrics.weightedAvgPosition, 9.2);
});

test('M03-08: computePeriodMetricsFromRows handles empty rows gracefully', () => {
  const empty = computePeriodMetricsFromRows([], '2026-11-01', '2026-11-30');
  assert.equal(empty.daysWithData, 0);
  assert.equal(empty.totalClicks, 0);
  assert.equal(empty.totalImpressions, 0);
  assert.equal(empty.overallCtrPct, 0);
  assert.equal(empty.weightedAvgPosition, null);
});

test('M03-09: validateAiClaimsAgainstSnapshot accepts grounded narrative matching snapshot metrics', () => {
  const snapshot = {
    website: 'toantrung.com.vn',
    sourcePlatform: 'Google Search Console',
    generatedAt: '2026-11-28T00:00:00.000Z',
    periodDays: 30,
    current: {
      startDate: '2026-10-30',
      endDate: '2026-11-28',
      daysWithData: 30,
      totalClicks: 420,
      totalImpressions: 10500,
      overallCtrPct: 4,
      weightedAvgPosition: 8.5,
    },
    previous: {
      startDate: '2026-09-30',
      endDate: '2026-10-29',
      daysWithData: 30,
      totalClicks: 350,
      totalImpressions: 9500,
      overallCtrPct: 3.68,
      weightedAvgPosition: 9.1,
    },
    comparison: {
      clicksDelta: 70,
      clicksDeltaPct: 20,
      clicksDeltaLabel: '+20.0%',
      impressionsDelta: 1000,
      impressionsDeltaPct: 10.53,
      impressionsDeltaLabel: '+10.5%',
      ctrDeltaPctPoints: 0.32,
    },
    dataCompleteness: {
      expectedDays: 30,
      currentDaysWithData: 30,
      previousDaysWithData: 30,
      hasMissingCurrent: false,
      hasMissingPrevious: false,
      warnings: [],
    },
    leadsFromWebsiteCount: 12,
    topKeywords: [
      {
        keyword: 'màn hình led p2.5',
        clicks: 120,
        impressions: 2400,
        ctrPct: 5,
        avgPosition: 4.2,
        prevClicks: 100,
        clicksDelta: 20,
        clicksDeltaPct: 20,
      },
    ],
    topPages: [],
  };

  const validReport =
    'Tổng lượt nhấp đạt 420 lượt nhấp, 10500 lượt hiển thị, CTR đạt 4%, ghi nhận 12 Lead từ website.';
  const res = validateAiClaimsAgainstSnapshot(validReport, snapshot);
  assert.equal(res.valid, true);
  assert.equal(res.violations.length, 0);
});

test('M03-10: CreateSeoKeywordSchema & GenerateSeoDraftByAiSchema enforce website and input constraints', () => {
  const kwOk = CreateSeoKeywordSchema.safeParse({
    keywordText: 'báo giá màn hình led p2.5',
    targetWebsite: 'toantrung.com.vn',
  });
  assert.equal(kwOk.success, true);

  const kwBadSite = CreateSeoKeywordSchema.safeParse({
    keywordText: 'màn hình led',
    targetWebsite: 'unknown-domain.example',
  });
  assert.equal(kwBadSite.success, false);

  const aiBad = GenerateSeoDraftByAiSchema.safeParse({
    keywordId: -1,
    targetWebsite: 'bangled.vn',
    topicFocus: 'abc',
  });
  assert.equal(aiBad.success, false);
});

test('M03-11: UpdateSeoArticleDraftSchema & ApproveAndScheduleSeoArticleSchema validate versions & schedule ISO', () => {
  const updateOk = UpdateSeoArticleDraftSchema.safeParse({
    expectedVersion: 2,
    title: 'Hướng dẫn chọn màn hình LED P2.5 chuẩn kỹ thuật',
    contentHtml: '<p>Nội dung bài viết chuẩn SEO phân tích chi tiết thông số kỹ thuật LED P2.5.</p>',
  });
  assert.equal(updateOk.success, true);

  const scheduleBadDate = ApproveAndScheduleSeoArticleSchema.safeParse({
    expectedVersion: 2,
    targetWebsite: 'manhinhled.net.vn',
    scheduledPublishAt: '28/11/2026 09:00',
  });
  assert.equal(scheduleBadDate.success, false);

  const scheduleOk = ApproveAndScheduleSeoArticleSchema.safeParse({
    expectedVersion: 2,
    targetWebsite: 'manhinhled.net.vn',
    scheduledPublishAt: '2026-12-01T09:00:00.000Z',
  });
  assert.equal(scheduleOk.success, true);
});

test('M03-12: exportSeoReportPrintableHtml renders A4 print-to-PDF layout and escapes XSS payloads', () => {
  const html = exportSeoReportPrintableHtml({
    id: 'seo-rep-pdf-01',
    website: 'toantrung.com.vn',
    createdByName: 'MKT <script>alert(1)</script>',
    generationMode: 'LIVE_AI',
    modelUsed: 'gemini-2.5-flash',
    editedContent: '## Tổng kết kỳ\n- Tăng trưởng mạnh nhóm LED hội trường\n<img src=x onerror=alert(1)>',
    snapshot: {
      sourcePlatform: 'Google Search Console',
      periodDays: 30,
      generatedAt: '2026-11-29T00:00:00.000Z',
      current: {
        startDate: '2026-10-30',
        endDate: '2026-11-28',
        daysWithData: 30,
        totalClicks: 1240,
        totalImpressions: 32000,
        overallCtrPct: 3.88,
        weightedAvgPosition: 4.5,
      },
      previous: {
        startDate: '2026-09-30',
        endDate: '2026-10-29',
        daysWithData: 30,
        totalClicks: 1000,
        totalImpressions: 28000,
        overallCtrPct: 3.57,
        weightedAvgPosition: 5.1,
      },
      comparison: {
        clicksDeltaLabel: '+24%',
        impressionsDeltaLabel: '+14.3%',
        ctrDeltaPctPoints: 0.31,
      },
      leadsFromWebsiteCount: 18,
      topKeywords: [
        {
          keyword: 'màn hình led hội trường p2.5',
          clicks: 240,
          impressions: 4200,
          ctrPct: 5.71,
          avgPosition: 2.8,
          prevClicks: 190,
          clicksDelta: 50,
          clicksDeltaPct: 26.3,
        },
      ],
      topPages: [],
    },
  });
  assert.ok(html.includes('@page { size: A4;'));
  assert.ok(html.includes('In / Lưu PDF'));
  assert.ok(html.includes('màn hình led hội trường p2.5'));
  assert.equal(html.includes('<script>alert(1)</script>'), false, 'Script tags must be escaped');
  assert.equal(html.includes('<img src=x onerror=alert(1)>'), false, 'Raw HTML tags in narrative must be escaped');
});
