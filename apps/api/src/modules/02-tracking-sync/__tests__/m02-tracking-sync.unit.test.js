'use strict';

/**
 * Module 02 — Tracking & Multi-Channel Sync Unit Test Suite (Nhóm 2 — Cát Cần Sỹ)
 * Pure, deterministic tests covering GSC data completeness metadata (R01),
 * Google Ads campaign-to-website attribution classification, OAuth HMAC state
 * signing/verification, open-redirect defense, secret redaction, BR4 signal attribution,
 * and Zod schema contracts.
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
process.env.SESSION_SECRET =
  process.env.SESSION_SECRET || 'unit-test-ephemeral-session-secret-minimum-32-chars-2026';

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

if (!require.extensions['.m02stub']) {
  require.extensions['.m02stub'] = function compileStub(mod) {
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
Module._resolveFilename = function resolveM02(request, parent, isMain, options) {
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
      // Allow isolated student-branch execution when sibling modules (01-leads, 03-keywords-ads) are absent
      if (/^\.\.\/0[1345]-/.test(request)) {
        return path.resolve(path.dirname(parent.filename), `${request}.m02stub`);
      }
    }
    throw err;
  }
};

const {
  ALLOWED_COMPANY_GA4_PROPERTY_IDS,
  ALLOWED_COMPANY_GSC_SITES,
  normalizeDigitsId,
} = require('../google-oauth-types.ts');
const {
  classifyGscDateBySourceMetadata,
  isGscDateFinalized,
} = require('../google-gsc-sync.service.ts');
const { classifyCampaignWebsiteAttribution } = require('../google-ads-sync.service.ts');
const {
  sanitizeOAuthReturnPath,
  signOAuthStatePayload,
  verifySignedOAuthState,
  redactGoogleSecretsFromText,
} = require('../google-oauth.service.ts');
const { resolveAttributionBySignals } = require('../service.ts');
const { TrackingTouchpointSchema } = require('@toantrung/contracts/02-tracking-sync');

test('M02-01: classifyGscDateBySourceMetadata distinguishes FINALIZED, PRELIMINARY, QUERY_ERROR, UNKNOWN', () => {
  const okMeta = {
    siteUrl: 'https://toantrung.com.vn/',
    queriedStartDate: '2026-11-01',
    queriedEndDate: '2026-11-10',
    queriedInclusiveDays: 10,
    finalizedDates: ['2026-11-01', '2026-11-02'],
    preliminaryDates: ['2026-11-09', '2026-11-10'],
    lastQueryStatus: 'OK',
    lastQueryError: null,
    updatedAt: '2026-11-10T10:00:00.000Z',
  };

  assert.equal(classifyGscDateBySourceMetadata('2026-11-01', okMeta), 'FINALIZED');
  assert.equal(classifyGscDateBySourceMetadata('2026-11-10', okMeta), 'PRELIMINARY');
  assert.equal(classifyGscDateBySourceMetadata('2026-11-05', okMeta), 'UNKNOWN');
  assert.equal(classifyGscDateBySourceMetadata('2026-11-01', null), 'UNKNOWN');

  const errMeta = { ...okMeta, finalizedDates: [], preliminaryDates: [], lastQueryStatus: 'QUERY_ERROR' };
  assert.equal(classifyGscDateBySourceMetadata('2026-11-08', errMeta), 'QUERY_ERROR');
});

test('M02-02: isGscDateFinalized honors Set/metadata and strictly rejects raw date string inference (R01)', () => {
  const finalizedSet = new Set(['2026-11-01']);
  assert.equal(isGscDateFinalized('2026-11-01', finalizedSet), true);
  assert.equal(isGscDateFinalized('2026-11-02', finalizedSet), false);

  const meta = {
    siteUrl: 'https://bangled.vn/',
    queriedStartDate: '2026-11-01',
    queriedEndDate: '2026-11-10',
    queriedInclusiveDays: 10,
    finalizedDates: ['2026-11-03'],
    preliminaryDates: ['2026-11-09'],
    lastQueryStatus: 'OK',
    lastQueryError: null,
    updatedAt: '2026-11-10T00:00:00.000Z',
  };
  assert.equal(isGscDateFinalized('2026-11-03', meta), true);
  assert.equal(isGscDateFinalized('2026-11-09', meta), false);
  // R01 anti-heuristic rule: passing only a reference date string MUST return false
  assert.equal(isGscDateFinalized('2026-10-01', '2026-11-10'), false);
});

test('M02-03: classifyCampaignWebsiteAttribution detects SINGLE_WEBSITE and MULTI_WEBSITE_UNSPLIT from URLs', () => {
  const single = classifyCampaignWebsiteAttribution('Search Campaign 01', [
    'https://www.toantrung.com.vn/man-hinh-led',
    'https://toantrung.com.vn/bao-gia',
  ]);
  assert.equal(single.status, 'SINGLE_WEBSITE');
  assert.equal(single.domain, 'toantrung.com.vn');
  assert.deepEqual(single.detectedDomains, ['toantrung.com.vn']);

  const multi = classifyCampaignWebsiteAttribution('PMax General', [
    'https://bangled.vn/san-pham',
    'https://manhinhled.net.vn/p2-5',
  ]);
  assert.equal(multi.status, 'MULTI_WEBSITE_UNSPLIT');
  assert.equal(multi.domain, null);
  assert.deepEqual(multi.detectedDomains, ['bangled.vn', 'manhinhled.net.vn']);
});

test('M02-04: classifyCampaignWebsiteAttribution respects persisted existingSlug overrides', () => {
  const multi = classifyCampaignWebsiteAttribution('Any Name', [], 'multi_website_unsplit');
  assert.equal(multi.status, 'MULTI_WEBSITE_UNSPLIT');
  assert.equal(multi.domain, null);

  const single = classifyCampaignWebsiteAttribution('Any Name', [], 'domain:bangdientu.com.vn');
  assert.equal(single.status, 'SINGLE_WEBSITE');
  assert.equal(single.domain, 'bangdientu.com.vn');
});

test('M02-05: classifyCampaignWebsiteAttribution infers website from campaign naming convention or UNATTRIBUTED', () => {
  assert.deepEqual(classifyCampaignWebsiteAttribution('Search_BangLed_HCM'), {
    status: 'SINGLE_WEBSITE',
    domain: 'bangled.vn',
    detectedDomains: ['bangled.vn'],
  });
  assert.deepEqual(classifyCampaignWebsiteAttribution('Brand_ToanTrung_2026'), {
    status: 'SINGLE_WEBSITE',
    domain: 'toantrung.com.vn',
    detectedDomains: ['toantrung.com.vn'],
  });
  assert.equal(
    classifyCampaignWebsiteAttribution('Combo_BangLed_ManHinhLed').status,
    'MULTI_WEBSITE_UNSPLIT',
  );
  assert.equal(classifyCampaignWebsiteAttribution('Generic_Campaign_Q4').status, 'UNATTRIBUTED');
});

test('M02-06: normalizeDigitsId extracts clean Google Ads customer digits or null', () => {
  assert.equal(normalizeDigitsId('123-456-7890'), '1234567890');
  assert.equal(normalizeDigitsId('customers/9876543210'), '9876543210');
  assert.equal(normalizeDigitsId('---'), null);
  assert.equal(normalizeDigitsId(null), null);
});

test('M02-07: sanitizeOAuthReturnPath preserves safe internal routes and blocks open redirects', () => {
  assert.equal(sanitizeOAuthReturnPath('/tracking'), '/tracking');
  assert.equal(sanitizeOAuthReturnPath('/ads/seo?tab=1#top'), '/ads/seo');
  assert.equal(sanitizeOAuthReturnPath('//evil.com/phish'), '/tracking');
  assert.equal(sanitizeOAuthReturnPath('https://evil.com/steal'), '/tracking');
  assert.equal(sanitizeOAuthReturnPath('/tracking\r\nSet-Cookie: bad=1'), '/tracking');
  assert.equal(sanitizeOAuthReturnPath(null), '/tracking');
});

test('M02-08: signOAuthStatePayload & verifySignedOAuthState verify valid HMAC and reject tampering', () => {
  const signed = signOAuthStatePayload('/ads');
  const verified = verifySignedOAuthState(signed);
  assert.equal(verified.valid, true);
  assert.equal(verified.returnPath, '/ads');

  const [payload, sig] = signed.split('.');
  const tampered = `${payload}.${sig.slice(0, -2)}XX`;
  const badSig = verifySignedOAuthState(tampered);
  assert.equal(badSig.valid, false);
  assert.equal(badSig.reason, 'INVALID_OAUTH_STATE_SIGNATURE');

  assert.equal(verifySignedOAuthState(null).reason, 'MISSING_OAUTH_STATE');
  assert.equal(verifySignedOAuthState('unsigned-raw-token').reason, 'UNSIGNED_OAUTH_STATE');
});

test('M02-09: redactGoogleSecretsFromText scrubs OAuth tokens, client secrets, and Bearer headers', () => {
  const raw =
    'Authorization: Bearer abc.def-123 access_token=ya29.a0AfB_secretToken refresh_token=1//0g_refreshVal client_secret=GOCSPX-mySecret99';
  const redacted = redactGoogleSecretsFromText(raw);
  assert.ok(!redacted.includes('ya29.a0AfB_secretToken'));
  assert.ok(!redacted.includes('1//0g_refreshVal'));
  assert.ok(!redacted.includes('GOCSPX-mySecret99'));
  assert.ok(!redacted.includes('abc.def-123'));
  assert.ok(redacted.includes('[REDACTED'));
});

test('M02-10: resolveAttributionBySignals enforces BR4 priority (GOOGLE_LEAD_FORM & gclid > UTM) and mismatch flag', () => {
  const gLeadForm = resolveAttributionBySignals({
    provider: 'GOOGLE_LEAD_FORM',
    googleCampaignCode: 'CAMP_LED_01',
    matchedCampaignByGclid: { id: 5, campaignCode: 'CAMP_LED_01', campaignName: 'Search LED P2.5' },
  });
  assert.equal(gLeadForm.marketingSource, 'Google Ads');
  assert.equal(gLeadForm.sourceResolutionMethod, 'google_lead_form');
  assert.equal(gLeadForm.campaignId, 5);

  const gclidMismatch = resolveAttributionBySignals({
    provider: 'WEBSITE_FORM',
    gclid: 'EAIaIQobChMI123456',
    utmSource: 'facebook',
    matchedCampaignByGclid: { id: 7, campaignCode: 'GADS_7', campaignName: 'Google Search LED' },
  });
  assert.equal(gclidMismatch.sourceResolutionMethod, 'gclid');
  assert.equal(gclidMismatch.isUtmGclidMismatch, true);
  assert.equal(gclidMismatch.campaignId, 7);
});

test('M02-11: TrackingTouchpointSchema validates eventType enum and sourceWebsite constraints', () => {
  const valid = TrackingTouchpointSchema.safeParse({
    eventId: 'evt_2026_001',
    eventType: 'form_submit_success',
    sourceWebsite: 'toantrung.com.vn',
    pageUrl: 'https://toantrung.com.vn/lien-he',
  });
  assert.equal(valid.success, true);

  const badType = TrackingTouchpointSchema.safeParse({
    eventId: 'evt_2026_002',
    eventType: 'arbitrary_event',
    sourceWebsite: 'toantrung.com.vn',
  });
  assert.equal(badType.success, false);
});

test('M02-12: Authorized company GA4 properties and GSC sites whitelists cover official domains', () => {
  assert.equal(ALLOWED_COMPANY_GA4_PROPERTY_IDS.length, 4);
  assert.equal(ALLOWED_COMPANY_GSC_SITES.length, 6);
  assert.ok(ALLOWED_COMPANY_GSC_SITES.includes('https://toantrung.com.vn/'));
  assert.ok(ALLOWED_COMPANY_GSC_SITES.includes('sc-domain:toantrung.com.vn'));
  assert.ok(ALLOWED_COMPANY_GSC_SITES.includes('https://bangled.vn/'));
  assert.ok(ALLOWED_COMPANY_GSC_SITES.includes('https://manhinhled.net.vn/'));
});
