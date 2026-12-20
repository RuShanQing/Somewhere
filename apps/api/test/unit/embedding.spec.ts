import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig, type AppConfig } from '../../src/config/app-config';
import { AppError } from '../../src/common/errors/app-error';
import { EmbeddingService } from '../../src/modules/embedding/embedding.service';
import {
  EMBEDDING_VECTOR_DIM,
  buildProfileEmbeddingText,
} from '../../src/modules/embedding/domain/embedding-text';
import { mockEmbedding } from '../../src/modules/embedding/domain/mock-embedding';

function testConfig(overrides: NodeJS.ProcessEnv = {}): AppConfig {
  return loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/somewhere_test',
    ...overrides,
  });
}

function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i]! * b[i]!;
  }
  return dot;
}

describe('EMBEDDING · 公开名片匹配文本（公私域隔离底线）', () => {
  it('仅拼接 bio + topicTags + languages；全空返回 null', () => {
    expect(buildProfileEmbeddingText({ bio: null, topicTags: [], languages: [] })).toBeNull();
    expect(buildProfileEmbeddingText({ bio: '   ', topicTags: [], languages: [] })).toBeNull();

    const text = buildProfileEmbeddingText({
      bio: '  喜欢雨天散步。\r\n记录城市的光。  ',
      topicTags: ['写作', '大自然', '写作'],
      languages: ['zh', 'en'],
    });
    expect(text).toBe('喜欢雨天散步。\n记录城市的光。\n写作 大自然\nen zh');
  });

  it('规范文本与输入顺序无关（标签/语言排序去重）', () => {
    const a = buildProfileEmbeddingText({ bio: '你好', topicTags: ['写作', '诗'], languages: ['zh', 'en'] });
    const b = buildProfileEmbeddingText({ bio: '你好', topicTags: ['诗', '写作'], languages: ['en', 'zh'] });
    expect(a).toBe(b);
  });

  it('绝不读取 email / gender / ageBand 等额外字段', () => {
    const input = {
      bio: '公开简介',
      topicTags: ['写作'],
      languages: ['zh'],
      email: 'secret@example.test',
      gender: 'FEMALE',
      ageBand: 'AGE_25_34',
    };
    const text = buildProfileEmbeddingText(input);
    expect(text).not.toContain('secret@example.test');
    expect(text).not.toContain('FEMALE');
    expect(text).not.toContain('AGE_25_34');
  });
});

describe('EMBEDDING · mock 确定性向量', () => {
  it('1536 维、L2 归一化、确定性', () => {
    const vector = mockEmbedding('喜欢在雨天散步，观察城市的角落。');
    expect(vector).toHaveLength(EMBEDDING_VECTOR_DIM);
    const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
    expect(norm).toBeCloseTo(1, 6);
    expect(mockEmbedding('喜欢在雨天散步，观察城市的角落。')).toEqual(vector);
    expect(mockEmbedding('完全不同的文本内容')).not.toEqual(vector);
  });

  it('任意非空 Unicode 脚本恒输出单位向量（假名/谚文/西里尔/阿文/emoji/纯停用字）', () => {
    const texts = [
      'かなのみテスト',
      '한국어 테스트',
      'Привет мир',
      'مرحبا بالعالم',
      '🌧️🚶✨',
      '的了我在和是',
      'Ωμέγα',
    ];
    for (const text of texts) {
      const vector = mockEmbedding(text);
      expect(vector).toHaveLength(EMBEDDING_VECTOR_DIM);
      const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
      expect(norm).toBeCloseTo(1, 6);
    }
  });

  it('bio 语义相近但 topicTags 不重合的文本余弦相似度更高', () => {
    const viewer = buildProfileEmbeddingText({
      bio: '喜欢在雨天散步，看城市角落的光。',
      topicTags: ['写作', '大自然'],
      languages: ['zh'],
    })!;
    const semanticNear = buildProfileEmbeddingText({
      bio: '阴雨天出门漫步，记录街巷里的光影。',
      topicTags: ['写作'],
      languages: ['zh'],
    })!;
    const tagNearButFar = buildProfileEmbeddingText({
      bio: '最近沉迷编程和棋盘游戏，周末都在写代码。',
      topicTags: ['写作', '大自然'],
      languages: ['zh'],
    })!;

    const near = cosine(mockEmbedding(viewer), mockEmbedding(semanticNear));
    const far = cosine(mockEmbedding(viewer), mockEmbedding(tagNearButFar));
    expect(near).toBeGreaterThan(far + 0.1);
  });
});

describe('EMBEDDING · EmbeddingService（provider=mock 零外网）', () => {
  const service = new EmbeddingService(testConfig());

  it('embedPublicProfile：空文本 null；textHash 为规范文本 SHA-256', async () => {
    expect(await service.embedPublicProfile({ bio: null, topicTags: [], languages: [] })).toBeNull();

    const input = { bio: '喜欢雨天散步', topicTags: ['写作'], languages: ['zh'] };
    const result = await service.embedPublicProfile(input);
    expect(result).not.toBeNull();
    expect(result!.vector).toHaveLength(EMBEDDING_VECTOR_DIM);
    const expectedHash = createHash('sha256')
      .update(buildProfileEmbeddingText(input)!, 'utf8')
      .digest('hex');
    expect(result!.textHash).toBe(expectedHash);
    expect(service.profileTextHash(input)).toBe(expectedHash);
    expect(service.profileTextHash({ bio: null, topicTags: [], languages: [] })).toBeNull();
  });

  it('embedPublicText：空文本 422；非空返回确定性向量', async () => {
    await expect(service.embedPublicText('   ')).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      status: 422,
    });
    const vector = await service.embedPublicText('你好，远方');
    expect(vector).toEqual(mockEmbedding('你好，远方'));
  });

  it('formatVectorLiteral：[x,y,...] 字面量；维度或非法数值拒绝', () => {
    const vector = mockEmbedding('测试');
    const literal = service.formatVectorLiteral(vector);
    expect(literal.startsWith('[')).toBe(true);
    expect(literal.endsWith(']')).toBe(true);
    expect(literal.split(',')).toHaveLength(EMBEDDING_VECTOR_DIM);
    expect(() => service.formatVectorLiteral([1, 2, 3])).toThrow(AppError);
    expect(() => service.formatVectorLiteral([...vector.slice(0, -1), Number.NaN])).toThrow(AppError);
    expect(() => service.formatVectorLiteral(new Array(EMBEDDING_VECTOR_DIM).fill(0))).toThrow(AppError);
    expect(() => service.formatVectorLiteral([1, 2, 3])).toThrow(
      expect.objectContaining({ code: 'INTERNAL_ERROR', status: 500 }),
    );
  });
});

describe('EMBEDDING · openai provider（mock fetch，零真实外网）', () => {
  const openaiConfig = testConfig({
    EMBEDDING_PROVIDER: 'openai',
    EMBEDDING_API_BASE_URL: 'https://example.test/v1',
    EMBEDDING_API_KEY: 'fictional-key',
    EMBEDDING_MODEL: 'fictional-model',
  });
  const unitVector = mockEmbedding('测试向量');

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubFetch(response: { ok?: boolean; status?: number; embedding?: unknown }) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: response.ok ?? true,
        status: response.status ?? 200,
        json: async () => ({ data: [{ embedding: response.embedding }] }),
      })),
    );
  }

  it('合法响应返回向量；请求携带模型与鉴权', async () => {
    stubFetch({ embedding: unitVector });
    const service = new EmbeddingService(openaiConfig);
    expect(await service.embedPublicText('你好')).toEqual(unitVector);
    const fetchMock = vi.mocked(fetch);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('https://example.test/v1/embeddings');
    expect((init as RequestInit).headers).toMatchObject({
      authorization: 'Bearer fictional-key',
    });
    expect(JSON.parse(String((init as RequestInit).body))).toMatchObject({
      model: 'fictional-model',
      input: '你好',
    });
  });

  it('非法维度 / 全零 / 非有限数 / 非数值元素 → 503', async () => {
    const service = new EmbeddingService(openaiConfig);
    const invalids = [
      [1, 2, 3],
      new Array(EMBEDDING_VECTOR_DIM).fill(0),
      [...unitVector.slice(0, -1), Number.NaN],
      [...unitVector.slice(0, -1), Number.POSITIVE_INFINITY],
      [...unitVector.slice(0, -1), '1'],
    ];
    for (const embedding of invalids) {
      stubFetch({ embedding });
      await expect(service.embedPublicText('你好')).rejects.toMatchObject({
        code: 'SERVICE_UNAVAILABLE',
        status: 503,
      });
    }
  });

  it('HTTP 失败与超时/网络异常 → 503', async () => {
    const service = new EmbeddingService(openaiConfig);
    stubFetch({ ok: false, status: 500, embedding: unitVector });
    await expect(service.embedPublicText('你好')).rejects.toMatchObject({ status: 503 });

    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('The operation was aborted due to timeout');
    }));
    await expect(service.embedPublicText('你好')).rejects.toMatchObject({ status: 503 });
  });
});

describe('EMBEDDING · 配置校验', () => {
  it('默认 mock；非法 provider 拒绝；openai 缺配置拒绝', () => {
    expect(testConfig().embeddingProvider).toBe('mock');
    expect(testConfig().encounterPreferenceMaxChangesPerDay).toBe(5);
    expect(() => testConfig({ EMBEDDING_PROVIDER: 'azure' })).toThrow(/EMBEDDING_PROVIDER/);
    expect(() => testConfig({ EMBEDDING_PROVIDER: 'openai' })).toThrow(/EMBEDDING_API_BASE_URL/);
    const openai = testConfig({
      EMBEDDING_PROVIDER: 'openai',
      EMBEDDING_API_BASE_URL: 'https://example.test/v1',
      EMBEDDING_API_KEY: 'fictional-key',
      EMBEDDING_MODEL: 'fictional-model',
    });
    expect(openai.embeddingProvider).toBe('openai');
    expect(openai.embeddingTimeoutMs).toBe(10_000);
  });

  it('偏好每日配额必须是正整数', () => {
    expect(() => testConfig({ ENCOUNTER_PREFERENCE_MAX_CHANGES_PER_DAY: '0' })).toThrow();
    expect(testConfig({ ENCOUNTER_PREFERENCE_MAX_CHANGES_PER_DAY: '3' }).encounterPreferenceMaxChangesPerDay).toBe(3);
  });
});