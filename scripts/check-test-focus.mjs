/**
 * MEM2-12 · 测试禁用标记扫描（skip / only / todo）。
 *
 * 只读扫描测试目录，命中任何「跳过或独占」标记即返回非 0。
 * 用于替代手工 grep，让「skip / .only 扫描 0」成为可重复执行的证据。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const targets = ['apps/api/test', 'apps/web/tests', 'tests'];
const allowedExtensions = new Set(['.ts', '.tsx', '.mjs', '.js', '.vue']);

const PATTERNS = [
  { name: 'suite.only / it.only / test.only', pattern: /\b(?:describe|it|test|suite|context)\s*\.\s*only\s*\(/ },
  { name: 'suite.skip / it.skip / test.skip', pattern: /\b(?:describe|it|test|suite|context)\s*\.\s*skip\s*\(/ },
  { name: 'suite.todo / it.todo / test.todo', pattern: /\b(?:describe|it|test|suite|context)\s*\.\s*todo\s*\(/ },
  { name: 'fdescribe / fit（Jasmine 独占）', pattern: /\b(?:fdescribe|fit)\s*\(/ },
  { name: 'xdescribe / xit（Jasmine 跳过）', pattern: /\b(?:xdescribe|xit)\s*\(/ },
  { name: 'test.concurrent.skip', pattern: /\btest\s*\.\s*concurrent\s*\.\s*(?:skip|only)\s*\(/ },
];

function collectFiles(directory, result) {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return result;
  }
  for (const entry of entries) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, result);
      continue;
    }
    if (!entry.isFile()) {
      continue;
    }
    const dot = entry.name.lastIndexOf('.');
    const extension = dot === -1 ? '' : entry.name.slice(dot);
    if (!allowedExtensions.has(extension)) {
      continue;
    }
    if (statSync(full).size > 512 * 1024) {
      continue;
    }
    result.push(full);
  }
  return result;
}

const files = [];
for (const target of targets) {
  collectFiles(resolve(root, target), files);
}

const hits = [];
for (const file of files) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    for (const { name, pattern } of PATTERNS) {
      if (pattern.test(line)) {
        hits.push({ file: relative(root, file), line: index + 1, kind: name, text: line.trim().slice(0, 160) });
      }
    }
  });
}

process.stdout.write(`[focus-scan] 扫描 ${files.length} 个测试文件（${targets.join(' / ')}）\n`);
if (hits.length === 0) {
  process.stdout.write('[focus-scan] PASS：未发现 skip / only / todo 禁用标记\n');
  process.exit(0);
}

for (const hit of hits) {
  process.stdout.write(`[focus-scan] FAIL ${hit.file}:${hit.line} [${hit.kind}] ${hit.text}\n`);
}
process.stdout.write(`[focus-scan] FAIL：命中 ${hits.length} 处禁用标记\n`);
process.exit(1);
