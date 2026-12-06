export interface CoverPresetMeta {
  label: string;
  surface: string;
  surfaceDeep: string;
  spine: string;
  spineDeep: string;
  trim: string;
}

export interface VolumeStageMeta {
  label: string;
  badgeVariant: 'pill-sage' | 'pill-ochre' | 'pill';
  summary: string;
}

export type ChapterThemeVariant = 'apricot' | 'sage' | 'violet' | 'navy';

export interface ChapterThemeMeta {
  quarter: number;
  num: string;
  name: string;
  variant: ChapterThemeVariant;
  motifPath: string;
  motifAccent?: string;
}

const PRESETS: Record<string, [string, string, string, string, string, string]> = {
  ivory: ['象牙宣纸', '#fff8ea', '#f3e5cb', '#c6a76c', '#8f723e', 'var(--post-gold)'],
  lavender: ['灰紫布面', '#f3e8f1', '#e0cde0', '#7c5d7e', '#503852', 'var(--post-violet)'],
  sage: ['鼠尾草笺', '#e3ebd9', '#c8d6bc', '#7c8e6b', '#506043', 'var(--sage)'],
  parchment: ['暖羊皮纸', '#f8ecd6', '#ebd5b0', '#c18e4a', '#8c612a', 'var(--post-gold)'],
};

const DEFAULT_PRESET: [string, string, string, string, string, string] = [
  '素纸装帧',
  '#fff8ea',
  '#f3e5cb',
  '#c6a76c',
  '#8f723e',
  'var(--post-gold)',
];

const STAGE_META: Record<string, VolumeStageMeta> = {
  OPEN: {
    label: '正在书写',
    badgeVariant: 'pill-sage',
    summary: '当年册开放书写与珍藏，双方内容按服务端时间依次入册。',
  },
  GRACE: {
    label: '年度整理期',
    badgeVariant: 'pill-ochre',
    summary: '最后整理期仍可增改；期满后将冻结，双方一致可提前确认封存。',
  },
  LOCKED: {
    label: '已冻结',
    badgeVariant: 'pill',
    summary: '书页与装帧已定稿，仅可翻阅或等待双方共同确认封存。',
  },
  FROZEN_UNSEALED: {
    label: '期满只读',
    badgeVariant: 'pill',
    summary: '整理期届满未集齐双方确认，本书不再合册；已发布内容只读保留，草稿与未到期附页已失效。',
  },
  CLOSED_UNSEALED: {
    label: '历史只读',
    badgeVariant: 'pill',
    summary: '共同书写已结束，本书作为历史书册只读保留，不再新增或修改内容。',
  },
};

const CHAPTER_THEMES: Record<number, ChapterThemeMeta> = {
  1: {
    quarter: 1,
    num: '01',
    name: '春日来信',
    variant: 'apricot',
    motifPath:
      'M28 12h196v176H28Zm5 5h186v166H33ZM28 30l74-18m64 0 58 24M52 78h-7v44h7m146-44h7v44h-7m-22 38c8-13 18-24 30-34',
    motifAccent: 'M126 20l4 4-4 4-4-4Z',
  },
  2: {
    quarter: 2,
    num: '02',
    name: '城市散步',
    variant: 'sage',
    motifPath:
      'M36 184V56a90 46 0 0 1 180 0v128M32 34l44-12 48 22 54-20 40 22M46 164l50-16 54 24 58-20',
    motifAccent:
      'M76 20a2 2 0 1 1 0 4a2 2 0 1 1 0-4m102 2a2 2 0 1 1 0 4a2 2 0 1 1 0-4m-28 148a2 2 0 1 1 0 4a2 2 0 1 1 0-4',
  },
  3: {
    quarter: 3,
    num: '03',
    name: '海边周末',
    variant: 'violet',
    motifPath:
      'M128 24a72 72 0 1 0 0 144a72 72 0 1 0 0-144m0 8a64 64 0 1 0 0 128a64 64 0 1 0 0-128M26 24q102-18 200 0M26 176q102 18 200 0',
    motifAccent: 'M128 17l3 5-3 5-3-5Z',
  },
  4: {
    quarter: 4,
    num: '04',
    name: '冬夜絮语',
    variant: 'navy',
    motifPath:
      'M28 12h196v176H28ZM128 12v176M28 100h196M48 16l156 168m0-168L48 184M28 54l196 92m0-92L28 146',
    motifAccent: 'M128 52a48 48 0 1 0 0 96a48 48 0 1 0 0-96',
  },
};

export function coverPresetMeta(preset: string | null | undefined): CoverPresetMeta {
  const [label, surface, surfaceDeep, spine, spineDeep, trim] =
    (preset && PRESETS[preset]) || DEFAULT_PRESET;
  return { label, surface, surfaceDeep, spine, spineDeep, trim };
}

export function volumeStageMeta(
  stage: string | null | undefined,
  isEnded = false,
  lifecycleState?: string | null,
): VolumeStageMeta {
  // U-16 终态优先：期满冻结 / 结束归档直接使用生命周期文案。
  if (lifecycleState === 'FROZEN_UNSEALED' || lifecycleState === 'CLOSED_UNSEALED') {
    return STAGE_META[lifecycleState]!;
  }
  if (isEnded && stage !== 'LOCKED') {
    return {
      label: '历史只读',
      badgeVariant: 'pill',
      summary: '共同书写已结束，本书作为历史书册只读保留，不再新增或修改内容。',
    };
  }
  return (stage && STAGE_META[stage]) || { label: '整理中', badgeVariant: 'pill', summary: '' };
}

export function chapterThemeMeta(quarter: number): ChapterThemeMeta {
  return (
    CHAPTER_THEMES[quarter] || {
      quarter,
      num: String(quarter).padStart(2, '0'),
      name: `第 ${quarter} 季`,
      variant: 'apricot',
      motifPath: CHAPTER_THEMES[1]!.motifPath,
    }
  );
}

export function chapterStatusText(entryCount: number, stage: string, isEnded = false): string {
  return entryCount > 0 ? '已入册' : stage === 'LOCKED' || isEnded ? '未留页' : '待落笔';
}

export function sealProgress(seal: {
  confirmedByMe: boolean;
  counterpartConfirmed: boolean;
}): { confirmed: number; total: number; percent: number } {
  const confirmed = Number(seal.confirmedByMe) + Number(seal.counterpartConfirmed);
  return { confirmed, total: 2, percent: confirmed * 50 };
}

export function formatSealTime(value: string | null | undefined): string {
  if (!value) return '';
  return new Date(value).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });
}
