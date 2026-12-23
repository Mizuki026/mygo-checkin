import 'dotenv/config';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { openLocalDatabase } from '../server/database/pglite.js';
import { downloadCloudBackup } from '../server/cloud-rpc.js';
import { exportBackup } from '../server/backup.js';
import { acquireLocalLock } from '../server/local-storage.js';

const cloud = process.argv.includes('--cloud');
const dataDir = resolve(process.env.BAND_DATA_DIR || '.local/pgdata');
if (!cloud) {
  await access(dataDir);
}
const release = cloud ? undefined : await acquireLocalLock(dataDir);
const database = cloud ? undefined : await openLocalDatabase(dataDir);
try {
  const backup = cloud
    ? await downloadCloudBackup({
        envId: process.env.CLOUDBASE_ENV_ID || process.env.VITE_CLOUDBASE_ENV_ID,
        apiKey: process.env.CLOUDBASE_APIKEY,
      })
    : await exportBackup(database!);
  const directory = resolve('.local/backups');
  await mkdir(directory, { recursive: true });
  const file = resolve(directory, `band-${backup.createdAt.replace(/[:.]/g, '-')}.json`);
  await writeFile(file, JSON.stringify(backup, null, 2), { flag: 'wx' });
  console.log(`备份完成：${file}`);
} finally {
  await database?.close();
  await release?.();
}
