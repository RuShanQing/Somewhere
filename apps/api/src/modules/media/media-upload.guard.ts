import { CanActivate, Inject, Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';

/**
 * RELEASE-01：上传硬闸门的 HTTP 侧守卫。
 *
 * - 缺省 fail-closed：只有 `MEDIA_UPLOAD_ENABLED=true` 才放行；
 * - 在读取请求体之前就拒绝，避免关闭上传时仍把整个文件读进内存；
 * - 只挂在上传 / 创建资产入口，票据与字节读取不受影响（历史媒体仍可读）。
 */
@Injectable()
export class MediaUploadGuard implements CanActivate {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  canActivate(): boolean {
    if (!this.config.mediaUploadEnabled) {
      throw AppError.mediaUploadDisabled();
    }
    return true;
  }
}
