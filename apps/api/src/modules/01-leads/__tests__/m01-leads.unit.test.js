'use strict';

/**
 * Module 01 — Lead Management Unit Test Suite (Nhóm 1 — Lâm Thành Nam)
 * Pure, deterministic tests covering Vietnamese phone normalization, lookup dedup keys,
 * role-based PII anonymization, quote financial permissions, catalog helpers,
 * mutation scope RBAC, Gmail form domain extraction, and Zod contract validation.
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

if (!require.extensions['.m01stub']) {
  require.extensions['.m01stub'] = function compileStub(mod) {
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
Module._resolveFilename = function resolveM01(request, parent, isMain, options) {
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
      if (/^\.\.\/0[2345]-/.test(request)) {
        return path.resolve(path.dirname(parent.filename), `${request}.m01stub`);
      }
    }
    throw err;
  }
};

const {
  normalizeVietnamPhone,
  normalizeLookupText,
  buildNormalizedLookupKey,
  shouldAnonymizeLeadForRole,
  canViewPrivateQuoteFinancials,
  maskPhone,
  maskEmail,
  mapProductCategory,
  slugifyCatalogIdentifier,
  mapProductCatalogRow,
  assertLeadMutationScope,
} = require('../lead-catalog-and-helpers.ts');

const { normalizeWebsiteDomain, extractValidLandingUrl } = require('../gmail-form-parser.ts');
const {
  BulkLeadActionSchema,
  CreateManualLeadSchema,
  CreatePrivateQuoteVersionSchema,
  containsMonetaryAmountText,
} = require('@toantrung/contracts/01-leads');
const { isL3Effective, getL3PrismaWhere } = require('@toantrung/contracts');

function makeActor(id, roleCode) {
  return {
    id,
    email: `user${id}@toantrung.vn`,
    fullName: `User ${id}`,
    roleCode,
    roleName: roleCode,
    department: 'Sales',
    isActive: true,
    isReceivingLeads: true,
    permissions: [],
  };
}

test('M01-01: normalizeVietnamPhone standardizes +84/84/formatted numbers and flags invalid ones', () => {
  assert.deepEqual(normalizeVietnamPhone('+84 903.123-456'), {
    normalizedPhone: '0903123456',
    isUnstandardized: false,
  });
  assert.deepEqual(normalizeVietnamPhone('84987654321'), {
    normalizedPhone: '0987654321',
    isUnstandardized: false,
  });
  assert.deepEqual(normalizeVietnamPhone('(028) 3812 3456'), {
    normalizedPhone: '02838123456',
    isUnstandardized: false,
  });
  const invalid = normalizeVietnamPhone('12345');
  assert.equal(invalid.isUnstandardized, true);
  assert.equal(invalid.normalizedPhone, '12345');
});

test('M01-02: normalizeLookupText strips Vietnamese diacritics, đ/Đ, and legal company prefixes', () => {
  assert.equal(
    normalizeLookupText('Công ty TNHH Cổ phần Toàn Trung LED — Chi nhánh TP.HCM'),
    'toan trung led tp hcm',
  );
  assert.equal(normalizeLookupText('Tập đoàn Điện lực Việt Nam'), 'dien luc viet nam');
  assert.equal(normalizeLookupText(null), '');
});

test('M01-03: buildNormalizedLookupKey constructs canonical dedup key or null when blank', () => {
  assert.equal(
    buildNormalizedLookupKey('Cty TNHH Toàn Trung', 'Dự án LED P2.5 Sảnh Chính'),
    'toan trung|du an led p2 5 sanh chinh',
  );
  assert.equal(buildNormalizedLookupKey('   ', null), null);
});

test('M01-04: Role anonymization & private quote financial permissions enforce RBAC matrix', () => {
  assert.equal(shouldAnonymizeLeadForRole('MKT_STAFF'), true);
  assert.equal(shouldAnonymizeLeadForRole('MKT_LEAD'), true);
  assert.equal(shouldAnonymizeLeadForRole('ADS'), true);
  assert.equal(shouldAnonymizeLeadForRole('SALES'), false);
  assert.equal(shouldAnonymizeLeadForRole('BOD'), false);

  assert.equal(canViewPrivateQuoteFinancials('BOD'), true);
  assert.equal(canViewPrivateQuoteFinancials('ADMIN'), true);
  assert.equal(canViewPrivateQuoteFinancials('SALES_LEAD'), true);
  assert.equal(canViewPrivateQuoteFinancials('SALES'), true);
  assert.equal(canViewPrivateQuoteFinancials('MKT_STAFF'), false);
  assert.equal(canViewPrivateQuoteFinancials('DESIGNER'), false);
});

test('M01-05: maskPhone and maskEmail redact sensitive contact fields safely', () => {
  assert.equal(maskPhone('0903123456'), '0903***456');
  assert.equal(maskPhone('12345'), '***');
  assert.equal(maskEmail('khachhang@congty.vn'), 'kh***@congty.vn');
  assert.equal(maskEmail('invalid-email'), '***');
  assert.equal(maskEmail(null), null);
});

test('M01-06: mapProductCategory and slugifyCatalogIdentifier map groups and slugs deterministically', () => {
  assert.equal(mapProductCategory('led_screen'), 'MAN_HINH_LED');
  assert.equal(mapProductCategory('electronic_board'), 'BANG_DIEN_TU');
  assert.equal(mapProductCategory('custom_service'), 'KHAC');

  assert.equal(slugifyCatalogIdentifier('Màn hình LED P2.5 Ngoài trời!', '_'), 'Man_hinh_LED_P2_5_Ngoai_troi');
  assert.equal(slugifyCatalogIdentifier('  Đèn LED Sân Khấu  ', '-', 12), 'Den-LED-San-');
});

test('M01-07: mapProductCatalogRow enriches rows with group label and fallback', () => {
  const row = mapProductCatalogRow(
    {
      id: 7,
      productCode: 'LED_P25',
      productName: 'Màn hình LED P2.5',
      categoryGroup: 'led_screen',
      unit: 'm2',
      isActive: true,
    },
    { led_screen: 'Màn hình LED' },
  );
  assert.equal(row.category, 'MAN_HINH_LED');
  assert.equal(row.categoryGroupLabel, 'Màn hình LED');

  const fallbackRow = mapProductCatalogRow(
    {
      id: 8,
      productCode: 'CUSTOM_1',
      productName: 'Bảo trì trọn gói',
      categoryGroup: 'maintenance_pack',
      unit: 'gói',
      isActive: true,
    },
    {},
  );
  assert.equal(fallbackRow.category, 'KHAC');
  assert.equal(fallbackRow.categoryGroupLabel, 'maintenance_pack');
});

test('M01-08: assertLeadMutationScope allows LEAD_VIEW_ALL and lead owner, rejects non-owner SALES', () => {
  assert.doesNotThrow(() =>
    assertLeadMutationScope(makeActor(1, 'BOD'), { assignedSalesId: 99, createdByUserId: 99 }),
  );
  assert.doesNotThrow(() =>
    assertLeadMutationScope(makeActor(10, 'SALES'), { assignedSalesId: 10, createdByUserId: 2 }),
  );
  assert.doesNotThrow(() =>
    assertLeadMutationScope(makeActor(10, 'SALES'), { assignedSalesId: null, createdByUserId: 10 }),
  );
  assert.throws(
    () => assertLeadMutationScope(makeActor(10, 'SALES'), { assignedSalesId: 11, createdByUserId: 10 }),
    /chính mình phụ trách/,
  );
});

test('M01-09: normalizeWebsiteDomain canonicalizes company domains and filters email/social hosts', () => {
  assert.equal(normalizeWebsiteDomain('https://www.ToanTrung.com.vn/bao-gia?utm=1'), 'toantrung.com.vn');
  assert.equal(normalizeWebsiteDomain('bangled.vn.'), 'bangled.vn');
  assert.equal(normalizeWebsiteDomain('sales@toantrung.com.vn'), null);
  assert.equal(normalizeWebsiteDomain('https://facebook.com/toantrung'), null);
  assert.equal(normalizeWebsiteDomain('gmail.com'), null);
});

test('M01-10: extractValidLandingUrl extracts valid company URL and ignores non-company links', () => {
  assert.equal(
    extractValidLandingUrl('Khách xem trang https://manhinhled.net.vn/led-p2-5 rồi gửi form'),
    'https://manhinhled.net.vn/led-p2-5',
  );
  assert.equal(extractValidLandingUrl('Xem tại https://zalo.me/0903123456'), null);
  assert.equal(extractValidLandingUrl('Không có liên kết nào'), null);
});

test('M01-11: containsMonetaryAmountText & CreatePrivateQuoteVersionSchema block price leakage', () => {
  assert.equal(containsMonetaryAmountText('Báo giá 250 triệu trọn gói'), true);
  assert.equal(containsMonetaryAmountText('Đơn giá 18.500.000 đ/m2'), true);
  assert.equal(containsMonetaryAmountText('Tổng $4500 chưa VAT'), true);
  assert.equal(containsMonetaryAmountText('Màn hình LED P2.5 Indoor 4.8m x 2.7m kèm bộ xử lý'), false);

  const rejected = CreatePrivateQuoteVersionSchema.safeParse({
    expectedVersion: 1,
    scopeSummary: 'LED P2.5 giá 180 triệu lắp đặt Q7',
  });
  assert.equal(rejected.success, false);

  const accepted = CreatePrivateQuoteVersionSchema.safeParse({
    expectedVersion: 1,
    scopeSummary: 'Màn hình LED P2.5 Indoor 4.8m x 2.7m kèm khung sắt và bộ xử lý hình ảnh',
  });
  assert.equal(accepted.success, true);
});

test('M01-12: CreateManualLeadSchema validates channel, phone, email, and productIds max(50) bound', () => {
  const valid = CreateManualLeadSchema.safeParse({
    contactChannel: 'hotline',
    phone: '0903123456',
    contactName: 'Anh Nam',
    email: 'nam@example.vn',
    productIds: [1, 2, 3],
  });
  assert.equal(valid.success, true);

  const tooManyProducts = CreateManualLeadSchema.safeParse({
    contactChannel: 'zalo',
    phone: '0903123456',
    productIds: Array.from({ length: 51 }, (_, idx) => idx + 1),
  });
  assert.equal(tooManyProducts.success, false);

  const badEmail = CreateManualLeadSchema.safeParse({
    contactChannel: 'email',
    phone: '0903123456',
    email: 'not-an-email',
  });
  assert.equal(badEmail.success, false);
});

test('M01-13: isL3Effective & getL3PrismaWhere keep pending_confirm spam in L3 while excluding confirmed/auto/repeat', () => {
  assert.equal(
    isL3Effective({
      isSpam: false,
      spamAdsExclusionStatus: 'none',
      tracking: { isRepeatLead: false },
    }),
    true,
  );
  assert.equal(
    isL3Effective({
      isSpam: true,
      spamAdsExclusionStatus: 'pending_confirm',
      tracking: { isRepeatLead: false },
    }),
    true,
  );
  assert.equal(
    isL3Effective({
      isSpam: true,
      spamAdsExclusionStatus: 'pending_confirm',
      tracking: { isRepeatLead: true },
    }),
    false,
  );
  assert.equal(
    isL3Effective({
      isSpam: true,
      spamAdsExclusionStatus: 'auto_excluded',
      tracking: { isRepeatLead: false },
    }),
    false,
  );
  assert.equal(
    isL3Effective({
      isSpam: true,
      spamAdsExclusionStatus: 'confirmed_excluded',
      tracking: { isRepeatLead: false },
    }),
    false,
  );
  assert.equal(
    isL3Effective({
      isSpam: true,
      spamAdsExclusionStatus: 'none',
      tracking: { isRepeatLead: false },
    }),
    false,
  );

  const where = getL3PrismaWhere();
  assert.deepEqual(where.spamAdsExclusionStatus, {
    notIn: ['auto_excluded', 'confirmed_excluded'],
  });
  assert.equal(Array.isArray(where.AND), true);
  assert.equal(where.AND.length, 2);
});

test('M01-14: BulkLeadActionSchema enforces 1..50 lead bounds, valid actions, and blocks monetary text', () => {
  const validReassign = BulkLeadActionSchema.safeParse({
    action: 'reassign_sales',
    leadIds: [101, 102, 103],
    toSalesId: 2,
    reasonCategory: 'Không đúng thế mạnh',
  });
  assert.equal(validReassign.success, true);

  const emptyBatch = BulkLeadActionSchema.safeParse({
    action: 'reassign_sales',
    leadIds: [],
    toSalesId: 2,
    reasonCategory: 'Bận',
  });
  assert.equal(emptyBatch.success, false);

  const oversizedBatch = BulkLeadActionSchema.safeParse({
    action: 'transition_pipeline',
    leadIds: Array.from({ length: 51 }, (_, idx) => idx + 1),
    toStatus: 'quoting',
  });
  assert.equal(oversizedBatch.success, false);

  const monetaryNote = BulkLeadActionSchema.safeParse({
    action: 'transition_pipeline',
    leadIds: [10],
    toStatus: 'quoting',
    noteContent: 'Khách đồng ý giá 250 triệu VNĐ',
  });
  assert.equal(monetaryNote.success, false);

  const validTransition = BulkLeadActionSchema.safeParse({
    action: 'transition_pipeline',
    leadIds: [10, 11],
    toStatus: 'lost',
    reason: 'Giá chưa tốt',
    noteContent: 'Cập nhật tiến độ sau khảo sát hiện trường P2.5',
  });
  assert.equal(validTransition.success, true);
});

test('M01-15: POST /api/v1/leads/bulk enforces RBAC, CSRF, rate limiting, and web re-export parity', () => {
  const apiRouteSrc = fs.readFileSync(
    path.join(V2_ROOT, 'apps/api/src/app/api/v1/leads/bulk/route.ts'),
    'utf8',
  );
  const webRouteSrc = fs.readFileSync(
    path.join(V2_ROOT, 'apps/web/src/app/api/v1/leads/bulk/route.ts'),
    'utf8',
  );
  assert.ok(apiRouteSrc.includes("requirePermissionSession(req, requiredPermission)"));
  assert.ok(apiRouteSrc.includes("'LEAD_REASSIGN'"));
  assert.ok(apiRouteSrc.includes("'LEAD_UPDATE_PIPELINE'"));
  assert.ok(apiRouteSrc.includes("enforceMutationRateLimit(req, 'leads_bulk_post'"));
  assert.ok(webRouteSrc.includes("export { POST } from '@api/app/api/v1/leads/bulk/route'"));
});
