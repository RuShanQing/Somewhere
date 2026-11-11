import {
  LiteratureContractError,
  type LiteratureContractErrorCode,
} from './literature-errors';

const MAX_RELATIVE_PATH = 255;

/**
 * 来源与证据路径必须留在配置的文学根目录内。
 *
 * 只接受相对路径：拒绝绝对路径、Windows 盘符、反斜杠、`.`/`..` 段与 NUL，
 * 避免 Worker 或审批工具被诱导读取目录外的文件。
 */
export function assertSafeRelativePath(
  value: string,
  options: { code: LiteratureContractErrorCode; field: string; label: string },
): string {
  const candidate = value.trim();
  const fail = (detail: string): never => {
    throw new LiteratureContractError(
      options.code,
      `${options.label}必须是文学目录内的相对路径`,
      { field: options.field, detail },
    );
  };

  if (candidate.length === 0) {
    return fail('路径为空');
  }
  if (candidate.length > MAX_RELATIVE_PATH) {
    return fail('路径超过 255 个字符');
  }
  if (candidate.includes('\0') || candidate.includes('\\')) {
    return fail('路径包含非法字符');
  }
  if (candidate.startsWith('/') || /^[A-Za-z]:/.test(candidate)) {
    return fail('不允许绝对路径或盘符');
  }

  const segments = candidate.split('/');
  if (segments.some((segment) => segment.length === 0 || segment === '.' || segment === '..')) {
    return fail('路径包含空段、当前目录或上级目录');
  }

  return candidate;
}
