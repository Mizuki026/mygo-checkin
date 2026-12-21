import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { openLocalDatabase } from '../server/database/pglite.js';
import { migrate } from '../server/database/migrate.js';
import { localAccounts, seedLocal } from '../server/local-seed.js';
import { BandService } from '../server/service.js';
import { acquireLocalLock, dailyLocalBackup } from '../server/local-storage.js';

test('本地数据库关闭重启后保留记录，不重复初始化，并生成可用每日备份', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'band-storage-'));
  const dataDir = join(directory, 'pgdata');
  let release: (() => Promise<void>) | undefined;
  let database: Awaited<ReturnType<typeof openLocalDatabase>> | undefined;
  try {
    release = await acquireLocalLock(dataDir);
    await expect(acquireLocalLock(dataDir)).rejects.toThrow('已在使用中');
    database = await openLocalDatabase(dataDir);
    await migrate(database);
    await seedLocal(database);
    const service = new BandService(database);
    const id = randomUUID();
    await service.saveRecord('practice', localAccounts[0]!, {
      id,
      date: '2026-12-21',
      songs: ['重启后的练习'],
      create: true,
    });
    const count = (await service.practices()).length;
    await database.close();
    database = undefined;
    await release();
    release = undefined;
    release = await acquireLocalLock(dataDir);
    database = await openLocalDatabase(dataDir);
    await migrate(database);
    await seedLocal(database);
    const after = await new BandService(database).practices();
    expect(after).toHaveLength(count);
    expect(after.find((record) => record.id === id)?.songs[0]?.title).toBe('重启后的练习');
    await mkdir(`${dataDir}-backups`, { recursive: true });
    for (let index = 1; index <= 8; index++)
      await writeFile(join(`${dataDir}-backups`, `band-2020-01-0${index}.json`), '{}');
    await dailyLocalBackup(database, dataDir);
    const files = (await readdir(`${dataDir}-backups`)).sort();
    expect(files).toHaveLength(7);
    const backup = JSON.parse(await readFile(join(`${dataDir}-backups`, files.at(-1)!), 'utf8'));
    expect(backup.tables.members).toHaveLength(5);
    expect(backup.tables.practices.some((record: { id: string }) => record.id === id)).toBe(true);
    expect(backup.tables.local_credentials).toBeUndefined();
  } finally {
    await database?.close();
    await release?.();
    // 只删除本测试刚创建的临时目录，校验绝对路径及专用前缀。
    if (
      dirname(resolve(directory)) !== resolve(tmpdir()) ||
      !basename(directory).startsWith('band-storage-')
    )
      throw new Error('拒绝清理非测试目录');
    await rm(directory, { recursive: true, force: false });
  }
});
