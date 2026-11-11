export interface AlignmentMismatch {
  index: number;
  source: string;
  candidate: string;
}

export interface AlignmentResult {
  matched: boolean;
  sourceParagraphs: number;
  candidateParagraphs: number;
  mismatches: AlignmentMismatch[];
}

const SNIPPET_LENGTH = 60;
const MAX_REPORTED = 5;

/**
 * 段落级对照：按空行切分，忽略行首尾空白与连续空行。
 * 只返回短摘要，不把整段正文写进日志或报告。
 */
export function compareParagraphs(sourceText: string, candidateText: string): AlignmentResult {
  const source = splitParagraphs(sourceText);
  const candidate = splitParagraphs(candidateText);
  const mismatches: AlignmentMismatch[] = [];
  const total = Math.max(source.length, candidate.length);

  for (let index = 0; index < total; index += 1) {
    const left = source[index];
    const right = candidate[index];
    if (left === right) {
      continue;
    }
    if (mismatches.length < MAX_REPORTED) {
      mismatches.push({
        index,
        source: snippet(left),
        candidate: snippet(right),
      });
    }
  }

  return {
    matched: mismatches.length === 0,
    sourceParagraphs: source.length,
    candidateParagraphs: candidate.length,
    mismatches,
  };
}

function splitParagraphs(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((paragraph) =>
      paragraph
        .split('\n')
        .map((line) => line.trim())
        .join('\n')
        .trim(),
    )
    .filter((paragraph) => paragraph.length > 0);
}

function snippet(value: string | undefined): string {
  if (value === undefined) {
    return '（缺少段落）';
  }
  const points = Array.from(value);
  if (points.length <= SNIPPET_LENGTH) {
    return value;
  }
  return `${points.slice(0, SNIPPET_LENGTH).join('')}…`;
}
