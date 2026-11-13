import { Injectable } from '@nestjs/common';
import { MemoryRepository } from './repositories/memory.repository';
import { MemoryService } from './memory.service';

export type DiaryAvailability = 'READY' | 'PENDING' | 'NO_ACCESS';

export interface DiaryAvailabilityResult {
  availability: DiaryAvailability;
  diaryId: string | null;
}

/**
 * MemoryModule 对旅程公开的最小读取入口：一页双城日记对某个用户是否可读。
 *
 * 只回答状态与 ID，不返回正文；`PENDING` 表示共途已完成但 Worker 还没生成日记，
 * 这是真实存在的时间窗，不能和「没权限」混成一个 404。
 */
@Injectable()
export class MemoryReader {
  constructor(
    private readonly memories: MemoryRepository,
    private readonly service: MemoryService,
  ) {}

  async diaryAvailability(passageId: string, viewerId: string): Promise<DiaryAvailabilityResult> {
    const page = await this.memories.findLatestDiaryByPassage(passageId);
    if (!page) {
      return { availability: 'PENDING', diaryId: null };
    }
    const readable = await this.service.canReadDiary(viewerId, page);
    return readable
      ? { availability: 'READY', diaryId: page.id }
      : { availability: 'NO_ACCESS', diaryId: null };
  }
}
