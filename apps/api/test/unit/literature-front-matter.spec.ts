import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  LiteratureContractError,
  type LiteratureContractErrorCode,
} from '../../src/modules/literature/domain/literature-errors';
import {
  LITERATURE_BODY_MAX,
  LITERATURE_SCHEMA_VERSION,
  parseLiteratureDocument,
} from '../../src/modules/literature/domain/literature-front-matter';

// 测试专用短句：不是真实作品，也不冒充任何作者。
const BASE_FIELDS: Record<string, unknown> = {
  schemaVersion: LITERATURE_SCHEMA_VERSION,
  workId: 'a-window-at-dusk',
  title: '黄昏的窗',
  author: '测试写作者',
  originalLanguage: 'zh-Hans',
  displayLanguage: 'zh-Hans',
  form: 'essay',
  mood: 'ordinary-days',
};

const BASE_BODY = '窗边有一盏灯。\n\n风从走廊尽头吹过来。';

function buildDocument(
  overrides: Record<string, unknown> = {},
  body: string = BASE_BODY,
  fileName = 'a-window-at-dusk.md',
): { fileName: string; raw: string } {
  const fields: Record<string, unknown> = { ...BASE_FIELDS, ...overrides };
  const lines = Object.entries(fields)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}: ${String(value)}`);
  return {
    fileName,
    raw: `---\n${lines.join('\n')}\n---\n\n${body}\n`,
  };
}

function expectError(
  action: () => unknown,
  code: LiteratureContractErrorCode,
): LiteratureContractError {
  try {
    action();
  } catch (error) {
    expect(error).toBeInstanceOf(LiteratureContractError);
    const contractError = error as LiteratureContractError;
    expect(contractError.code).toBe(code);
    return contractError;
  }
  throw new Error(`预期抛出 ${code}，但没有抛错`);
}

describe('世界来信 Front Matter 解析', () => {
  it('正常解析并绑定原始字节哈希', () => {
    const source = buildDocument(
      {
        originalTitle: 'A Window at Dusk',
        sourceEdition: '示例选集 2003',
        summary: '一盏灯，一阵风。',
      },
      BASE_BODY,
    );

    const parsed = parseLiteratureDocument(source);

    expect(parsed.frontMatter).toEqual({
      schemaVersion: LITERATURE_SCHEMA_VERSION,
      workId: 'a-window-at-dusk',
      title: '黄昏的窗',
      originalTitle: 'A Window at Dusk',
      author: '测试写作者',
      originalLanguage: 'zh-Hans',
      displayLanguage: 'zh-Hans',
      form: 'ESSAY',
      mood: 'ORDINARY_DAYS',
      sourceEdition: '示例选集 2003',
      summary: '一盏灯，一阵风。',
    });
    expect(parsed.body).toBe(BASE_BODY);
    expect(parsed.contentHash).toBe(
      createHash('sha256').update(Buffer.from(source.raw, 'utf8')).digest('hex'),
    );
    expect(parsed.contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('换行风格不同即产生不同哈希：审批绑定原始字节', () => {
    const lf = buildDocument();
    const crlf = { fileName: lf.fileName, raw: lf.raw.replace(/\n/g, '\r\n') };

    const parsedLf = parseLiteratureDocument(lf);
    const parsedCrlf = parseLiteratureDocument(crlf);

    expect(parsedLf.frontMatter).toEqual(parsedCrlf.frontMatter);
    expect(parsedLf.body).toBe(parsedCrlf.body);
    expect(parsedLf.contentHash).not.toBe(parsedCrlf.contentHash);
  });

  it('缺失任一必填字段都拒绝', () => {
    const required = [
      'schemaVersion',
      'workId',
      'title',
      'author',
      'originalLanguage',
      'displayLanguage',
      'form',
      'mood',
    ];

    for (const key of required) {
      const lines = Object.entries(BASE_FIELDS)
        .filter(([name]) => name !== key)
        .map(([name, value]) => `${name}: ${String(value)}`);
      const raw = `---\n${lines.join('\n')}\n---\n\n正文仍在。\n`;

      expectError(
        () => parseLiteratureDocument({ fileName: 'a-window-at-dusk.md', raw }),
        'LITERATURE_FIELD_MISSING',
      );
    }
  });

  it('正文为空、纯空白都拒绝', () => {
    for (const body of ['', '   ', '\n\n\t\n']) {
      expectError(() => parseLiteratureDocument(buildDocument({}, body)), 'LITERATURE_BODY_EMPTY');
    }
  });

  it('正文超过上限拒绝', () => {
    const body = '灯'.repeat(LITERATURE_BODY_MAX + 1);
    expectError(() => parseLiteratureDocument(buildDocument({}, body)), 'LITERATURE_BODY_TOO_LONG');
  });

  it('未知文体与大写机器值都拒绝', () => {
    for (const form of ['novel', 'ESSAY']) {
      expectError(
        () => parseLiteratureDocument(buildDocument({ form })),
        'LITERATURE_FIELD_INVALID',
      );
    }
  });

  it('未知心境与中文标签都拒绝', () => {
    for (const mood of ['happy', '平凡日常']) {
      expectError(
        () => parseLiteratureDocument(buildDocument({ mood })),
        'LITERATURE_FIELD_INVALID',
      );
    }
  });

  it('八类心境与四种文体都能解析', () => {
    const moods = [
      'hometown-and-return',
      'solitude-and-aloneness',
      'people-and-encounter',
      'city-and-distance',
      'seasons-and-weather',
      'time-and-memory',
      'ordinary-days',
      'love-and-farewell',
    ];
    const forms = ['essay', 'poem', 'letter', 'excerpt'];

    for (const mood of moods) {
      const parsed = parseLiteratureDocument(buildDocument({ mood }));
      expect(parsed.frontMatter.mood).toBe(
        mood.toUpperCase().replace(/-/g, '_'),
      );
    }
    for (const form of forms) {
      const parsed = parseLiteratureDocument(buildDocument({ form }));
      expect(parsed.frontMatter.form).toBe(form.toUpperCase());
    }
  });

  it('文件名必须等于 workId', () => {
    expectError(
      () => parseLiteratureDocument(buildDocument({}, BASE_BODY, 'another-name.md')),
      'LITERATURE_WORK_ID_MISMATCH',
    );
  });

  it('workId 只允许小写字母数字与连字符', () => {
    for (const workId of ['A-Window', 'a_window', '-edge', 'edge-']) {
      expectError(
        () => parseLiteratureDocument(buildDocument({ workId }, BASE_BODY, `${workId}.md`)),
        'LITERATURE_FIELD_INVALID',
      );
    }
  });

  it('正文之外的审批或发布状态一律拒绝', () => {
    for (const key of ['approved', 'published', 'status', 'sha256', 'rights']) {
      expectError(
        () => parseLiteratureDocument(buildDocument({ [key]: 'true' })),
        'LITERATURE_FIELD_FORBIDDEN',
      );
    }
  });

  it('未知 Front Matter 字段拒绝', () => {
    expectError(
      () => parseLiteratureDocument(buildDocument({ subtitle: '不该出现' })),
      'LITERATURE_FIELD_FORBIDDEN',
    );
  });

  it('危险 HTML 拒绝', () => {
    for (const body of ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '<!-- 注释 -->']) {
      expectError(() => parseLiteratureDocument(buildDocument({}, body)), 'LITERATURE_HTML_NOT_ALLOWED');
    }
  });

  it('普通小于号不受影响', () => {
    const parsed = parseLiteratureDocument(buildDocument({}, '三点 < 四点，天还没亮。'));
    expect(parsed.body).toContain('三点 < 四点');
  });

  it('缺少 Front Matter 分隔符拒绝', () => {
    expectError(
      () => parseLiteratureDocument({ fileName: 'a-window-at-dusk.md', raw: '# 只有正文\n' }),
      'LITERATURE_FRONT_MATTER_SHAPE',
    );
    expectError(
      () =>
        parseLiteratureDocument({
          fileName: 'a-window-at-dusk.md',
          raw: '---\nworkId: a-window-at-dusk\n',
        }),
      'LITERATURE_FRONT_MATTER_SHAPE',
    );
  });

  it('非法 YAML 与重复键拒绝', () => {
    const broken = '---\nschemaVersion: 1\nworkId: [未闭合\n---\n正文\n';
    expectError(
      () => parseLiteratureDocument({ fileName: 'a-window-at-dusk.md', raw: broken }),
      'LITERATURE_FRONT_MATTER_SHAPE',
    );

    const duplicated = `---\n${Object.entries(BASE_FIELDS)
      .map(([key, value]) => `${key}: ${String(value)}`)
      .join('\n')}\ntitle: 第二个标题\n---\n正文\n`;
    expectError(
      () => parseLiteratureDocument({ fileName: 'a-window-at-dusk.md', raw: duplicated }),
      'LITERATURE_FRONT_MATTER_SHAPE',
    );
  });

  it('不支持的 schemaVersion 拒绝', () => {
    expectError(
      () => parseLiteratureDocument(buildDocument({ schemaVersion: 2 })),
      'LITERATURE_FIELD_INVALID',
    );
  });

  it('语言标签格式受限', () => {
    for (const language of ['zh hans', 'ZH', 'zh-Hans-']) {
      expectError(
        () => parseLiteratureDocument(buildDocument({ displayLanguage: language })),
        'LITERATURE_FIELD_INVALID',
      );
    }
  });
});
