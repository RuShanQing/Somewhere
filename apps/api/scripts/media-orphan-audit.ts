/**
 * MEM2-07 孤儿资源扫描与安全回收（默认 DRY_RUN_ONLY，绝不自动删除既有文件）。
 *
 * 回收前必须同时证明：文件不在任何有效资产账本引用内、不在处理中的 RESERVED 预留内、
 * 且文件年龄达到可空配置 MEDIA_ORPHAN_MIN_AGE_SECONDS。缺省 OPEN 时一律只报告。
 * 只有显式传入 --apply 才会删除满足全部条件的文件，并把删除清单写进报告。
 * 零 npm 新增依赖：只用已安装的 @prisma/client 与 Node 内置模块，不接生产凭据。
 */
import { PrismaClient } from '@prisma/client';
import { config as loadDotenv } from 'dotenv';
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  findMissingAssetFiles,
  findOrphanFiles,
  privateStorageDir,
  selectReclaimableOrphans,
} from '../src/common/media-lifecycle';

// 从仓库根运行时显式加载 API 的示例环境；优先指向隔离测试库，绝不打印任何 URL 或凭据值。
loadDotenv({ path: resolve('apps/api/.env') });

async function main(): Promise<void> {
  const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  const prisma = new PrismaClient(
    databaseUrl ? { datasources: { db: { url: databaseUrl } } } : undefined,
  );
  const apply = process.argv.includes('--apply');
  const rawAge = process.env.MEDIA_ORPHAN_MIN_AGE_SECONDS?.trim();
  const parsedAge = rawAge ? Number.parseInt(rawAge, 10) : Number.NaN;
  const minAgeSeconds =
    Number.isFinite(parsedAge) && parsedAge > 0 ? parsedAge : null;

  try {
    const dir = privateStorageDir(process.env.MEDIA_STORAGE_DIR?.trim() || null);
    const [assets, reservations] = await Promise.all([
      prisma.mediaAsset.findMany({
        select: { storageKey: true, thumbnailKey: true, state: true },
      }),
      prisma.mediaReservation.findMany({
        where: { state: 'RESERVED' },
        select: { storageKey: true },
      }),
    ]);
    const files = readdirSync(dir).map((name) => ({
      name,
      mtimeMs: statSync(resolve(dir, name)).mtimeMs,
    }));
    const orphans = findOrphanFiles(
      files.map((file) => file.name),
      assets,
    );
    // 反向方向：账本有行但磁盘缺文件（§9 D7 的残留形态），只报告，不改状态。
    const missing = findMissingAssetFiles(
      files.map((file) => file.name),
      assets,
    );
    const plan = selectReclaimableOrphans(
      files,
      assets,
      reservations.map((reservation) => reservation.storageKey),
      new Date(),
      minAgeSeconds,
    );
    const deleted: string[] = [];
    if (apply && !plan.open) {
      for (const name of plan.reclaimable) {
        rmSync(resolve(dir, name), { force: true });
        deleted.push(name);
      }
    }

    const report = {
      storageDir: '(redacted)',
      assetCount: assets.length,
      fileCount: files.length,
      orphanCount: orphans.length,
      missingCount: missing.length,
      missing,
      inFlightCount: reservations.length,
      skippedInFlight: plan.skippedInFlight,
      skippedTooFresh: plan.skippedTooFresh,
      reclaimable: plan.reclaimable,
      deleted,
      mode: apply ? 'APPLY' : 'DRY_RUN_ONLY',
      open: plan.open,
      disclosure: '本地可审计替身；不代表生产对象存储账本，也不代表生产级安全扫描。',
    };
    // 默认仍是 MEM2-07 的证据路径；MEM2-12 发布核查用环境变量把报告写到自己的证据目录，
    // 避免覆盖历史任务的审计结果。
    const target = resolve(
      process.env.MEDIA_ORPHAN_REPORT_PATH?.trim() ||
        'artifacts/verification/MEM2-07/audit/media-orphans.json',
    );
    mkdirSync(resolve(target, '..'), { recursive: true });
    writeFileSync(target, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    process.stdout.write(
      `[media-orphan] assets=${assets.length} files=${files.length} orphans=${orphans.length} missing=${missing.length} reclaimable=${plan.reclaimable.length} deleted=${deleted.length} mode=${report.mode}\n`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'unknown error';
  process.stderr.write(`media-orphan-audit failed: ${message}\n`);
  process.exitCode = 1;
});
