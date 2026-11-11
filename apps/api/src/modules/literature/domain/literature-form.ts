/** 体裁机器值：库内只存这里的大写常量，Front Matter 使用 kebab-case。 */
export const LITERARY_FORMS = ['ESSAY', 'POEM', 'LETTER', 'EXCERPT'] as const;

export type LiteraryFormValue = (typeof LITERARY_FORMS)[number];

const FORM_SLUGS: Record<LiteraryFormValue, string> = {
  ESSAY: 'essay',
  POEM: 'poem',
  LETTER: 'letter',
  EXCERPT: 'excerpt',
};

const FORM_LABELS: Record<LiteraryFormValue, string> = {
  ESSAY: '随笔',
  POEM: '诗',
  LETTER: '书信',
  EXCERPT: '摘录',
};

export function isLiteraryForm(value: string): value is LiteraryFormValue {
  return (LITERARY_FORMS as readonly string[]).includes(value);
}

/** Front Matter 输入：只接受小写 kebab-case，拒绝大写机器值。 */
export function findLiteraryFormBySlug(value: string): LiteraryFormValue | null {
  const normalized = value.trim();
  const found = LITERARY_FORMS.find((form) => FORM_SLUGS[form] === normalized);
  return found ?? null;
}

export function literaryFormSlug(value: LiteraryFormValue): string {
  return FORM_SLUGS[value];
}

export function literaryFormLabel(value: LiteraryFormValue): string {
  return FORM_LABELS[value];
}

export function literaryFormSlugs(): string[] {
  return LITERARY_FORMS.map((form) => FORM_SLUGS[form]);
}
