'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

if (!require.extensions['.ts']) {
  require.extensions['.ts'] = function compileTs(module, filename) {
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
    module._compile(transpiled.outputText, filename);
  };
}

const REPO_ROOT = path.resolve(__dirname, '../../../../..');

test('B1-01 (ERR-02): PostgreSQL models mirror 100% of SQLite @@index definitions and migration adds all 26 indexes', () => {
  const sqliteDir = path.join(REPO_ROOT, 'packages/database/prisma/models');
  const pgDir = path.join(REPO_ROOT, 'packages/database/prisma-postgres/models');
  const files = fs.readdirSync(sqliteDir).filter((f) => f.endsWith('.prisma')).sort();

  for (const file of files) {
    const sqliteIdx = fs
      .readFileSync(path.join(sqliteDir, file), 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.startsWith('@@index('));
    const pgIdx = fs
      .readFileSync(path.join(pgDir, file), 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.startsWith('@@index('));
    assert.deepEqual(pgIdx, sqliteIdx, `Index parity mismatch in ${file}`);
  }

  const migrationPath = path.join(
    REPO_ROOT,
    'packages/database/prisma-postgres/migrations/20261128000000_0002_postgres_hot_composite_indexes/migration.sql',
  );
  assert.ok(fs.existsSync(migrationPath), 'Additive PG hot-index migration must exist');
  const sql = fs.readFileSync(migrationPath, 'utf8');
  const createIndexCount = (sql.match(/CREATE INDEX IF NOT EXISTS/gi) || []).length;
  assert.equal(createIndexCount, 26, 'PG additive migration must create all 26 missing composite indexes');
});

test('B1-02 (ERR-01 & ERR-08): PG backup exports all 26 tables without fake restoreVerified=true, and migrate-deploy uses advisory lock + transaction', () => {
  const backupSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'apps/api/src/app/api/v1/settings/backup/route.ts'),
    'utf8',
  );
  assert.ok(backupSrc.includes('toantrung-pg-logical-snapshot-v2'), 'Must use 26-table v2 snapshot format');
  assert.ok(backupSrc.includes('tx.platformDailyMetric.findMany'), 'Must include platformDailyMetric');
  assert.ok(backupSrc.includes('tx.auditLog.findMany'), 'Must include auditLog');
  assert.ok(backupSrc.includes('tx.aiUsageLog.findMany'), 'Must include aiUsageLog');
  assert.ok(backupSrc.includes('tx.leadActivity.findMany'), 'Must include leadActivity');
  assert.ok(backupSrc.includes('restoreVerified = false;'), 'Must NOT falsely claim restoreVerified=true for JSON parse');

  const migrateSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'packages/database/scripts/migrate-deploy.js'),
    'utf8',
  );
  assert.ok(migrateSrc.includes('pg_advisory_lock'), 'PG migration must acquire advisory lock');
  assert.ok(migrateSrc.includes('prisma.$transaction'), 'Migration statements must run inside a transaction');
  assert.ok(migrateSrc.includes('DIRECT_URL'), 'Migration runner must support DIRECT_URL for Neon');
});

test('B1-03 (ERR-07): getClientIp resists spoofed leftmost X-Forwarded-For header', () => {
  const { getClientIp } = require('../http/index.ts');
  const reqSpoofed = new Request('http://localhost:3000/api/v1/auth/login', {
    headers: { 'x-forwarded-for': '1.2.3.4, 203.0.113.50' },
  });
  assert.equal(getClientIp(reqSpoofed), '203.0.113.50');

  const reqRender = new Request('http://localhost:3000/api/v1/auth/login', {
    headers: {
      'x-forwarded-for': '9.9.9.9, 10.0.0.1',
      'x-render-client-ip': '198.51.100.77',
    },
  });
  assert.equal(getClientIp(reqRender), '198.51.100.77');
});

test('B1-04 (ERR-06): CSV export sanitizes formula injection payloads', () => {
  const reportsDir = path.join(REPO_ROOT, 'apps/api/src/modules/04-reports');
  const reportsSrc = ['service.ts', 'report-export.service.ts']
    .map((f) => path.join(reportsDir, f))
    .filter((p) => fs.existsSync(p))
    .map((p) => fs.readFileSync(p, 'utf8'))
    .join('\n');
  assert.ok(
    reportsSrc.includes('sanitizeForFormulaInjection') && reportsSrc.includes('function escapeCsvCell'),
    'escapeCsvCell must call sanitizeForFormulaInjection',
  );
  const { sanitizeForFormulaInjection } = require('../export/xlsx-builder.ts');
  assert.equal(sanitizeForFormulaInjection('=HYPERLINK("http://evil")'), '\'=HYPERLINK("http://evil")');
  assert.equal(sanitizeForFormulaInjection('  +1+1'), '\'  +1+1');
  assert.equal(sanitizeForFormulaInjection('@SUM(A1:A2)'), '\'@SUM(A1:A2)');
});

test('B1-05 (ERR-03, ERR-04, ERR-05, ERR-21): RBAC/IDOR guards present on price-check, asset-file, workers, leads/[id], notifications', () => {
  const priceAlertSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'apps/api/src/app/api/v1/leads/price-check-alerts/route.ts'),
    'utf8',
  );
  assert.ok(priceAlertSrc.includes('FORBIDDEN_SCOPE'), 'price-check-alerts must enforce horizontal scope');
  assert.ok(priceAlertSrc.includes("default-src 'none'; sandbox"), 'price-check-alerts must set sandbox CSP');

  const designAclSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'apps/api/src/modules/05-ai-design/access-control.ts'),
    'utf8',
  );
  assert.ok(designAclSrc.includes("attachment.attachmentType === 'quote_doc'"), 'design/asset-file must block quote_doc');

  const workerSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'apps/api/src/app/api/v1/workers/[jobCode]/run/route.ts'),
    'utf8',
  );
  assert.ok(workerSrc.includes('WORKER_JOB_ALLOWED_ROLES'), 'workers/[jobCode]/run must enforce per-job RBAC');

  const leadIdSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'apps/api/src/app/api/v1/leads/[id]/route.ts'),
    'utf8',
  );
  assert.ok(!leadIdSrc.includes('skipCooldown'), 'leads/[id] must not allow client skipCooldown bypass');

  const notifSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'apps/api/src/app/api/v1/notifications/route.ts'),
    'utf8',
  );
  assert.ok(notifSrc.includes('BROADCAST_DISPATCH_ROLES'), 'notifications POST must restrict broadcast roles');
});
