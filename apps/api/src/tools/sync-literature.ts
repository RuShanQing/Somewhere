import 'dotenv/config';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { LiteratureSyncService } from '../modules/literature/sync/literature-sync.service';

/**
 * 本地一次性同步：与 Worker 使用同一服务，便于排障与证据留存。
 * 只读取文学目录并写数据库；不会修改 approved/、approvals.json 或 rights/。
 */
async function main(): Promise<void> {
  const libraryDirArg = process.argv
    .slice(2)
    .find((argument) => argument.startsWith('--library-dir='));

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  try {
    const summary = await app
      .get(LiteratureSyncService)
      .scan(libraryDirArg === undefined ? {} : { libraryDir: libraryDirArg.slice(14) });

    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    process.exitCode = summary.failed > 0 ? 1 : 0;
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'unknown error';
  process.stderr.write(`literature sync failed: ${message}\n`);
  process.exitCode = 1;
});
