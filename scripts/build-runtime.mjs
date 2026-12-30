import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const options = { bundle: true, packages: 'external', platform: 'node', format: 'esm', target: 'node22', legalComments: 'none' };
await Promise.all([
  build({
    ...options,
    entryPoints: {
      core: path.join(root, 'src/core/index.ts'),
      discover: path.join(root, 'src/config/discover.ts'),
      'storybook-config': path.join(root, 'src/storybook/config.ts'),
    },
    outdir: path.join(root, 'runtime'),
    outExtension: { '.js': '.mjs' },
  }),
  build({ ...options, entryPoints: [path.join(root, 'vite/config.ts')], outfile: path.join(root, 'vite/config.mjs') }),
]);
