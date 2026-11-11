import type { LiteraryFormValue } from '../domain/literature-form';
import type { LiteraryMoodValue } from '../domain/literature-mood';

/**
 * 未来公开接口的最小形状。
 *
 * 仅定义类型，不注册 Controller、不进入 OpenAPI、不参与契约生成。
 * 永久不含：来源路径、版权证据、审批人、内部主键。
 */
export interface LiteratureCardView {
  workId: string;
  title: string;
  author: string;
  form: LiteraryFormValue;
  mood: LiteraryMoodValue;
  summary: string | null;
}

export interface LiteratureIssueView {
  /** UTC 日期，YYYY-MM-DD。 */
  issueDate: string;
  letter: LiteratureCardView | null;
}

export interface LiteratureDetailView extends LiteratureCardView {
  originalTitle: string | null;
  displayLanguage: string;
  body: string;
  publishedAt: string;
}

export interface LiteratureWindowStoryView {
  id: string;
  title: string;
  city: string;
  topics: string[];
  summary: string;
}

export interface LiteratureWindowView {
  story: LiteratureWindowStoryView | null;
}
