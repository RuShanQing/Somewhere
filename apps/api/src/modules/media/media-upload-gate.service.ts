import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';

/**
 * 在途上传闸门（资源保护，不是产品配额）。
 *
 * 目的只有一个：不让无限并发同时进入「扫描 → 提取 → 落盘 → ffmpeg 转码 / 探测」这段重活，
 * 避免一次高峰把内存和子进程数量顶穿。
 *
 * 明确边界：本闸门**不消除** `execFileSync` 的事件循环阻塞（那把上传搬出请求线程才能解决），
 * 它只是把同时发生的阻塞次数限住。计数在进程内，单实例有效；多实例部署时每实例各自限流。
 */
@Injectable()
export class MediaUploadGate {
  private inFlight = 0;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  get limit(): number {
    return this.config.mediaMaxInflightUploads;
  }

  get current(): number {
    return this.inFlight;
  }

  tryAcquire(): boolean {
    if (this.inFlight >= this.limit) {
      return false;
    }
    this.inFlight += 1;
    return true;
  }

  release(): void {
    if (this.inFlight > 0) {
      this.inFlight -= 1;
    }
  }
}
