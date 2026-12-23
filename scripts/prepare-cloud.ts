import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { buildCloudSql } from './cloud-sql.js';

const source = process.argv[2];
if (!source) throw new Error('用法：npm run cloud:prepare -- .local/members.json');
const sql = await buildCloudSql(JSON.parse(await readFile(source, 'utf8')));
await mkdir('dist-deploy', { recursive: true });
await writeFile('dist-deploy/cloudbase-https.sql', sql);
await writeFile('dist-deploy/band-api.rego', await readFile('database/band-api.rego', 'utf8'));
// Node.js 24 云函数不支持自动安装依赖，使用已锁定的生产依赖随包上传。
const npmCli =
  process.env.npm_execpath || join(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
const install = spawnSync(
  process.execPath,
  [
    npmCli,
    'ci',
    '--prefix',
    'dist-cloud',
    '--omit=dev',
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
  ],
  { stdio: 'inherit' },
);
if (install.error || install.status !== 0)
  throw new Error('云函数生产依赖安装失败，未生成部署 ZIP。');
if (process.platform === 'win32') {
  const result = spawnSync('powershell.exe', ['-NoProfile', '-File', 'scripts/package-cloud.ps1'], {
    stdio: 'inherit',
  });
  if (result.error || result.status !== 0)
    throw new Error('部署包压缩失败，请检查 dist-cloud 和 dist 产物。');
}
console.log(
  '已生成 dist-deploy/cloudbase-https.sql。先执行 SQL，再配置云函数的 API Key 和调用策略，最后发布前端。',
);
