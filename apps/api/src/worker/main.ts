import 'dotenv/config';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { JsonLogger } from '../common/logging/json-logger';
import { sanitizeForLog } from '../common/logging/sanitize';
import { APP_CONFIG, type AppConfig } from '../config/app-config';
import { LiteratureRotationService } from '../modules/literature/literature-rotation.service';
import { LiteratureScanScheduler } from '../modules/literature/sync/literature-scan-scheduler';
import { LiteratureSyncService } from '../modules/literature/sync/literature-sync.service';
import { MediaCleanupService } from '../modules/media/media-cleanup.service';
import { MemoryService } from '../modules/memory/memory.service';
import { NotificationService } from '../modules/notification/notification.service';
import { PassageInvitationService } from '../modules/passage/passage-invitation.service';
import { PostcardDeliveryService } from '../modules/postcard/postcard-delivery.service';

async function bootstrap(): Promise<void> {
  const logger = new JsonLogger();
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const config = app.get<AppConfig>(APP_CONFIG);
  const delivery = app.get(PostcardDeliveryService);
  const memories = app.get(MemoryService);
  const mediaCleanup = app.get(MediaCleanupService);
  const notifications = app.get(NotificationService);
  const invitations = app.get(PassageInvitationService);
  const literatureSync = app.get(LiteratureSyncService);
  const literatureRotation = app.get(LiteratureRotationService);

  let running = false;

  const scan = async (): Promise<void> => {
    if (running) {
      return;
    }
    running = true;
    try {
      const delivered = await delivery.deliverDue();
      if (delivered > 0) {
        logger.record({ level: 'info', msg: 'postcards_delivered', count: delivered });
      }
      try {
        // 通知是投递事实的派生数据：写入失败不回滚投递，下一轮按唯一键补生成。
        const created = await notifications.syncDeliveredPostcards();
        if (created > 0) {
          logger.record({ level: 'info', msg: 'notifications_created', count: created });
        }
      } catch (error) {
        const message =
          error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
        logger.record({ level: 'error', msg: 'notification_sync_failed', detail: message });
      }
      try {
        // 审核结论以审核后的即时写入为主；这里只补最近 7 天内遗漏的动作。
        const reviewNotifications = await notifications.syncStoryReviewDecisions();
        if (reviewNotifications > 0) {
          logger.record({
            level: 'info',
            msg: 'story_review_notifications_created',
            count: reviewNotifications,
          });
        }
      } catch (error) {
        const message =
          error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
        logger.record({ level: 'error', msg: 'story_review_notification_sync_failed', detail: message });
      }
      try {
        // 日记生成失败不回滚已完成的投递；下一轮扫描会按唯一键补生成。
        const diaries = await memories.generateDueDiaries();
        if (diaries > 0) {
          logger.record({ level: 'info', msg: 'diary_pages_created', count: diaries });
        }
      } catch (error) {
        const message =
          error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
        logger.record({ level: 'error', msg: 'diary_generation_failed', detail: message });
      }
      try {
        // 同一单进程扫描节拍：超时的 PENDING 预留诚实释放，配置缺省 OPEN 时直接跳过。
        const released = await mediaCleanup.releaseExpired();
        if (released > 0) {
          logger.record({ level: 'info', msg: 'media_expired_released', count: released });
        }
      } catch (error) {
        const message =
          error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
        logger.record({ level: 'error', msg: 'media_cleanup_failed', detail: message });
      }
      try {
        // 定期扫描过期 PENDING 托管邀请：翻转 EXPIRED + 清空 pending_pair_key + 退回草稿箱。
        const releasedEscrows = await invitations.releaseExpiredEscrowedInvitations();
        if (releasedEscrows > 0) {
          logger.record({
            level: 'info',
            msg: 'escrowed_invitations_expired_released',
            count: releasedEscrows,
          });
        }
      } catch (error) {
        const message =
          error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
        logger.record({ level: 'error', msg: 'escrow_expiry_release_failed', detail: message });
      }
    } catch (error) {
      const message = error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
      logger.record({ level: 'error', msg: 'postcard_delivery_failed', detail: message });
    } finally {
      running = false;
    }
  };

  await scan();
  // 进程级验证 / 一次性运维模式：只执行一轮扫描后立即退出，不启动定时器或文学调度器。
  if (process.env.WORKER_RUN_ONCE === '1') {
    logger.record({ level: 'info', msg: 'worker_run_once_completed' });
    await app.close();
    return;
  }
  logger.record({
    level: 'info',
    msg: 'delivery_worker_started',
    pollIntervalMs: config.deliveryPollIntervalMs,
  });
  const timer = setInterval(() => {
    void scan();
  }, config.deliveryPollIntervalMs);

  // 世界来信：启动立即补扫一次，之后按 UTC 00/30 执行；日志只输出计数与错误码。
  const literatureScheduler = new LiteratureScanScheduler(async () => {
    try {
      const summary = await literatureSync.scan();
      logger.record({
        level: summary.failed > 0 || summary.rejected > 0 ? 'warn' : 'info',
        msg: 'literature_sync',
        approvals: summary.approvals,
        files: summary.files,
        synced: summary.synced,
        unchanged: summary.unchanged,
        rejected: summary.rejected,
        missing: summary.missing,
        failed: summary.failed,
        issues: summary.issues.slice(0, 20).map((issue) => ({
          file: issue.file,
          code: issue.code,
        })),
      });
    } catch (error) {
      const message = error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
      logger.record({ level: 'error', msg: 'literature_sync_failed', detail: message });
    }

    try {
      // 同步只更新候选池；当日期刊已存在时 ensure 不会重新洗牌。
      const rotation = await literatureRotation.ensureCurrentIssue();
      logger.record({
        level: rotation.action === 'WITHDRAWN' ? 'warn' : 'info',
        msg: 'literature_rotation',
        issueDate: rotation.issueDate,
        status: rotation.status,
        action: rotation.action,
      });
    } catch (error) {
      const message = error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
      logger.record({ level: 'error', msg: 'literature_rotation_failed', detail: message });
    }
  });
  await literatureScheduler.start();

  const shutdown = async (): Promise<void> => {
    literatureScheduler.stop();
    clearInterval(timer);
    await app.close();
    process.exit(0);
  };

  process.on('SIGTERM', () => {
    void shutdown();
  });
  process.on('SIGINT', () => {
    void shutdown();
  });
}

bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
  process.stderr.write(
    `${JSON.stringify({ time: new Date().toISOString(), level: 'error', msg: 'worker_bootstrap_failed', detail: message })}\n`,
  );
  process.exitCode = 1;
});
