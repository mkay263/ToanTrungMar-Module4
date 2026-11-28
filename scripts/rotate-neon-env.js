'use strict';

/**
 * Interactive local helper to safely rotate Neon PostgreSQL credentials into apps/web/.env.local
 * without ever echoing or pasting the password into chat/logs.
 *
 * Usage:
 *   npm run db:rotate-neon
 */

const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');

const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_ENV_LOCAL_PATH = path.join(REPO_ROOT, 'apps', 'web', '.env.local');

function maskPostgresUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    const userPart = parsed.username ? `${parsed.username}:***@` : '';
    const portPart = parsed.port ? `:${parsed.port}` : '';
    return `${parsed.protocol}//${userPart}${parsed.hostname}${portPart}${parsed.pathname}`;
  } catch {
    return '<invalid-postgres-url>';
  }
}

function normalizeNeonPooledUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim().replace(/^['"]|['"]$/g, '');
  if (!/^postgres(ql)?:\/\//i.test(trimmed)) {
    throw new Error('Chuỗi kết nối phải bắt đầu bằng postgresql:// hoặc postgres://');
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Định dạng URL PostgreSQL không hợp lệ.');
  }
  if (!parsed.hostname || !parsed.password) {
    throw new Error('Chuỗi kết nối phải có đầy đủ host và mật khẩu mới.');
  }
  if (!parsed.searchParams.get('sslmode')) {
    parsed.searchParams.set('sslmode', 'require');
  }
  if (parsed.hostname.includes('-pooler') && !parsed.searchParams.get('pgbouncer')) {
    parsed.searchParams.set('pgbouncer', 'true');
  }
  if (!parsed.searchParams.get('connect_timeout')) {
    parsed.searchParams.set('connect_timeout', '15');
  }
  return parsed.toString();
}

function deriveDirectUrlFromPooled(pooledUrl, explicitDirectUrl) {
  const directTrimmed = String(explicitDirectUrl || '').trim().replace(/^['"]|['"]$/g, '');
  if (directTrimmed) {
    if (!/^postgres(ql)?:\/\//i.test(directTrimmed)) {
      throw new Error('DIRECT_URL phải bắt đầu bằng postgresql:// hoặc postgres://');
    }
    const parsedDirect = new URL(directTrimmed);
    if (!parsedDirect.searchParams.get('sslmode')) {
      parsedDirect.searchParams.set('sslmode', 'require');
    }
    parsedDirect.searchParams.delete('pgbouncer');
    return parsedDirect.toString();
  }

  const parsed = new URL(pooledUrl);
  parsed.hostname = parsed.hostname.replace(/-pooler(?=\.)/, '');
  parsed.searchParams.delete('pgbouncer');
  parsed.searchParams.delete('connect_timeout');
  if (!parsed.searchParams.get('sslmode')) {
    parsed.searchParams.set('sslmode', 'require');
  }
  return parsed.toString();
}

function upsertNeonEnvFile(envFilePath, { pooledUrl, directUrl }) {
  const managedKeys = new Set([
    'USE_POSTGRES_TRIAL',
    'DATABASE_URL',
    'PG_DATABASE_URL',
    'DIRECT_URL',
  ]);

  const preservedLines = [];
  if (fs.existsSync(envFilePath)) {
    const existingLines = fs.readFileSync(envFilePath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
    for (const line of existingLines) {
      const trimmed = line.trim();
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx > 0 && !trimmed.startsWith('#')) {
        const key = trimmed.slice(0, eqIdx).trim().replace(/^export\s+/, '');
        if (managedKeys.has(key)) continue;
      }
      if (trimmed === '# Local Neon PostgreSQL (gitignored - NEVER commit)') continue;
      if (trimmed.length > 0 || preservedLines.length > 0) {
        preservedLines.push(line);
      }
    }
    while (preservedLines.length > 0 && preservedLines[preservedLines.length - 1].trim() === '') {
      preservedLines.pop();
    }
  }

  const neonBlock = [
    '# Local Neon PostgreSQL (gitignored - NEVER commit)',
    'USE_POSTGRES_TRIAL=1',
    `DATABASE_URL="${pooledUrl}"`,
    `PG_DATABASE_URL="${pooledUrl}"`,
    `DIRECT_URL="${directUrl}"`,
  ];

  const finalLines =
    preservedLines.length > 0 ? [...neonBlock, '', ...preservedLines, ''] : [...neonBlock, ''];
  fs.mkdirSync(path.dirname(envFilePath), { recursive: true });
  fs.writeFileSync(envFilePath, finalLines.join('\n'), 'utf8');
  return envFilePath;
}

function promptMaskedInput(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.question(question, (ans) => {
        rl.close();
        resolve(ans.trim());
      });
      return;
    }

    process.stdout.write(question);
    const stdin = process.stdin;
    const wasRaw = Boolean(stdin.isRaw);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    let value = '';
    const cleanup = () => {
      stdin.removeListener('data', onData);
      stdin.setRawMode(wasRaw);
      stdin.pause();
    };

    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\u0003') {
          cleanup();
          process.stdout.write('\n');
          reject(new Error('Đã hủy thao tác xoay mật khẩu Neon.'));
          return;
        }
        if (ch === '\r' || ch === '\n') {
          cleanup();
          process.stdout.write('\n');
          resolve(value.trim());
          return;
        }
        if (ch === '\u007f' || ch === '\b') {
          if (value.length > 0) {
            value = value.slice(0, -1);
            process.stdout.write('\b \b');
          }
          continue;
        }
        value += ch;
        process.stdout.write('*');
      }
    };

    stdin.on('data', onData);
  });
}

async function verifyNeonConnection(pooledUrl) {
  const pgClientPath = path.join(REPO_ROOT, 'packages', 'database', 'generated', 'postgres-client');
  if (!fs.existsSync(pgClientPath)) {
    throw new Error(
      'Chưa có generated/postgres-client. Vui lòng chạy "npm run db:generate" trước rồi thử lại.',
    );
  }
  const { PrismaClient } = require(pgClientPath);
  const prisma = new PrismaClient({
    datasources: { db: { url: pooledUrl } },
  });
  try {
    const start = Date.now();
    await prisma.$queryRawUnsafe('SELECT 1 AS ok');
    const userCount = await prisma.user.count({ where: { deletedAt: null } });
    return { latencyMs: Date.now() - start, userCount };
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

async function main() {
  console.log('=== Xoay mật khẩu Neon PostgreSQL an toàn (lưu cục bộ vào apps/web/.env.local) ===');
  console.log('Gợi ý: Vào Neon Console -> Reset password -> copy chuỗi Pooled rồi dán vào đây (sẽ hiện dấu *).\n');

  const rawPooled = await promptMaskedInput('1. Dán chuỗi Neon POOLED mới: ');
  const pooledUrl = normalizeNeonPooledUrl(rawPooled);

  const rawDirect = await promptMaskedInput(
    '2. Dán chuỗi Neon DIRECT mới (bấm Enter để tự tách từ Pooled): ',
  );
  const directUrl = deriveDirectUrlFromPooled(pooledUrl, rawDirect);

  console.log(`\n[rotate-neon] Đang kiểm tra kết nối tới ${maskPostgresUrl(pooledUrl)} ...`);
  const probe = await verifyNeonConnection(pooledUrl);
  console.log(
    `[rotate-neon] Kết nối THÀNH CÔNG (${probe.latencyMs}ms · ${probe.userCount} tài khoản hiện có).`,
  );

  upsertNeonEnvFile(DEFAULT_ENV_LOCAL_PATH, { pooledUrl, directUrl });
  console.log(`[rotate-neon] Đã cập nhật an toàn: ${DEFAULT_ENV_LOCAL_PATH}`);
  console.log(`[rotate-neon] - Pooled : ${maskPostgresUrl(pooledUrl)}`);
  console.log(`[rotate-neon] - Direct : ${maskPostgresUrl(directUrl)}`);
  console.log('\nBước tiếp theo: khởi động lại server (`npm run dev`) và chạy `npm run db:provision:admin`.');
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`[rotate-neon] LỖI: ${err.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  maskPostgresUrl,
  normalizeNeonPooledUrl,
  deriveDirectUrlFromPooled,
  upsertNeonEnvFile,
};
