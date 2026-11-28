'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { resolveDatabaseTarget } = require('./env-loader');

const packageDir = path.resolve(__dirname, '..');
const { repoRoot, isPostgres, targetDbUrl } = resolveDatabaseTarget({ includeWebEnv: true });

if (isPostgres) {
  console.log(
    '[db:push] Phát hiện cấu hình PostgreSQL (DATABASE_URL/PG_DATABASE_URL). Đang chuyển sang chạy migration PostgreSQL (npm run db:migrate:deploy)...',
  );
  const migrateResult = spawnSync(
    process.execPath,
    [path.join(__dirname, 'migrate-deploy.js')],
    {
      cwd: packageDir,
      stdio: 'inherit',
      env: process.env,
    },
  );
  process.exit(migrateResult.status ?? 1);
}

// Ensure SQLite parent directory exists before invoking Prisma CLI
let sqliteFile = targetDbUrl.startsWith('file://')
  ? targetDbUrl.slice('file://'.length)
  : targetDbUrl.slice('file:'.length);
if (/^\/[a-zA-Z]:/.test(sqliteFile)) {
  sqliteFile = sqliteFile.slice(1);
}
sqliteFile = decodeURIComponent(sqliteFile.split('?')[0] || '');
if (sqliteFile && sqliteFile !== ':memory:') {
  const resolvedSqliteFile = path.isAbsolute(sqliteFile)
    ? sqliteFile
    : path.resolve(packageDir, 'prisma', sqliteFile);
  fs.mkdirSync(path.dirname(resolvedSqliteFile), { recursive: true });
}

const prismaCliJs = path.join(repoRoot, 'node_modules', 'prisma', 'build', 'index.js');
const extraArgs = process.argv.slice(2);
const result = spawnSync(
  process.execPath,
  [prismaCliJs, 'db', 'push', '--schema=prisma', ...extraArgs],
  {
    cwd: packageDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: targetDbUrl,
    },
  },
);

process.exit(result.status ?? 1);
