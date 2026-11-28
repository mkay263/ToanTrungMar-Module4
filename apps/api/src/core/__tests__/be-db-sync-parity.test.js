'use strict';

/**
 * BE <-> DB Full-System Synchronization Parity Suite (SYNC-01..SYNC-04)
 * Enforces:
 * - Single-source env target resolution across Next.js BE, @toantrung/database runtime & DB CLI scripts
 * - Explicit caller/CI DATABASE_URL never hijacked by developer apps/web/.env.local
 * - 100% SQLite <-> PostgreSQL model & migration index parity
 * - 100% Web <-> API App Router HTTP method parity
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const V2_ROOT = path.resolve(__dirname, '../../../../..');
const { resolveDatabaseTarget } = require(path.join(V2_ROOT, 'packages/database/scripts/env-loader.js'));
const {
  verifyDualSchemaParity,
  verifyMigrationIndexParity,
  verifyWebApiRouteParity,
} = require(path.join(V2_ROOT, 'scripts/verify-be-db-sync.js'));

function safeRm(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 });
  } catch {
    // ignore transient Windows cleanup lock
  }
}

test('SYNC-01: All DB CLI scripts pass includeWebEnv: true and explicit caller DATABASE_URL is never hijacked by .env.local', (t) => {
  const cliScripts = [
    'packages/database/scripts/migrate-deploy.js',
    'packages/database/scripts/db-push.js',
    'packages/database/scripts/seed.js',
    'packages/database/scripts/provision-admin.js',
    'packages/database/scripts/disable-demo-accounts.js',
  ];

  for (const rel of cliScripts) {
    const src = fs.readFileSync(path.join(V2_ROOT, rel), 'utf8');
    assert.match(
      src,
      /resolveDatabaseTarget\(\{[\s\S]*includeWebEnv:\s*true/,
      `${rel} must call resolveDatabaseTarget({ includeWebEnv: true }) so DB CLI matches Next.js BE`,
    );
  }

  // Verify explicit caller DATABASE_URL (file:...) is never hijacked even when apps/web/.env.local configures Neon
  const fakeRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-sync-env-'));
  t.after(() => safeRm(fakeRepo));
  fs.mkdirSync(path.join(fakeRepo, 'apps', 'web'), { recursive: true });
  fs.mkdirSync(path.join(fakeRepo, 'packages', 'database', 'prisma'), { recursive: true });
  fs.writeFileSync(
    path.join(fakeRepo, 'apps', 'web', '.env.local'),
    'USE_POSTGRES_TRIAL=1\nDATABASE_URL="postgresql://neon:secret@ep-pooler.neon.tech/neondb?sslmode=require"\nDIRECT_URL="postgresql://neon:secret@ep-direct.neon.tech/neondb?sslmode=require"\n',
    'utf8',
  );

  // Case 1: No caller DATABASE_URL + includeWebEnv -> resolves Neon PG + Direct URL
  const defaultTarget = resolveDatabaseTarget({
    repoRoot: fakeRepo,
    env: { NODE_ENV: 'development' },
    includeWebEnv: true,
    forceLoadEnv: true,
  });
  assert.equal(defaultTarget.isPostgres, true);
  assert.ok(defaultTarget.explicitDirectPostgresUrl?.includes('ep-direct.neon.tech'));

  // Case 2: Explicit caller SQLite DATABASE_URL -> MUST stay SQLite, never hijacked by .env.local DIRECT_URL
  const explicitSqliteTarget = resolveDatabaseTarget({
    repoRoot: fakeRepo,
    env: {
      NODE_ENV: 'development',
      DATABASE_URL: 'file:/tmp/ephemeral_test.db',
    },
    includeWebEnv: true,
    forceLoadEnv: true,
  });
  assert.equal(explicitSqliteTarget.isPostgres, false);
  assert.equal(explicitSqliteTarget.explicitDirectPostgresUrl, null);
  assert.equal(explicitSqliteTarget.targetDbUrl, 'file:/tmp/ephemeral_test.db');
});

test('SYNC-02: Dual SQLite <-> PostgreSQL Prisma models (26) and migration indexes match 100% with 0 drift', () => {
  const schema = verifyDualSchemaParity(V2_ROOT);
  assert.equal(schema.ok, true, `Schema parity diffs: ${schema.diffs.join('; ')}`);
  assert.equal(schema.modelCount, 26, 'Expected all 26 core+module Prisma models');

  const indexes = verifyMigrationIndexParity(V2_ROOT);
  assert.deepEqual(indexes.missingInSqlite, [], `Missing in SQLite migrations: ${indexes.missingInSqlite.join(', ')}`);
  assert.deepEqual(indexes.missingInPg, [], `Missing in PG migrations: ${indexes.missingInPg.join(', ')}`);
  assert.equal(indexes.ok, true);
});

test('SYNC-03: Every apps/api route and exported HTTP handler is mirrored 100% in apps/web/src/app/api', () => {
  const routes = verifyWebApiRouteParity(V2_ROOT);
  assert.ok(
    routes.totalApiRoutes >= 20,
    `Expected >= 20 API routes on branch (59 on main), got ${routes.totalApiRoutes}`,
  );
  assert.equal(routes.ok, true, `Web<->API route parity issues: ${routes.issues.join('; ')}`);
});

test('SYNC-04: @toantrung/database runtime loader checks apps/web/.env.local first and respects pre-set DATABASE_URL', () => {
  const dbIndexSrc = fs.readFileSync(path.join(V2_ROOT, 'packages/database/src/index.ts'), 'utf8');
  assert.match(dbIndexSrc, /hasExplicitDbUrl/);
  const idxWebLocal = dbIndexSrc.indexOf("path.join(repoRoot, 'apps', 'web', '.env.local')");
  const idxRootEnv = dbIndexSrc.indexOf("path.join(repoRoot, '.env')");
  assert.ok(idxWebLocal !== -1 && idxRootEnv !== -1 && idxWebLocal < idxRootEnv);
});
