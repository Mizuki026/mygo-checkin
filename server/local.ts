import 'dotenv/config';
import { access, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { openLocalDatabase } from './database/pglite.js';
import { migrate } from './database/migrate.js';
import { seedLocal } from './local-seed.js';
import { createLocalApp } from './local-app.js';
import { acquireLocalLock, dailyLocalBackup } from './local-storage.js';

if (process.env.NODE_ENV === 'production') throw new Error('请使用 CloudBase 云函数部署正式后端。');
const built = process.argv.includes('--built');
const port = Number(process.env.SERVER_PORT || 4010);
const staticDirectory = built ? resolve('dist-local') : undefined;
if (staticDirectory) await access(resolve(staticDirectory, 'index.html'));
const dataDir = resolve(process.env.BAND_DATA_DIR || '.local/pgdata');
await mkdir(dirname(dataDir), { recursive: true });
const releaseLock = await acquireLocalLock(dataDir);
const database = await openLocalDatabase(dataDir);
await migrate(database);
await seedLocal(database);
const makeBackup = () =>
  dailyLocalBackup(database, dataDir).catch(() =>
    console.error('本地每日备份失败，请检查磁盘空间和目录权限。'),
  );
await makeBackup();
const backupTimer = setInterval(
  () => {
    void makeBackup();
  },
  30 * 60 * 1000,
);
backupTimer.unref();
const server = createLocalApp(database, {
  ...(built ? { origin: `http://127.0.0.1:${port}`, staticDirectory } : {}),
}).listen(port, '127.0.0.1', () => {
  console.log('本地数据服务已启动，数据保存在 .local 目录。');
  if (built) console.log(`本地安装预览：http://127.0.0.1:${port}`);
});
let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  clearInterval(backupTimer);
  server.close(async () => {
    await database.close();
    await releaseLock();
    process.exit(0);
  });
  server.closeIdleConnections();
}
process.on('SIGINT', close);
process.on('SIGTERM', close);
