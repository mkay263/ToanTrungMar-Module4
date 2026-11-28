'use strict';

/**
 * Regression Suite: Fresh-Clone Setup, Env Precedence & Auth Login Flow
 * Verifies every root cause that previously blocked other developers from logging into V2:
 * 1. Canonical SQLite URL normalization (including legacy .env.example relative path)
 * 2. Monorepo .env precedence (apps/web/.env.local -> apps/web/.env -> root .env) without clobbering PostgreSQL URLs
 * 3. db:push script succeeds cleanly on an empty database without pre-existing .env files
 * 4. .env.example defaults do not point to nested SQLite paths or silently block demo account seeding
 * 5. Unseeded (0-user) DB returns actionable 503 NO_USERS_PROVISIONED instead of confusing 401
 * 6. Full login -> Set-Cookie (HTTP + comma-separated HTTPS proxy) -> /api/v1/auth/me roundtrip
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const { spawnSync } = require('node:child_process');
const ts = require('typescript');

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

const V2_ROOT = path.resolve(__dirname, '../../../../..');
const {
  normalizeSqliteDatabaseUrl,
  loadWorkspaceEnv,
  resolveDatabaseTarget,
} = require(path.join(V2_ROOT, 'packages/database/scripts/env-loader.js'));

function safeRm(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 });
  } catch {
    // Ignore transient Windows file lock on temp dir cleanup
  }
}

test('FRESH-01: normalizeSqliteDatabaseUrl resolves all local shorthands to canonical DB path and preserves PG & absolute paths', () => {
  const expectedSuffix = '/packages/database/prisma/independent_v2.db';

  for (const input of [
    '',
    'file:./independent_v2.db',
    'file:./dev.db',
    'file:./packages/database/prisma/independent_v2.db',
    'file:packages/database/prisma/independent_v2.db',
    'file:./prisma/independent_v2.db',
  ]) {
    const resolved = normalizeSqliteDatabaseUrl(input, V2_ROOT);
    assert.ok(
      resolved.endsWith(expectedSuffix),
      `Expected "${input}" to resolve to *${expectedSuffix}, got "${resolved}"`,
    );
    assert.equal(
      resolved.includes('packages/database/prisma/packages/database/prisma'),
      false,
      `Must never produce nested prisma path for "${input}"`,
    );
  }

  const pgUrl = 'postgresql://user:pass@ep-demo-pooler.aws.neon.tech/neondb?sslmode=require';
  assert.equal(normalizeSqliteDatabaseUrl(pgUrl, V2_ROOT), pgUrl);

  const prodDiskUrl = 'file:/data/independent_v2.db';
  assert.equal(normalizeSqliteDatabaseUrl(prodDiskUrl, V2_ROOT), prodDiskUrl);
});

test('FRESH-02: loadWorkspaceEnv shares repo-root .env and preserves apps/web/.env.local PostgreSQL URL without clobbering', (t) => {
  const fakeRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-env-prec-'));
  t.after(() => safeRm(fakeRepo));

  fs.mkdirSync(path.join(fakeRepo, 'apps', 'web'), { recursive: true });
  fs.mkdirSync(path.join(fakeRepo, 'packages', 'database', 'prisma'), { recursive: true });

  fs.writeFileSync(
    path.join(fakeRepo, '.env'),
    'DATABASE_URL="file:./packages/database/prisma/independent_v2.db"\nSESSION_SECRET="root-env-secret-value-at-least-32-chars"\n',
    'utf8',
  );
  fs.writeFileSync(
    path.join(fakeRepo, 'apps', 'web', '.env.local'),
    'DATABASE_URL="postgresql://neon_user:secret@host.neon.tech/neondb?sslmode=require"\n',
    'utf8',
  );

  // Case A: Web runtime loads apps/web/.env.local first (Postgres wins!) + inherits SESSION_SECRET from root .env
  const webEnv = { NODE_ENV: 'development' };
  const webTarget = resolveDatabaseTarget({
    repoRoot: fakeRepo,
    env: webEnv,
    includeWebEnv: true,
    forceLoadEnv: true,
  });
  assert.equal(webTarget.isPostgres, true);
  assert.equal(
    webTarget.targetDbUrl,
    'postgresql://neon_user:secret@host.neon.tech/neondb?sslmode=require',
  );
  assert.equal(webEnv.SESSION_SECRET, 'root-env-secret-value-at-least-32-chars');

  // Case B: Shell-provided DATABASE_URL is never overwritten by .env files
  const shellEnv = { NODE_ENV: 'development', DATABASE_URL: 'file:/custom/override.db' };
  loadWorkspaceEnv({ repoRoot: fakeRepo, env: shellEnv, includeWebEnv: true, force: true });
  assert.equal(shellEnv.DATABASE_URL, 'file:/custom/override.db');

  // Case C: Root .env broken shorthand normalizes to canonical SQLite DB path for DB scripts
  const cliEnv = { NODE_ENV: 'development' };
  const cliTarget = resolveDatabaseTarget({
    repoRoot: fakeRepo,
    env: cliEnv,
    includeWebEnv: false,
    forceLoadEnv: true,
  });
  assert.equal(cliTarget.isPostgres, false);
  assert.ok(cliTarget.targetDbUrl.endsWith('/packages/database/prisma/independent_v2.db'));
});

test('FRESH-03: .env.example uses canonical SQLite URL and does not silently block local db:seed:demo', () => {
  const exampleText = fs.readFileSync(path.join(V2_ROOT, '.env.example'), 'utf8');
  assert.match(exampleText, /^DATABASE_URL="file:\.\/independent_v2\.db"/m);
  assert.equal(
    exampleText.includes('DATABASE_URL="file:./packages/database/prisma/independent_v2.db"'),
    false,
    '.env.example must not contain the broken nested-resolution SQLite path',
  );
  assert.match(exampleText, /^SKIP_SEED_ACCOUNTS="false"/m);
});

test('FRESH-04: End-to-end fresh SQLite db:push -> unseeded 503 NO_USERS_PROVISIONED -> db:seed:demo -> login & session cookie check', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-fresh-login-'));
  const tmpDbPath = path.join(tmpDir, 'fresh_clone.db').replace(/\\/g, '/');
  const tmpDbUrl = tmpDbPath.startsWith('/') ? `file://${tmpDbPath}` : `file:${tmpDbPath}`;
  const tmpStorage = path.join(tmpDir, 'storage');

  t.after(() => safeRm(tmpDir));

  // 1. Run db-push.js against brand-new SQLite path (simulating fresh clone)
  const pushRes = spawnSync(
    process.execPath,
    [path.join(V2_ROOT, 'packages/database/scripts/db-push.js'), '--skip-generate'],
    {
      cwd: path.join(V2_ROOT, 'packages/database'),
      env: {
        ...process.env,
        NODE_ENV: 'development',
        DATABASE_URL: tmpDbUrl,
        USE_POSTGRES_TRIAL: '0',
        PG_DATABASE_URL: '',
      },
      encoding: 'utf8',
    },
  );
  assert.equal(
    pushRes.status,
    0,
    `db-push.js failed on fresh SQLite DB:\nSTDOUT: ${pushRes.stdout}\nSTDERR: ${pushRes.stderr}`,
  );
  assert.ok(fs.existsSync(tmpDbPath), 'Fresh SQLite DB file must be created by db-push.js');

  // 2. Run catalog-only seed (0 users) -> verify login returns actionable 503 NO_USERS_PROVISIONED
  const catalogRes = spawnSync(
    process.execPath,
    [path.join(V2_ROOT, 'packages/database/scripts/seed.js'), '--catalog-only'],
    {
      cwd: path.join(V2_ROOT, 'packages/database'),
      env: {
        ...process.env,
        NODE_ENV: 'development',
        DATABASE_URL: tmpDbUrl,
        USE_POSTGRES_TRIAL: '0',
        PG_DATABASE_URL: '',
      },
      encoding: 'utf8',
    },
  );
  assert.equal(catalogRes.status, 0, `seed --catalog-only failed: ${catalogRes.stderr}`);
  assert.ok(
    catalogRes.stdout.includes('npm run db:seed:demo'),
    'Catalog seed with 0 users must print clear instruction to run npm run db:seed:demo',
  );

  // Run login + /auth/me verification in an isolated child Node process bound to tmpDbUrl
  // so it does not interfere with any singleton PrismaClient in other tests.
  const verifyScript = `
    const assert = require('node:assert/strict');
    const fs = require('node:fs');
    const path = require('node:path');
    const Module = require('node:module');
    const ts = require('typescript');

    require.extensions['.ts'] = function (mod, filename) {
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

    const V2_ROOT = ${JSON.stringify(V2_ROOT)};
    const origResolve = Module._resolveFilename;
    Module._resolveFilename = function (request, parent, isMain, options) {
      if (request === '@toantrung/contracts') {
        return path.join(V2_ROOT, 'packages/contracts/src/common/index.ts');
      }
      if (request.startsWith('@toantrung/contracts/')) {
        return path.join(V2_ROOT, 'packages/contracts/src', request.slice('@toantrung/contracts/'.length), 'index.ts');
      }
      if (request === '@toantrung/database') {
        return path.join(V2_ROOT, 'packages/database/src/index.ts');
      }
      try {
        return origResolve.call(this, request, parent, isMain, options);
      } catch (err) {
        if (request.startsWith('.') && parent && parent.filename) {
          const tsFile = path.resolve(path.dirname(parent.filename), request + '.ts');
          if (fs.existsSync(tsFile)) return tsFile;
          const idxFile = path.resolve(path.dirname(parent.filename), request, 'index.ts');
          if (fs.existsSync(idxFile)) return idxFile;
        }
        throw err;
      }
    };

    const { POST: loginPost } = require(path.join(V2_ROOT, 'apps/api/src/app/api/v1/auth/login/route.ts'));
    const { GET: meGet } = require(path.join(V2_ROOT, 'apps/api/src/app/api/v1/auth/me/route.ts'));
    const { prisma } = require('@toantrung/database');

    (async () => {
      try {
        if (process.env.PHASE === 'unseeded') {
          const res = await loginPost(new Request('http://localhost:3000/api/v1/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier: 'admin@toantrung.vn', password: 'ToanTrung@2026' }),
          }));
          const body = await res.json();
          assert.equal(res.status, 503);
          assert.equal(body.error.code, 'NO_USERS_PROVISIONED');
          assert.ok(body.error.message.includes('db:seed:demo'));
        } else if (process.env.PHASE === 'seeded') {
          // HTTP localhost login -> cookie must NOT have Secure flag
          const httpRes = await loginPost(new Request('http://localhost:3000/api/v1/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier: 'admin@toantrung.vn', password: 'ToanTrung@2026' }),
          }));
          const httpBody = await httpRes.json();
          assert.equal(httpRes.status, 200, 'Expected 200 login on seeded fresh DB, got: ' + JSON.stringify(httpBody));
          assert.equal(httpBody.data.user.email, 'admin@toantrung.vn');
          const setCookie = httpRes.headers.get('set-cookie') || '';
          assert.ok(setCookie.includes('tt_v2_indep_session='), 'Login must set session cookie');
          assert.equal(/;\\s*secure\\b/i.test(setCookie), false, 'HTTP localhost cookie must not set Secure flag');

          // Extract cookie token and verify /api/v1/auth/me?optional=1 recognizes session
          const cookiePair = setCookie.split(';')[0];
          const meRes = await meGet(new Request('http://localhost:3000/api/v1/auth/me?optional=1', {
            headers: { Cookie: cookiePair },
          }));
          const meBody = await meRes.json();
          assert.equal(meRes.status, 200);
          assert.equal(meBody.data.authenticated, true);
          assert.equal(meBody.data.user.email, 'admin@toantrung.vn');

          // Comma-separated x-forwarded-proto: https, http -> must set Secure flag
          const httpsRes = await loginPost(new Request('http://localhost:3000/api/v1/auth/login', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-forwarded-proto': 'https, http',
            },
            body: JSON.stringify({ identifier: 'admin', password: 'ToanTrung@2026' }),
          }));
          assert.equal(httpsRes.status, 200);
          const httpsCookie = httpsRes.headers.get('set-cookie') || '';
          assert.equal(/;\\s*secure\\b/i.test(httpsCookie), true, 'HTTPS proxy login must set Secure flag');
        }
      } finally {
        await prisma.$disconnect().catch(() => {});
      }
    })().catch((err) => {
      console.error(err);
      process.exit(1);
    });
  `;

  const unseededCheck = spawnSync(process.execPath, ['-e', verifyScript], {
    cwd: V2_ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      DATABASE_URL: tmpDbUrl,
      USE_POSTGRES_TRIAL: '0',
      PG_DATABASE_URL: '',
      STORAGE_ROOT: tmpStorage,
      PHASE: 'unseeded',
    },
    encoding: 'utf8',
  });
  assert.equal(
    unseededCheck.status,
    0,
    `Unseeded login check failed:\nSTDOUT: ${unseededCheck.stdout}\nSTDERR: ${unseededCheck.stderr}`,
  );

  // 3. Run demo seed -> verify full login + Set-Cookie + /api/v1/auth/me succeeds!
  const demoSeedRes = spawnSync(
    process.execPath,
    [path.join(V2_ROOT, 'packages/database/scripts/seed.js'), '--demo'],
    {
      cwd: path.join(V2_ROOT, 'packages/database'),
      env: {
        ...process.env,
        NODE_ENV: 'development',
        DATABASE_URL: tmpDbUrl,
        USE_POSTGRES_TRIAL: '0',
        PG_DATABASE_URL: '',
        STORAGE_ROOT: tmpStorage,
        SKIP_SEED_ACCOUNTS: 'false',
        SEED_DEV_PASSWORD: '',
      },
      encoding: 'utf8',
    },
  );
  assert.equal(demoSeedRes.status, 0, `seed --demo failed: ${demoSeedRes.stderr}`);

  const seededCheck = spawnSync(process.execPath, ['-e', verifyScript], {
    cwd: V2_ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      DATABASE_URL: tmpDbUrl,
      USE_POSTGRES_TRIAL: '0',
      PG_DATABASE_URL: '',
      STORAGE_ROOT: tmpStorage,
      PHASE: 'seeded',
    },
    encoding: 'utf8',
  });
  assert.equal(
    seededCheck.status,
    0,
    `Seeded login & session check failed:\nSTDOUT: ${seededCheck.stdout}\nSTDERR: ${seededCheck.stderr}`,
  );
});
