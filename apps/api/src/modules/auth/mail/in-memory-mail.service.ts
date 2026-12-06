import { Injectable } from '@nestjs/common';
import type { AccountMailMessage, MailService } from './mail.service';

/** 本地 / 测试替身：邮件只保存在内存中供检查，不做任何真实投递。 */
@Injectable()
export class InMemoryMailService implements MailService {
  readonly messages: AccountMailMessage[] = [];

  async send(message: AccountMailMessage): Promise<void> {
    this.messages.push(message);
  }

  clear(): void {
    this.messages.length = 0;
  }
}