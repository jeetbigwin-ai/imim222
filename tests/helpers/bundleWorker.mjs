// Bundles the Worker with esbuild (same bundler Wrangler uses) so the full Hono app can run under Node tests.
import { build } from 'esbuild'; import path from 'node:path'; import os from 'node:os'; import fs from 'node:fs';
export async function loadWorker() {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bwin-worker-')), 'worker.mjs');
  await build({ entryPoints: [new URL('../../worker/src/index.ts', import.meta.url).pathname], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error', conditions: ['workerd', 'worker', 'browser'] });
  return (await import(out)).default;
}
