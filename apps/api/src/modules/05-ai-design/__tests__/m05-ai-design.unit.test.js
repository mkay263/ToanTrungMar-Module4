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

const {
  AiDesignProviderFactory,
  UniversalCloudAiProvider,
  OpenAiImageProvider,
  validateSafeHttpUrl,
} = require('../providers/index.ts');
const {
  acquireQuickLedInFlightLock,
  releaseQuickLedInFlightLock,
} = require('../quick-led-studio.service.ts');

const TINY_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAADklEQVQI12NgQAX//v0DAA9kA/0X1+6bAAAAAElFTkSuQmCC';

test('M05-13: Model catalog uses real gpt-image-1 and marks gemini-3.5-flash-lite supportsInpainting=false', () => {
  const os = require('node:os');
  const prevStorageRoot = process.env.STORAGE_ROOT;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'm05-catalog-test-'));
  process.env.STORAGE_ROOT = tmpDir;
  globalThis.__toantrungMultiAiConfigCache = null;
  try {
    const { catalog } = AiDesignProviderFactory.getCatalog();
    const openai = catalog.find((c) => c.providerId === 'openai_dalle');
    assert.ok(openai);
    assert.equal(openai.providerName, 'OpenAI GPT Image 1');
    assert.equal(openai.activeModel, 'gpt-image-1');
    assert.ok(!openai.models.some((m) => m.id === 'gpt-2.5-image'), 'fake gpt-2.5-image alias must not appear');
    assert.ok(openai.models.some((m) => m.id === 'gpt-image-1' && m.name === 'OpenAI GPT Image 1'));

    const google = catalog.find((c) => c.providerId === 'google_imagen');
    assert.ok(google);
    const flashLite = google.models.find((m) => m.id === 'gemini-3.5-flash-lite');
    assert.ok(flashLite);
    assert.equal(flashLite.supportsInpainting, false);
    assert.ok(google.models.some((m) => m.id === 'gemini-2.5-flash-image' && m.supportsInpainting === true));
  } finally {
    if (prevStorageRoot === undefined) delete process.env.STORAGE_ROOT;
    else process.env.STORAGE_ROOT = prevStorageRoot;
    globalThis.__toantrungMultiAiConfigCache = null;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('M05-14: validateSafeHttpUrl enforces HTTPS-only and blocks private/local/IPv6 SSRF targets', () => {
  assert.equal(validateSafeHttpUrl('https://openrouter.ai/api/v1').valid, true);
  assert.equal(validateSafeHttpUrl('https://api.bfl.ml/v1/flux-pro-1.1-ultra').valid, true);
  assert.equal(validateSafeHttpUrl('http://api.openai.com/v1').valid, false);
  assert.equal(validateSafeHttpUrl('https://localhost/v1').valid, false);
  assert.equal(validateSafeHttpUrl('https://127.0.0.1/v1').valid, false);
  assert.equal(validateSafeHttpUrl('https://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(validateSafeHttpUrl('https://10.0.0.5/v1').valid, false);
  assert.equal(validateSafeHttpUrl('https://192.168.1.10/v1').valid, false);
  assert.equal(validateSafeHttpUrl('https://[::1]/v1').valid, false);
});

test('M05-15: flux_bfl routes official api.bfl.ml via x-key + polling_url and 3rd-party gateway via OpenAI Bearer', async () => {
  const origFetch = globalThis.fetch;
  try {
    // 1. Official BFL (api.bfl.ml)
    const bflCalls = [];
    globalThis.fetch = async (url, init) => {
      bflCalls.push({ url: String(url), init });
      if (bflCalls.length === 1) {
        return new Response(
          JSON.stringify({
            id: 'task-123',
            polling_url: 'https://api.bfl.ml/v1/get_result?id=task-123',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (bflCalls.length === 2) {
        return new Response(
          JSON.stringify({
            status: 'Ready',
            result: { sample: 'https://delivery.bfl.ml/out.png' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(Buffer.from(TINY_PNG_B64, 'base64'), {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      });
    };

    const officialFlux = new UniversalCloudAiProvider({
      providerId: 'flux_bfl',
      providerName: 'FLUX Official',
      apiKey: 'bfl-test-key',
      apiEndpoint: 'https://api.bfl.ml/v1/flux-pro-1.1-ultra',
      activeModel: 'flux-1.1-pro-ultra',
      costPerImageUsd: 0.035,
      notes: '',
    });
    const resOfficial = await officialFlux.generateBannerDraft({
      workflow: 'banner',
      prompt: 'LED showroom banner',
      dimensions: { widthPx: 1280, heightPx: 720, aspectRatio: '16:9' },
      quality: 'high_quality',
      idempotencyKey: 'test-bfl-1',
    });
    assert.equal(resOfficial.status, 'success');
    assert.equal(bflCalls.length, 3);
    assert.equal(bflCalls[0].init.headers['x-key'], 'bfl-test-key');
    const sentBflBody = JSON.parse(bflCalls[0].init.body);
    assert.equal(typeof sentBflBody.width, 'number');
    assert.equal(typeof sentBflBody.height, 'number');
    assert.equal(bflCalls[1].url, 'https://api.bfl.ml/v1/get_result?id=task-123');
    assert.equal(bflCalls[1].init.headers['x-key'], 'bfl-test-key');

    // 2. 3rd-party OpenAI-compatible gateway for flux_bfl
    const proxyCalls = [];
    globalThis.fetch = async (url, init) => {
      proxyCalls.push({ url: String(url), init });
      return new Response(
        JSON.stringify({ data: [{ b64_json: TINY_PNG_B64 }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const proxyFlux = new UniversalCloudAiProvider({
      providerId: 'flux_bfl',
      providerName: 'FLUX via OneAPI',
      apiKey: 'sk-proxy-key',
      baseUrl: 'https://oneapi.example.com/v1',
      activeModel: 'flux-1.1-pro-ultra',
      costPerImageUsd: 0.035,
      notes: '',
    });
    const resProxy = await proxyFlux.generateBannerDraft({
      workflow: 'banner',
      prompt: 'LED showroom banner',
      dimensions: { widthPx: 1280, heightPx: 720, aspectRatio: '16:9' },
      quality: 'high_quality',
      idempotencyKey: 'test-bfl-2',
    });
    assert.equal(resProxy.status, 'success');
    assert.equal(proxyCalls.length, 1);
    assert.equal(proxyCalls[0].url, 'https://oneapi.example.com/v1/images/generations');
    assert.equal(proxyCalls[0].init.headers.Authorization, 'Bearer sk-proxy-key');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('M05-16: stability_ai routes official api.stability.ai via multipart/form-data + Accept JSON and 3rd-party via OpenAI JSON', async () => {
  const origFetch = globalThis.fetch;
  try {
    // 1. Official Stability AI
    const stabCalls = [];
    globalThis.fetch = async (url, init) => {
      stabCalls.push({ url: String(url), init });
      return new Response(
        JSON.stringify({ image: TINY_PNG_B64, finish_reason: 'SUCCESS' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const officialStab = new UniversalCloudAiProvider({
      providerId: 'stability_ai',
      providerName: 'Stability Official',
      apiKey: 'sk-stab-key',
      apiEndpoint: 'https://api.stability.ai/v2beta/stable-image/generate/sd3',
      activeModel: 'sd3.5-large',
      costPerImageUsd: 0.03,
      notes: '',
    });
    const resOfficial = await officialStab.generateBannerDraft({
      workflow: 'banner',
      prompt: 'Outdoor LED billboard',
      dimensions: { widthPx: 1536, heightPx: 1024, aspectRatio: '3:2' },
      quality: 'high_quality',
      idempotencyKey: 'test-stab-1',
    });
    assert.equal(resOfficial.status, 'success');
    assert.equal(stabCalls.length, 1);
    assert.equal(stabCalls[0].init.headers.Authorization, 'Bearer sk-stab-key');
    assert.equal(stabCalls[0].init.headers.Accept, 'application/json');
    assert.ok(stabCalls[0].init.body instanceof FormData);

    // 2. 3rd-party OpenAI-compatible gateway for stability_ai
    const proxyCalls = [];
    globalThis.fetch = async (url, init) => {
      proxyCalls.push({ url: String(url), init });
      return new Response(
        JSON.stringify({ data: [{ b64_json: TINY_PNG_B64 }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const proxyStab = new UniversalCloudAiProvider({
      providerId: 'stability_ai',
      providerName: 'Stability via LiteLLM',
      apiKey: 'sk-litellm-key',
      baseUrl: 'https://litellm.example.com/v1',
      activeModel: 'sd3.5-large',
      costPerImageUsd: 0.03,
      notes: '',
    });
    const resProxy = await proxyStab.generateBannerDraft({
      workflow: 'banner',
      prompt: 'Outdoor LED billboard',
      dimensions: { widthPx: 1536, heightPx: 1024, aspectRatio: '3:2' },
      quality: 'high_quality',
      idempotencyKey: 'test-stab-2',
    });
    assert.equal(resProxy.status, 'success');
    assert.equal(proxyCalls.length, 1);
    assert.equal(proxyCalls[0].url, 'https://litellm.example.com/v1/images/generations');
    assert.equal(proxyCalls[0].init.headers['Content-Type'], 'application/json');

    // 3. OpenAiImageProvider custom baseUrl + SSRF block
    const oaCalls = [];
    globalThis.fetch = async (url, init) => {
      oaCalls.push({ url: String(url), init });
      return new Response(
        JSON.stringify({ data: [{ b64_json: TINY_PNG_B64 }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };
    const oaProxy = new OpenAiImageProvider({
      apiKey: 'sk-or-test',
      baseUrl: 'https://openrouter.ai/api/v1',
      activeModel: 'gpt-image-1',
    });
    const oaRes = await oaProxy.generateBannerDraft({
      workflow: 'banner',
      prompt: 'Conference LED backdrop',
      dimensions: { widthPx: 1536, heightPx: 1024, aspectRatio: '3:2' },
      quality: 'high_quality',
      idempotencyKey: 'test-oa-1',
    });
    assert.equal(oaRes.status, 'success');
    assert.equal(oaCalls[0].url, 'https://openrouter.ai/api/v1/images/generations');

    const ssrfProvider = new OpenAiImageProvider({
      apiKey: 'sk-test',
      baseUrl: 'http://127.0.0.1:8080/v1',
      activeModel: 'gpt-image-1',
    });
    const ssrfRes = await ssrfProvider.generateBannerDraft({
      workflow: 'banner',
      prompt: 'Should be blocked',
      dimensions: { widthPx: 1024, heightPx: 1024, aspectRatio: '1:1' },
      quality: 'high_quality',
      idempotencyKey: 'test-ssrf-1',
    });
    assert.equal(ssrfRes.status, 'failed');
    assert.match(ssrfRes.errorMessage || '', /SSRF|HTTPS/i);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('M05-17: acquireQuickLedInFlightLock prevents concurrent duplicate Cloud AI calls and releases cleanly', () => {
  const lock1 = acquireQuickLedInFlightLock({
    designRequestId: 501,
    userId: 7,
    task: 'quick_led_ai',
    clientIdempotencyKey: 'client-key-abc',
  });
  assert.equal(lock1.idempotencyKey, 'client-key-abc');

  assert.throws(
    () =>
      acquireQuickLedInFlightLock({
        designRequestId: 501,
        userId: 7,
        task: 'quick_led_ai',
        clientIdempotencyKey: 'client-key-abc',
      }),
    /đang được xử lý/i
  );

  // Different task on same request is allowed concurrently
  const lock2 = acquireQuickLedInFlightLock({
    designRequestId: 501,
    userId: 7,
    task: 'led_screen_content',
  });
  assert.ok(lock2.idempotencyKey.startsWith('led_screen_content-501-7-'));

  assert.throws(
    () =>
      acquireQuickLedInFlightLock({
        designRequestId: 501,
        userId: 7,
        task: 'led_screen_content',
      }),
    /đang được xử lý/i
  );

  // Release and verify subsequent call succeeds
  releaseQuickLedInFlightLock(lock1.lockKey);
  releaseQuickLedInFlightLock(lock2.lockKey);

  const lock1Retry = acquireQuickLedInFlightLock({
    designRequestId: 501,
    userId: 7,
    task: 'quick_led_ai',
  });
  releaseQuickLedInFlightLock(lock1Retry.lockKey);
});

test('M05-18: led-ai-playbook builds high-quality structured prompts for Banner LED and Site Photo with technical specs', () => {
  const {
    buildHighQualityStructuredPrompt,
    computeCompactLedSpecTag,
  } = require('../led-ai-playbook.ts');

  const bannerPrompt = buildHighQualityStructuredPrompt({
    workflow: 'banner',
    cleanIdea: 'Banner hợp tác Toàn Trung - UTH',
    widthM: 4.8,
    heightM: 2.7,
    bannerWidthPx: 1920,
    bannerHeightPx: 1080,
    aspectRatio: '16:9',
    pitch: 'P2.5',
    screenStyle: 'flat',
  });
  assert.ok(bannerPrompt.startsWith('@TaoAnhPoster:'));
  assert.ok(bannerPrompt.includes('1920×1080px'));
  assert.ok(bannerPrompt.includes('bố cục 3 vùng'));

  const specTag = computeCompactLedSpecTag({
    widthM: 4.8,
    heightM: 2.7,
    pitch: 'P2.5',
    screenStyle: 'flat',
  });
  assert.equal(specTag.areaM2, 12.96);

  const sitePrompt = buildHighQualityStructuredPrompt({
    workflow: 'perspective_3d',
    cleanIdea: 'Ghép màn hình hội trường có số liệu kích thước',
    widthM: 4.8,
    heightM: 2.7,
    bannerWidthPx: 1536,
    bannerHeightPx: 1024,
    aspectRatio: '16:9',
    pitch: 'P2.5',
    screenStyle: 'flat',
  });
  assert.ok(sitePrompt.startsWith('@TaoAnh:'));
  assert.ok(sitePrompt.includes('12.96m²'));
  assert.ok(sitePrompt.includes('đường gióng kích thước'));
});

test('M05-19: rankCostOptimalChatModel prioritizes fast low-cost models over expensive frontier models', () => {
  const { rankCostOptimalChatModel } = require('../led-ai-playbook.ts');
  const models = ['claude-opus-4', 'gpt-5', 'gpt-4o-mini', 'gemini-2.5-flash', 'claude-3-5-haiku'];
  const sorted = [...models].sort((a, b) => rankCostOptimalChatModel(a) - rankCostOptimalChatModel(b));
  assert.ok(
    sorted.indexOf('gemini-2.5-flash') < sorted.indexOf('claude-opus-4'),
    'gemini-2.5-flash must rank ahead of claude-opus-4 for cost-optimal chat',
  );
  assert.ok(
    sorted.indexOf('gpt-4o-mini') < sorted.indexOf('gpt-5'),
    'gpt-4o-mini must rank ahead of gpt-5 for cost-optimal chat',
  );
  assert.ok(
    sorted.indexOf('claude-3-5-haiku') < sorted.indexOf('claude-opus-4'),
    'haiku must rank ahead of opus for cost-optimal chat',
  );
});

test('M05-20: FinOps image generation sends quality=low in draft mode (never hardcoded high) and quality=high only for Final HD', async (t) => {
  const { UniversalCloudAiProvider } = require('../providers/universal-cloud.provider.ts');
  const origFetch = global.fetch;
  const capturedBodies = [];

  global.fetch = async (_url, opts) => {
    capturedBodies.push(JSON.parse(opts.body));
    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: [
          {
            b64_json:
              'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
          },
        ],
        usage: { prompt_tokens: 45, completion_tokens: 272, total_tokens: 317 },
      }),
    };
  };
  t.after(() => {
    global.fetch = origFetch;
  });

  const provider = new UniversalCloudAiProvider({
    providerId: 'openai_dalle',
    providerName: 'OpenAI Gateway',
    apiKey: 'sk-test-123',
    baseUrl: 'https://api.openai.com/v1',
    activeModel: 'gpt-image-1',
    costPerImageUsd: 0.015,
    notes: '',
  });

  await provider.generateBannerDraft({
    prompt: 'Banner LED Toàn Trung',
    modelId: 'gpt-image-1',
    dimensions: { widthPx: 1920, heightPx: 1080, aspectRatio: '16:9' },
    quality: 'draft',
  });
  await provider.generateBannerDraft({
    prompt: 'Banner LED Toàn Trung Final',
    modelId: 'gpt-image-1',
    dimensions: { widthPx: 1920, heightPx: 1080, aspectRatio: '16:9' },
    quality: 'high_quality',
  });

  assert.equal(capturedBodies.length, 2);
  assert.equal(capturedBodies[0].quality, 'low', 'Draft mode must send quality=low to save ~85-90% image tokens');
  assert.equal(capturedBodies[1].quality, 'high', 'Final HD mode must send quality=high');
});

test('M05-21: M05 Studio defaults canvas to fit_image + contain (no cropped banner text) and 1024px eco image downscaling', () => {
  const workspaceSrc = [
    'apps/web/src/modules/05-ai-design/AiDesignWorkspace.tsx',
    'apps/web/src/modules/05-ai-design/hooks/useStudioLayoutControls.ts',
    'apps/web/src/modules/05-ai-design/hooks/useStudioProjectAndPhotoActions.ts',
  ]
    .map((rel) => fs.readFileSync(path.join(V2_ROOT, rel), 'utf8'))
    .join('\n');
  const stageSrc = fs.readFileSync(
    path.join(V2_ROOT, 'apps/web/src/modules/05-ai-design/StudioCanvasStage.tsx'),
    'utf8',
  );
  assert.ok(workspaceSrc.includes("useState<'cover' | 'contain'>('contain')"));
  assert.ok(workspaceSrc.includes("useState<'16:9' | 'fit_image'>('fit_image')"));
  assert.ok(workspaceSrc.includes('readImageFileOptimizedForAi(file, 1024)'));
  assert.ok(stageSrc.includes('Tải 4K ($0)'));
  assert.ok(stageSrc.includes('Khớp ảnh'));
});

test('M05-22: resolveStudioApiConnectionState ignores local_sandbox/autoFallbackToLocal and surfaces SESSION_SECRET/HTTP errors accurately', () => {
  const { resolveStudioApiConnectionState } = require(
    path.join(V2_ROOT, 'apps/web/src/modules/05-ai-design/studio-api-status.ts'),
  );

  // 1. autoFallbackToLocal + local_sandbox only must NEVER show connected
  const fallbackOnlyState = resolveStudioApiConnectionState({
    providerStatus: {
      defaultProviderId: 'google_imagen',
      autoFallbackToLocal: true,
      availableProviders: [
        {
          providerId: 'local_sandbox',
          providerName: 'Dựng Phối Cảnh Nội Bộ',
          isConfigured: true,
          statusLabel: 'Luôn sẵn sàng ($0)',
          activeModel: 'local-compositor-v2',
        },
        {
          providerId: 'google_imagen',
          providerName: 'Google Gemini / Imagen',
          isConfigured: false,
          statusLabel: 'Chưa gắn API Key',
          activeModel: 'gemini-2.5-flash',
        },
      ],
    },
  });
  assert.equal(fallbackOnlyState.health, 'unconfigured');

  // 2. SESSION_SECRET vault decrypt failure must surface as error even with local fallback active
  const vaultErrorState = resolveStudioApiConnectionState({
    providerStatus: {
      defaultProviderId: 'google_imagen',
      autoFallbackToLocal: true,
      availableProviders: [
        {
          providerId: 'local_sandbox',
          isConfigured: true,
          statusLabel: 'Luôn sẵn sàng',
        },
        {
          providerId: 'google_imagen',
          providerName: 'Google Gemini / Imagen',
          isConfigured: false,
          statusLabel:
            'API Key đã lưu không giải mã được (SESSION_SECRET đã thay đổi) — vui lòng nhập lại Key',
          activeModel: 'gemini-2.5-flash',
        },
      ],
    },
    selectedProviderId: 'google_imagen',
  });
  assert.equal(vaultErrorState.health, 'error');
  assert.match(vaultErrorState.detail, /SESSION_SECRET/i);

  // 3. Failed live test ping must override configured status to error
  const failedPingState = resolveStudioApiConnectionState({
    providerStatus: {
      defaultProviderId: 'openai_dalle',
      availableProviders: [
        {
          providerId: 'openai_dalle',
          providerName: 'OpenAI Images',
          isConfigured: true,
          statusLabel: 'Đã kết nối',
          activeModel: 'gpt-image-1',
        },
      ],
    },
    selectedProviderId: 'openai_dalle',
    testAiResult: {
      connected: false,
      message: 'HTTP 401 Unauthorized: Incorrect API key provided',
      latencyMs: 310,
    },
  });
  assert.equal(failedPingState.health, 'error');
  assert.match(failedPingState.detail, /401/);

  // 4. Healthy Cloud provider resolves to connected with model details
  const healthyState = resolveStudioApiConnectionState({
    providerStatus: {
      defaultProviderId: 'google_imagen',
      availableProviders: [
        {
          providerId: 'google_imagen',
          providerName: 'Google Gemini / Imagen',
          isConfigured: true,
          statusLabel: 'Sẵn sàng gọi Cloud AI',
          activeModel: 'gemini-2.5-flash',
        },
      ],
    },
    selectedProviderId: 'google_imagen',
  });
  assert.equal(healthyState.health, 'connected');
  assert.equal(healthyState.activeProviderId, 'google_imagen');
  assert.equal(healthyState.activeModel, 'gemini-2.5-flash');
});

test('M05-23: Questions mentioning @Banner/@SuaAnh/@TaoAnh NEVER trigger image generation and stay CHAT', () => {
  const { routeDesignCommand } = require('../command-router.ts');
  const questions = [
    '@Banner có cần nhập kích thước không?',
    'Cho mình hỏi lệnh @Banner dùng để làm gì?',
    'Khi nào nên dùng @SuaAnh và khi nào dùng @Banner?',
    '@TaoAnh có tốn nhiều token không?',
    'Tư vấn giúp mình thiết kế banner khai trương showroom LED',
  ];
  for (const q of questions) {
    const res = routeDesignCommand({ rawMessage: q, source: 'user_input' });
    assert.equal(res.action, 'CHAT', `Expected CHAT for question: "${q}", got ${res.action}`);
  }
});

test('M05-24: @SuaAnh without a source image asks for clarification and NEVER silently falls back to GENERATE_BANNER', () => {
  const { routeDesignCommand, validateCommandReadiness } = require('../command-router.ts');
  const routed = routeDesignCommand({
    rawMessage: '@SuaAnh đổi màu nền sang xanh navy',
    source: 'user_input',
  });
  assert.equal(routed.action, 'GENERATE_SCENE');
  assert.equal(routed.isEditImageCommand, true);

  const missingSource = validateCommandReadiness({
    routed,
    hasSurveyPhoto: false,
    hasPlacementQuad: false,
  });
  assert.equal(missingSource.canExecuteImmediately, false);
  assert.equal(missingSource.effectiveAction, 'CHAT');
  assert.deepEqual(missingSource.missingFields, ['survey_photo']);
  assert.match(missingSource.clarificationReply || '', /@SuaAnh/);

  const withSource = validateCommandReadiness({
    routed,
    hasSurveyPhoto: true,
    hasPlacementQuad: false,
  });
  assert.equal(withSource.canExecuteImmediately, true);
  assert.equal(withSource.effectiveAction, 'GENERATE_SCENE');

  const runnerSrc = fs.readFileSync(
    path.join(V2_ROOT, 'apps/api/src/modules/05-ai-design/image-job-runner.ts'),
    'utf8',
  );
  assert.equal(
    runnerSrc.includes("routeDecision.action = 'GENERATE_BANNER'"),
    false,
    'image-job-runner must never silently rewrite missing-photo GENERATE_SCENE/@SuaAnh to GENERATE_BANNER',
  );
});

test('M05-25: Failed image jobs persist chat turn & failed activeJob, while FE locks source snapshot & blocks double-click', () => {
  const runnerSrc = fs.readFileSync(
    path.join(V2_ROOT, 'apps/api/src/modules/05-ai-design/image-job-runner.ts'),
    'utf8',
  );
  const workspaceSrc = fs.readFileSync(
    path.join(V2_ROOT, 'apps/web/src/modules/05-ai-design/AiDesignWorkspace.tsx'),
    'utf8',
  );

  assert.ok(runnerSrc.includes('let jobFailurePersisted = false;'));
  assert.ok(runnerSrc.includes('chatMessages: updatedChat,'));
  assert.ok(runnerSrc.includes('await markActiveJobFailed(errMsg)'));

  assert.equal(
    workspaceSrc.includes("!m.text?.includes('Giữ nguyên ảnh gốc của bạn')"),
    false,
    'AiDesignWorkspace must never delete error messages from chatMessages',
  );
  assert.ok(workspaceSrc.includes('submitLockRef.current'));
  assert.ok(workspaceSrc.includes('pendingIdempotencyRef'));
  assert.ok(workspaceSrc.includes('lockedParentVersionId'));
  assert.ok(workspaceSrc.includes('lockedSelectedPhotoId'));
});

test('M05-26: Live web grounding triggers on Vietnamese organizations/entities and extracts clean search queries', () => {
  const {
    shouldTriggerWebResearch,
    extractCleanSearchQuery,
  } = require(path.join(V2_ROOT, 'apps/api/src/modules/05-ai-design/live-web-grounding.ts'));

  assert.equal(
    shouldTriggerWebResearch('Tư vấn giúp tôi làm banner cho Trường Sĩ Quan Lục Quân 1'),
    true,
    'Named Vietnamese institutions must trigger live web/Wikipedia research',
  );
  assert.equal(
    shouldTriggerWebResearch('Xin chào bạn'),
    false,
    'Simple greetings should not trigger unnecessary web requests',
  );
  const cleaned = extractCleanSearchQuery('Tư vấn giúp tôi làm banner cho Trường Sĩ Quan Lục Quân 1');
  assert.ok(
    /Trường Sĩ Quan Lục Quân 1/i.test(cleaned),
    `Expected clean entity query to contain "Trường Sĩ Quan Lục Quân 1", got "${cleaned}"`,
  );
});

test('M05-27: Follow-up research prompts recover entity from chat history and expand VN acronyms', () => {
  const {
    resolveContextualSearchQuery,
  } = require(path.join(V2_ROOT, 'apps/api/src/modules/05-ai-design/live-web-grounding.ts'));

  const q1 = resolveContextualSearchQuery('tôi muốn bạn tự tìm kiếm và đưa ra cho tôi', {
    recentMessages: [
      { role: 'user', text: 'Làm banner cho SQLQ1 giúp tôi' },
      { role: 'assistant', text: 'Bạn muốn nhấn mạnh nội dung gì về **Trường Sĩ Quan Lục Quân 1**?' },
    ],
  });
  assert.ok(
    /Trường Sĩ quan Lục quân 1/i.test(q1),
    `Expected follow-up query to recover entity from history, got "${q1}"`,
  );

  const q2 = resolveContextualSearchQuery('Tìm thông tin về SQLQ1');
  assert.ok(
    /Trường Sĩ quan Lục quân 1/i.test(q2),
    `Expected acronym SQLQ1 to expand, got "${q2}"`,
  );
});

test('M05-28: Seamless dual-model routing auto-switches chat-only models to real image models', () => {
  const {
    AiDesignProviderFactory,
  } = require(path.join(V2_ROOT, 'apps/api/src/modules/05-ai-design/providers/index.ts'));

  const resolvedCustom = AiDesignProviderFactory.resolveAutoImageModel(
    'custom_endpoint',
    'claude-sonnet-5-5',
  );
  assert.equal(
    AiDesignProviderFactory.isChatOnlyModel(resolvedCustom),
    false,
    `Expected chat model claude-sonnet-5-5 to auto-resolve to an image model, got "${resolvedCustom}"`,
  );

  const resolvedGoogle = AiDesignProviderFactory.resolveAutoImageModel(
    'google_imagen',
    'gemini-2.5-flash',
  );
  assert.equal(
    AiDesignProviderFactory.isChatOnlyModel(resolvedGoogle),
    false,
    `Expected gemini-2.5-flash to auto-resolve to an Imagen/image model, got "${resolvedGoogle}"`,
  );
});
