'use strict';

/**
 * Unit & Security Verification for Task 1 (Neon Credential Rotation Helper)
 * and Task 2 (Interactive & Non-Interactive Admin Provisioning + Neon Target Resolution)
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const V2_ROOT = path.resolve(__dirname, '../../../../..');
const {
  maskPostgresUrl,
  normalizeNeonPooledUrl,
  deriveDirectUrlFromPooled,
  upsertNeonEnvFile,
} = require(path.join(V2_ROOT, 'scripts/rotate-neon-env.js'));
const {
  DEMO_ADMIN_EMAILS,
  maskDbTargetLabel,
} = require(path.join(V2_ROOT, 'packages/database/scripts/provision-admin.js'));

function safeRm(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 });
  } catch {
    // ignore transient Windows cleanup lock
  }
}

test('ROTATE-01: normalizeNeonPooledUrl appends pgbouncer & connect_timeout and masks passwords completely', () => {
  const raw =
    'postgresql://neondb_owner:SuperSecretPass999@ep-demo-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';
  const normalized = normalizeNeonPooledUrl(raw);
  assert.ok(normalized.includes('sslmode=require'));
  assert.ok(normalized.includes('pgbouncer=true'));
  assert.ok(normalized.includes('connect_timeout=15'));

  const masked = maskPostgresUrl(normalized);
  assert.equal(masked.includes('SuperSecretPass999'), false, 'Password must NEVER appear in masked URL');
  assert.equal(masked, 'postgresql://neondb_owner:***@ep-demo-pooler.ap-southeast-1.aws.neon.tech/neondb');

  const direct = deriveDirectUrlFromPooled(normalized, '');
  assert.equal(direct.includes('-pooler'), false, 'Derived direct URL must strip -pooler');
  assert.equal(direct.includes('pgbouncer='), false, 'Derived direct URL must strip pgbouncer');
  assert.ok(direct.includes('sslmode=require'));
  assert.ok(direct.includes('ep-demo.ap-southeast-1.aws.neon.tech'));

  assert.throws(() => normalizeNeonPooledUrl('mysql://user:pass@host/db'), /postgresql:\/\//);
  assert.throws(() => normalizeNeonPooledUrl('postgresql://user@host/db'), /mật khẩu/);
});

test('ROTATE-02: upsertNeonEnvFile updates Neon keys atomically while preserving unrelated custom keys', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-rotate-neon-'));
  t.after(() => safeRm(tmpDir));

  const envFile = path.join(tmpDir, '.env.local');
  fs.writeFileSync(
    envFile,
    [
      '# Local Neon PostgreSQL (gitignored - NEVER commit)',
      'USE_POSTGRES_TRIAL=1',
      'DATABASE_URL="postgresql://old:oldpass@ep-old-pooler.aws.neon.tech/neondb?sslmode=require"',
      'PG_DATABASE_URL="postgresql://old:oldpass@ep-old-pooler.aws.neon.tech/neondb?sslmode=require"',
      'DIRECT_URL="postgresql://old:oldpass@ep-old.aws.neon.tech/neondb?sslmode=require"',
      '',
      'CUSTOM_FEATURE_FLAG="keep_me"',
      '',
    ].join('\n'),
    'utf8',
  );

  const newPooled =
    'postgresql://neondb_owner:NewPass12345@ep-new-pooler.aws.neon.tech/neondb?sslmode=require&pgbouncer=true&connect_timeout=15';
  const newDirect =
    'postgresql://neondb_owner:NewPass12345@ep-new.aws.neon.tech/neondb?sslmode=require';

  upsertNeonEnvFile(envFile, { pooledUrl: newPooled, directUrl: newDirect });

  const written = fs.readFileSync(envFile, 'utf8');
  assert.equal(written.includes('oldpass'), false, 'Old password must be completely removed');
  assert.ok(written.includes(`DATABASE_URL="${newPooled}"`));
  assert.ok(written.includes(`PG_DATABASE_URL="${newPooled}"`));
  assert.ok(written.includes(`DIRECT_URL="${newDirect}"`));
  assert.ok(written.includes('CUSTOM_FEATURE_FLAG="keep_me"'), 'Unrelated local env keys must be preserved');
});

test('PROVISION-01: provision-admin masks PostgreSQL credentials in target labels and identifies demo admin emails', () => {
  const label = maskDbTargetLabel({
    isPostgres: true,
    explicitPostgresUrl:
      'postgresql://neondb_owner:DoNotLeakMe@ep-wandering-meadow-pooler.aws.neon.tech/neondb?sslmode=require',
    targetDbUrl: '',
  });
  assert.equal(label.includes('DoNotLeakMe'), false, 'Target label must NEVER leak DB password');
  assert.equal(label, 'PostgreSQL (ep-wandering-meadow-pooler.aws.neon.tech/neondb)');

  assert.equal(DEMO_ADMIN_EMAILS.has('admin@toantrung.vn'), true);
  assert.equal(DEMO_ADMIN_EMAILS.has('admin2@toantrung.vn'), true);
  assert.equal(DEMO_ADMIN_EMAILS.has('long@toantrung.vn'), false);
});
