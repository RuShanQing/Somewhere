import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { AppError } from '../../common/errors/app-error';
import { JsonLogger } from '../../common/logging/json-logger';
import {
  EMBEDDING_VECTOR_DIM,
  buildProfileEmbeddingText,
  type PublicProfileEmbeddingInput,
} from './domain/embedding-text';
import { mockEmbedding } from './domain/mock-embedding';

export interface PublicProfileEmbedding {
  vector: number[];
  textHash: string;
}

export type { PublicProfileEmbeddingInput } from './domain/embedding-text';

/**
 * 全仓唯一 Embedding 抽象（ADR 0016）。只接受公开匹配文本：
 * 名片 bio + topicTags + languages、已过审公开故事等；严禁私人通信内容与 email/gender/ageBand。
 */
@Injectable()
export class EmbeddingService implements OnModuleInit {
  private readonly logger = new JsonLogger();

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  onModuleInit(): void {
    if (this.config.isProduction && this.config.embeddingProvider === 'mock') {
      this.logger.record({
        level: 'warn',
        msg: 'embedding_provider_mock_in_production',
        hint: '生产环境使用本地 mock 向量，语义质量受限；请配置 EMBEDDING_PROVIDER=openai',
      });
    }
  }

  /** 空文本返回 null；textHash 为规范文本的 SHA-256，供防重复计算。 */
  async embedPublicProfile(input: PublicProfileEmbeddingInput): Promise<PublicProfileEmbedding | null> {
    const text = buildProfileEmbeddingText(input);
    if (text === null) {
      return null;
    }
    const vector = await this.embedPublicText(text);
    return { vector, textHash: createHash('sha256').update(text, 'utf8').digest('hex') };
  }

  /** 只算规范文本哈希、不产生向量；供异步刷新前的去重判断。 */
  profileTextHash(input: PublicProfileEmbeddingInput): string | null {
    const text = buildProfileEmbeddingText(input);
    return text === null ? null : createHash('sha256').update(text, 'utf8').digest('hex');
  }

  async embedPublicText(text: string): Promise<number[]> {
    const normalized = text.trim();
    if (normalized.length === 0) {
      throw AppError.validation(['text:empty']);
    }
    if (this.config.embeddingProvider === 'mock') {
      return mockEmbedding(normalized);
    }
    return this.requestOpenAiEmbedding(normalized);
  }

  /** pgvector 字面量（[x,y,...]），仅用于参数化 SQL 的 ::vector 转换；拒绝全零向量（<=> 会产生 NaN）。 */
  formatVectorLiteral(vector: readonly number[]): string {
    let sumSquares = 0;
    for (const value of vector) {
      if (!Number.isFinite(value)) {
        throw new AppError('INTERNAL_ERROR', 500, `向量必须是 ${EMBEDDING_VECTOR_DIM} 维有限数值`);
      }
      sumSquares += value * value;
    }
    if (vector.length !== EMBEDDING_VECTOR_DIM || sumSquares <= 0) {
      throw new AppError('INTERNAL_ERROR', 500, `向量必须是 ${EMBEDDING_VECTOR_DIM} 维非零有限数值`);
    }
    return `[${vector.join(',')}]`;
  }

  private failOpenAiRequest(reason: string): never {
    this.logger.record({
      level: 'error',
      msg: 'embedding_request_failed',
      provider: 'openai',
      reason,
    });
    throw AppError.serviceUnavailable();
  }

  private async requestOpenAiEmbedding(text: string): Promise<number[]> {
    const baseUrl = this.config.embeddingApiBaseUrl!.replace(/\/+$/, '');
    let payload: { data?: Array<{ embedding?: number[] }> };
    try {
      const response = await fetch(`${baseUrl}/embeddings`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.config.embeddingApiKey!}`,
        },
        body: JSON.stringify({ model: this.config.embeddingModel!, input: text }),
        signal: AbortSignal.timeout(this.config.embeddingTimeoutMs),
      });
      if (!response.ok) {
        this.failOpenAiRequest(`embedding http ${response.status}`);
      }
      payload = (await response.json()) as { data?: Array<{ embedding?: number[] }> };
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      this.failOpenAiRequest(error instanceof Error ? error.message : String(error));
    }

    const vector = payload.data?.[0]?.embedding;
    if (
      !Array.isArray(vector) ||
      vector.length !== EMBEDDING_VECTOR_DIM ||
      vector.some((value) => typeof value !== 'number' || !Number.isFinite(value))
    ) {
      this.failOpenAiRequest(
        `embedding dim mismatch: ${Array.isArray(vector) ? vector.length : 'missing'}`,
      );
    }
    let sumSquares = 0;
    for (const value of vector) {
      sumSquares += value * value;
    }
    if (sumSquares <= 0) {
      this.failOpenAiRequest('embedding zero norm');
    }
    return vector;
  }
}