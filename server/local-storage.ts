import {
  access,
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { shanghaiToday } from '../shared/contracts.js';
import { exportBackup } from './backup.js';
import type { Database } from './database/types.js';

export async function acquireLocalLock(dataDir: string): Promise<() => Promise<void>> {
  await mkdir(dirname(dataDir), { recursive: true });
  const path = `${dataDir}.lock`;
  try {
    const file = await open(path, 'wx');
    await file.writeFile(String(process.pid));
    await file.close();
    return async () => {
      if ((await readFile(path, 'utf8')) === String(process.pid)) await unlink(path);
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    const pid = Number(await readFile(path, 'utf8'));
    if (!Number.isSafeInteger(pid) || pid <= 0)
      throw new Error('本地数据库锁无效，请检查是否已有数据服务正在运行。');
    try {
      process.kill(pid, 0);
    } catch (failure) {
      if ((failure as NodeJS.ErrnoException).code === 'ESRCH') {
        await unlink(path);
        return acquireLocalLock(dataDir);
      }
      throw failure;
    }
    throw new Error('这个本地数据库已在使用中，请勿重复启动。');
  }
}

export async function dailyLocalBackup(database: Database, dataDir: string): Promise<void> {
  const directory = `${dataDir}-backups`;
  await mkdir(directory, { recursive: true });
  const name = `band-${shanghaiToday()}.json`;
  try {
    await access(join(directory, name));
    return;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const temporary = join(directory, `${name}.${randomUUID()}.tmp`);
  await writeFile(temporary, JSON.stringify(await exportBackup(database), null, 2), { flag: 'wx' });
  await rename(temporary, join(directory, name));
  const backups = (await readdir(directory))
    .filter((file) => /^band-\d{4}-\d{2}-\d{2}\.json$/.test(file))
    .sort()
    .reverse();
  for (const old of backups.slice(7)) await unlink(join(directory, old));
}
