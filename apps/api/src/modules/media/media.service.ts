import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import type { MediaAsset } from '@prisma/client';
import { AppError } from '../../common/errors/app-error';
import type { AuthenticatedUser } from '../../common/http/request.types';
import { decideMediaAccess, type MediaAccessContext } from '../../common/media-access';
import {
  SCAN_DISCLOSURE,
  assertNoPrivateKeys,
  evaluateMediaTicket,
  scanUpload,
  stripImageMetadata,
} from '../../common/media-readiness';
import {
  createThumbnail,
  probeMedia,
  resolveMediaTools,
  transcodeAudio,
} from '../../common/media-processing';
import { deriveUploadState, detectMedia, type DetectedMedia } from '../../common/media-upload';
import { APP_CONFIG, type AppConfig } from '../../config/app-config';
import { BlockPolicy } from '../safety/block-policy.service';
import { NOTEBOOK_CLOCK, type NotebookClock } from '../../common/notebook-clock';
import { NotebookSurpriseReader } from '../notebook/notebook-surprise-reader.service';
import { SharedSpaceReader } from '../notebook/shared-space-reader.service';
import type {
  CreateMediaTicketDto,
  MediaQuotaDto,
  MediaTicketResponseDto,
  MediaUploadResponseDto,
} from './dto/media.dto';
import { MediaRepository } from './media.repository';
import { MediaUploadGate } from './media-upload-gate.service';

function storageDir(config: AppConfig): string {
  const dir = config.mediaStorageDir ?? join(tmpdir(), 'somewhere-media-local');
  mkdirSync(dir, { recursive: true });
  return dir;
}

function releaseFiles(dir: string, keys: Array<string | null>): void {
  for (const key of keys) {
    if (key === null) {
      continue;
    }
    try {
      rmSync(join(dir, key), { force: true });
    } catch {
      // 清理失败不改变状态判定，也不把私有路径写进错误。
    }
  }
}

export interface MediaUploadInput {
  bytes: Uint8Array;
  /** 展示用文件名；不参与存储路径，也不落库。 */
  fileName: string;
  requestKey?: string;
}

@Injectable()
export class MediaService {
  constructor(
    private readonly repository: MediaRepository,
    private readonly blocks: BlockPolicy,
    private readonly spaces: SharedSpaceReader,
    private readonly surprises: NotebookSurpriseReader,
    private readonly gate: MediaUploadGate,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(NOTEBOOK_CLOCK) private readonly clock: NotebookClock,
  ) {}

  /**
   * 上传入口：先过在途闸门，再进入「扫描 → 提取 → 落盘 → 转码 / 探测 → 建行 → 结算」。
   * 闸门只限制同时进入这段重活的请求数，不改变单次处理仍在请求线程内同步执行的事实。
   */
  async upload(user: AuthenticatedUser, input: MediaUploadInput): Promise<MediaUploadResponseDto> {
    // RELEASE-01：HTTP 守卫之外的第二道权威闸门。任何未来新增的调用方（脚本 / 内部服务）
    // 也必须在开关关闭时失败，不能只依赖某一个控制器挂没挂守卫。
    if (!this.config.mediaUploadEnabled) {
      throw AppError.mediaUploadDisabled();
    }
    if (!this.gate.tryAcquire()) {
      throw AppError.uploadBusy();
    }
    try {
      return await this.persistUpload(user, input);
    } finally {
      this.gate.release();
    }
  }

  private async persistUpload(
    user: AuthenticatedUser,
    input: MediaUploadInput,
  ): Promise<MediaUploadResponseDto> {
    const { bytes } = input;
    const scan = scanUpload(bytes);
    let detected: DetectedMedia | null = detectMedia(bytes);
    if (detected === null) {
      throw AppError.validation(['file:unsupported']);
    }

    const requestKey = input.requestKey ?? randomUUID();
    const reserved = await this.repository.reserve({
      requestKey,
      ownerId: user.id,
      storageKey: randomUUID(),
      bytes: bytes.length,
      maxBytes: this.config.mediaMaxBytesPerOwner,
    });
    if (reserved.status === 'QUOTA_EXCEEDED') {
      throw AppError.rateLimited();
    }
    if (reserved.status === 'CONFLICT') {
      throw AppError.validation(['requestKey:in_progress']);
    }
    if (reserved.status === 'REPLAY') {
      const replay = await this.repository.findById(reserved.mediaId);
      if (replay === null) {
        throw AppError.resourceNotAccessible();
      }
      return {
        mediaId: replay.id,
        state: replay.state,
        kind: replay.kind,
        mimeType: replay.mimeType,
        byteSize: replay.byteSize,
        durationMs: replay.durationMs,
        thumbnailWidth: null,
        transcoded: false,
        processing: 'LOCAL_PASSTHROUGH',
        disclosure: SCAN_DISCLOSURE,
      };
    }

    const storageKey = reserved.storageKey;
    // 图片必须真实剥离元数据（JPEG APP1/APP13/COM 与 PNG tEXt/zTXt/iTXt/eXIf/tIME）。
    // 音频容器标签（ID3 / webm tags）不在本地替身的剥离范围：对 AUDIO 来说
    // metadataStripped 只表示「不存在需要剥离的图片元数据」，不宣称音频已净化。
    const strippableImage =
      detected.mimeType === 'image/jpeg' || detected.mimeType === 'image/png';
    const stripped = strippableImage ? stripImageMetadata(bytes) : null;
    const cleaned = stripped?.ok ? stripped.bytes : bytes;
    const metadataStripped = strippableImage ? stripped?.ok === true : true;

    const id = randomUUID();
    const dir = storageDir(this.config);
    const wantsThumbnail = detected.kind === 'IMAGE' && this.config.mediaThumbnailWidth !== null;
    const wantsTranscode = detected.kind === 'AUDIO' && this.config.mediaAudioSampleRate !== null;
    // ffmpeg 依据输出扩展名选择封装格式；缩略图必须是可识别的 PNG，转码产物必须是 WAV。
    // 未批准缩略图宽度时（O-04 OPEN）不生成缩略图：不得把全尺寸原图复制成 `.thumb.png`
    // 再用 image/png 发出去，那既不是缩略图，也会让响应头与真实字节不符。
    const thumbnailKey = wantsThumbnail ? `${storageKey}.thumb.png` : null;
    const transcodedKey = detected.kind === 'AUDIO' ? `${storageKey}.wav` : null;
    // MediaRecorder 常产出 webm/mp4，文件头无法推导时长；此时用 ffprobe 真实探测，
    // 探测不出就诚实 FAILED，不写死任何时长或采样率数值。
    const needsProbeOnly = detected.kind === 'AUDIO' && detected.durationMs === null;
    const needsTools = wantsThumbnail || wantsTranscode;
    const tools = needsTools || needsProbeOnly ? resolveMediaTools() : null;

    let thumbnailReady = false;
    let thumbnailWidth: number | null = null;
    let transcoded = false;
    let processing: 'FFMPEG' | 'LOCAL_PASSTHROUGH' | 'FAILED' = 'LOCAL_PASSTHROUGH';
    // 一旦资产行写入成功，后续任何失败都不再回滚文件与配额：
    // 否则会留下「READY 行 + 已被删除的字节」，读回 404 却仍占账本（见归档 §9 D7）。
    let persisted = false;

    try {
      writeFileSync(join(dir, storageKey), cleaned);

      if ((needsTools || needsProbeOnly) && tools === null) {
        processing = 'FAILED';
      } else if (scan.verdict !== 'CLEAN') {
        thumbnailReady = false;
      } else if (thumbnailKey !== null && wantsThumbnail && tools !== null) {
        const result = createThumbnail(
          tools,
          join(dir, storageKey),
          join(dir, thumbnailKey),
          this.config.mediaThumbnailWidth as number,
          this.config.mediaProcessingTimeoutMs,
        );
        thumbnailReady = result.ok;
        thumbnailWidth = result.width;
        processing = result.ok ? 'FFMPEG' : 'FAILED';
      } else {
        // 不需要缩略图时不写第二份文件：thumbnailKey 为 null，`variant=thumbnail` 如实 404。
        thumbnailReady = true;
      }

      if (
        thumbnailReady &&
        transcodedKey !== null &&
        wantsTranscode &&
        tools !== null &&
        scan.verdict === 'CLEAN'
      ) {
        const result = transcodeAudio(
          tools,
          join(dir, storageKey),
          join(dir, transcodedKey),
          this.config.mediaAudioSampleRate as number,
          this.config.mediaProcessingTimeoutMs,
        );
        thumbnailReady = result.ok;
        transcoded = result.ok;
        processing = result.ok ? 'FFMPEG' : 'FAILED';
        if (result.ok) {
          detected = { ...detected, durationMs: result.durationMs };
        }
      }

      if (
        (needsTools || needsProbeOnly) &&
        tools !== null &&
        scan.verdict === 'CLEAN' &&
        thumbnailReady
      ) {
        const probe = probeMedia(tools, join(dir, storageKey), this.config.mediaProcessingTimeoutMs);
        if (probe === null) {
          thumbnailReady = false;
          processing = 'FAILED';
        } else if (detected.kind === 'AUDIO' && probe.durationMs !== null) {
          detected = { ...detected, durationMs: probe.durationMs };
          if (needsProbeOnly) {
            processing = 'FFMPEG';
          }
        }
      }

      const state = deriveUploadState({
        scanVerdict: scan.verdict,
        detected,
        metadataStripped,
        thumbnailReady,
      });

      if (state !== 'READY') {
        releaseFiles(dir, [storageKey, thumbnailKey, transcodedKey]);
        await this.repository.release(requestKey);
      } else {
        await this.repository.create({
          id,
          ownerId: user.id,
          kind: detected.kind,
          mimeType: detected.mimeType,
          byteSize: cleaned.length,
          durationMs: detected.durationMs,
          state,
          scanVerdict: scan.verdict,
          storageKey,
          thumbnailKey,
          checksum: createHash('sha256').update(cleaned).digest('hex'),
          readyAt: new Date(),
        });
        persisted = true;
        // 结算失败不影响「字节 + 资产行 + 配额」三者的一致性：预留留在 RESERVED，
        // 由审计收敛；绝不因为结算异常去删除已经可用的资产。
        try {
          await this.repository.settle(requestKey, id);
        } catch {
          // 故意吞掉：资产已可用，重抛会让客户端拿到 500 并误以为需要重传。
        }
      }

      const payload: MediaUploadResponseDto = {
        mediaId: id,
        state,
        kind: detected.kind,
        mimeType: detected.mimeType,
        byteSize: cleaned.length,
        durationMs: detected.durationMs,
        thumbnailWidth,
        transcoded,
        processing,
        disclosure: SCAN_DISCLOSURE,
      };
      if (!assertNoPrivateKeys(payload)) {
        throw AppError.serviceUnavailable();
      }
      return payload;
    } catch (error) {
      if (!persisted) {
        // 未建行：释放本地文件与配额账本，不留下半张「已上传」记录。
        releaseFiles(dir, [storageKey, thumbnailKey, transcodedKey]);
        await this.repository.release(requestKey);
      }
      throw error;
    }
  }

  async createTicket(
    user: AuthenticatedUser,
    dto: CreateMediaTicketDto,
  ): Promise<MediaTicketResponseDto> {
    const asset = await this.assertReadable(user, {
      mediaId: dto.mediaId,
      entryId: dto.entryId,
      surpriseId: dto.surpriseId,
    });

    const now = this.clock.now();
    const ticket = evaluateMediaTicket({
      now,
      issuedAt: now,
      ttlSeconds: this.config.mediaTicketTtlSeconds,
      isSpaceMember: true,
      secretUnlocked: true,
      entryPublished: true,
      scanVerdict: 'CLEAN',
    });

    const payload: MediaTicketResponseDto = {
      mediaId: asset.id,
      state: asset.state,
      decision: 'ALLOWED',
      ticket: ticket.decision === 'ALLOWED' ? randomUUID() : null,
      disclosure: SCAN_DISCLOSURE,
    };
    if (!assertNoPrivateKeys(payload)) {
      throw AppError.serviceUnavailable();
    }
    return payload;
  }

  /**
   * 每次读取都重新判定：归属、封锁、READY / CLEAN、条目发布状态、隐藏附页时间锁与接收人。
   * 无权、不存在、未发布、未解锁一律统一 404，不泄露资源存在性。
   */
  private async assertReadable(
    user: AuthenticatedUser,
    request: { mediaId: string; entryId?: string | null; surpriseId?: string | null },
  ): Promise<MediaAsset> {
    const asset = await this.repository.findById(request.mediaId);
    if (asset === null) {
      throw AppError.resourceNotAccessible();
    }
    // 一次请求只能声明一个上下文；同时提交视为可疑输入，统一 404。
    if (request.entryId && request.surpriseId) {
      throw AppError.resourceNotAccessible();
    }
    const context = await this.repository.findContext(
      asset.id,
      request.entryId ?? undefined,
      request.surpriseId ?? undefined,
    );
    const isSpaceMember =
      context?.spaceId !== null && context?.spaceId !== undefined
        ? (await this.spaces.readMembershipRole(user.id, context.spaceId)) !== null
        : false;
    const blocked = await this.blocks.isBlockedEitherDirection(user.id, asset.ownerId);

    // 普通书页入口不得放行任何带秘密上下文的资产（双上下文读取侧兜底）。
    if (request.entryId && (await this.repository.hasSurpriseContext(asset.id))) {
      throw AppError.resourceNotAccessible();
    }

    let mediaContext: MediaAccessContext | null = null;
    if (request.surpriseId) {
      const facts = await this.surprises.readForMedia(user.id, request.surpriseId);
      // 媒体、附页、父条目、书房必须互相对应；猜 ID / 移植 ID 一律 404。
      if (
        !facts ||
        facts.authorId !== asset.ownerId ||
        facts.spaceId !== context?.spaceId ||
        facts.id !== context.surpriseId
      ) {
        throw AppError.resourceNotAccessible();
      }
      mediaContext = {
        entryId: null,
        published: true,
        surpriseId: facts.id,
        unlockAt: facts.unlockAt,
        recipientId: facts.recipientId,
        isSpaceMember: facts.isMember,
        surpriseActive: facts.revokedAt === null,
        parentPublished: facts.entryState === 'PUBLISHED',
        parentWithdrawn: facts.entryWithdrawnAt !== null,
        refPresent: facts.refPresent,
      };
    } else if (context !== null) {
      mediaContext = {
        entryId: context.entryId,
        published: context.published,
        surpriseId: context.surpriseId,
        unlockAt: context.unlockAt,
        recipientId: context.recipientId,
        isSpaceMember,
      };
    }

    const access = decideMediaAccess({
      viewerId: user.id,
      assetOwnerId: asset.ownerId,
      assetState: asset.state,
      scanVerdict: asset.scanVerdict,
      blocked,
      now: this.clock.now(),
      context: mediaContext,
      requestedEntryId: request.entryId ?? null,
      requestedSurpriseId: request.surpriseId ?? null,
    });
    if (access.decision !== 'ALLOWED') {
      throw AppError.resourceNotAccessible();
    }
    return asset;
  }

  /** 读取本地私有替身字节；只按授权后的 storageKey 定位，私有坐标不进入响应。 */
  async readBytes(
    user: AuthenticatedUser,
    id: string,
    query: { entryId?: string; surpriseId?: string; variant?: string },
  ): Promise<{ bytes: Buffer; mimeType: string }> {
    const asset = await this.assertReadable(user, {
      mediaId: id,
      entryId: query.entryId,
      surpriseId: query.surpriseId,
    });
    const key = query.variant === 'thumbnail' ? asset.thumbnailKey : asset.storageKey;
    if (key === null) {
      throw AppError.resourceNotAccessible();
    }
    try {
      const bytes = readFileSync(join(storageDir(this.config), key));
      return {
        bytes,
        mimeType: query.variant === 'thumbnail' ? 'image/png' : asset.mimeType,
      };
    } catch {
      // 文件缺失 / 读取失败与无权、不存在统一 404。
      throw AppError.resourceNotAccessible();
    }
  }

  async quota(user: AuthenticatedUser): Promise<MediaQuotaDto> {
    const usage = await this.repository.quota(user.id);
    return {
      usedBytes: usage?.usedBytes ?? 0,
      assetCount: usage?.assetCount ?? 0,
      limitBytes: this.config.mediaMaxBytesPerOwner,
      open: this.config.mediaMaxBytesPerOwner === null,
    };
  }
}
