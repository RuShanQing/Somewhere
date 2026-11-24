import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { assertSafeTestDatabaseUrl, readTestDatabaseUrl } from './test-db-safety.mjs';

/**
 * 测试专用：把一本未合册的年册退到两年前，让注入的系统时钟推导为 LOCKED。
 * 只允许测试库；不开放生产 HTTP 接口，也不修改阶段推导公式或合册记录。
 */
const volumeId = process.argv[2] ?? '';

if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(volumeId)) {
  process.stderr.write('[test-volume] 需要一个合法的年册 UUID\n');
  process.exit(1);
}

const testUrl = readTestDatabaseUrl(process.env) || process.env.E2E_TEST_DATABASE_URL || '';

try {
  assertSafeTestDatabaseUrl(testUrl, process.env.NODE_ENV ?? 'development');
} catch (error) {
  process.stderr.write(
    `[test-volume] ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
}

const prisma = new PrismaClient({ datasources: { db: { url: testUrl } } });
try {
  const targetYear = new Date().getUTCFullYear() - 2;
  const updated = await prisma.annualVolume.updateMany({
    where: { id: volumeId, sealedAt: null },
    data: { year: targetYear },
  });
  process.stdout.write(
    `[test-volume] 已将 ${volumeId} 退到 ${targetYear} 年（影响 ${updated.count} 行）\n`,
  );
} finally {
  await prisma.$disconnect();
}
