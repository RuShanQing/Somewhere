/**
 * MEM2-12 · 固定标记泄漏扫描（只读）。
 *
 * 用测试里约定的固定标记扫描运行产物（日志、报告、trace、JSON 响应导出），
 * 判定标准分两类：
 *   - 运行时日志命中：结构化日志行 / 响应载荷里出现标记 → FAIL；
 *   - 测试源码 / 断言文本命中：属于断言自身描述，记录但不判失败。
 *
 * 用法：node scripts/mem212-leak-scan.mjs [目录或文件 ...] [--marker <文本>]
 * 默认扫描 `artifacts/verification/MEM2-12`。
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_MARKERS = ['SECRET_MARKER_NEVER_LEAK_123', 'SECRET_MARKER_E2E_NEVER_LEAK_123'];
const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.ico',
  '.webm',
  '.mp4',
  '.zip',
  '.gz',
  '.dump',
  '.woff',
  '.woff2',
  '.pdf',
]);

const markers = [...DEFAULT_MARKERS];
const targets = [];
const args = process.argv.slice(2);
for (let index = 0; index < args.length; index += 1) {
  if (args[index] === '--marker') {
    const value = args[index + 1];
    if (!value) {
      process.stderr.write('[leak-scan] --marker 需要一个值\n');
      process.exit(1);
    }
    markers.push(value);
    index += 1;
    continue;
  }
  targets.push(args[index]);
}
if (targets.length === 0) {
  targets.push('artifacts/verification/MEM2-12');
}

const RUNTIME_LOG_PATTERN = /"level"\s*:\s*"(?:info|warn|error|debug)"|"msg"\s*:|http_request|"payload_json"|data-surprise-payload|data-surprise-text/;

function collectFiles(target, result) {
  const absolute = resolve(root, target);
  if (!existsSync(absolute)) {
    return result;
  }
  const stats = statSync(absolute);
  if (stats.isFile()) {
    const dot = absolute.lastIndexOf('.');
    const extension = dot === -1 ? '' : absolute.slice(dot).toLowerCase();
    if (!BINARY_EXTENSIONS.has(extension) && stats.size <= 32 * 1024 * 1024) {
      result.push(absolute);
    }
    return result;
  }
  for (const entry of readdirSync(absolute, { withFileTypes: true })) {
    collectFiles(relative(root, resolve(absolute, entry.name)), result);
  }
  return result;
}

const files = [];
for (const target of targets) {
  collectFiles(target, files);
}

const runtimeHits = [];
const informationalHits = [];
let markerOccurrences = 0;

for (const file of files) {
  let content;
  try {
    content = readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  if (!markers.some((marker) => content.includes(marker))) {
    continue;
  }
  const lines = content.split('\n');
  lines.forEach((line, index) => {
    for (const marker of markers) {
      if (!line.includes(marker)) {
        continue;
      }
      markerOccurrences += 1;
      const hit = {
        file: relative(root, file),
        line: index + 1,
        marker,
        text: line.trim().slice(0, 200),
      };
      if (RUNTIME_LOG_PATTERN.test(line)) {
        runtimeHits.push(hit);
      } else {
        informationalHits.push(hit);
      }
    }
  });
}

process.stdout.write(
  `[leak-scan] 扫描 ${files.length} 个文件；标记 ${markers.join(' / ')}；命中 ${markerOccurrences} 处（运行时日志 ${runtimeHits.length}、断言/描述 ${informationalHits.length}）\n`,
);

for (const hit of runtimeHits.slice(0, 20)) {
  process.stdout.write(`[leak-scan] FAIL ${hit.file}:${hit.line} [运行时日志] ${hit.text}\n`);
}
for (const hit of informationalHits.slice(0, 10)) {
  process.stdout.write(`[leak-scan] INFO ${hit.file}:${hit.line} [断言/描述] ${hit.text.slice(0, 120)}\n`);
}

if (runtimeHits.length > 0) {
  process.stdout.write(`[leak-scan] FAIL：运行时日志 / 响应载荷出现秘密标记 ${runtimeHits.length} 处\n`);
  process.exit(1);
}

process.stdout.write('[leak-scan] PASS：运行时日志与响应载荷中未出现秘密标记\n');
