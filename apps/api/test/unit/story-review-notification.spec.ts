import { describe, expect, it } from 'vitest';
import {
  NOTIFICATION_KINDS,
  NOTIFICATION_TARGET_TYPES,
  STORY_REVIEW_NOTIFICATION_WINDOW_DAYS,
  storyReviewDecidedEventKey,
  storyReviewNotificationWindow,
} from '../../src/modules/notification/domain/notification';

const ACTION_ID = '0b6a3b1e-2bd4-4a5f-9a2c-2a3f4c5d6e7f';

describe('审核结论通知领域规则', () => {
  it('新增审核结论类型与 STORY 目标', () => {
    expect(NOTIFICATION_KINDS).toContain('STORY_REVIEW_DECIDED');
    expect(NOTIFICATION_TARGET_TYPES).toContain('STORY');
  });

  it('事件键按审核动作唯一，且不超过列长度', () => {
    const key = storyReviewDecidedEventKey(ACTION_ID);
    expect(key).toBe(`story_review_decided:${ACTION_ID}`);
    expect(key.length).toBeLessThanOrEqual(120);
    expect(key).not.toBe(storyReviewDecidedEventKey('1c7b4c2f-3ce5-4b6a-8b3d-3b4f5d6e7f80'));
  });

  it('补发窗口默认为最近 7 天', () => {
    const now = new Date('2026-11-02T10:00:00.000Z');
    const { from, to } = storyReviewNotificationWindow(now);
    expect(to).toEqual(now);
    expect(now.getTime() - from.getTime()).toBe(
      STORY_REVIEW_NOTIFICATION_WINDOW_DAYS * 24 * 60 * 60 * 1000,
    );
    expect(STORY_REVIEW_NOTIFICATION_WINDOW_DAYS).toBe(7);
  });
});
