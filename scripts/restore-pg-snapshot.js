#!/usr/bin/env node
/**
 * Toàn Trung CRM V2 — PostgreSQL Logical Snapshot Verifier & Restore CLI
 *
 * Supports snapshots created by POST /api/v1/settings/backup (format: toantrung-pg-logical-snapshot-v2).
 *
 * Usage:
 *   # Safe read-only verification (no DB connection required):
 *   node scripts/restore-pg-snapshot.js --file <path-to-snapshot.json> --verify-only
 *
 *   # Restore into a dedicated scratch/recovery PostgreSQL database:
 *   node scripts/restore-pg-snapshot.js --file <path-to-snapshot.json> --apply --target-url "postgresql://..." [--confirm-overwrite]
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const EXPECTED_FORMAT = 'toantrung-pg-logical-snapshot-v2';

// Topological order respecting foreign-key dependencies (parents before children)
const RESTORE_ORDER = [
  { key: 'roles', delegate: 'role', pgTable: 'roles', hasSerialId: true },
  { key: 'users', delegate: 'user', pgTable: 'users', hasSerialId: true },
  { key: 'userSessions', delegate: 'userSession', pgTable: 'user_sessions', hasSerialId: true },
  { key: 'notifications', delegate: 'notification', pgTable: 'notifications', hasSerialId: true },
  { key: 'brandingAssets', delegate: 'brandingAsset', pgTable: 'branding_assets', hasSerialId: true },
  { key: 'systemSettings', delegate: 'systemSetting', pgTable: 'system_settings', hasSerialId: false },
  { key: 'auditLogs', delegate: 'auditLog', pgTable: 'audit_logs', hasSerialId: true },
  { key: 'aiUsageLogs', delegate: 'aiUsageLog', pgTable: 'ai_usage_logs', hasSerialId: true },
  { key: 'products', delegate: 'product', pgTable: 'products', hasSerialId: true },
  { key: 'campaigns', delegate: 'campaign', pgTable: 'campaigns', hasSerialId: true },
  { key: 'leads', delegate: 'lead', pgTable: 'leads', hasSerialId: true },
  { key: 'leadProducts', delegate: 'leadProduct', pgTable: 'lead_products', hasSerialId: true },
  { key: 'leadAttachments', delegate: 'leadAttachment', pgTable: 'lead_attachments', hasSerialId: true },
  { key: 'leadActivities', delegate: 'leadActivity', pgTable: 'lead_activities', hasSerialId: true },
  { key: 'priceCheckAlerts', delegate: 'priceCheckAlert', pgTable: 'price_check_alerts', hasSerialId: true },
  { key: 'marketingTracking', delegate: 'marketingTracking', pgTable: 'marketing_tracking', hasSerialId: true },
  { key: 'platformDailyMetrics', delegate: 'platformDailyMetric', pgTable: 'platform_daily_metrics', hasSerialId: true },
  { key: 'platformSyncLogs', delegate: 'platformSyncLog', pgTable: 'platform_sync_logs', hasSerialId: true },
  { key: 'leadReconciliations', delegate: 'leadReconciliation', pgTable: 'lead_reconciliations', hasSerialId: true },
  { key: 'webhookIntakeErrorLogs', delegate: 'webhookIntakeErrorLog', pgTable: 'webhook_intake_error_logs', hasSerialId: true },
  { key: 'trackingTouchpoints', delegate: 'trackingTouchpoint', pgTable: 'tracking_touchpoints', hasSerialId: true },
  { key: 'seoKeywords', delegate: 'seoKeyword', pgTable: 'seo_keywords', hasSerialId: true },
  { key: 'seoArticles', delegate: 'seoArticle', pgTable: 'seo_articles', hasSerialId: true },
  { key: 'seoArticleRevisions', delegate: 'seoArticleRevision', pgTable: 'seo_article_revisions', hasSerialId: true },
  { key: 'designRequests', delegate: 'designRequest', pgTable: 'design_requests', hasSerialId: true },
  { key: 'designAssetVersions', delegate: 'designAssetVersion', pgTable: 'design_asset_versions', hasSerialId: true },
];

const BIGINT_FIELDS = new Set([
  'expectedValueVnd',
  'actualRevenueVnd',
  'budgetVnd',
  'costVnd',
  'revenueVnd',
  'adSpendVnd',
  'reportedRevenueVnd',
  'estimatedCostVnd',
  'actualCostVnd',
]);

function parseArgs(argv) {
  const args = {
    file: '',
    verifyOnly: false,
    apply: false,
    targetUrl: '',
    confirmOverwrite: false,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--file' && argv[i + 1]) {
      args.file = argv[++i];
    } else if (token === '--verify-only') {
      args.verifyOnly = true;
    } else if (token === '--apply') {
      args.apply = true;
    } else if (token === '--target-url' && argv[i + 1]) {
      args.targetUrl = argv[++i];
    } else if (token === '--confirm-overwrite') {
      args.confirmOverwrite = true;
    }
  }
  return args;
}

function hydrateRow(row) {
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (v === null || v === undefined) {
      out[k] = v;
    } else if (BIGINT_FIELDS.has(k) && typeof v === 'string' && /^-?\d+$/.test(v)) {
      out[k] = BigInt(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function verifySnapshotFile(filePath) {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Snapshot file not found: ${resolved}`);
  }
  const rawBuffer = fs.readFileSync(resolved);
  const sha256 = crypto.createHash('sha256').update(rawBuffer).digest('hex');
  const parsed = JSON.parse(rawBuffer.toString('utf8'));

  if (parsed.format !== EXPECTED_FORMAT) {
    throw new Error(`Unsupported snapshot format: ${parsed.format || 'unknown'} (expected ${EXPECTED_FORMAT})`);
  }
  if (!parsed.tables || typeof parsed.tables !== 'object') {
    throw new Error('Snapshot missing "tables" object.');
  }

  const missingTables = [];
  const counts = {};
  let totalRows = 0;

  for (const spec of RESTORE_ORDER) {
    const rows = parsed.tables[spec.key];
    if (!Array.isArray(rows)) {
      missingTables.push(spec.key);
    } else {
      counts[spec.key] = rows.length;
      totalRows += rows.length;
    }
  }

  if (missingTables.length > 0) {
    throw new Error(`Snapshot missing required tables (${missingTables.length}): ${missingTables.join(', ')}`);
  }

  // Optional sibling manifest.json SHA-256 cross-check
  let manifestChecksumMatch = null;
  const manifestPath = path.join(path.dirname(resolved), 'manifest.json');
  if (fs.existsSync(manifestPath)) {
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (manifest.sha256) {
        manifestChecksumMatch = manifest.sha256 === sha256;
        if (!manifestChecksumMatch) {
          throw new Error(`SHA-256 mismatch against sibling manifest.json (expected ${manifest.sha256}, got ${sha256})`);
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('SHA-256 mismatch')) {
        throw err;
      }
    }
  }

  return {
    file: resolved,
    format: parsed.format,
    exportedAt: parsed.exportedAt || null,
    tableCount: RESTORE_ORDER.length,
    totalRows,
    sha256,
    manifestChecksumMatch,
    counts,
    tables: parsed.tables,
  };
}

async function applyRestoreToPostgres(verified, targetUrl, confirmOverwrite) {
  if (!/^postgres(ql)?:\/\//i.test(targetUrl)) {
    throw new Error('--target-url must be a valid postgresql:// or postgres:// connection URL.');
  }

  const pgClientDir = path.resolve(__dirname, '..', 'packages', 'database', 'generated', 'postgres-client');
  if (!fs.existsSync(pgClientDir)) {
    throw new Error(`Generated PostgreSQL Prisma client not found at ${pgClientDir}. Run "npm run build" or "prisma generate" first.`);
  }

  const { PrismaClient } = require(pgClientDir);
  const client = new PrismaClient({
    datasources: { db: { url: targetUrl } },
    log: ['error'],
  });

  try {
    const existingUsers = await client.user.count();
    const existingLeads = await client.lead.count();
    if ((existingUsers > 0 || existingLeads > 0) && !confirmOverwrite) {
      throw new Error(
        `Target database is NOT empty (users=${existingUsers}, leads=${existingLeads}). Refusing to overwrite without --confirm-overwrite.`,
      );
    }

    await client.$transaction(
      async (tx) => {
        // Delete in reverse FK order
        for (const spec of [...RESTORE_ORDER].reverse()) {
          await tx[spec.delegate].deleteMany({});
        }
        // Insert in parent-first FK order
        for (const spec of RESTORE_ORDER) {
          const rows = verified.tables[spec.key];
          if (!rows || rows.length === 0) continue;
          const hydrated = rows.map(hydrateRow);
          await tx[spec.delegate].createMany({
            data: hydrated,
            skipDuplicates: false,
          });
        }
      },
      { maxWait: 30_000, timeout: 180_000 },
    );

    // Resync PostgreSQL serial sequences so future inserts never collide on PK
    for (const spec of RESTORE_ORDER) {
      if (!spec.hasSerialId) continue;
      await client.$executeRawUnsafe(
        `SELECT setval(pg_get_serial_sequence('"${spec.pgTable}"', 'id'), COALESCE((SELECT MAX(id) FROM "${spec.pgTable}"), 1), (SELECT COUNT(*) > 0 FROM "${spec.pgTable}"))`,
      );
    }

    // Post-restore row count verification across all 26 tables
    const mismatches = [];
    for (const spec of RESTORE_ORDER) {
      const actualCount = await client[spec.delegate].count();
      const expectedCount = verified.counts[spec.key];
      if (actualCount !== expectedCount) {
        mismatches.push({ table: spec.key, expected: expectedCount, actual: actualCount });
      }
    }

    if (mismatches.length > 0) {
      throw new Error(`Post-restore row count mismatch: ${JSON.stringify(mismatches)}`);
    }

    return {
      restoredTables: RESTORE_ORDER.length,
      restoredRows: verified.totalRows,
      verifiedRowCountParity: true,
    };
  } finally {
    await client.$disconnect();
  }
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args.file || (!args.verifyOnly && !args.apply)) {
    console.error(
      'Usage:\n' +
        '  node scripts/restore-pg-snapshot.js --file <snapshot.json> --verify-only\n' +
        '  node scripts/restore-pg-snapshot.js --file <snapshot.json> --apply --target-url <pg-url> [--confirm-overwrite]',
    );
    process.exit(1);
  }

  const verified = verifySnapshotFile(args.file);
  if (args.verifyOnly && !args.apply) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          mode: 'verify-only',
          format: verified.format,
          exportedAt: verified.exportedAt,
          tableCount: verified.tableCount,
          totalRows: verified.totalRows,
          sha256: verified.sha256,
          manifestChecksumMatch: verified.manifestChecksumMatch,
          counts: verified.counts,
        },
        null,
        2,
      ),
    );
    return;
  }

  const targetUrl = args.targetUrl || process.env.RESTORE_TARGET_DATABASE_URL || '';
  const result = await applyRestoreToPostgres(verified, targetUrl, args.confirmOverwrite);
  console.log(
    JSON.stringify(
      {
        ok: true,
        mode: 'apply',
        format: verified.format,
        sha256: verified.sha256,
        ...result,
      },
      null,
      2,
    ),
  );
}

if (require.main === module) {
  main().catch((err) => {
    console.error('RESTORE_PG_SNAPSHOT_ERROR:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}

module.exports = {
  RESTORE_ORDER,
  verifySnapshotFile,
  applyRestoreToPostgres,
};
