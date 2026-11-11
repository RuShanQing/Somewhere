import { CuratorError } from './source-errors';
import type { SourceExcerptBounds } from './source-types';

/**
 * 节选边界：起止标记必须在正文中恰好出现一次，避免截错位置却静默成功。
 */
export function applyExcerpt(text: string, bounds: SourceExcerptBounds): string {
  const startMarker = bounds.startMarker.trim();
  const endMarker = bounds.endMarker.trim();

  if (startMarker.length === 0 || endMarker.length === 0) {
    throw new CuratorError('SOURCE_EXCERPT_MARKER_MISSING', '节选起止标记不能为空');
  }

  const startIndex = indexOfOnce(text, startMarker, '开始');
  const endIndex = indexOfOnce(text, endMarker, '结束');

  if (endIndex <= startIndex) {
    throw new CuratorError('SOURCE_EXCERPT_MARKER_MISSING', '节选结束标记必须位于开始标记之后');
  }

  const excerpt = text.slice(startIndex, endIndex).trim();
  if (excerpt.length === 0) {
    throw new CuratorError('SOURCE_EXCERPT_MARKER_MISSING', '节选范围内没有正文');
  }

  return excerpt;
}

function indexOfOnce(text: string, marker: string, label: string): number {
  const first = text.indexOf(marker);
  if (first < 0) {
    throw new CuratorError('SOURCE_EXCERPT_MARKER_MISSING', `未找到节选${label}标记`);
  }
  if (text.indexOf(marker, first + marker.length) >= 0) {
    throw new CuratorError('SOURCE_EXCERPT_MARKER_MISSING', `节选${label}标记出现多次`);
  }
  return first;
}
