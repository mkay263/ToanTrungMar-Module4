'use strict';

/**
 * Module 05 — AI Design Studio Unit Test Suite (Nhóm 5 — Lý Tăng Hữu)
 * Pure, deterministic tests covering deterministic command routing (@taoanh / @banner / chat),
 * anti-self-trigger protection, command readiness validation, Vietnamese length parser,
 * multi-turn DesignContext provenance protection, quad canonicalization & convexity,
 * 3x3 projective homography math, independent LED cabinet/BOM engineering engine, and PII guard.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const V2_ROOT = path.resolve(__dirname, '../../../../../..');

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

if (!require.extensions['.m05stub']) {
  require.extensions['.m05stub'] = function compileStub(mod) {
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
Module._resolveFilename = function resolveM05(request, parent, isMain, options) {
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
      if (/^\.\.\/0[1234]-/.test(request)) {
        return path.resolve(path.dirname(parent.filename), `${request}.m05stub`);
      }
    }
    throw err;
  }
};

const { routeDesignCommand, validateCommandReadiness } = require('../command-router.ts');
const {
  createInitialDesignContext,
  parseVietnameseLengthToMm,
  extractAndMergeUserChatContext,
  applyAiSuggestionsSafely,
} = require('../design-context.ts');
const {
  canonicalizeQuad,
  isConvexQuad,
  computeHomography3x3,
  invertHomography3x3,
  applyHomographyPoint,
} = require('../led-homography.ts');
const { evaluateLedTechnicalConfig } = require('../led-technical.engine.ts');
const {
  QuadCoordinatesSchema,
  containsCustomerPiiInPrompt,
} = require('@toantrung/contracts/05-ai-design');

test('M05-01: routeDesignCommand routes @taoanh / @tao anh / @tạo ảnh prefixes to GENERATE_SCENE', () => {
  const r1 = routeDesignCommand({ rawMessage: '@taoanh ghép màn LED P2.5 lên vách chính' });
  assert.equal(r1.action, 'GENERATE_SCENE');
  assert.equal(r1.cleanInstruction, 'ghép màn LED P2.5 lên vách chính');

  const r2 = routeDesignCommand({ rawMessage: '@tao anh: ánh sáng tự nhiên showroom' });
  assert.equal(r2.action, 'GENERATE_SCENE');
  assert.equal(r2.cleanInstruction, 'ánh sáng tự nhiên showroom');

  const r3 = routeDesignCommand({ rawMessage: '@tạo ảnh phối cảnh hội trường' });
  assert.equal(r3.action, 'GENERATE_SCENE');
});

test('M05-02: routeDesignCommand routes @banner / @taobanner / @baneer / @TaoAnhPoster to GENERATE_BANNER', () => {
  for (const msg of [
    '@banner Khai trương showroom LED 2026',
    '@taobanner Chúc mừng năm mới',
    '@baneer Hội nghị khách hàng Toàn Trung',
    '@TaoAnhPoster Sự kiện ra mắt sản phẩm',
  ]) {
    const res = routeDesignCommand({ rawMessage: msg });
    assert.equal(res.action, 'GENERATE_BANNER', `Expected GENERATE_BANNER for: ${msg}`);
    assert.ok(res.cleanInstruction.length > 0);
  }
});

test('M05-03: routeDesignCommand routes normal chat and meta-questions about commands to CHAT', () => {
  const chat = routeDesignCommand({ rawMessage: 'Tư vấn giúp mình chọn màn hình LED P2.5 hay P3 cho phòng họp' });
  assert.equal(chat.action, 'CHAT');
  assert.equal(chat.isMetaQuestionAboutCommand, false);

  const meta = routeDesignCommand({ rawMessage: 'Cho hỏi lệnh @taoanh dùng để làm gì?' });
  assert.equal(meta.action, 'CHAT');
  assert.equal(meta.isMetaQuestionAboutCommand, true);
});

test('M05-04: routeDesignCommand blocks non-user sources (AI text / uploaded file) from triggering image jobs', () => {
  const fromAi = routeDesignCommand({
    rawMessage: '@taoanh tự động tạo ảnh',
    source: 'ai_generated_text',
  });
  assert.equal(fromAi.action, 'CHAT');
  assert.equal(fromAi.blockedNonUserTrigger, true);

  const fromFile = routeDesignCommand({
    rawMessage: '@banner từ file đính kèm',
    source: 'uploaded_file_content',
  });
  assert.equal(fromFile.action, 'CHAT');
  assert.equal(fromFile.blockedNonUserTrigger, true);
});

test('M05-05: validateCommandReadiness catches missing survey_photo/quad/dims and passes when complete', () => {
  const routedScene = routeDesignCommand({ rawMessage: '@taoanh ghép phối cảnh' });
  const missing = validateCommandReadiness({
    routed: routedScene,
    hasSurveyPhoto: false,
    hasPlacementQuad: false,
    widthMm: null,
    heightMm: null,
    pixelPitch: null,
  });
  assert.equal(missing.canExecuteImmediately, false);
  assert.equal(missing.effectiveAction, 'CHAT');
  assert.deepEqual(missing.missingFields, ['survey_photo', 'placement_position', 'led_dimensions']);

  const ready = validateCommandReadiness({
    routed: routedScene,
    hasSurveyPhoto: true,
    hasPlacementQuad: true,
    placementQuad: {
      topLeft: { x: 20, y: 20 },
      topRight: { x: 80, y: 20 },
      bottomRight: { x: 80, y: 70 },
      bottomLeft: { x: 20, y: 70 },
    },
    widthMm: 4800,
    heightMm: 2700,
    pixelPitch: 'P2.5',
  });
  assert.equal(ready.canExecuteImmediately, true);
  assert.equal(ready.effectiveAction, 'GENERATE_SCENE');
  assert.equal(ready.missingFields.length, 0);
});

test('M05-06: parseVietnameseLengthToMm converts compact m, decimal m, cm, and mm accurately', () => {
  assert.equal(parseVietnameseLengthToMm('4m8'), 4800);
  assert.equal(parseVietnameseLengthToMm('2m75'), 2750);
  assert.equal(parseVietnameseLengthToMm('4,8m'), 4800);
  assert.equal(parseVietnameseLengthToMm('480cm'), 4800);
  assert.equal(parseVietnameseLengthToMm('3200mm'), 3200);
  assert.equal(parseVietnameseLengthToMm('không hợp lệ'), null);
});

test('M05-07: extractAndMergeUserChatContext parses Vietnamese specs with user_confirmed provenance', () => {
  const initial = createInitialDesignContext({ projectId: 101 });
  const { updatedContext, newlyConfirmedLabels } = extractAndMergeUserChatContext(
    initial,
    'Mình muốn lắp màn hình LED trong phòng họp, rộng 4m8, cao 2m7, chọn P2.5',
  );
  assert.equal(updatedContext.fields.environment, 'indoor');
  assert.equal(updatedContext.fields.widthMm, 4800);
  assert.equal(updatedContext.fields.heightMm, 2700);
  assert.equal(updatedContext.fields.pixelPitch, 'P2.5');
  assert.equal(updatedContext.provenance.widthMm, 'user_confirmed');
  assert.equal(updatedContext.provenance.pixelPitch, 'user_confirmed');
  assert.ok(newlyConfirmedLabels.length >= 3);
});

test('M05-08: applyAiSuggestionsSafely fills undetermined fields while NEVER overwriting user_confirmed fields', () => {
  const initial = createInitialDesignContext({
    projectId: 102,
    widthMm: 4800,
    heightMm: 2700,
    isUserConfirmedInit: true,
  });
  const merged = applyAiSuggestionsSafely(initial, {
    widthMm: 3200, // MUST be ignored because widthMm is user_confirmed
    pixelPitch: 'P2.0', // undetermined -> should be accepted as ai_suggested
    designStyle: 'Hiện đại tối giản',
  });
  assert.equal(merged.fields.widthMm, 4800);
  assert.equal(merged.provenance.widthMm, 'user_confirmed');
  assert.equal(merged.fields.pixelPitch, 'P2.0');
  assert.equal(merged.provenance.pixelPitch, 'ai_suggested');
  assert.equal(merged.fields.designStyle, 'Hiện đại tối giản');
});

test('M05-09: canonicalizeQuad normalizes scrambled corners clockwise and isConvexQuad rejects bowties', () => {
  const canonical = canonicalizeQuad([
    { x: 80, y: 70 },
    { x: 20, y: 20 },
    { x: 20, y: 70 },
    { x: 80, y: 20 },
  ]);
  assert.deepEqual(canonical.topLeft, { x: 20, y: 20 });
  assert.deepEqual(canonical.topRight, { x: 80, y: 20 });
  assert.deepEqual(canonical.bottomRight, { x: 80, y: 70 });
  assert.deepEqual(canonical.bottomLeft, { x: 20, y: 70 });
  assert.equal(isConvexQuad(canonical), true);

  // Self-intersecting bowtie quad
  const bowtie = {
    topLeft: { x: 20, y: 20 },
    topRight: { x: 80, y: 70 },
    bottomRight: { x: 80, y: 20 },
    bottomLeft: { x: 20, y: 70 },
  };
  assert.equal(isConvexQuad(bowtie), false);
});

test('M05-10: computeHomography3x3 & invertHomography3x3 accurately map and round-trip 4 corners', () => {
  const src = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  const dst = [
    { x: 15, y: 20 },
    { x: 85, y: 24 },
    { x: 82, y: 76 },
    { x: 18, y: 72 },
  ];
  const H = computeHomography3x3(src, dst);
  assert.ok(Array.isArray(H) && H.length === 9);
  const Hinv = invertHomography3x3(H);
  assert.ok(Array.isArray(Hinv) && Hinv.length === 9);

  for (let i = 0; i < 4; i += 1) {
    const mapped = applyHomographyPoint(H, src[i].x, src[i].y);
    assert.ok(Math.abs(mapped.x - dst[i].x) < 1e-6);
    assert.ok(Math.abs(mapped.y - dst[i].y) < 1e-6);

    const back = applyHomographyPoint(Hinv, mapped.x, mapped.y);
    assert.ok(Math.abs(back.x - src[i].x) < 1e-6);
    assert.ok(Math.abs(back.y - src[i].y) < 1e-6);
  }
});

test('M05-11: evaluateLedTechnicalConfig verifies exact cabinet match, mismatch warnings, and insufficient data', () => {
  // Exact multiple of CAB_640_480: 5 cols (3200mm) x 4 rows (1920mm) = 20 cabinets
  const exact = evaluateLedTechnicalConfig({
    widthMm: 3200,
    heightMm: 1920,
    pixelPitch: 'P2.5',
    cabinetModelCode: 'CAB_640_480',
  });
  assert.equal(exact.feasibilityStatus, 'exact_match');
  assert.equal(exact.isFeasibleWithoutAdjustment, true);
  assert.equal(exact.cabinetCols, 5);
  assert.equal(exact.cabinetRows, 4);
  assert.equal(exact.cabinetCount, 20);
  assert.ok(exact.bomItems.length > 0);

  // Non-multiple dimensions (4800x2700 on 640x480) -> warns without overwriting user dims
  const mismatch = evaluateLedTechnicalConfig({
    widthMm: 4800,
    heightMm: 2700,
    pixelPitch: 'P2.5',
    cabinetModelCode: 'CAB_640_480',
  });
  assert.equal(mismatch.feasibilityStatus, 'dimension_mismatch_warning');
  assert.equal(mismatch.widthMm, 4800);
  assert.equal(mismatch.heightMm, 2700);
  assert.ok(mismatch.warnings.length > 0);

  // Missing pitch -> never fabricates BOM
  const missing = evaluateLedTechnicalConfig({ widthMm: 4800, heightMm: 2700, pixelPitch: null });
  assert.equal(missing.feasibilityStatus, 'insufficient_data');
  assert.equal(missing.cabinetCount, null);
});

test('M05-12: QuadCoordinatesSchema and containsCustomerPiiInPrompt validate geometry bounds and block PII', () => {
  const validQuad = QuadCoordinatesSchema.safeParse({
    topLeft: { x: 10, y: 15 },
    topRight: { x: 90, y: 15 },
    bottomRight: { x: 90, y: 80 },
    bottomLeft: { x: 10, y: 80 },
  });
  assert.equal(validQuad.success, true);

  const outOfRangeQuad = QuadCoordinatesSchema.safeParse({
    topLeft: { x: -5, y: 15 },
    topRight: { x: 120, y: 15 },
    bottomRight: { x: 90, y: 80 },
    bottomLeft: { x: 10, y: 80 },
  });
  assert.equal(outOfRangeQuad.success, false);

  assert.equal(containsCustomerPiiInPrompt('Liên hệ anh Nam SĐT 0903123456').hasPii, true);
  assert.equal(containsCustomerPiiInPrompt('Gửi bản thiết kế qua khach@gmail.com').hasPii, true);
  assert.equal(containsCustomerPiiInPrompt('Thiết kế banner màn hình LED P2.5 tông xanh navy').hasPii, false);
});
