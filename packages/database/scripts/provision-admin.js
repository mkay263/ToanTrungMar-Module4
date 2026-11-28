'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { seedCatalogOnly, LEGACY_DEMO_ACCOUNT_EMAILS } = require('./seed');
const { resolveDatabaseTarget } = require('./env-loader');

const DEMO_ADMIN_EMAILS = new Set([
  ...LEGACY_DEMO_ACCOUNT_EMAILS,
  'admin2@toantrung.vn',
  'admin3@toantrung.vn',
]);

const FORBIDDEN_DEFAULT_PASSWORDS = new Set([
  'toantrung@2026',
  'admin123',
  '123456',
  'password',
]);

function maskDbTargetLabel(target) {
  if (target.isPostgres && target.explicitPostgresUrl) {
    try {
      const parsed = new URL(target.explicitPostgresUrl);
      return `PostgreSQL (${parsed.hostname}${parsed.pathname})`;
    } catch {
      return 'PostgreSQL';
    }
  }
  return `SQLite (${target.targetDbUrl})`;
}

function promptVisible(question, defaultValue = '') {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const suffix = defaultValue ? ` [${defaultValue}]` : '';
    rl.question(`${question}${suffix}: `, (answer) => {
      rl.close();
      resolve(answer.trim() || defaultValue);
    });
  });
}

function promptHidden(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.question(`${question}: `, (ans) => {
        rl.close();
        resolve(ans.trim());
      });
      return;
    }

    process.stdout.write(`${question}: `);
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
          reject(new Error('Đã hủy tạo tài khoản Admin.'));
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

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function ensureSqliteParentDir(dbUrl) {
  if (!dbUrl || !dbUrl.startsWith('file:')) return;
  let filePath = dbUrl.startsWith('file://')
    ? dbUrl.slice('file://'.length)
    : dbUrl.slice('file:'.length);
  if (/^\/[a-zA-Z]:/.test(filePath)) {
    filePath = filePath.slice(1);
  }
  filePath = decodeURIComponent(filePath.split('?')[0] || '');
  if (!filePath || filePath === ':memory:') return;
  const resolved = path.isAbsolute(filePath)
    ? filePath
    : path.resolve(__dirname, '../prisma', filePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
}

function getPrismaClient(options = {}) {
  const target = resolveDatabaseTarget({ includeWebEnv: options.includeWebEnv !== false });
  const { explicitPostgresUrl, targetDbUrl } = target;

  if (explicitPostgresUrl) {
    process.env.PG_DATABASE_URL = explicitPostgresUrl;
    const { PrismaClient } = require('../generated/postgres-client');
    return {
      target,
      prisma: new PrismaClient({ datasources: { db: { url: explicitPostgresUrl } } }),
    };
  }

  process.env.DATABASE_URL = targetDbUrl;
  ensureSqliteParentDir(targetDbUrl);
  const { PrismaClient } = require('@prisma/client');
  return {
    target,
    prisma: new PrismaClient({ datasources: { db: { url: targetDbUrl } } }),
  };
}

async function provisionAdminFromEnv(options = {}) {
  const email = (options.email ?? process.env.ADMIN_BOOTSTRAP_EMAIL ?? '').trim().toLowerCase();
  const password = (options.password ?? process.env.ADMIN_BOOTSTRAP_PASSWORD ?? '').trim();
  const fullName = (options.fullName ?? process.env.ADMIN_BOOTSTRAP_NAME ?? 'Quản trị viên Hệ thống').trim();

  if (!email || !email.includes('@')) {
    throw new Error('ADMIN_BOOTSTRAP_EMAIL is required and must be a valid email address.');
  }
  if (!password || password.length < 10) {
    throw new Error('ADMIN_BOOTSTRAP_PASSWORD is required and must be at least 10 characters.');
  }
  if (FORBIDDEN_DEFAULT_PASSWORDS.has(password.toLowerCase())) {
    throw new Error('ADMIN_BOOTSTRAP_PASSWORD must not use a known default/demo password.');
  }

  const clientBundle = options.client ? { prisma: options.client, target: null } : getPrismaClient();
  const prisma = clientBundle.prisma;
  const shouldDisconnect = !options.client;

  try {
    await seedCatalogOnly(prisma);

    const adminRole = await prisma.role.findUnique({ where: { roleCode: 'ADMIN' } });
    if (!adminRole) {
      throw new Error('ADMIN role missing after catalog seed.');
    }

    const passwordHash = hashPassword(password);
    const user = await prisma.user.upsert({
      where: { email },
      update: {
        fullName,
        roleId: adminRole.id,
        department: 'admin',
        passwordHash,
        isActive: true,
        deletedAt: null,
      },
      create: {
        email,
        fullName,
        roleId: adminRole.id,
        department: 'admin',
        passwordHash,
        isReceivingLeads: false,
        isOnline: true,
        isActive: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorUserId: user.id,
        action: 'ADMIN_PROVISIONED_CLI',
        targetType: 'User',
        targetId: String(user.id),
        detailsJson: JSON.stringify({ email: user.email, roleCode: 'ADMIN' }),
      },
    });

    return { ok: true, id: user.id, email: user.email, fullName: user.fullName };
  } finally {
    if (shouldDisconnect) {
      await prisma.$disconnect();
    }
  }
}

async function runProvisionAdminCli() {
  const target = resolveDatabaseTarget({ includeWebEnv: true });
  const targetLabel = maskDbTargetLabel(target);

  let email = (process.env.ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase();
  let password = (process.env.ADMIN_BOOTSTRAP_PASSWORD || '').trim();
  let fullName = (process.env.ADMIN_BOOTSTRAP_NAME || '').trim();

  if ((!email || !password) && process.stdin.isTTY) {
    console.log('=== Khởi tạo tài khoản Quản trị viên (ADMIN) thật ===');
    console.log(`[provision:admin] Đích CSDL: ${targetLabel}\n`);

    if (!email) {
      email = (await promptVisible('Email Admin thật (VD: long@toantrung.vn)')).trim().toLowerCase();
    }
    if (DEMO_ADMIN_EMAILS.has(email)) {
      throw new Error(
        `Email "${email}" thuộc danh sách tài khoản demo. Hãy dùng email thật của bạn để có thể khóa toàn bộ tài khoản demo sau này.`,
      );
    }
    if (!fullName) {
      fullName = await promptVisible('Họ và tên', 'Quản trị viên Hệ thống');
    }
    if (!password) {
      password = await promptHidden('Mật khẩu mới (tối thiểu 10 ký tự, không hiển thị trên màn hình)');
      const confirm = await promptHidden('Nhập lại mật khẩu mới');
      if (password !== confirm) {
        throw new Error('Mật khẩu xác nhận không khớp. Vui lòng chạy lại.');
      }
    }
  }

  const res = await provisionAdminFromEnv({
    email,
    password,
    fullName: fullName || 'Quản trị viên Hệ thống',
  });
  console.log(`[provision:admin] Đã khởi tạo Admin #${res.id} (${res.email}) trên ${targetLabel}.`);
  if (process.stdin.isTTY && !process.env.ADMIN_BOOTSTRAP_PASSWORD) {
    console.log(
      '[provision:admin] Gợi ý kiểm tra khóa demo: chạy `npm run db:disable-demo-accounts` (xem trước) hoặc `npm run db:disable-demo-accounts -- --apply` (khóa toàn bộ demo).',
    );
  }
  return res;
}

if (require.main === module) {
  runProvisionAdminCli().catch((err) => {
    console.error(`[provision:admin] ERROR: ${err.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  DEMO_ADMIN_EMAILS,
  maskDbTargetLabel,
  provisionAdminFromEnv,
};
