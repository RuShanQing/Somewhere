import { describe, expect, it } from 'vitest';
import {
  readStableFile,
  type StableFileFingerprint,
} from '../../src/modules/literature/sync/literature-sync.service';
import { LiteratureSyncError } from '../../src/modules/literature/sync/literature-sync.types';

function fingerprint(overrides: Partial<StableFileFingerprint> = {}): StableFileFingerprint {
  return { size: 12, mtimeMs: 1_000, ino: 7, ...overrides };
}

describe('同步读取稳定性', () => {
  it('前后 size/mtime/inode 一致时返回原始字节', () => {
    const bytes = Buffer.from('窗边的灯亮着。', 'utf8');
    const result = readStableFile(
      'approved/example.md',
      () => bytes,
      () => fingerprint(),
    );
    expect(result).toBe(bytes);
  });

  it.each([
    ['大小变化', { size: 13 }],
    ['修改时间变化', { mtimeMs: 1_001 }],
    ['inode 变化', { ino: 8 }],
  ])('%s代表文件在半写入或替换，必须跳过', (_label, change) => {
    let calls = 0;
    const stat = (): StableFileFingerprint => {
      calls += 1;
      return calls === 1 ? fingerprint() : fingerprint(change);
    };

    try {
      readStableFile(
        'approved/example.md',
        () => Buffer.from('只写了一部分的正文', 'utf8'),
        stat,
      );
      throw new Error('缺少 FILE_UNSTABLE 异常');
    } catch (error) {
      expect(error).toBeInstanceOf(LiteratureSyncError);
      expect((error as LiteratureSyncError).code).toBe('FILE_UNSTABLE');
      expect((error as LiteratureSyncError).message).toContain('读取期间发生变化');
    }
  });
});
