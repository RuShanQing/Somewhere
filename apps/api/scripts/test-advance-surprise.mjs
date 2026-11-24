import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { assertSafeTestDatabaseUrl, readTestDatabaseUrl } from './test-db-safety.mjs';

/**
 * 测试专用：把隐藏附页的 unlock_at 调整到过去，模拟服务端时间到达。
 * 只允许测试库；不开放任何生产 HTTP 接口，也不修改产品时间协议或 O-10。
 */
const surpriseId = process.argv[2] ?? '';

if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(surpriseId)) {
  process.stderr.write('[test-surprise] 需要一个合法的附页 UUID\n');
  process.exit(1);
}

const testUrl = readTestDatabaseUrl(process.env) || process.env.E2E_TEST_DATABASE_URL || '';

try {
  assertSafeTestDatabaseUrl(testUrl, process.env.NODE_ENV ?? 'development');
} catch (error) {
  process.stderr.write(`[test-surprise] ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
}

const prisma = new PrismaClient({ datasources: { db: { url: testUrl } } });
try {
  const updated = await prisma.notebookSurprise.updateMany({
    where: { id: surpriseId, revokedAt: null },
    data: { unlockAt: new Date(Date.now() - 60_000) },
  });
  process.stdout.write(`[test-surprise] 已推进 ${surpriseId}（影响 ${updated.count} 行）\n`);
} finally {
  await prisma.$disconnect();
}
