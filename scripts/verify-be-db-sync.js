'use strict';

/**
 * Full-System BE <-> DB Synchronization Verifier (ToanTrung V2)
 *
 * Usage:
 *   npm run db:sync:verify               # Static + Live DB (Neon PostgreSQL or SQLite) verification
 *   node scripts/verify-be-db-sync.js --static-only   # CI/offline schema, index, client & route parity
 */

const fs = require('node:fs');
const path = require('node:path');
const { resolveDatabaseTarget } = require('../packages/database/scripts/env-loader');

const REPO_ROOT = path.resolve(__dirname, '..');

function maskDbUrlForLog(rawUrl) {
  if (!rawUrl) return '<unset>';
  if (rawUrl.startsWith('file:')) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    const userPart = parsed.username ? `${parsed.username}:***@` : '';
    const portPart = parsed.port ? `:${parsed.port}` : '';
    return `${parsed.protocol}//${userPart}${parsed.hostname}${portPart}${parsed.pathname}`;
  } catch {
    return '<invalid-db-url>';
  }
}

function parsePrismaModels(modelsDir) {
  const tables = new Map();
  const scalarTypes = new Set([
    'Int',
    'BigInt',
    'String',
    'Boolean',
    'DateTime',
    'Float',
    'Decimal',
    'Json',
    'Bytes',
  ]);
  const files = fs
    .readdirSync(modelsDir)
    .filter((f) => f.endsWith('.prisma'))
    .sort();

  for (const file of files) {
    const src = fs.readFileSync(path.join(modelsDir, file), 'utf8').replace(/\r\n/g, '\n');
    const modelRe = /model\s+(\w+)\s*\{([\s\S]*?)\n\}/g;
    let m;
    while ((m = modelRe.exec(src))) {
      const modelName = m[1];
      const body = m[2];
      const mapMatch = body.match(/@@map\("([^"]+)"\)/);
      const tableName = mapMatch ? mapMatch[1] : modelName;
      const cols = [];
      for (const rawLine of body.split('\n')) {
        const line = rawLine.trim();
        if (!line || line.startsWith('//') || line.startsWith('@@')) continue;
        const parts = line.split(/\s+/);
        if (parts.length < 2) continue;
        const fieldName = parts[0];
        const fieldType = parts[1].replace(/[?[\]]/g, '');
        if (!scalarTypes.has(fieldType)) continue;
        const colMap = line.match(/@map\("([^"]+)"\)/);
        cols.push({
          colName: colMap ? colMap[1] : fieldName,
          fieldName,
          fieldType,
        });
      }
      tables.set(tableName, { modelName, file, cols });
    }
  }
  return tables;
}

function verifyDualSchemaParity(repoRoot = REPO_ROOT) {
  const sqliteDir = path.join(repoRoot, 'packages', 'database', 'prisma', 'models');
  const pgDir = path.join(repoRoot, 'packages', 'database', 'prisma-postgres', 'models');

  const sqliteFiles = fs.readdirSync(sqliteDir).filter((f) => f.endsWith('.prisma')).sort();
  const pgFiles = fs.readdirSync(pgDir).filter((f) => f.endsWith('.prisma')).sort();
  const diffs = [];

  const allFiles = new Set([...sqliteFiles, ...pgFiles]);
  for (const file of [...allFiles].sort()) {
    const sPath = path.join(sqliteDir, file);
    const pPath = path.join(pgDir, file);
    if (!fs.existsSync(sPath) || !fs.existsSync(pPath)) {
      diffs.push(`Missing model file on one side: ${file}`);
      continue;
    }
    const sText = fs.readFileSync(sPath, 'utf8').replace(/\r\n/g, '\n');
    const pText = fs.readFileSync(pPath, 'utf8').replace(/\r\n/g, '\n');
    if (sText !== pText) {
      diffs.push(`Model file drift detected in ${file}`);
    }
  }

  const parsedTables = parsePrismaModels(pgDir);
  return {
    ok: diffs.length === 0,
    modelCount: parsedTables.size,
    diffs,
    tables: parsedTables,
  };
}

function extractMigrationIndexes(migDir) {
  const bySignature = new Map();
  const dirs = fs.existsSync(migDir) ? fs.readdirSync(migDir).sort() : [];
  const migrationNames = [];

  for (const dir of dirs) {
    const sqlPath = path.join(migDir, dir, 'migration.sql');
    if (!fs.existsSync(sqlPath)) continue;
    migrationNames.push(dir);
    const sql = fs.readFileSync(sqlPath, 'utf8');
    const re = /CREATE\s+(UNIQUE\s+)?INDEX\s+(?:IF NOT EXISTS\s+)?"([^"]+)"\s+ON\s+"([^"]+)"\s*\(([^)]+)\)/gi;
    let m;
    while ((m = re.exec(sql))) {
      const unique = Boolean(m[1]);
      const name = m[2];
      const table = m[3];
      const cols = m[4]
        .split(',')
        .map((c) => c.replace(/"/g, '').trim())
        .join(', ');
      const sig = `${table}::${unique ? 'UNIQUE' : 'INDEX'}::(${cols})`;
      bySignature.set(sig, { name, table, cols, unique, migration: dir });
    }
  }

  return { migrationNames, bySignature };
}

function verifyMigrationIndexParity(repoRoot = REPO_ROOT) {
  const sqliteMigDir = path.join(repoRoot, 'packages', 'database', 'prisma', 'migrations');
  const pgMigDir = path.join(repoRoot, 'packages', 'database', 'prisma-postgres', 'migrations');

  const sqlite = extractMigrationIndexes(sqliteMigDir);
  const pg = extractMigrationIndexes(pgMigDir);

  const missingInSqlite = [];
  for (const [sig, meta] of pg.bySignature.entries()) {
    if (!sqlite.bySignature.has(sig)) {
      missingInSqlite.push(`${sig} [${meta.name} from ${meta.migration}]`);
    }
  }

  const missingInPg = [];
  for (const [sig, meta] of sqlite.bySignature.entries()) {
    if (!pg.bySignature.has(sig)) {
      missingInPg.push(`${sig} [${meta.name} from ${meta.migration}]`);
    }
  }

  return {
    ok: missingInSqlite.length === 0 && missingInPg.length === 0,
    sqliteIndexCount: sqlite.bySignature.size,
    pgIndexCount: pg.bySignature.size,
    sqliteMigrations: sqlite.migrationNames,
    pgMigrations: pg.migrationNames,
    missingInSqlite,
    missingInPg,
  };
}

function verifyGeneratedClients(repoRoot = REPO_ROOT) {
  let sqliteClientOk = false;
  try {
    const resolved = require.resolve('@prisma/client', {
      paths: [repoRoot, path.join(repoRoot, 'packages', 'database')],
    });
    sqliteClientOk = Boolean(resolved && fs.existsSync(resolved));
  } catch {
    sqliteClientOk = false;
  }

  const pgClientEntry = path.join(
    repoRoot,
    'packages',
    'database',
    'generated',
    'postgres-client',
    'index.js',
  );
  const pgClientOk = fs.existsSync(pgClientEntry);

  return {
    ok: sqliteClientOk && pgClientOk,
    sqliteClientOk,
    pgClientOk,
  };
}

function walkRouteFiles(rootDir) {
  const out = [];
  if (!fs.existsSync(rootDir)) return out;
  for (const ent of fs.readdirSync(rootDir, { withFileTypes: true })) {
    const full = path.join(rootDir, ent.name);
    if (ent.isDirectory()) {
      out.push(...walkRouteFiles(full));
    } else if (ent.name === 'route.ts') {
      out.push(full);
    }
  }
  return out;
}

function verifyWebApiRouteParity(repoRoot = REPO_ROOT) {
  const apiBase = path.join(repoRoot, 'apps', 'api', 'src', 'app', 'api');
  const webBase = path.join(repoRoot, 'apps', 'web', 'src', 'app', 'api');

  const apiRoutes = walkRouteFiles(apiBase);
  const issues = [];

  for (const af of apiRoutes) {
    const rel = path.relative(apiBase, af);
    const wf = path.join(webBase, rel);
    if (!fs.existsSync(wf)) {
      issues.push(`Missing apps/web route re-export for ${rel}`);
      continue;
    }
    const apiTxt = fs.readFileSync(af, 'utf8');
    const webTxt = fs.readFileSync(wf, 'utf8');
    const apiMethods = [
      ...apiTxt.matchAll(
        /export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b|export\s+const\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g,
      ),
    ].map((m) => m[1] || m[2]);
    const webMethods = new Set(
      [...webTxt.matchAll(/\b(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g)].map((m) => m[1]),
    );
    const missingMethods = apiMethods.filter((method) => !webMethods.has(method));
    if (missingMethods.length > 0) {
      issues.push(`Missing HTTP method(s) [${missingMethods.join(', ')}] in web re-export ${rel}`);
    }
  }

  return {
    ok: issues.length === 0,
    totalApiRoutes: apiRoutes.length,
    issues,
  };
}

async function verifyLiveDatabaseState(repoRoot = REPO_ROOT, schemaTables) {
  const target = resolveDatabaseTarget({ repoRoot, includeWebEnv: true });
  const issues = [];

  if (target.isPostgres) {
    const connUrl = target.explicitDirectPostgresUrl || target.explicitPostgresUrl;
    const { PrismaClient } = require(
      path.join(repoRoot, 'packages', 'database', 'generated', 'postgres-client'),
    );
    const prisma = new PrismaClient({ datasources: { db: { url: connUrl } } });
    try {
      const tablesRes = await prisma.$queryRawUnsafe(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
      );
      const colsRes = await prisma.$queryRawUnsafe(
        "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'",
      );
      const idxsRes = await prisma.$queryRawUnsafe(
        "SELECT indexname FROM pg_indexes WHERE schemaname = 'public'",
      );
      let appliedMigs = [];
      try {
        appliedMigs = await prisma.$queryRawUnsafe(
          'SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL',
        );
      } catch {
        issues.push('Live PostgreSQL missing _prisma_migrations tracking table');
      }

      const liveTables = new Set(
        tablesRes.map((r) => r.tablename).filter((t) => t !== '_prisma_migrations'),
      );
      for (const expectedTable of schemaTables.keys()) {
        if (!liveTables.has(expectedTable)) {
          issues.push(`Live PostgreSQL missing table "${expectedTable}"`);
        }
      }

      const liveColsByTable = new Map();
      for (const row of colsRes) {
        if (!liveColsByTable.has(row.table_name)) liveColsByTable.set(row.table_name, new Set());
        liveColsByTable.get(row.table_name).add(row.column_name);
      }
      for (const [tableName, meta] of schemaTables.entries()) {
        const liveCols = liveColsByTable.get(tableName) || new Set();
        for (const col of meta.cols) {
          if (!liveCols.has(col.colName)) {
            issues.push(`Live PostgreSQL missing column "${tableName}.${col.colName}"`);
          }
        }
      }

      const pgMigDir = path.join(repoRoot, 'packages', 'database', 'prisma-postgres', 'migrations');
      const expectedMigNames = fs.existsSync(pgMigDir)
        ? fs
            .readdirSync(pgMigDir)
            .filter((d) => fs.existsSync(path.join(pgMigDir, d, 'migration.sql')))
        : [];
      const appliedSet = new Set(appliedMigs.map((m) => m.migration_name));
      for (const mig of expectedMigNames) {
        if (!appliedSet.has(mig)) {
          issues.push(`Live PostgreSQL has unapplied migration "${mig}"`);
        }
      }

      const hotSqlPath = path.join(
        pgMigDir,
        '20261128000000_0002_postgres_hot_composite_indexes',
        'migration.sql',
      );
      const hotIdxNames = fs.existsSync(hotSqlPath)
        ? [...fs.readFileSync(hotSqlPath, 'utf8').matchAll(/CREATE INDEX IF NOT EXISTS "([^"]+)"/g)].map(
            (m) => m[1],
          )
        : [];
      const liveIdxSet = new Set(idxsRes.map((r) => r.indexname));
      for (const idxName of hotIdxNames) {
        if (!liveIdxSet.has(idxName)) {
          issues.push(`Live PostgreSQL missing hot composite index "${idxName}"`);
        }
      }

      const [roleCount, productCount, userCount] = await Promise.all([
        prisma.role.count(),
        prisma.product.count(),
        prisma.user.count({ where: { deletedAt: null } }),
      ]);
      if (roleCount < 8) {
        issues.push(`Live PostgreSQL expected >= 8 BA roles, found ${roleCount}`);
      }
      if (productCount < 25) {
        issues.push(`Live PostgreSQL expected >= 25 BA products, found ${productCount}`);
      }

      return {
        ok: issues.length === 0,
        provider: 'postgresql',
        targetMasked: maskDbUrlForLog(target.explicitPostgresUrl),
        liveTableCount: liveTables.size,
        appliedMigrationCount: appliedSet.size,
        liveIndexCount: liveIdxSet.size,
        roleCount,
        productCount,
        userCount,
        issues,
      };
    } finally {
      await prisma.$disconnect().catch(() => {});
    }
  }

  // SQLite live inspection
  process.env.DATABASE_URL = target.targetDbUrl;
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient({ datasources: { db: { url: target.targetDbUrl } } });
  try {
    const tablesRes = await prisma.$queryRawUnsafe(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != '_prisma_migrations'",
    );
    const liveTables = new Set(tablesRes.map((r) => r.name));
    for (const expectedTable of schemaTables.keys()) {
      if (!liveTables.has(expectedTable)) {
        issues.push(`Live SQLite missing table "${expectedTable}"`);
      }
    }
    const [roleCount, productCount, userCount] = await Promise.all([
      prisma.role.count(),
      prisma.product.count(),
      prisma.user.count({ where: { deletedAt: null } }),
    ]);
    return {
      ok: issues.length === 0,
      provider: 'sqlite',
      targetMasked: maskDbUrlForLog(target.targetDbUrl),
      liveTableCount: liveTables.size,
      roleCount,
      productCount,
      userCount,
      issues,
    };
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

async function runFullSyncVerification({ staticOnly = false, repoRoot = REPO_ROOT } = {}) {
  const schema = verifyDualSchemaParity(repoRoot);
  const indexes = verifyMigrationIndexParity(repoRoot);
  const clients = verifyGeneratedClients(repoRoot);
  const routes = verifyWebApiRouteParity(repoRoot);
  const live = staticOnly ? null : await verifyLiveDatabaseState(repoRoot, schema.tables);

  const ok =
    schema.ok &&
    indexes.ok &&
    clients.ok &&
    routes.ok &&
    (live === null || live.ok);

  return {
    ok,
    staticOnly,
    schema: { ok: schema.ok, modelCount: schema.modelCount, diffs: schema.diffs },
    indexes,
    clients,
    routes,
    live,
  };
}

async function main() {
  const staticOnly = process.argv.includes('--static-only');
  const result = await runFullSyncVerification({ staticOnly });

  console.log('=== BE <-> DB FULL-SYSTEM SYNC VERIFICATION ===');
  console.log(
    `1. Dual Schema Parity (SQLite <-> PG) : ${result.schema.ok ? 'PASS' : 'FAIL'} (${result.schema.modelCount} models)`,
  );
  if (!result.schema.ok) console.error('   Diffs:', result.schema.diffs);

  console.log(
    `2. Migration Index Parity             : ${result.indexes.ok ? 'PASS' : 'FAIL'} (SQLite=${result.indexes.sqliteIndexCount}, PG=${result.indexes.pgIndexCount})`,
  );
  if (!result.indexes.ok) {
    console.error('   Missing in SQLite:', result.indexes.missingInSqlite);
    console.error('   Missing in PG    :', result.indexes.missingInPg);
  }

  console.log(
    `3. Prisma Clients Generated           : ${result.clients.ok ? 'PASS' : 'FAIL'} (sqlite=${result.clients.sqliteClientOk}, postgres=${result.clients.pgClientOk})`,
  );

  console.log(
    `4. Web <-> API Route Parity           : ${result.routes.ok ? 'PASS' : 'FAIL'} (${result.routes.totalApiRoutes} routes)`,
  );
  if (!result.routes.ok) console.error('   Issues:', result.routes.issues);

  if (result.live) {
    console.log(
      `5. Live DB Sync (${result.live.provider.padEnd(10)})      : ${result.live.ok ? 'PASS' : 'FAIL'} -> ${result.live.targetMasked}`,
    );
    console.log(
      `   Tables=${result.live.liveTableCount} | Roles=${result.live.roleCount} | Products=${result.live.productCount} | Users=${result.live.userCount}`,
    );
    if (!result.live.ok) console.error('   Live issues:', result.live.issues);
  } else {
    console.log('5. Live DB Sync                       : SKIPPED (--static-only)');
  }

  if (!result.ok) {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[db:sync:verify] LỖI:', err);
    process.exitCode = 1;
  });
}

module.exports = {
  maskDbUrlForLog,
  parsePrismaModels,
  verifyDualSchemaParity,
  verifyMigrationIndexParity,
  verifyGeneratedClients,
  verifyWebApiRouteParity,
  verifyLiveDatabaseState,
  runFullSyncVerification,
};
