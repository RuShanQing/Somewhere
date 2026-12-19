import swc from 'unplugin-swc';
import { configDefaults, defineConfig } from 'vitest/config';

const scope = process.env.INTEGRATION_SCOPE ?? 'all';
const include =
  scope === 'media'
    ? ['test/integration/media-*.spec.ts']
    : ['test/integration/**/*.spec.ts'];
const exclude =
  scope === 'core'
    ? [...configDefaults.exclude, 'test/integration/media-*.spec.ts']
    : configDefaults.exclude;

export default defineConfig({
  plugins: [swc.vite()],
  test: {
    environment: 'node',
    include,
    exclude,
    setupFiles: ['test/integration/setup-env.ts'],
    fileParallelism: false,
    sequence: { concurrent: false },
    testTimeout: 30_000,
    hookTimeout: 30_000,
    reporters: ['default'],
  },
});
