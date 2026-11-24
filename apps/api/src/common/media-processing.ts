/**
 * MEM2-07 本地媒体处理替身：用系统已有的 ffprobe / ffmpeg 做真实探测、像素缩放与音频转码。
 *
 * 零 npm 依赖、零对象存储、零生产凭据。工具不可用或产物不可核对时一律返回失败，
 * 由上传状态机诚实落到 FAILED，绝不产生假 READY。画质 / 采样率等数值只由调用方从
 * 可空配置注入（O-04 未批准，缺省 OPEN），本文件不替产品选默认值。
 */

import { execFileSync } from 'node:child_process';

export interface MediaTools {
  ffmpeg: string;
  ffprobe: string;
}

export interface MediaProbe {
  durationMs: number | null;
  width: number | null;
  height: number | null;
  codecType: string | null;
}

export interface ThumbnailResult {
  ok: boolean;
  width: number | null;
  height: number | null;
}

export interface TranscodeResult {
  ok: boolean;
  durationMs: number | null;
}

/** 只检测本机二进制是否存在；不读取、不记录任何凭据或环境变量值。 */
export function resolveMediaTools(env: NodeJS.ProcessEnv = process.env): MediaTools | null {
  const ffmpeg = env.MEDIA_FFMPEG_PATH?.trim() || 'ffmpeg';
  const ffprobe = env.MEDIA_FFPROBE_PATH?.trim() || 'ffprobe';
  try {
    execFileSync(ffmpeg, ['-version'], { stdio: 'ignore', timeout: 5_000 });
    execFileSync(ffprobe, ['-version'], { stdio: 'ignore', timeout: 5_000 });
    return { ffmpeg, ffprobe };
  } catch {
    return null;
  }
}

/** ffprobe 真实探测时长与尺寸；输出不可解析时返回 null。 */
export function probeMedia(
  tools: MediaTools,
  filePath: string,
  timeoutMs: number,
): MediaProbe | null {
  try {
    const output = execFileSync(
      tools.ffprobe,
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration:stream=codec_type,width,height',
        '-of',
        'json',
        filePath,
      ],
      { encoding: 'utf8', timeout: timeoutMs, stdio: ['ignore', 'pipe', 'ignore'] },
    );
    const parsed = JSON.parse(output) as {
      format?: { duration?: string };
      streams?: Array<{ codec_type?: string; width?: number; height?: number }>;
    };
    const seconds = Number(parsed.format?.duration ?? '');
    const stream = parsed.streams?.find(
      (item) => item.codec_type === 'video' || item.codec_type === 'audio',
    );
    return {
      durationMs: Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : null,
      width: typeof stream?.width === 'number' ? stream.width : null,
      height: typeof stream?.height === 'number' ? stream.height : null,
      codecType: stream?.codec_type ?? null,
    };
  } catch {
    return null;
  }
}

/** 真实像素缩放：产物再用 ffprobe 核对宽度，核对不上即失败。 */
export function createThumbnail(
  tools: MediaTools,
  inputPath: string,
  outputPath: string,
  width: number,
  timeoutMs: number,
): ThumbnailResult {
  try {
    execFileSync(
      tools.ffmpeg,
      [
        '-y',
        '-v',
        'error',
        '-i',
        inputPath,
        '-vf',
        `scale=${width}:-1`,
        '-frames:v',
        '1',
        outputPath,
      ],
      { stdio: 'ignore', timeout: timeoutMs },
    );
  } catch {
    return { ok: false, width: null, height: null };
  }
  const probe = probeMedia(tools, outputPath, timeoutMs);
  if (probe === null || probe.width !== width || probe.codecType !== 'video') {
    return { ok: false, width: probe?.width ?? null, height: probe?.height ?? null };
  }
  return { ok: true, width: probe.width, height: probe.height };
}

/** 真实音频转码为单声道 PCM WAV；产物时长由 ffprobe 重新核对。 */
export function transcodeAudio(
  tools: MediaTools,
  inputPath: string,
  outputPath: string,
  sampleRate: number,
  timeoutMs: number,
): TranscodeResult {
  try {
    execFileSync(
      tools.ffmpeg,
      [
        '-y',
        '-v',
        'error',
        '-i',
        inputPath,
        '-vn',
        '-ac',
        '1',
        '-ar',
        String(sampleRate),
        '-c:a',
        'pcm_s16le',
        outputPath,
      ],
      { stdio: 'ignore', timeout: timeoutMs },
    );
  } catch {
    return { ok: false, durationMs: null };
  }
  const probe = probeMedia(tools, outputPath, timeoutMs);
  if (probe === null || probe.durationMs === null) {
    return { ok: false, durationMs: null };
  }
  return { ok: true, durationMs: probe.durationMs };
}
