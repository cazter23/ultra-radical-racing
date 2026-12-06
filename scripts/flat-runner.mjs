// Load this branch's test harness against a selected checkout's source modules.
import { createServer } from 'vite';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const branch = fileURLToPath(new URL('../', import.meta.url));
export async function withHarness(checkout, use) {
  const source = resolve(checkout, 'src').replaceAll('\\', '/');
  const server = await createServer({
    root: branch, configFile: false, logLevel: 'error',
    server: { middlewareMode: true, watch: null },
    resolve: { alias: [{ find: /^\.\.\/src\//, replacement: `${source}/` }] },
  });
  try {
    const scenarios = await server.ssrLoadModule('/test/flatScenarios.ts');
    const hashes = await server.ssrLoadModule('/test/flatTrace.ts');
    await scenarios.initPhysics();
    return await use({ ...scenarios, ...hashes });
  } finally { await server.close(); }
}
