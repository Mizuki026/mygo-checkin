import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

await mkdir('dist-cloud', { recursive: true });
await build({
  entryPoints: ['server/cloud.ts'],
  outfile: 'dist-cloud/index.js',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['pg', '@cloudbase/node-sdk'],
  sourcemap: false,
});
const root = JSON.parse(await readFile('package.json', 'utf8'));
await writeFile(
  'dist-cloud/package.json',
  JSON.stringify(
    {
      name: 'band-api',
      version: root.version,
      private: true,
      main: 'index.js',
      dependencies: {
        pg: root.dependencies.pg,
        '@cloudbase/node-sdk': root.dependencies['@cloudbase/node-sdk'],
      },
      overrides: { axios: root.overrides.axios },
    },
    null,
    2,
  ) + '\n',
);
console.log('CloudBase 云函数产物：dist-cloud/index.js（入口 index.main）');
