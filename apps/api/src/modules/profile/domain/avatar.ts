/**
 * 定制头像领域规则（ADR-0002）：程序化 SVG 部件拼装。
 * 纯函数，不依赖 NestJS / Prisma / Vue。部件 ID 与色板只增不删，旧组合永远可渲染。
 */

export const AVATAR_VERSION = 1;

export const AVATAR_SLOTS = [
  'face',
  'eyes',
  'brows',
  'mouth',
  'hair',
  'accessory',
  'top',
  'background',
] as const;
export type AvatarSlot = (typeof AVATAR_SLOTS)[number];

/** 每个维度的部件白名单。`accessory` 含 `none` 表示无配饰。只增不删。 */
export const AVATAR_PARTS: Record<AvatarSlot, readonly string[]> = {
  face: ['face-round', 'face-oval', 'face-square'],
  eyes: ['eyes-dot', 'eyes-wide', 'eyes-happy'],
  brows: ['brows-soft', 'brows-bold'],
  mouth: ['mouth-smile', 'mouth-open', 'mouth-calm'],
  hair: ['hair-short', 'hair-bob', 'hair-curly', 'hair-bun'],
  accessory: ['none', 'acc-glasses', 'acc-beanie', 'acc-earring'],
  top: ['top-tee', 'top-hoodie', 'top-collar'],
  background: ['bg-plain', 'bg-dots', 'bg-arc'],
};

/** 点缀色板：人物主体黑白灰，仅配饰/上衣/背景使用这些明亮色。只增不删。 */
export const ACCENT_PALETTE = ['orange', 'blue', 'yellow', 'none'] as const;

export const COLOR_SLOTS = ['accessory', 'top', 'background'] as const;
export type ColorSlot = (typeof COLOR_SLOTS)[number];

export interface AvatarComposition {
  version: number;
  parts: Record<AvatarSlot, string>;
  colors: Record<ColorSlot, number>;
}

export interface AvatarCatalogSlot {
  slot: AvatarSlot;
  parts: readonly string[];
}

export interface AvatarCatalogPalette {
  slot: ColorSlot;
  colors: readonly string[];
}

export interface AvatarCatalog {
  version: number;
  slots: AvatarCatalogSlot[];
  palettes: AvatarCatalogPalette[];
}

export type AvatarValidation =
  | { ok: true; value: AvatarComposition }
  | { ok: false; errors: string[] };

/** 定制器消费的部件目录；前后端部件一致性的单一事实源。 */
export function avatarCatalog(): AvatarCatalog {
  return {
    version: AVATAR_VERSION,
    slots: AVATAR_SLOTS.map((slot) => ({ slot, parts: AVATAR_PARTS[slot] })),
    palettes: COLOR_SLOTS.map((slot) => ({ slot, colors: ACCENT_PALETTE })),
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every((key) => key in value);
}

/** 白名单 + 范围校验；任意合法组合天然合规，无需逐张审核。 */
export function validateAvatarComposition(input: unknown): AvatarValidation {
  if (!isPlainObject(input)) {
    return { ok: false, errors: ['avatar:invalid'] };
  }

  const errors: string[] = [];

  if (input.version !== AVATAR_VERSION) {
    errors.push('avatar:version');
  }

  const parts = input.parts;
  if (!isPlainObject(parts) || !hasExactKeys(parts, AVATAR_SLOTS)) {
    errors.push('avatar:parts');
  } else {
    for (const slot of AVATAR_SLOTS) {
      const partId = parts[slot];
      if (typeof partId !== 'string' || !AVATAR_PARTS[slot].includes(partId)) {
        errors.push(`avatar:parts.${slot}`);
      }
    }
  }

  const colors = input.colors;
  if (!isPlainObject(colors) || !hasExactKeys(colors, COLOR_SLOTS)) {
    errors.push('avatar:colors');
  } else {
    for (const slot of COLOR_SLOTS) {
      const index = colors[slot];
      if (
        typeof index !== 'number' ||
        !Number.isInteger(index) ||
        index < 0 ||
        index >= ACCENT_PALETTE.length
      ) {
        errors.push(`avatar:colors.${slot}`);
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, value: input as unknown as AvatarComposition };
}

function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 未定制用户的确定性默认头像：同一用户稳定，不同用户不同，且一定合法。 */
export function defaultAvatarFor(userId: string): AvatarComposition {
  const rand = mulberry32(hashString(userId));
  const parts = {} as Record<AvatarSlot, string>;
  for (const slot of AVATAR_SLOTS) {
    const options = AVATAR_PARTS[slot];
    parts[slot] = options[Math.floor(rand() * options.length)]!;
  }
  const colors = {} as Record<ColorSlot, number>;
  for (const slot of COLOR_SLOTS) {
    colors[slot] = Math.floor(rand() * ACCENT_PALETTE.length);
  }
  return { version: AVATAR_VERSION, parts, colors };
}