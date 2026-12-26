import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { expect, test } from 'vitest';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));

test('云函数构建将 SDK 打入入口，清掉旧产物并只保留 ws 运行时依赖', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'band-api-package-'));
  try {
    const staleDir = join(outDir, 'node_modules', '@cloudbase', 'node-sdk');
    await mkdir(staleDir, { recursive: true });
    await writeFile(join(staleDir, 'stale.js'), 'stale');

    const result = spawnSync(
      process.execPath,
      [join(projectRoot, 'scripts/build-cloud.mjs'), outDir],
      { cwd: projectRoot, encoding: 'utf8' },
    );
    expect(result.status, result.stderr).toBe(0);

    expect((await readdir(outDir)).sort()).toEqual([
      'index.js',
      'package-lock.json',
      'package.json',
    ]);
    const manifest = JSON.parse(await readFile(join(outDir, 'package.json'), 'utf8'));
    expect(manifest.dependencies).toEqual({ ws: '8.23.4' });
    const lock = JSON.parse(await readFile(join(outDir, 'package-lock.json'), 'utf8'));
    expect(lock.packages[''].dependencies).toEqual({ ws: '8.23.4' });
    expect(Object.keys(lock.packages)).toEqual(['', 'node_modules/ws']);

    const index = await readFile(join(outDir, 'index.js'), 'utf8');
    expect(index).not.toContain('require("@cloudbase/node-sdk")');
    expect(index).not.toContain("require('@cloudbase/node-sdk')");
    // zip 直传上限为 1.5 MB；这里先守住入口自身的压缩体积，完整包由 CI 再次校验。
    expect(deflateRawSync(index).length).toBeLessThan(1280 * 1024);

    // 在仓库外按实际函数包结构装配后，入口必须无需 node-sdk 即可加载。
    const wsDir = dirname(createRequire(import.meta.url).resolve('ws/package.json'));
    await cp(wsDir, join(outDir, 'node_modules', 'ws'), { recursive: true });
    const loaded = spawnSync(
      process.execPath,
      [
        '-e',
        `const mod = require('./index.js');
Promise.resolve(mod.main({ action: 'bootstrap' })).then((result) => {
  console.log(JSON.stringify(result));
  process.exit(0);
}).catch((error) => {
  console.error(error && error.message);
  process.exit(1);
});`,
      ],
      {
        cwd: outDir,
        env: {
          ...process.env,
          TCB_ENV: 'test-env',
          CLOUDBASE_ENV_ID: 'test-env',
          CLOUDBASE_APIKEY: 'test-key',
        },
        encoding: 'utf8',
      },
    );
    expect(loaded.status, loaded.stderr).toBe(0);
    expect(loaded.stderr).not.toContain('缺少依赖');
    expect(JSON.parse(loaded.stdout)).toMatchObject({
      data: null,
      error: { code: 'UNAUTHENTICATED' },
    });
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
});
