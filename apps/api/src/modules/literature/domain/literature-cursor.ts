const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface LiteratureCursor {
  /** 公开资格授予时间；与版本 ID 组成稳定排序键。 */
  at: Date;
  versionId: string;
}

export function encodeLiteratureCursor(cursor: LiteratureCursor): string {
  return Buffer.from(`${cursor.at.toISOString()}|${cursor.versionId}`, 'utf8').toString('base64url');
}

/** 非法游标返回 null，由服务层统一转 422。 */
export function decodeLiteratureCursor(raw: string | undefined): LiteratureCursor | null {
  if (!raw) {
    return null;
  }
  try {
    const decoded = Buffer.from(raw, 'base64url').toString('utf8');
    const separator = decoded.lastIndexOf('|');
    if (separator <= 0) {
      return null;
    }
    const at = new Date(decoded.slice(0, separator));
    const versionId = decoded.slice(separator + 1);
    if (Number.isNaN(at.getTime()) || !UUID_PATTERN.test(versionId)) {
      return null;
    }
    return { at, versionId };
  } catch {
    return null;
  }
}
