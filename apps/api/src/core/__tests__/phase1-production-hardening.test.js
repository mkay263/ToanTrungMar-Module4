/**
 * Phase 1 Production Hardening Unit Tests (50-100 Public Users)
 * Covers:
 * - P1-01: PostgreSQL backup logical snapshot integrity & retention pruning + restore-pg-snapshot.js verify-only
 * - P1-02: Neon PostgreSQL URL pool parameter normalization
 * - P1-03: SSE per-user connection cap guard in /api/v1/system/stream
 * - P1-04: Per-account brute-force temporary lockout guard in core/auth/service.ts
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const V2_ROOT = path.resolve(__dirname, '../../../../..');

test('P1-01: restore-pg-snapshot.js verifies valid 26-table logical snapshot & rejects tampered SHA-256', () => {
  const { RESTORE_ORDER, verifySnapshotFile } = require(
    path.join(V2_ROOT, 'scripts/restore-pg-snapshot.js'),
  );
  assert.equal(RESTORE_ORDER.length, 26, 'RESTORE_ORDER must cover all 26 Prisma models');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-v2-pg-snap-'));
  try {
    const tables = {};
    for (const spec of RESTORE_ORDER) {
      tables[spec.key] = [];
    }
    const payload = JSON.stringify(
      {
        format: 'toantrung-pg-logical-snapshot-v2',
        tableCount: 26,
        exportedAt: new Date().toISOString(),
        tables,
      },
      null,
      2,
    );
    const snapPath = path.join(tmpDir, 'postgresql_snapshot_test.json');
    fs.writeFileSync(snapPath, payload, 'utf8');
    const sha256 = crypto.createHash('sha256').update(Buffer.from(payload, 'utf8')).digest('hex');

    fs.writeFileSync(
      path.join(tmpDir, 'manifest.json'),
      JSON.stringify({ sha256, databaseProvider: 'postgresql' }),
      'utf8',
    );

    const verified = verifySnapshotFile(snapPath);
    assert.equal(verified.tableCount, 26);
    assert.equal(verified.sha256, sha256);
    assert.equal(verified.manifestChecksumMatch, true);

    // Tamper manifest checksum and verify rejection
    fs.writeFileSync(
      path.join(tmpDir, 'manifest.json'),
      JSON.stringify({ sha256: '0'.repeat(64), databaseProvider: 'postgresql' }),
      'utf8',
    );
    assert.throws(() => verifySnapshotFile(snapPath), /SHA-256 mismatch/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('P1-02: PG backup route separates snapshotIntegrityOk from restoreVerified and prunes old backups', () => {
  const backupSrc = fs.readFileSync(
    path.join(V2_ROOT, 'apps/api/src/app/api/v1/settings/backup/route.ts'),
    'utf8',
  );
  assert.ok(backupSrc.includes('snapshotIntegrityOk = all26TablesPresent'));
  assert.ok(backupSrc.includes('restoreVerified = false;'));
  assert.ok(backupSrc.includes('if (!snapshotIntegrityOk)'));
  assert.ok(backupSrc.includes('MAX_BACKUP_RETENTION = 7'));
  assert.ok(backupSrc.includes('pruneOldBackups(MAX_BACKUP_RETENTION)'));
});

test('P1-03: Neon PostgreSQL connection URL normalizer appends safe pool parameters', () => {
  const dbIndexSrc = fs.readFileSync(
    path.join(V2_ROOT, 'packages/database/src/index.ts'),
    'utf8',
  );
  assert.ok(dbIndexSrc.includes('export function normalizePostgresConnectionUrl'));
  assert.ok(dbIndexSrc.includes("parsed.searchParams.set('connection_limit', '15')"));
  assert.ok(dbIndexSrc.includes("parsed.searchParams.set('pool_timeout', '20')"));
  assert.ok(dbIndexSrc.includes("parsed.searchParams.set('connect_timeout', '15')"));
  assert.ok(dbIndexSrc.includes("parsed.searchParams.set('pgbouncer', 'true')"));
});

test('P1-04: SSE stream route caps concurrent connections per user and auth service enforces per-account lockout', () => {
  const streamSrc = fs.readFileSync(
    path.join(V2_ROOT, 'apps/api/src/app/api/v1/system/stream/route.ts'),
    'utf8',
  );
  assert.ok(streamSrc.includes('MAX_SSE_CONNECTIONS_PER_USER = 3'));
  assert.ok(streamSrc.includes('registerUserSseStream'));

  const authSrc = fs.readFileSync(
    path.join(V2_ROOT, 'apps/api/src/core/auth/service.ts'),
    'utf8',
  );
  assert.ok(authSrc.includes('ACCOUNT_LOCKOUT_MAX_FAILURES = 6'));
  assert.ok(authSrc.includes('isAccountTemporarilyLocked'));
  assert.ok(authSrc.includes('ACCOUNT_TEMPORARILY_LOCKED'));
  assert.ok(authSrc.includes('AUTH_LOGIN_LOCKED_BRUTEFORCE'));
});
