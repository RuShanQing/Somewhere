import { describe, expect, it } from 'vitest';
import {
  decodeEncounterCursor,
  encodeEncounterCursor,
} from '../../src/modules/encounter/domain/encounter-cursor';

const ID = '3f2b8c1e-9d4a-4f6b-8c2d-1e5f7a9b0c3d';
const DATE = '2026-12-06';

function raw(payload: string): string {
  return Buffer.from(payload, 'utf8').toString('base64url');
}

describe('相遇快照游标（规范往返校验）', () => {
  it('合法游标 encode/decode 往返一致', () => {
    const cursor = { dateKey: DATE, rank: 7, counterpartId: ID };
    const encoded = encodeEncounterCursor(cursor);
    expect(decodeEncounterCursor(encoded)).toEqual(cursor);
    expect(decodeEncounterCursor(encodeEncounterCursor({ dateKey: DATE, rank: 0, counterpartId: ID }))).toEqual({
      dateKey: DATE,
      rank: 0,
      counterpartId: ID,
    });
  });

  it('拒绝缺失/非法 base64/段数不符', () => {
    expect(decodeEncounterCursor(undefined)).toBeNull();
    expect(decodeEncounterCursor('')).toBeNull();
    expect(decodeEncounterCursor('not-a-cursor')).toBeNull();
    expect(decodeEncounterCursor(raw(`${DATE}|0`))).toBeNull();
    expect(decodeEncounterCursor(raw(`${DATE}|0|${ID}|extra`))).toBeNull();
  });

  it('拒绝非法日期键', () => {
    expect(decodeEncounterCursor(raw(`2026-13-40|0|${ID}`))).toBeNull();
    expect(decodeEncounterCursor(raw(`2026-1-06|0|${ID}`))).toBeNull();
    expect(decodeEncounterCursor(raw(`not-a-date|0|${ID}`))).toBeNull();
  });

  it('拒绝非法 rank：负数/小数/前导零/非数字', () => {
    expect(decodeEncounterCursor(raw(`${DATE}|-1|${ID}`))).toBeNull();
    expect(decodeEncounterCursor(raw(`${DATE}|1.5|${ID}`))).toBeNull();
    expect(decodeEncounterCursor(raw(`${DATE}|00|${ID}`))).toBeNull();
    expect(decodeEncounterCursor(raw(`${DATE}|01|${ID}`))).toBeNull();
    expect(decodeEncounterCursor(raw(`${DATE}|abc|${ID}`))).toBeNull();
    expect(decodeEncounterCursor(raw(`${DATE}||${ID}`))).toBeNull();
  });

  it('拒绝大写 UUID / 非 UUID / 尾部垃圾', () => {
    expect(decodeEncounterCursor(raw(`${DATE}|0|${ID.toUpperCase()}`))).toBeNull();
    expect(decodeEncounterCursor(raw(`${DATE}|0|not-a-uuid`))).toBeNull();
    expect(decodeEncounterCursor(raw(`${DATE}|0|${ID} `))).toBeNull();
  });

  it('拒绝非规范 base64url 编码（往返不一致）', () => {
    const canonical = encodeEncounterCursor({ dateKey: DATE, rank: 0, counterpartId: ID });
    expect(decodeEncounterCursor(`${canonical}=`)).toBeNull();
    expect(decodeEncounterCursor(`${canonical}A`)).toBeNull();
  });
});