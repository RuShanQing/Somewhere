import { Injectable } from '@nestjs/common';
import { indexPenpalPairs, toPenpalView } from './domain/penpal-policy';
import { PenpalRepository } from './repositories/penpal.repository';

/**
 * PenpalModule 对邮局公开的最小读取入口。
 * 只返回双方同意仍 ACTIVE 的信友 ID，不暴露同意方向、时间或撤销原因。
 * 封锁不在这里预过滤：U-04 要求封锁与不接信返回完全一致的中性不可达响应，
 * 由邮局抗探测层统一降级；收件人列表的等价过滤由邮局自行叠加。
 */
@Injectable()
export class PenpalReader {
  constructor(private readonly penpals: PenpalRepository) {}

  async listActiveCounterpartIds(userId: string): Promise<string[]> {
    const rows = await this.penpals.listForUser(userId);
    const pairById = indexPenpalPairs(userId, rows);

    return Array.from(pairById.entries())
      .filter(([, pair]) => toPenpalView(pair) === 'ACTIVE')
      .map(([counterpartId]) => counterpartId);
  }
}
