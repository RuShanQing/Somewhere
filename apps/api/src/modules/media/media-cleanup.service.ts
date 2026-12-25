import { Inject, Injectable } from '@nestjs/common';
import {
  expectedPrivateKeys,
  releasePrivateFiles,
  privateStorageDir,
} from '../../common/media-lifecycle';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { MediaRepository } from './media.repository';

/** 复用现有单进程 Worker 的扫描节拍：把超时的 PENDING 预留诚实释放并标记 FAILED。 */
@Injectable()
export class MediaCleanupService {
  constructor(
    private readonly repository: MediaRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async releaseExpired(now: Date = new Date()): Promise<number> {
    const timeoutSeconds = this.config.mediaPendingTimeoutSeconds;
    if (timeoutSeconds === null) {
      return 0;
    }
    const cutoff = new Date(now.getTime() - timeoutSeconds * 1000);
    const pending = await this.repository.findPendingBefore(cutoff);
    const dir = privateStorageDir(this.config.mediaStorageDir);
    let released = 0;
    for (const asset of pending) {
      // 先通过条件更新抢占 PENDING → FAILED，避免与刚完成上传转 READY 的请求竞争误删文件。
      const changed = await this.repository.markFailed(asset.id);
      if (changed > 0) {
        releasePrivateFiles(dir, expectedPrivateKeys(asset));
        released += 1;
      }
    }
    return released;
  }
}
