export interface AccountMailMessage {
  to: string;
  subject: string;
  text: string;
}

export const MAIL_SERVICE = Symbol('MAIL_SERVICE');

/**
 * 账号安全邮件发送适配器（U-02）。
 * 当前唯一实现是可检查的内存替身；接入真实邮件服务前不得宣称邮件已触达用户。
 */
export interface MailService {
  send(message: AccountMailMessage): Promise<void>;
}