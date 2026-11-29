import { z } from 'zod';
import { APP_CONFIG, getSessionSecret, MIN_PRODUCTION_SECRET_LENGTH } from './index';
import { logServerEvent } from '../logging/logger';

const StartupEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).optional().default('development'),
  PORT: z
    .string()
    .optional()
    .refine(
      (v) => {
        if (!v || !v.trim()) return true;
        if (!/^\d+$/.test(v.trim())) return false;
        const n = Number(v.trim());
        return n >= 1 && n <= 65535;
      },
      { message: 'PORT phải là số nguyên từ 1 đến 65535.' },
    ),
  DATABASE_URL: z.string().optional(),
  PG_DATABASE_URL: z.string().optional(),
  STORAGE_ROOT: z.string().optional(),
  BACKUP_ROOT: z.string().optional(),
  PUBLIC_WEBHOOK_BASE_URL: z
    .string()
    .optional()
    .refine(
      (v) => {
        if (!v || !v.trim()) return true;
        try {
          const parsed = new URL(v.trim());
          return parsed.protocol === 'http:' || parsed.protocol === 'https:';
        } catch {
          return false;
        }
      },
      { message: 'PUBLIC_WEBHOOK_BASE_URL phải là URL hợp lệ (http:// hoặc https://).' },
    ),
  SKIP_SEED_ACCOUNTS: z
    .enum(['', 'true', 'false', '1', '0'])
    .optional(),
  SESSION_SECRET: z.string().optional(),
  VAULT_MASTER_KEY: z.string().optional(),
});

const LEAKED_PUBLIC_KEY_RE = /^NEXT_PUBLIC_.*(SECRET|PASSWORD|PRIVATE_KEY|API_KEY|ACCESS_TOKEN|REFRESH_TOKEN)/i;

export interface StartupEnvValidationResult {
  ok: boolean;
  environment: 'development' | 'test' | 'production';
  databaseDriver: 'sqlite' | 'postgresql' | 'unspecified';
  storageRoot: string;
  errors: string[];
  warnings: string[];
}

export function validateStartupEnv(
  env: NodeJS.ProcessEnv = process.env,
): StartupEnvValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const parsed = StartupEnvSchema.safeParse({
    NODE_ENV: env.NODE_ENV || 'development',
    PORT: env.PORT,
    DATABASE_URL: env.DATABASE_URL,
    PG_DATABASE_URL: env.PG_DATABASE_URL,
    STORAGE_ROOT: env.STORAGE_ROOT,
    BACKUP_ROOT: env.BACKUP_ROOT,
    PUBLIC_WEBHOOK_BASE_URL: env.PUBLIC_WEBHOOK_BASE_URL,
    SKIP_SEED_ACCOUNTS: env.SKIP_SEED_ACCOUNTS,
    SESSION_SECRET: env.SESSION_SECRET,
    VAULT_MASTER_KEY: env.VAULT_MASTER_KEY,
  });

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push(`${issue.path.join('.') || 'ENV'}: ${issue.message}`);
    }
  }

  const environment: 'development' | 'test' | 'production' =
    env.NODE_ENV === 'production'
      ? 'production'
      : env.NODE_ENV === 'test'
        ? 'test'
        : 'development';

  const dbUrl = (env.DATABASE_URL || env.PG_DATABASE_URL || '').trim();
  let databaseDriver: 'sqlite' | 'postgresql' | 'unspecified' = 'unspecified';
  if (dbUrl.startsWith('file:')) {
    databaseDriver = 'sqlite';
  } else if (dbUrl.startsWith('postgresql://') || dbUrl.startsWith('postgres://')) {
    databaseDriver = 'postgresql';
  } else if (dbUrl) {
    errors.push(
      'DATABASE_URL: Giao thức không được hỗ trợ (chỉ chấp nhận file:, postgresql:// hoặc postgres://).',
    );
  } else if (environment === 'production') {
    errors.push('DATABASE_URL: Thiếu biến môi trường kết nối CSDL trên môi trường production.');
  } else {
    warnings.push('DATABASE_URL chưa được khai báo; Prisma sẽ phụ thuộc cấu hình local.');
  }

  // Validate SESSION_SECRET via canonical guard
  try {
    getSessionSecret(env);
  } catch (err) {
    errors.push(err instanceof Error ? err.message : 'SESSION_SECRET không hợp lệ.');
  }

  // Recommend explicit VAULT_MASTER_KEY, WEBHOOK_SECRET, and PUBLIC_WEBHOOK_BASE_URL in production
  const vaultKey = (env.VAULT_MASTER_KEY || '').trim();
  if (environment === 'production' && vaultKey.length < MIN_PRODUCTION_SECRET_LENGTH) {
    warnings.push(
      `VAULT_MASTER_KEY chưa đặt đủ >= ${MIN_PRODUCTION_SECRET_LENGTH} ký tự; hệ thống sẽ fallback mã hóa khóa AI từ SESSION_SECRET.`,
    );
  }
  const webhookSecret = (env.WEBHOOK_SECRET || '').trim();
  if (environment === 'production' && webhookSecret.length < 16) {
    warnings.push(
      'WEBHOOK_SECRET chưa đặt đủ >= 16 ký tự; các endpoint webhook Lead/Tracking từ bên ngoài sẽ không được ký xác thực đầy đủ.',
    );
  }
  const publicWebhookBaseUrl = (env.PUBLIC_WEBHOOK_BASE_URL || '').trim();
  if (environment === 'production' && !publicWebhookBaseUrl) {
    warnings.push(
      'PUBLIC_WEBHOOK_BASE_URL chưa được cấu hình; OAuth redirect URI và liên kết webhook công khai có thể sai domain sau reverse proxy.',
    );
  }

  // Guard against leaking private secrets via NEXT_PUBLIC_*
  for (const [key, val] of Object.entries(env)) {
    if (LEAKED_PUBLIC_KEY_RE.test(key) && (val || '').trim().length > 0) {
      errors.push(
        `${key}: Tuyệt đối không đưa secret/key nhạy cảm vào biến NEXT_PUBLIC_* (sẽ lộ ra trình duyệt).`,
      );
    }
  }

  return {
    ok: errors.length === 0,
    environment,
    databaseDriver,
    storageRoot: APP_CONFIG.getStorageRoot(),
    errors,
    warnings,
  };
}

export function assertStartupEnvOrThrow(
  env: NodeJS.ProcessEnv = process.env,
): StartupEnvValidationResult {
  const result = validateStartupEnv(env);
  for (const warning of result.warnings) {
    logServerEvent('warn', 'config', warning, { environment: result.environment });
  }
  if (!result.ok) {
    const summary = result.errors.join(' | ');
    logServerEvent('error', 'config', 'Startup environment validation failed', {
      environment: result.environment,
      errorCount: result.errors.length,
    });
    throw new Error(`INVALID_STARTUP_ENV: ${summary}`);
  }
  return result;
}
