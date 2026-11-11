import { describe, expect, it } from 'vitest';
import {
  ACCENT_PALETTE,
  AVATAR_SLOTS,
  AVATAR_VERSION,
  COLOR_SLOTS,
  avatarCatalog,
  defaultAvatarFor,
  validateAvatarComposition,
} from '../../src/modules/profile/domain/avatar';

/** 独立构造一个合法组合（部件 ID 取自 Spec 附录 C 的维度约定）。 */
function validComposition() {
  return {
    version: AVATAR_VERSION,
    parts: {
      face: 'face-round',
      eyes: 'eyes-dot',
      brows: 'brows-soft',
      mouth: 'mouth-smile',
      hair: 'hair-short',
      accessory: 'none',
      top: 'top-tee',
      background: 'bg-plain',
    },
    colors: { accessory: 0, top: 1, background: 3 },
  };
}

describe('头像部件目录', () => {
  it('固定八个维度与点缀色板，版本为 1', () => {
    expect(AVATAR_VERSION).toBe(1);
    expect([...AVATAR_SLOTS]).toEqual([
      'face',
      'eyes',
      'brows',
      'mouth',
      'hair',
      'accessory',
      'top',
      'background',
    ]);
    expect([...COLOR_SLOTS]).toEqual(['accessory', 'top', 'background']);
    expect([...ACCENT_PALETTE]).toEqual(['orange', 'blue', 'yellow', 'none']);
  });

  it('catalog 暴露每个维度的部件与色板，供定制器消费', () => {
    const catalog = avatarCatalog();
    expect(catalog.version).toBe(AVATAR_VERSION);
    expect(catalog.slots.map((slot) => slot.slot)).toEqual([...AVATAR_SLOTS]);
    for (const slot of catalog.slots) {
      expect(slot.parts.length).toBeGreaterThan(0);
      expect(new Set(slot.parts).size).toBe(slot.parts.length);
    }
    // 配饰允许“无”
    const accessory = catalog.slots.find((slot) => slot.slot === 'accessory')!;
    expect(accessory.parts).toContain('none');
    expect(catalog.palettes.map((palette) => palette.slot)).toEqual([...COLOR_SLOTS]);
    for (const palette of catalog.palettes) {
      expect(palette.colors).toEqual([...ACCENT_PALETTE]);
    }
  });
});

describe('头像组合校验', () => {
  it('接受合法组合并原样返回', () => {
    const input = validComposition();
    const result = validateAvatarComposition(input);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual(input);
    }
  });

  it('拒绝非对象 / null / 数组', () => {
    for (const bad of [null, undefined, 42, 'x', []]) {
      const result = validateAvatarComposition(bad);
      expect(result.ok).toBe(false);
    }
  });

  it('拒绝不支持的版本', () => {
    const result = validateAvatarComposition({ ...validComposition(), version: 99 });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toContain('avatar:version');
    }
  });

  it('拒绝白名单外的部件 ID', () => {
    const input = validComposition();
    input.parts.face = 'face-unknown';
    const result = validateAvatarComposition(input);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toContain('avatar:parts.face');
    }
  });

  it('拒绝缺失或多余的维度', () => {
    const missing = validComposition();
    delete (missing.parts as Record<string, unknown>).hair;
    expect(validateAvatarComposition(missing).ok).toBe(false);

    const extra = validComposition();
    (extra.parts as Record<string, unknown>).hat = 'hat-x';
    const extraResult = validateAvatarComposition(extra);
    expect(extraResult.ok).toBe(false);
    if (!extraResult.ok) {
      expect(extraResult.errors).toContain('avatar:parts');
    }
  });

  it('拒绝越界或非整数的色板索引', () => {
    for (const bad of [-1, ACCENT_PALETTE.length, 1.5, Number.NaN]) {
      const input = validComposition();
      input.colors.top = bad;
      const result = validateAvatarComposition(input);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors).toContain('avatar:colors.top');
      }
    }
  });

  it('拒绝缺失或多余的色板槽位', () => {
    const missing = validComposition();
    delete (missing.colors as Record<string, unknown>).background;
    expect(validateAvatarComposition(missing).ok).toBe(false);

    const extra = validComposition();
    (extra.colors as Record<string, unknown>).hair = 0;
    expect(validateAvatarComposition(extra).ok).toBe(false);
  });
});

describe('默认头像', () => {
  it('同一用户确定性稳定', () => {
    expect(defaultAvatarFor('user-a')).toEqual(defaultAvatarFor('user-a'));
  });

  it('不同用户得到不同形象', () => {
    expect(defaultAvatarFor('user-a')).not.toEqual(defaultAvatarFor('user-b'));
  });

  it('默认形象一定是合法组合', () => {
    for (const id of ['user-a', 'user-b', '0b6a3b1e-2bd4-4a5f-9a2c-2a3f4c5d6e7f', '']) {
      const result = validateAvatarComposition(defaultAvatarFor(id));
      expect(result.ok).toBe(true);
    }
  });
});