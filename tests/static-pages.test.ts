import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import request from 'supertest';
import { build } from 'vite';
import { expect, test } from 'vitest';
import { staticPageEntries } from '../scripts/static-pages.js';

test('纯静态服务器无需 SPA 回退也能直接打开三个页面，入口引用最终构建的资源', async () => {
  const root = await mkdtemp(join(tmpdir(), 'band-static-pages-'));
  try {
    await writeFile(
      join(root, 'index.html'),
      '<div id="app"></div><script type="module" src="/main.js"></script>',
    );
    await writeFile(join(root, 'main.js'), 'document.getElementById("app").textContent = "合拍";');
    const outDir = join(root, 'dist');
    await build({
      root,
      configFile: false,
      logLevel: 'silent',
      plugins: [staticPageEntries()],
      build: { outDir },
    });
    const app = express().use(express.static(outDir));
    const expected = await readFile(join(outDir, 'index.html'), 'utf8');
    expect(expected).toMatch(/src="\/assets\/[^\"]+\.js"/);
    for (const path of ['/rehearsals', '/practices', '/statistics']) {
      const response = await request(app)
        .get(path)
        .redirects(1)
        .expect(200)
        .expect('Content-Type', /html/);
      expect(response.text).toBe(expected);
    }
    await request(app).get('/unavailable').expect(404);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
