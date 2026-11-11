import type { AvatarComposition } from '@somewhere/api-client';

export type { AvatarComposition } from '@somewhere/api-client';

/**
 * 程序化 SVG 头像渲染（ADR-0002）。纯函数，无 API 请求。
 * 人物主体黑白灰 + 深灰粗轮廓；橙/电光蓝/柠檬黄仅用于点缀槽位。半身圆形构图。
 * 默认头像算法与 API `domain/avatar.ts` 保持一致。
 */

export const INK = '#3A3D42';
export const FACE_FILL = '#EDEDED';
export const HAIR_FILL = '#5A5E66';
export const BG_FILL = '#F4F5F7';

export const ACCENT_HEX: Record<string, string> = {
  orange: '#FF7A1A',
  blue: '#2D7FF9',
  yellow: '#FFD21F',
  none: '#C7CAD1',
};

const PALETTE = ['orange', 'blue', 'yellow', 'none'] as const;
const SLOTS = ['face', 'eyes', 'brows', 'mouth', 'hair', 'accessory', 'top', 'background'] as const;
const COLOR_SLOTS = ['accessory', 'top', 'background'] as const;
const PARTS: Record<string, readonly string[]> = {
  face: ['face-round', 'face-oval', 'face-square'],
  eyes: ['eyes-dot', 'eyes-wide', 'eyes-happy'],
  brows: ['brows-soft', 'brows-bold'],
  mouth: ['mouth-smile', 'mouth-open', 'mouth-calm'],
  hair: ['hair-short', 'hair-bob', 'hair-curly', 'hair-bun'],
  accessory: ['none', 'acc-glasses', 'acc-beanie', 'acc-earring'],
  top: ['top-tee', 'top-hoodie', 'top-collar'],
  background: ['bg-plain', 'bg-dots', 'bg-arc'],
};

function accent(index: number): string {
  const name = PALETTE[index] ?? 'none';
  return ACCENT_HEX[name] ?? '#C7CAD1';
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

/** 与 API 一致的确定性默认头像。 */
export function defaultAvatarFor(userId: string): AvatarComposition {
  const rand = mulberry32(hashString(userId));
  const parts: Record<string, string> = {};
  for (const slot of SLOTS) {
    const options = PARTS[slot] ?? [];
    parts[slot] = options[Math.floor(rand() * options.length)]!;
  }
  const colors: Record<string, number> = {};
  for (const slot of COLOR_SLOTS) {
    colors[slot] = Math.floor(rand() * PALETTE.length);
  }
  return { version: 1, parts, colors };
}

export function resolveComposition(
  userId: string,
  avatar?: AvatarComposition | null,
): AvatarComposition {
  return avatar ?? defaultAvatarFor(userId);
}

function backgroundPattern(id: string, color: string): string {
  if (id === 'bg-dots') {
    return `<circle cx="20" cy="22" r="3" fill="${color}"/><circle cx="82" cy="30" r="2.5" fill="${color}"/><circle cx="78" cy="80" r="3" fill="${color}"/>`;
  }
  if (id === 'bg-arc') {
    return `<path d="M12 72 A42 42 0 0 1 30 16" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round"/>`;
  }
  return '';
}

function topShape(id: string, color: string): string {
  const collar =
    id === 'top-collar'
      ? `<path d="M44 70 L50 78 L56 70" fill="none" stroke="${INK}" stroke-width="2.4"/>`
      : id === 'top-hoodie'
        ? `<path d="M40 72 Q50 80 60 72" fill="none" stroke="${INK}" stroke-width="2.4"/>`
        : '';
  return `<path d="M18 100 C18 78 34 70 50 70 C66 70 82 78 82 100 Z" fill="${color}" stroke="${INK}" stroke-width="3"/>${collar}`;
}

function faceShape(id: string): string {
  const attrs = `fill="${FACE_FILL}" stroke="${INK}" stroke-width="3"`;
  if (id === 'face-oval') {
    return `<ellipse cx="50" cy="46" rx="19" ry="23" ${attrs}/>`;
  }
  if (id === 'face-square') {
    return `<rect x="29" y="25" width="42" height="42" rx="13" ${attrs}/>`;
  }
  return `<circle cx="50" cy="46" r="22" ${attrs}/>`;
}

function hairShape(id: string): string {
  const attrs = `fill="${HAIR_FILL}" stroke="${INK}" stroke-width="3"`;
  if (id === 'hair-bob') {
    return `<path d="M26 52 C24 26 38 18 50 18 C62 18 76 26 74 52 C70 40 66 36 62 36 L62 30 C56 34 44 34 38 30 L38 36 C34 36 30 40 26 52 Z" ${attrs}/>`;
  }
  if (id === 'hair-curly') {
    return `<path d="M28 42 C24 30 34 20 42 22 C44 14 58 14 60 22 C70 20 78 30 72 42 C66 32 58 30 50 30 C42 30 34 32 28 42 Z" ${attrs}/>`;
  }
  if (id === 'hair-bun') {
    return `<circle cx="50" cy="17" r="7" ${attrs}/><path d="M28 44 C28 26 40 22 50 22 C60 22 72 26 72 44 C66 34 58 32 50 32 C42 32 34 34 28 44 Z" ${attrs}/>`;
  }
  return `<path d="M28 44 C28 26 40 20 50 20 C60 20 72 26 72 44 C66 34 58 32 50 32 C42 32 34 34 28 44 Z" ${attrs}/>`;
}

function eyesShape(id: string): string {
  if (id === 'eyes-wide') {
    return `<ellipse cx="42" cy="46" rx="3.4" ry="4" fill="${INK}"/><ellipse cx="58" cy="46" rx="3.4" ry="4" fill="${INK}"/>`;
  }
  if (id === 'eyes-happy') {
    return `<path d="M38 47 Q42 42 46 47" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><path d="M54 47 Q58 42 62 47" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`;
  }
  return `<circle cx="42" cy="46" r="2.6" fill="${INK}"/><circle cx="58" cy="46" r="2.6" fill="${INK}"/>`;
}

function browsShape(id: string): string {
  if (id === 'brows-bold') {
    return `<rect x="38" y="37" width="8" height="2.6" rx="1.3" fill="${INK}"/><rect x="54" y="37" width="8" height="2.6" rx="1.3" fill="${INK}"/>`;
  }
  return `<path d="M38 39 Q42 37 46 39" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/><path d="M54 39 Q58 37 62 39" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`;
}

function mouthShape(id: string): string {
  if (id === 'mouth-open') {
    return `<ellipse cx="50" cy="56" rx="4" ry="5" fill="${INK}"/>`;
  }
  if (id === 'mouth-calm') {
    return `<path d="M45 56 L55 56" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`;
  }
  return `<path d="M44 55 Q50 60 56 55" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`;
}

function accessoryShape(id: string, color: string): string {
  if (id === 'acc-glasses') {
    return `<circle cx="42" cy="46" r="6" fill="none" stroke="${color}" stroke-width="2.4"/><circle cx="58" cy="46" r="6" fill="none" stroke="${color}" stroke-width="2.4"/><path d="M48 46 L52 46" stroke="${color}" stroke-width="2.4"/>`;
  }
  if (id === 'acc-beanie') {
    return `<path d="M28 40 C28 24 40 18 50 18 C60 18 72 24 72 40 L72 36 C66 30 58 28 50 28 C42 28 34 30 28 36 Z" fill="${color}" stroke="${INK}" stroke-width="3"/>`;
  }
  if (id === 'acc-earring') {
    return `<circle cx="28" cy="52" r="2.6" fill="${color}" stroke="${INK}" stroke-width="1.5"/>`;
  }
  return '';
}

/** 渲染圆形半身头像 SVG 字符串。部件 ID 均来自服务端白名单。 */
export function renderAvatarSvg(composition: AvatarComposition): string {
  const parts = composition.parts;
  const colors = composition.colors;
  const topColor = accent(colors.top ?? 3);
  const accColor = accent(colors.accessory ?? 3);
  const bgColor = accent(colors.background ?? 3);

  const inner = [
    backgroundPattern(parts.background ?? 'bg-plain', bgColor),
    topShape(parts.top ?? 'top-tee', topColor),
    faceShape(parts.face ?? 'face-round'),
    hairShape(parts.hair ?? 'hair-short'),
    eyesShape(parts.eyes ?? 'eyes-dot'),
    browsShape(parts.brows ?? 'brows-soft'),
    mouthShape(parts.mouth ?? 'mouth-smile'),
    accessoryShape(parts.accessory ?? 'none', accColor),
  ].join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img"><defs><clipPath id="avatarClip"><circle cx="50" cy="50" r="50"/></clipPath></defs><circle cx="50" cy="50" r="50" fill="${BG_FILL}"/><g clip-path="url(#avatarClip)">${inner}</g><circle cx="50" cy="50" r="49" fill="none" stroke="${INK}" stroke-width="2"/></svg>`;
}

export function avatarDataUri(composition: AvatarComposition): string {
  return `data:image/svg+xml,${encodeURIComponent(renderAvatarSvg(composition))}`;
}