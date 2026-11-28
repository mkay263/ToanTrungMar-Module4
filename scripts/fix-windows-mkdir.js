'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  loadWorkspaceEnv,
  normalizeSqliteDatabaseUrl,
} = require('../packages/database/scripts/env-loader');

const repoRoot = path.resolve(__dirname, '..');

// Load workspace .env files (apps/web/.env.local -> apps/web/.env -> root .env.local -> root .env)
// BEFORE setting any SQLite fallback so PostgreSQL/Neon DATABASE_URL in .env is NEVER clobbered.
loadWorkspaceEnv({ repoRoot, includeWebEnv: true });

// Ensure local SQLite shorthand DATABASE_URL is normalized to an absolute path before Next.js/Prisma initializes.
const hasPostgresUrl =
  (process.env.USE_POSTGRES_TRIAL === '1' &&
    /^postgres(ql)?:\/\//i.test((process.env.PG_DATABASE_URL || '').trim())) ||
  /^postgres(ql)?:\/\//i.test((process.env.DATABASE_URL || '').trim());

if (!hasPostgresUrl) {
  const rawDbUrl = (process.env.DATABASE_URL || '').trim();
  if (rawDbUrl) {
    process.env.DATABASE_URL = normalizeSqliteDatabaseUrl(rawDbUrl, repoRoot);
  } else if (
    process.env.NODE_ENV !== 'production' ||
    process.env.NEXT_PHASE === 'phase-production-build'
  ) {
    process.env.DATABASE_URL = normalizeSqliteDatabaseUrl('', repoRoot);
  }
}

// Only apply mkdir patch on Windows to prevent transient EPERM/EEXIST collisions in Windows sandbox.
// On Linux/POSIX systems (like Render, Docker, CI), keep native fast asynchronous filesystem calls.
if (process.platform === 'win32') {
  const origMkdirSync = fs.mkdirSync.bind(fs);
  const origMkdir = fs.mkdir.bind(fs);
  const origPromisesMkdir = fs.promises.mkdir.bind(fs.promises);

  function ensureDirSyncSafe(targetPath, options) {
    const resolved = path.resolve(String(targetPath));
    if (fs.existsSync(resolved)) {
      return undefined;
    }
    const isRecursive =
      options && typeof options === 'object' ? Boolean(options.recursive) : false;
    if (isRecursive) {
      const parent = path.dirname(resolved);
      if (parent !== resolved && !fs.existsSync(parent)) {
        ensureDirSyncSafe(parent, options);
      }
    }
    try {
      return origMkdirSync(resolved, options);
    } catch (err) {
      if (err && (err.code === 'EEXIST' || err.code === 'EPERM') && fs.existsSync(resolved)) {
        return undefined;
      }
      throw err;
    }
  }

  fs.mkdirSync = function patchedMkdirSync(targetPath, options) {
    return ensureDirSyncSafe(targetPath, options);
  };

  fs.mkdir = function patchedMkdir(targetPath, options, callback) {
    const cb = typeof options === 'function' ? options : callback;
    const opts = typeof options === 'function' ? undefined : options;
    try {
      const res = ensureDirSyncSafe(targetPath, opts);
      if (cb) process.nextTick(() => cb(null, res));
    } catch (err) {
      if (cb) process.nextTick(() => cb(err));
    }
  };

  fs.promises.mkdir = async function patchedPromisesMkdir(targetPath, options) {
    return ensureDirSyncSafe(targetPath, options);
  };
}

