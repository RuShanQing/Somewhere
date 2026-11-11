import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseLiteratureDocument } from '../../src/modules/literature/domain/literature-front-matter';
import { curate, verifyCandidate } from '../../src/modules/literature/source/curator';
import { CuratorError } from '../../src/modules/literature/source/source-errors';
import { runCuratorCli } from '../../src/tools/curate-literature';

const BODY = '窗边有一盏灯。\n\n风从走廊尽头吹过来。';
const NOW = new Date('2026-11-10T12:00:00.000Z');
const WORK_ID = 'a-window-at-dusk';

interface SourceRecordView {
  input: { fileSha256: string | null; format: string; textRole: string };
  source: { sourceUrl: string | null; retrievedAt: string };
  metadata: Record<string, { value: string | null; origin: string }>;
  extraction: { status: string; paragraphs: number };
  moodSuggestions: Array<{ mood: string; verified: boolean }>;
  candidate: { path: string; contentSha256: string } | null;
  aiIntroSuggestion: string | null;
}

const tempRoots: string[] = [];

function makeLibrary(): { root: string; base: string } {
  const base = mkdtempSync(join(tmpdir(), 'somewhere-lit-'));
  const root = join(base, 'library');
  mkdirSync(join(root, 'incoming'), { recursive: true });
  mkdirSync(join(root, 'review'), { recursive: true });
  tempRoots.push(base);
  return { root, base };
}

function baseItem(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    workId: WORK_ID,
    input: 'incoming/text.txt',
    format: 'TXT',
    textRole: 'ORIGINAL',
    metadata: {
      title: '黄昏的窗',
      author: '测试写作者',
      originalLanguage: 'zh-Hans',
      displayLanguage: 'zh-Hans',
      form: 'essay',
      mood: 'ordinary-days',
    },
    source: {
      retrievedAt: '2026-11-10T00:00:00.000Z',
      sourceUrl: 'https://example.test/text',
      bibliographicEdition: '示例选集 2003',
    },
    ...overrides,
  };
}

function writeManifest(root: string, items: Record<string, unknown>[]): string {
  const path = join(root, 'incoming', 'manifest.json');
  writeFileSync(path, JSON.stringify({ schemaVersion: 1, items }, null, 2), 'utf8');
  return path;
}

function writeInput(root: string, content = BODY, relative = 'incoming/text.txt'): string {
  const path = join(root, relative);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, 'utf8');
  return path;
}

function readRecord(root: string): SourceRecordView {
  return JSON.parse(
    readFileSync(join(root, 'review', `${WORK_ID}.source.json`), 'utf8'),
  ) as SourceRecordView;
}

afterEach(() => {
  while (tempRoots.length > 0) {
    const path = tempRoots.pop();
    if (path !== undefined) {
      rmSync(path, { recursive: true, force: true });
    }
  }
});

describe('候选整理器', () => {
  it('生成候选稿与来源记录，且不触碰 approved / approvals.json', () => {
    const { root } = makeLibrary();
    writeInput(root);
    writeFileSync(join(root, 'approvals.json'), '{"schemaVersion":1}\n', 'utf8');
    mkdirSync(join(root, 'approved'), { recursive: true });
    writeFileSync(join(root, 'approved', 'sentinel.txt'), 'KEEP', 'utf8');

    const manifestPath = writeManifest(root, [baseItem()]);
    const summary = curate({ root, manifestPath, now: NOW });

    expect(summary.failed).toBe(false);
    expect(summary.items[0]?.status).toBe('CANDIDATE');

    const markdown = readFileSync(join(root, 'review', `${WORK_ID}.candidate.md`), 'utf8');
    const parsed = parseLiteratureDocument({ fileName: `${WORK_ID}.md`, raw: markdown });
    expect(parsed.body).toBe(BODY);
    expect(parsed.frontMatter.mood).toBe('ORDINARY_DAYS');
    expect(parsed.frontMatter.form).toBe('ESSAY');

    const record = readRecord(root);
    expect(record.input.fileSha256).toBe(
      createHash('sha256').update(Buffer.from(BODY, 'utf8')).digest('hex'),
    );
    expect(record.input.format).toBe('TXT');
    expect(record.source.sourceUrl).toBe('https://example.test/text');
    expect(record.source.retrievedAt).toBe('2026-11-10T00:00:00.000Z');
    expect(record.input.textRole).toBe('ORIGINAL');
    expect(record.metadata['author']).toEqual({ value: '测试写作者', origin: 'MANIFEST' });
    expect(record.metadata['translator']?.origin).toBe('PENDING');
    expect(record.moodSuggestions.every((entry) => entry.verified === false)).toBe(true);
    expect(record.extraction).toMatchObject({ status: 'EXTRACTED', paragraphs: 2 });
    expect(record.candidate?.path).toBe(`review/${WORK_ID}.candidate.md`);

    expect(readFileSync(join(root, 'approved', 'sentinel.txt'), 'utf8')).toBe('KEEP');
    expect(readFileSync(join(root, 'approvals.json'), 'utf8')).toBe('{"schemaVersion":1}\n');
    expect(readdirSync(join(root, 'incoming')).sort()).toEqual(['manifest.json', 'text.txt']);
  });

  it('缺少文体/心境时只生成书目草案，不复制正文', () => {
    const { root } = makeLibrary();
    writeInput(root);
    const manifestPath = writeManifest(root, [
      baseItem({
        metadata: {
          title: '黄昏的窗',
          originalLanguage: 'zh-Hans',
          displayLanguage: 'zh-Hans',
        },
      }),
    ]);

    const summary = curate({ root, manifestPath, now: NOW });
    expect(summary.items[0]?.status).toBe('BIBLIOGRAPHY_ONLY');
    expect(existsSync(join(root, 'review', `${WORK_ID}.candidate.md`))).toBe(false);

    const draft = readFileSync(join(root, 'review', `${WORK_ID}.bibliography.md`), 'utf8');
    expect(draft).toContain('不包含任何作品正文');
    expect(draft).not.toContain('窗边有一盏灯');

    const record = readRecord(root);
    expect(record.metadata['form']?.origin).toBe('PENDING');
    expect(record.metadata['author']?.value).toBe('待人工核验');
  });

  it('输入缺失时报告失败并留下来源记录', () => {
    const { root } = makeLibrary();
    const manifestPath = writeManifest(root, [baseItem({ input: 'incoming/missing.txt' })]);

    const summary = curate({ root, manifestPath, now: NOW });
    const item = summary.items[0];
    expect(item?.status).toBe('FAILED');
    expect(item?.issues.some((issue) => issue.code === 'SOURCE_FILE_MISSING')).toBe(true);
    expect(readRecord(root).extraction.status).toBe('FAILED');
  });

  it('同作品同文件视为未变化，同作品不同内容拒绝覆盖', () => {
    const { root } = makeLibrary();
    writeInput(root);
    const manifestPath = writeManifest(root, [baseItem()]);

    expect(curate({ root, manifestPath, now: NOW }).items[0]?.status).toBe('CANDIDATE');
    expect(curate({ root, manifestPath, now: NOW }).items[0]?.status).toBe('UNCHANGED');

    const candidatePath = join(root, 'review', `${WORK_ID}.candidate.md`);
    const before = readFileSync(candidatePath, 'utf8');

    writeInput(root, '完全不同的正文。\n\n另一段。');
    const duplicate = curate({ root, manifestPath, now: NOW });

    expect(duplicate.items[0]?.status).toBe('DUPLICATE');
    expect(duplicate.items[0]?.duplicates[0]?.kind).toBe('SAME_WORK_ID_DIFFERENT_HASH');
    expect(readFileSync(candidatePath, 'utf8')).toBe(before);
  });

  it('按标记截取节选，并能与原文件对照', () => {
    const { root } = makeLibrary();
    writeInput(root, '前言。\n\n【开始】节选正文。\n\n节选第二段。【结束】\n\n后记。');
    const manifestPath = writeManifest(root, [
      baseItem({ excerpt: { startMarker: '【开始】', endMarker: '【结束】' } }),
    ]);

    const summary = curate({ root, manifestPath, now: NOW });
    expect(summary.items[0]?.status).toBe('CANDIDATE');

    const parsed = parseLiteratureDocument({
      fileName: `${WORK_ID}.md`,
      raw: readFileSync(join(root, 'review', `${WORK_ID}.candidate.md`), 'utf8'),
    });
    expect(parsed.body.startsWith('【开始】')).toBe(true);
    expect(parsed.body).not.toContain('后记');

    const verification = verifyCandidate(root, WORK_ID);
    expect(verification.matched).toBe(true);
    expect(verification.candidateModified).toBe(false);
  });

  it('候选稿被手改后能检测出来', () => {
    const { root } = makeLibrary();
    writeInput(root);
    const manifestPath = writeManifest(root, [baseItem()]);
    curate({ root, manifestPath, now: NOW });

    const candidatePath = join(root, 'review', `${WORK_ID}.candidate.md`);
    writeFileSync(candidatePath, `${readFileSync(candidatePath, 'utf8')}\n后来加的一段。\n`, 'utf8');

    const verification = verifyCandidate(root, WORK_ID);
    expect(verification.candidateModified).toBe(true);
    expect(verification.matched).toBe(false);
  });

  it('拒绝越出文学根目录的输入路径', () => {
    const { root, base } = makeLibrary();
    const outside = join(base, 'outside.txt');
    writeFileSync(outside, '目录外内容', 'utf8');

    const manifestPath = writeManifest(root, [baseItem({ input: '../outside.txt' })]);
    const summary = curate({ root, manifestPath, now: NOW });

    expect(summary.items[0]?.status).toBe('FAILED');
    expect(summary.items[0]?.issues.some((issue) => issue.code === 'SOURCE_PATH_UNSAFE')).toBe(true);
    expect(readFileSync(outside, 'utf8')).toBe('目录外内容');
  });

  it('AI 建议导读单独成文件，绝不进入候选正文', () => {
    const { root } = makeLibrary();
    writeInput(root);
    const manifestPath = writeManifest(root, [
      baseItem({ aiIntroSuggestion: '这是一段机器建议，不应进入正文。' }),
    ]);

    curate({ root, manifestPath, now: NOW });

    const candidate = readFileSync(join(root, 'review', `${WORK_ID}.candidate.md`), 'utf8');
    expect(candidate).not.toContain('机器建议');

    const intro = readFileSync(join(root, 'review', `${WORK_ID}.intro-suggestion.md`), 'utf8');
    expect(intro).toContain('待人工核验');
    expect(intro).toContain('机器建议');
    expect(readRecord(root).aiIntroSuggestion).toBe(`review/${WORK_ID}.intro-suggestion.md`);
  });

  it('候选正文触犯 Schema 时失败且不写出候选稿', () => {
    const { root } = makeLibrary();
    writeInput(root, '<script>alert(1)</script>\n\n第二段。');
    const manifestPath = writeManifest(root, [baseItem()]);

    const summary = curate({ root, manifestPath, now: NOW });
    expect(summary.items[0]?.status).toBe('FAILED');
    expect(summary.items[0]?.issues.some((issue) => issue.code === 'SOURCE_CANDIDATE_INVALID')).toBe(
      true,
    );
    expect(existsSync(join(root, 'review', `${WORK_ID}.candidate.md`))).toBe(false);
  });

  it('清单中的非法文体会被拒绝', () => {
    const { root } = makeLibrary();
    writeInput(root);
    const manifestPath = writeManifest(root, [
      baseItem({
        metadata: {
          title: '黄昏的窗',
          author: '测试写作者',
          originalLanguage: 'zh-Hans',
          displayLanguage: 'zh-Hans',
          form: 'novel',
          mood: 'ordinary-days',
        },
      }),
    ]);

    try {
      curate({ root, manifestPath, now: NOW });
      throw new Error('预期清单校验失败');
    } catch (error) {
      expect(error).toBeInstanceOf(CuratorError);
      expect((error as CuratorError).code).toBe('SOURCE_MANIFEST_INVALID');
    }
  });

  it('CLI 正常与参数错误返回不同退出码', () => {
    const { root } = makeLibrary();
    writeInput(root);
    const manifestPath = writeManifest(root, [baseItem()]);
    const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    try {
      expect(runCuratorCli(['--root', root, '--manifest', manifestPath])).toBe(0);
      expect(runCuratorCli(['--root', root, '--verify', '--work-id', WORK_ID])).toBe(0);
      expect(runCuratorCli(['--nope'])).toBe(2);
    } finally {
      stdout.mockRestore();
      stderr.mockRestore();
    }
  });
});
