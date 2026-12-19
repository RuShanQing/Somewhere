import 'dotenv/config';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { JsonLogger } from '../common/logging/json-logger';
import { sanitizeForLog } from '../common/logging/sanitize';
import { APP_CONFIG, type AppConfig } from '../config/app-config';
import { AdminMetricsAggregatorService } from '../modules/admin-metrics/admin-metrics-aggregator.service';
import { AdminMetricsScheduler } from '../modules/admin-metrics/scheduler/admin-metrics-scheduler';
import { LiteratureRotationService } from '../modules/literature/literature-rotation.service';
import { LiteratureScanScheduler } from '../modules/literature/sync/literature-scan-scheduler';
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
  const literatureRotation = app.get(LiteratureRotationService);
  const metricsAggregator = app.get(AdminMetricsAggregatorService);

  const elapsedMs = (startedAt: bigint): number =>
    Math.round((Number(process.hrtime.bigint() - startedAt) / 1e6) * 10) / 10;

  const refreshMetrics = async (): Promise<void> => {
    const startedAt = process.hrtime.bigint();
    try {
      // A-06 离线脱敏聚合：只输出日期、粒度、桶行数与耗时，绝不记录正文、标题或邮箱。
      const refreshed = await metricsAggregator.refreshHourlySnapshot();
      logger.record({
        level: 'info',
        msg: 'operational_metrics_refreshed',
        metricDate: refreshed.metricDate,
        granularity: refreshed.granularity,
        cityBucketRows: refreshed.cityBucketRows,
        durationMs: elapsedMs(startedAt),
      });
    } catch (error) {
      const message = error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
      logger.record({
        level: 'error',
        msg: 'operational_metrics_refresh_failed',
        detail: message,
        durationMs: elapsedMs(startedAt),
      });
    }
  };

  let running = false;

  const scan = async (): Promise<void> => {
    if (running) {
      return;
    }
    running = true;
    const scanStartedAt = process.hrtime.bigint();
    const jobDurationsMs: Record<string, number> = {};
    let hadActivity = false;
    try {
      const deliverStartedAt = process.hrtime.bigint();
      const delivered = await delivery.deliverDue();
      jobDurationsMs.deliverDue = elapsedMs(deliverStartedAt);
      if (delivered > 0) {
        hadActivity = true;
        logger.record({
          level: 'info',
          msg: 'postcards_delivered',
          count: delivered,
          durationMs: jobDurationsMs.deliverDue,
        });
      }
      const notifStartedAt = process.hrtime.bigint();
      try {
        // 通知是投递事实的派生数据：写入失败不回滚投递，下一轮按唯一键补生成。
        const created = await notifications.syncDeliveredPostcards();
        jobDurationsMs.syncDeliveredPostcards = elapsedMs(notifStartedAt);
        if (created > 0) {
          hadActivity = true;
          logger.record({
            level: 'info',
            msg: 'notifications_created',
            count: created,
            durationMs: jobDurationsMs.syncDeliveredPostcards,
          });
        }
      } catch (error) {
        jobDurationsMs.syncDeliveredPostcards = elapsedMs(notifStartedAt);
        const message =
          error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
        logger.record({
          level: 'error',
          msg: 'notification_sync_failed',
          detail: message,
          durationMs: jobDurationsMs.syncDeliveredPostcards,
        });
      }
      const reviewStartedAt = process.hrtime.bigint();
      try {
        // 审核结论以审核后的即时写入为主；这里只补最近 7 天内遗漏的动作。
        const reviewNotifications = await notifications.syncStoryReviewDecisions();
        jobDurationsMs.syncStoryReviewDecisions = elapsedMs(reviewStartedAt);
        if (reviewNotifications > 0) {
          hadActivity = true;
          logger.record({
            level: 'info',
            msg: 'story_review_notifications_created',
            count: reviewNotifications,
            durationMs: jobDurationsMs.syncStoryReviewDecisions,
          });
        }
      } catch (error) {
        jobDurationsMs.syncStoryReviewDecisions = elapsedMs(reviewStartedAt);
        const message =
          error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
        logger.record({
          level: 'error',
          msg: 'story_review_notification_sync_failed',
          detail: message,
          durationMs: jobDurationsMs.syncStoryReviewDecisions,
        });
      }
      const diaryStartedAt = process.hrtime.bigint();
      try {
        // 日记生成失败不回滚已完成的投递；下一轮扫描会按唯一键补生成。
        const diaries = await memories.generateDueDiaries();
        jobDurationsMs.generateDueDiaries = elapsedMs(diaryStartedAt);
        if (diaries > 0) {
          hadActivity = true;
          logger.record({
            level: 'info',
            msg: 'diary_pages_created',
            count: diaries,
            durationMs: jobDurationsMs.generateDueDiaries,
          });
        }
      } catch (error) {
        jobDurationsMs.generateDueDiaries = elapsedMs(diaryStartedAt);
        const message =
          error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
        logger.record({
          level: 'error',
          msg: 'diary_generation_failed',
          detail: message,
          durationMs: jobDurationsMs.generateDueDiaries,
        });
      }
      const mediaStartedAt = process.hrtime.bigint();
      try {
        // 同一单进程扫描节拍：超时的 PENDING 预留诚实释放，配置缺省 OPEN 时直接跳过。
        const released = await mediaCleanup.releaseExpired();
        jobDurationsMs.releaseExpiredMedia = elapsedMs(mediaStartedAt);
        if (released > 0) {
          hadActivity = true;
          logger.record({
            level: 'info',
            msg: 'media_expired_released',
            count: released,
            durationMs: jobDurationsMs.releaseExpiredMedia,
          });
        }
      } catch (error) {
        jobDurationsMs.releaseExpiredMedia = elapsedMs(mediaStartedAt);
        const message =
          error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
        logger.record({
          level: 'error',
          msg: 'media_cleanup_failed',
          detail: message,
          durationMs: jobDurationsMs.releaseExpiredMedia,
        });
      }
      const escrowStartedAt = process.hrtime.bigint();
      try {
        // 定期扫描过期 PENDING 托管邀请：翻转 EXPIRED + 清空 pending_pair_key + 退回草稿箱。
        const releasedEscrows = await invitations.releaseExpiredEscrowedInvitations();
        jobDurationsMs.releaseExpiredEscrows = elapsedMs(escrowStartedAt);
        if (releasedEscrows > 0) {
          hadActivity = true;
          logger.record({
            level: 'info',
            msg: 'escrowed_invitations_expired_released',
            count: releasedEscrows,
            durationMs: jobDurationsMs.releaseExpiredEscrows,
          });
        }
      } catch (error) {
        jobDurationsMs.releaseExpiredEscrows = elapsedMs(escrowStartedAt);
        const message =
          error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
        logger.record({
          level: 'error',
          msg: 'escrow_expiry_release_failed',
          detail: message,
          durationMs: jobDurationsMs.releaseExpiredEscrows,
        });
      }
      const surpriseStartedAt = process.hrtime.bigint();
      try {
        // U-17 隐藏附页到点唤醒与合册确认失效联动；只输出计数与耗时，不记录任何载荷或文件名。
        const surpriseSync = await notifications.syncUnlockedSurprises();
        jobDurationsMs.syncUnlockedSurprises = elapsedMs(surpriseStartedAt);
        if (surpriseSync.woken > 0 || surpriseSync.sealInvalidated > 0) {
          hadActivity = true;
          logger.record({
            level: 'info',
            msg: 'notebook_surprises_synced',
            woken: surpriseSync.woken,
            sealInvalidated: surpriseSync.sealInvalidated,
            durationMs: jobDurationsMs.syncUnlockedSurprises,
          });
        }
      } catch (error) {
        jobDurationsMs.syncUnlockedSurprises = elapsedMs(surpriseStartedAt);
        const message =
          error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
        logger.record({
          level: 'error',
          msg: 'notebook_surprise_sync_failed',
          detail: message,
          durationMs: jobDurationsMs.syncUnlockedSurprises,
        });
      }
      const totalDurationMs = elapsedMs(scanStartedAt);
      if (hadActivity || totalDurationMs >= 1000) {
        logger.record({
          level: totalDurationMs >= 1000 ? 'warn' : 'info',
          msg: 'worker_scan_completed',
          durationMs: totalDurationMs,
          jobDurationsMs,
        });
      }
    } catch (error) {
      const message = error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
      logger.record({
        level: 'error',
        msg: 'postcard_delivery_failed',
        detail: message,
        durationMs: elapsedMs(scanStartedAt),
      });
    } finally {
      running = false;
    }
  };

  await scan();
  // 进程级验证 / 一次性运维模式：只执行一轮扫描与离线快照聚合后立即退出。
  if (process.env.WORKER_RUN_ONCE === '1') {
    await refreshMetrics();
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

  // 世界来信：启动立即确保当日期刊一次，之后按 UTC 00/30 执行；日志只输出计数与错误码。
  const literatureScheduler = new LiteratureScanScheduler(async () => {
    const startedAt = process.hrtime.bigint();
    try {
      // 内容源是声明式种子库；当日期刊已存在时 ensure 不会重新洗牌。
      const rotation = await literatureRotation.ensureCurrentIssue();
      logger.record({
        level: rotation.action === 'WITHDRAWN' ? 'warn' : 'info',
        msg: 'literature_rotation',
        issueDate: rotation.issueDate,
        status: rotation.status,
        action: rotation.action,
        durationMs: elapsedMs(startedAt),
      });
    } catch (error) {
      const message = error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
      logger.record({
        level: 'error',
        msg: 'literature_rotation_failed',
        detail: message,
        durationMs: elapsedMs(startedAt),
      });
    }
  });
  await literatureScheduler.start();

  // A-06 运行看板：启动立即补算当日快照，之后每 UTC 整点刷新；跨日自动封口前一日为 T_PLUS_1。
  const metricsScheduler = new AdminMetricsScheduler(refreshMetrics, undefined, (error) => {
    const message = error instanceof Error ? sanitizeForLog(error.message) : 'unknown error';
    logger.record({ level: 'error', msg: 'operational_metrics_tick_failed', detail: message });
  });
  await metricsScheduler.start();

  const shutdown = async (): Promise<void> => {
    metricsScheduler.stop();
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
