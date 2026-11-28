'use strict';

const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '../../..');

function toSqliteFileUrl(filePath) {
  const norm = filePath.replace(/\\/g, '/');
  return norm.startsWith('/') ? `file://${norm}` : `file:${norm}`;
}

function parseEnvContent(rawText) {
  const result = {};
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const lines = cleaned.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;

    const key = line.slice(0, eqIdx).trim().replace(/^export\s+/, '');
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    } else if (value.startsWith('"')) {
      const endQuote = value.indexOf('"', 1);
      if (endQuote !== -1) value = value.slice(1, endQuote);
    } else if (value.startsWith("'")) {
      const endQuote = value.indexOf("'", 1);
      if (endQuote !== -1) value = value.slice(1, endQuote);
    } else {
      const hashIdx = value.indexOf(' #');
      if (hashIdx !== -1) value = value.slice(0, hashIdx).trim();
    }

    result[key] = value;
  }

  return result;
}

function loadEnvFilesIfUnset(filePaths, targetEnv = process.env) {
  const loadedFiles = [];
  for (const filePath of filePaths) {
    if (!filePath || !fs.existsSync(filePath)) continue;
    try {
      const parsed = parseEnvContent(fs.readFileSync(filePath, 'utf8'));
      for (const [key, value] of Object.entries(parsed)) {
        if (targetEnv[key] === undefined) {
          targetEnv[key] = value;
        }
      }
      loadedFiles.push(filePath);
    } catch {
      // Ignore unreadable local env file
    }
  }
  return loadedFiles;
}

function loadWorkspaceEnv(options = {}) {
  const repoRoot = options.repoRoot || REPO_ROOT;
  const targetEnv = options.env || process.env;
  const includeWebEnv = options.includeWebEnv === true;
  const nodeEnv = (targetEnv.NODE_ENV || '').trim().toLowerCase();

  // In test/CI/production when DATABASE_URL is already explicitly injected by the host/test runner,
  // avoid silently importing untracked local developer .env files.
  if (
    !options.force &&
    (nodeEnv === 'test' || (nodeEnv === 'production' && Boolean(targetEnv.DATABASE_URL)))
  ) {
    return [];
  }

  const candidates = includeWebEnv
    ? [
        path.join(repoRoot, 'apps', 'web', '.env.local'),
        path.join(repoRoot, 'apps', 'web', '.env'),
        path.join(repoRoot, '.env.local'),
        path.join(repoRoot, '.env'),
        path.join(repoRoot, 'packages', 'database', '.env'),
      ]
    : [
        path.join(repoRoot, '.env.local'),
        path.join(repoRoot, '.env'),
        path.join(repoRoot, 'packages', 'database', '.env'),
      ];

  return loadEnvFilesIfUnset(candidates, targetEnv);
}

const DEFAULT_SQLITE_SHORTHANDS = new Set([
  './independent_v2.db',
  'independent_v2.db',
  './dev.db',
  'dev.db',
  './prisma/independent_v2.db',
  'prisma/independent_v2.db',
  './prisma/dev.db',
  'prisma/dev.db',
  './packages/database/prisma/independent_v2.db',
  'packages/database/prisma/independent_v2.db',
  './packages/database/prisma/dev.db',
  'packages/database/prisma/dev.db',
]);

function normalizeSqliteDatabaseUrl(rawUrl, repoRoot = REPO_ROOT) {
  const defaultDbFile = path.resolve(repoRoot, 'packages', 'database', 'prisma', 'independent_v2.db');
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';

  if (!trimmed) {
    return toSqliteFileUrl(defaultDbFile);
  }

  if (/^postgres(ql)?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  if (!trimmed.startsWith('file:')) {
    return trimmed;
  }

  const queryIdx = trimmed.indexOf('?');
  const basePart = queryIdx === -1 ? trimmed : trimmed.slice(0, queryIdx);
  const queryPart = queryIdx === -1 ? '' : trimmed.slice(queryIdx);
  const rawFilePart = basePart.startsWith('file://')
    ? basePart.slice('file://'.length)
    : basePart.slice('file:'.length);

  if (!rawFilePart || rawFilePart === ':memory:') {
    return trimmed;
  }

  const normalizedSlashes = rawFilePart.replace(/\\/g, '/');
  if (DEFAULT_SQLITE_SHORTHANDS.has(normalizedSlashes)) {
    return `${toSqliteFileUrl(defaultDbFile)}${queryPart}`;
  }

  if (
    normalizedSlashes.startsWith('./packages/database/') ||
    normalizedSlashes.startsWith('packages/database/')
  ) {
    const resolvedFromRoot = path.resolve(repoRoot, normalizedSlashes);
    return `${toSqliteFileUrl(resolvedFromRoot)}${queryPart}`;
  }

  return trimmed;
}

function resolveDatabaseTarget(options = {}) {
  const repoRoot = options.repoRoot || REPO_ROOT;
  const env = options.env || process.env;
  const callerHasExplicitDbUrl =
    typeof env.DATABASE_URL === 'string' && env.DATABASE_URL.trim().length > 0;
  if (options.loadEnv !== false && !callerHasExplicitDbUrl) {
    loadWorkspaceEnv({
      repoRoot,
      env,
      includeWebEnv: options.includeWebEnv === true,
      force: options.forceLoadEnv === true,
    });
  }

  const callerForcesSqlite =
    typeof env.DATABASE_URL === 'string' &&
    /^file:/i.test(env.DATABASE_URL.trim()) &&
    env.USE_POSTGRES_TRIAL !== '1';

  const explicitDirectPostgresUrl = callerForcesSqlite
    ? null
    : env.DIRECT_URL && /^postgres(ql)?:\/\//i.test(env.DIRECT_URL.trim())
      ? env.DIRECT_URL.trim()
      : env.PG_DIRECT_URL && /^postgres(ql)?:\/\//i.test(env.PG_DIRECT_URL.trim())
        ? env.PG_DIRECT_URL.trim()
        : null;

  const explicitPostgresUrl = callerForcesSqlite
    ? null
    : env.USE_POSTGRES_TRIAL === '1' &&
        env.PG_DATABASE_URL &&
        /^postgres(ql)?:\/\//i.test(env.PG_DATABASE_URL.trim())
      ? env.PG_DATABASE_URL.trim()
      : env.DATABASE_URL && /^postgres(ql)?:\/\//i.test(env.DATABASE_URL.trim())
        ? env.DATABASE_URL.trim()
        : null;

  const targetDbUrl =
    explicitPostgresUrl || normalizeSqliteDatabaseUrl(env.DATABASE_URL, repoRoot);

  return {
    repoRoot,
    isPostgres: Boolean(explicitPostgresUrl),
    explicitPostgresUrl,
    explicitDirectPostgresUrl,
    targetDbUrl,
  };
}

module.exports = {
  REPO_ROOT,
  toSqliteFileUrl,
  parseEnvContent,
  loadEnvFilesIfUnset,
  loadWorkspaceEnv,
  normalizeSqliteDatabaseUrl,
  resolveDatabaseTarget,
};
