import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  watch,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(apiRoot, 'src');
const distDir = join(apiRoot, 'dist');
const tsconfigPath = join(apiRoot, 'tsconfig.json');

const args = new Set(process.argv.slice(2));
const watchMode = args.has('--watch');
const cleanMode = args.has('--clean');
const forceMode = cleanMode || args.has('--force');
const dryRun = args.has('--dry-run');

function walkTsFiles(dir, result = []) {
  if (!existsSync(dir)) return result;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTsFiles(full, result);
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
      result.push(full);
    }
  }
  return result;
}

function removeOrphanOutputs(dir, validRelJsSet) {
  if (!existsSync(dir)) return 0;
  let removed = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      removed += removeOrphanOutputs(full, validRelJsSet);
      if (readdirSync(full).length === 0) {
        rmSync(full, { recursive: true, force: true });
      }
      continue;
    }
    if (!entry.isFile()) continue;
    const rel = relative(distDir, full).replace(/\\/g, '/');
    if (rel.endsWith('.js') && !validRelJsSet.has(rel)) {
      rmSync(full, { force: true });
      removed += 1;
    } else if (rel.endsWith('.js.map')) {
      const baseJs = rel.slice(0, -'.map'.length);
      if (!validRelJsSet.has(baseJs)) {
        rmSync(full, { force: true });
      }
    }
  }
  return removed;
}

const SWC_BASE_OPTIONS = {
  jsc: {
    parser: {
      syntax: 'typescript',
      decorators: true,
      dynamicImport: true,
    },
    transform: {
      legacyDecorator: true,
      decoratorMetadata: true,
    },
    target: 'es2022',
    keepClassNames: true,
  },
  module: {
    type: 'commonjs',
    strict: false,
    strictMode: true,
    lazy: false,
    noInterop: false,
  },
  sourceMaps: true,
};

function targetJsFor(srcFile) {
  const relTs = relative(srcDir, srcFile).replace(/\\/g, '/');
  return {
    relJs: relTs.replace(/\.ts$/, '.js'),
    distJs: join(distDir, relTs.replace(/\.ts$/, '.js')),
  };
}

let swcTransformFile = null;
async function getTransformFile() {
  if (!swcTransformFile) {
    const swc = await import('@swc/core');
    swcTransformFile = swc.transformFile;
  }
  return swcTransformFile;
}

async function compileOne(srcFile) {
  const transformFile = await getTransformFile();
  const { distJs } = targetJsFor(srcFile);
  const outDir = dirname(distJs);
  mkdirSync(outDir, { recursive: true });

  const result = await transformFile(srcFile, {
    ...SWC_BASE_OPTIONS,
    filename: srcFile,
    sourceFileName: relative(outDir, srcFile).replace(/\\/g, '/'),
  });

  if (result.map) {
    const mapFile = `${distJs}.map`;
    const mapName = `${basename(distJs)}.map`;
    writeFileSync(distJs, `${result.code}\n//# sourceMappingURL=${mapName}\n`, 'utf8');
    writeFileSync(mapFile, result.map, 'utf8');
  } else {
    writeFileSync(distJs, result.code, 'utf8');
  }
}

async function buildAll() {
  const started = Date.now();
  if (cleanMode && !dryRun && existsSync(distDir)) {
    rmSync(distDir, { recursive: true, force: true });
  }

  const tsFiles = walkTsFiles(srcDir).sort();
  const validRelJs = new Set(tsFiles.map((file) => targetJsFor(file).relJs));
  const tsconfigMtime = existsSync(tsconfigPath) ? statSync(tsconfigPath).mtimeMs : 0;

  const dirty = [];
  for (const srcFile of tsFiles) {
    const { distJs } = targetJsFor(srcFile);
    if (forceMode || !existsSync(distJs)) {
      dirty.push(srcFile);
      continue;
    }
    const distMtime = statSync(distJs).mtimeMs;
    const srcMtime = statSync(srcFile).mtimeMs;
    if (srcMtime > distMtime || tsconfigMtime > distMtime) {
      dirty.push(srcFile);
    }
  }

  if (dryRun) {
    process.stdout.write(
      `[build-swc] [dry-run] 扫描 ${tsFiles.length} 个 .ts 文件，需编译 ${dirty.length} 个 → ${distDir}\n`,
    );
    return { compiled: dirty.length, total: tsFiles.length };
  }

  const removed = removeOrphanOutputs(distDir, validRelJs);

  const CONCURRENCY = 16;
  for (let i = 0; i < dirty.length; i += CONCURRENCY) {
    await Promise.all(dirty.slice(i, i + CONCURRENCY).map(compileOne));
  }

  const sec = ((Date.now() - started) / 1000).toFixed(2);
  process.stdout.write(
    `[build-swc] 编译 ${dirty.length}/${tsFiles.length} 个文件${removed > 0 ? `，清理孤儿产物 ${removed} 个` : ''}（${sec}s）\n`,
  );
  return { compiled: dirty.length, total: tsFiles.length };
}

await buildAll();

if (watchMode && !dryRun) {
  let child = null;
  let restartTimer = null;
  const pendingFiles = new Set();
  let shuttingDown = false;

  const startServer = () => {
    if (shuttingDown) return;
    child = spawn(process.execPath, [join(distDir, 'main.js')], {
      cwd: apiRoot,
      env: process.env,
      stdio: 'inherit',
    });
    child.on('exit', () => {
      child = null;
    });
  };

  const restartServer = () => {
    if (shuttingDown) return;
    if (child && !child.killed) {
      const old = child;
      child = null;
      old.once('exit', () => startServer());
      old.kill('SIGTERM');
    } else {
      startServer();
    }
  };

  const flushChanges = async () => {
    const files = [...pendingFiles];
    pendingFiles.clear();
    let changedCount = 0;
    for (const file of files) {
      if (!file.endsWith('.ts') || file.endsWith('.d.ts')) continue;
      if (existsSync(file)) {
        await compileOne(file);
        changedCount += 1;
      } else {
        const { distJs } = targetJsFor(file);
        rmSync(distJs, { force: true });
        rmSync(`${distJs}.map`, { force: true });
        changedCount += 1;
      }
    }
    if (changedCount > 0) {
      process.stdout.write(`[build-swc] 热更新 ${changedCount} 个文件，重启 API\n`);
      restartServer();
    }
  };

  startServer();
  const watcher = watch(srcDir, { recursive: true }, (_eventType, filename) => {
    if (!filename) return;
    const full = join(srcDir, filename);
    if (!full.endsWith('.ts') || full.endsWith('.d.ts')) return;
    pendingFiles.add(full);
    if (restartTimer) clearTimeout(restartTimer);
    restartTimer = setTimeout(() => {
      flushChanges().catch((err) => {
        process.stderr.write(
          `[build-swc] 热编译失败: ${err instanceof Error ? err.message : String(err)}\n`,
        );
      });
    }, 150);
  });

  const cleanup = () => {
    shuttingDown = true;
    watcher.close();
    if (restartTimer) clearTimeout(restartTimer);
    if (child && !child.killed) {
      child.kill('SIGTERM');
    }
    process.exit(0);
  };

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
}
