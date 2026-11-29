'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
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

const { validateStartupEnv, assertStartupEnvOrThrow } = require('../config/env-validator.ts');

const STRONG_SECRET = 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2';

test('ENV-01: Accepts valid development configuration with SQLite', () => {
  const res = validateStartupEnv({
    NODE_ENV: 'development',
    DATABASE_URL: 'file:./independent_v2.db',
    PORT: '3000',
  });
  assert.equal(res.ok, true);
  assert.equal(res.environment, 'development');
  assert.equal(res.databaseDriver, 'sqlite');
  assert.equal(res.errors.length, 0);
});

test('ENV-02: Accepts valid production configuration with PostgreSQL & strong secrets', () => {
  const res = validateStartupEnv({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/toantrung',
    SESSION_SECRET: STRONG_SECRET,
    VAULT_MASTER_KEY: STRONG_SECRET,
    WEBHOOK_SECRET: STRONG_SECRET,
    PUBLIC_WEBHOOK_BASE_URL: 'https://crm.toantrung.vn',
    PORT: '10000',
    SKIP_SEED_ACCOUNTS: 'true',
  });
  assert.equal(res.ok, true);
  assert.equal(res.databaseDriver, 'postgresql');
  assert.equal(res.errors.length, 0);
  assert.equal(res.warnings.length, 0);
});

test('ENV-03: Rejects missing or weak SESSION_SECRET in production', () => {
  const res = validateStartupEnv({
    NODE_ENV: 'production',
    DATABASE_URL: 'file:/data/prod.db',
    SESSION_SECRET: 'short',
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes('SESSION_SECRET')));
});

test('ENV-04: Rejects missing DATABASE_URL in production', () => {
  const res = validateStartupEnv({
    NODE_ENV: 'production',
    SESSION_SECRET: STRONG_SECRET,
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes('DATABASE_URL')));
});

test('ENV-05: Rejects unsupported DATABASE_URL protocol', () => {
  const res = validateStartupEnv({
    NODE_ENV: 'development',
    DATABASE_URL: 'mysql://root:pass@localhost/db',
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes('DATABASE_URL')));
});

test('ENV-06: Rejects invalid PORT and invalid PUBLIC_WEBHOOK_BASE_URL', () => {
  const res = validateStartupEnv({
    NODE_ENV: 'development',
    DATABASE_URL: 'file:./dev.db',
    PORT: '99999',
    PUBLIC_WEBHOOK_BASE_URL: 'ftp://invalid.example.com',
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes('PORT')));
  assert.ok(res.errors.some((e) => e.includes('PUBLIC_WEBHOOK_BASE_URL')));
});

test('ENV-07: Blocks leaking sensitive secrets via NEXT_PUBLIC_* variables', () => {
  const res = validateStartupEnv({
    NODE_ENV: 'development',
    DATABASE_URL: 'file:./dev.db',
    NEXT_PUBLIC_GEMINI_API_KEY: 'AIza-secret-should-never-be-public',
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes('NEXT_PUBLIC_GEMINI_API_KEY')));
  assert.throws(() => assertStartupEnvOrThrow({
    NODE_ENV: 'development',
    DATABASE_URL: 'file:./dev.db',
    NEXT_PUBLIC_SESSION_SECRET: 'leaked',
  }), /INVALID_STARTUP_ENV/);
});

test('ENV-08: Emits non-fatal warning when VAULT_MASTER_KEY is omitted in production', () => {
  const res = validateStartupEnv({
    NODE_ENV: 'production',
    DATABASE_URL: 'file:/data/prod.db',
    SESSION_SECRET: STRONG_SECRET,
  });
  assert.equal(res.ok, true);
  assert.ok(res.warnings.some((w) => w.includes('VAULT_MASTER_KEY')));
});

test('ENV-09: Emits non-fatal warnings when WEBHOOK_SECRET or PUBLIC_WEBHOOK_BASE_URL is omitted in production', () => {
  const res = validateStartupEnv({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/toantrung',
    SESSION_SECRET: STRONG_SECRET,
    VAULT_MASTER_KEY: STRONG_SECRET,
  });
  assert.equal(res.ok, true);
  assert.ok(res.warnings.some((w) => w.includes('WEBHOOK_SECRET')));
  assert.ok(res.warnings.some((w) => w.includes('PUBLIC_WEBHOOK_BASE_URL')));
});
