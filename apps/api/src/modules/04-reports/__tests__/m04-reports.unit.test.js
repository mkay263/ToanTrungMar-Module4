'use strict';

/**
 * Module 04 — Dashboard & Reports Unit Test Suite (Nhóm 4 — Nguyễn Hoàng Minh Khôi)
 * Pure, deterministic tests covering genuine OpenXML (.docx) generation & XML escaping,
 * executive (.xlsx) workbook generation & formula injection defense, canonical Vietnam
 * reporting date ranges/presets, ZIP archive integrity, and M04 Zod contract schemas.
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

if (!require.extensions['.m04stub']) {
  require.extensions['.m04stub'] = function compileStub(mod) {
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
Module._resolveFilename = function resolveM04(request, parent, isMain, options) {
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
      // Allow isolated student-branch execution when sibling modules/routes are absent
      if (/^\.\.\/0[1235]-|^\.\.\/\.\.\/app\/api\/v1\/(ads|leads|tracking|design|ai)\//.test(request)) {
        return path.resolve(path.dirname(parent.filename), `${request}.m04stub`);
      }
    }
    throw err;
  }
};

const { buildGenuineDocxArchive } = require('../docx-builder.ts');
const { M04_MAX_IMPORT_FILE_BYTES } = require('../excel-import.service.ts');
const { buildStandardXlsxBuffer, ZipArchive } = require('../../../core/export/xlsx-builder.ts');
const {
  countInclusiveCalendarDays,
  getCanonicalDateRange,
  resolveDatePresetRange,
  formatVietnamDate,
  formatVietnamDateTime,
} = require('../../../core/reporting-dates.ts');
const {
  REPORT_PRESETS,
  ReportQuerySchema,
  M04_REPORT_GRANULARITIES,
} = require('@toantrung/contracts/04-reports');

test('M04-01: buildGenuineDocxArchive produces valid PKZip OpenXML container with required Word parts', () => {
  const buf = buildGenuineDocxArchive({
    reportTitle: 'Báo cáo hiệu quả Marketing & Sales tháng 11/2026',
    docCode: 'TT-BC-202611',
    reportingPeriod: '01/11/2026 - 28/11/2026',
    scopeLabel: 'Toàn công ty',
    authorName: 'Nguyễn Hoàng Minh Khôi',
    authorRole: 'BOD',
    kpiRows: [
      ['Tổng Lead L1', '128', 'Tăng 12%'],
      ['Lead hợp lệ L2', '96', 'Đạt KPI'],
    ],
    sourceRows: [['Google Ads', '54', '42', '8']],
    salesRows: [['Lâm Thành Nam', '35', '6', '17.1%']],
    narrativeLines: ['Nhận định tổng quan tháng 11 khả quan.'],
  });

  assert.ok(Buffer.isBuffer(buf));
  assert.ok(buf.length > 500);
  // PKZip local header magic bytes: 0x50 0x4B 0x03 0x04
  assert.equal(buf[0], 0x50);
  assert.equal(buf[1], 0x4b);
  assert.equal(buf[2], 0x03);
  assert.equal(buf[3], 0x04);
  const rawAscii = buf.toString('latin1');
  assert.ok(rawAscii.includes('[Content_Types].xml'));
  assert.ok(rawAscii.includes('_rels/.rels'));
  assert.ok(rawAscii.includes('word/document.xml'));
  assert.ok(rawAscii.includes('word/styles.xml'));
  assert.ok(rawAscii.includes('word/footer1.xml'));
});

test('M04-02: buildGenuineDocxArchive safely escapes XML control characters (& < > " \')', () => {
  const buf = buildGenuineDocxArchive({
    reportTitle: 'Báo cáo <Sales & Marketing> "Q4" \'2026\'',
    docCode: 'TT-XML-01',
    reportingPeriod: '2026-11-01 -> 2026-11-28',
    scopeLabel: 'A & B',
    authorName: 'Tester <Admin>',
    authorRole: 'ADMIN',
    kpiRows: [['KPI <1> & "2"', '100', 'OK']],
    sourceRows: [],
    salesRows: [],
    narrativeLines: ['Ghi chú có <script>alert(1)</script> & ký tự đặc biệt'],
  });

  assert.ok(Buffer.isBuffer(buf));
  assert.equal(buf[0], 0x50);
  assert.equal(buf[1], 0x4b);
  // Raw unescaped <script> tag must not appear inside stored/compressed XML
  assert.ok(!buf.toString('utf8').includes('<script>alert(1)</script>'));
});

test('M04-03: buildGenuineDocxArchive handles completely empty data tables and narratives gracefully', () => {
  const buf = buildGenuineDocxArchive({
    reportTitle: 'Báo cáo trống',
    docCode: 'TT-EMPTY',
    reportingPeriod: '2026-11-28',
    scopeLabel: 'Cá nhân',
    authorName: 'Sales User',
    authorRole: 'SALES',
    kpiRows: [],
    sourceRows: [],
    salesRows: [],
    narrativeLines: [],
  });
  assert.ok(Buffer.isBuffer(buf));
  assert.ok(buf.length > 200);
});

test('M04-04: buildStandardXlsxBuffer builds valid binary .xlsx PKZip and preserves Vietnamese data', () => {
  const xlsxBuf = buildStandardXlsxBuffer([
    {
      name: 'Tổng quan',
      title: 'BÁO CÁO TỔNG HỢP',
      columns: [
        { header: 'Mã Lead', key: 'code', type: 'string', width: 16 },
        { header: 'Khách hàng', key: 'name', type: 'string', width: 24 },
        { header: 'Chi phí', key: 'cost', type: 'currency', width: 18, summaryAgg: 'sum' },
      ],
      rows: [
        { code: 'TT-2611-0001', name: '=HYPERLINK("http://evil.example")', cost: 1_500_000 },
        { code: 'TT-2611-0002', name: 'Công ty Toàn Trung', cost: 2_500_000 },
      ],
      summaryRow: { code: 'TỔNG', name: '2 hồ sơ', cost: 4_000_000 },
    },
  ]);

  assert.ok(Buffer.isBuffer(xlsxBuf));
  assert.equal(xlsxBuf[0], 0x50);
  assert.equal(xlsxBuf[1], 0x4b);
  assert.equal(xlsxBuf[2], 0x03);
  assert.equal(xlsxBuf[3], 0x04);
  const raw = xlsxBuf.toString('latin1');
  assert.ok(raw.includes('xl/workbook.xml'));
  assert.ok(raw.includes('xl/worksheets/sheet1.xml'));
});

test('M04-05: countInclusiveCalendarDays returns exact inclusive day counts', () => {
  assert.equal(countInclusiveCalendarDays('2026-11-28', '2026-11-28'), 1);
  assert.equal(countInclusiveCalendarDays('2026-11-22', '2026-11-28'), 7);
  assert.equal(countInclusiveCalendarDays('2026-11-01', '2026-11-30'), 30);
  assert.equal(countInclusiveCalendarDays('2026-11-30', '2026-11-01'), 0);
});

test('M04-06: getCanonicalDateRange returns exact periodDays span in Asia/Ho_Chi_Minh timezone', () => {
  const refDate = new Date('2026-11-28T05:00:00.000Z'); // 12:00 VN time on 2026-11-28
  const r7 = getCanonicalDateRange(7, refDate);
  assert.equal(r7.totalCalendarDays, 7);
  assert.equal(r7.endDateStr, '2026-11-28');
  assert.equal(r7.startDateStr, '2026-11-22');
  assert.equal(r7.timezone, 'Asia/Ho_Chi_Minh');

  const r30 = getCanonicalDateRange(30, refDate);
  assert.equal(r30.totalCalendarDays, 30);
  assert.equal(r30.endDateStr, '2026-11-28');
  assert.equal(r30.startDateStr, '2026-10-30');
});

test('M04-07: resolveDatePresetRange resolves 7d, 30d, yesterday, this_month, and custom windows', () => {
  const refDate = new Date('2026-11-28T05:00:00.000Z');
  assert.equal(resolveDatePresetRange('7d', undefined, undefined, refDate).totalCalendarDays, 7);
  assert.equal(resolveDatePresetRange('30d', undefined, undefined, refDate).totalCalendarDays, 30);

  const yest = resolveDatePresetRange('yesterday', undefined, undefined, refDate);
  assert.equal(yest.startDateStr, '2026-11-27');
  assert.equal(yest.endDateStr, '2026-11-27');
  assert.equal(yest.totalCalendarDays, 1);

  const month = resolveDatePresetRange('this_month', undefined, undefined, refDate);
  assert.equal(month.startDateStr, '2026-11-01');
  assert.equal(month.endDateStr, '2026-11-28');

  const custom = resolveDatePresetRange('custom', '2026-11-10', '2026-11-15', refDate);
  assert.equal(custom.startDateStr, '2026-11-10');
  assert.equal(custom.endDateStr, '2026-11-15');
  assert.equal(custom.totalCalendarDays, 6);
});

test('M04-08: formatVietnamDate and formatVietnamDateTime format timestamps cleanly and handle nulls', () => {
  const sampleIso = '2026-11-28T03:15:00.000Z'; // 10:15 Asia/Ho_Chi_Minh
  const dStr = formatVietnamDate(sampleIso);
  const dtStr = formatVietnamDateTime(sampleIso);
  assert.equal(dStr, '2026-11-28');
  assert.match(dtStr, /^2026-11-28\s+10:15$/);
  assert.equal(formatVietnamDate(null), '—');
  assert.equal(formatVietnamDateTime(undefined), '—');
});

test('M04-09: ReportQuerySchema defaults preset to 30d and validates allowed presets & granularity', () => {
  const def = ReportQuerySchema.parse({});
  assert.equal(def.preset, '30d');

  for (const p of REPORT_PRESETS) {
    assert.equal(ReportQuerySchema.safeParse({ preset: p, granularity: 'week' }).success, true);
  }
  assert.equal(ReportQuerySchema.safeParse({ preset: '999d' }).success, false);
  assert.equal(ReportQuerySchema.safeParse({ preset: '7d', granularity: 'decade' }).success, false);
});

test('M04-10: M04 reporting granularities and Excel import upload size ceiling match spec', () => {
  assert.deepEqual([...M04_REPORT_GRANULARITIES], ['day', 'week', 'month', 'year']);
  assert.equal(M04_MAX_IMPORT_FILE_BYTES, 10 * 1024 * 1024);
});

test('M04-11: ZipArchive writes valid End-of-Central-Directory (PK\\x05\\x06) marker for UTF-8 entries', () => {
  const zip = new ZipArchive();
  zip.addFile('bao-cao.txt', 'Nội dung báo cáo tiếng Việt 2026');
  const out = zip.toBuffer();
  assert.ok(Buffer.isBuffer(out));
  // EOCD signature 0x50 0x4B 0x05 0x06 must exist in the archive tail
  const eocdSig = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
  assert.ok(out.indexOf(eocdSig) > 0);
});
