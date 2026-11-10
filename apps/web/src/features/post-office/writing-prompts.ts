export interface WritingPromptItem {
  id: string;
  title: string;
  hint: string;
}

/**
 * 写信灵感是静态内容，不来自接口，也不会生成草稿。
 * 点开只进入写信页，写不写、寄不寄都由用户决定。
 */
export const DEFAULT_WRITING_PROMPT: WritingPromptItem = {
  id: 'rain',
  title: '写一场雨',
  hint: '雨落在哪座城市？你当时在做什么？',
};

export const WRITING_PROMPTS: ReadonlyArray<WritingPromptItem> = [
  DEFAULT_WRITING_PROMPT,
  { id: 'window', title: '写你窗外', hint: '此刻窗外最远能看见什么？' },
  { id: 'meal', title: '写一顿饭', hint: '最近一次慢慢吃完的饭，是谁做的？' },
];
