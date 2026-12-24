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

test('本地旧版名单升级按账号匹配，保留自定义名称、历史归属与统计，重复启动无副作用', async () => {
  const database = await openLocalDatabase();
  try {
    await migrate(database);
    await seedLocal(database);
    const service = new BandService(database);
    const names = async () =>
      (
        await database.query<{ display_name: string }>(
          'SELECT display_name FROM app.members ORDER BY auth_user_id',
        )
      ).rows.map((row) => row.display_name);
    expect(await names()).toEqual(['千早爱音', '长崎素世', '高松灯', '椎名立希', '要乐奈']);
    for (const [index, name] of ['阿川', '小野', '大树', '可乐', '自定义'].entries())
      await database.query('UPDATE app.members SET display_name = $1 WHERE id = $2', [
        name,
        localAccounts[index]!.id,
      ]);
    const snapshot = async () => ({
      rehearsals: await service.rehearsals(),
      practices: await service.practices(),
      stats: (await service.statistics({ from: '2000-01-01', to: '2099-12-31' })).members.sort(
        (a, b) => a.memberId.localeCompare(b.memberId),
      ),
    });
    const before = await snapshot();
    await seedLocal(database);
    await seedLocal(database);
    expect(await names()).toEqual(['千早爱音', '长崎素世', '高松灯', '椎名立希', '自定义']);
    expect(await snapshot()).toEqual(before);
  } finally {
    await database.close();
  }
});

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
    const titles = (record: { songs: { title: string }[] }) =>
      record.songs.map((song) => song.title);
    expect((await service.rehearsals()).map(titles)).toEqual([
      ['春日影', '壱雫空'],
      ['春日影', '迷星叫', '壱雫空'],
      ['迷星叫', '壱雫空'],
    ]);
    expect((await service.practices()).map(titles)).toEqual(Array(3).fill(['春日影', '迷星叫']));
    expect((await service.bootstrap(localAccounts[0]!)).songs).toHaveLength(3);
    await service.saveRecord('practice', localAccounts[0]!, {
      id,
      date: '2026-12-21',
      songs: ['重启后的练习', '平凡之路'],
      practiceContent: '音阶、基本功',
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
    expect(titles(after.find((record) => record.id === id)!)).toEqual(['重启后的练习', '平凡之路']);
    expect(after.find((record) => record.id === id)?.practiceContent).toBe('音阶、基本功');
    await mkdir(`${dataDir}-backups`, { recursive: true });
    for (let index = 1; index <= 8; index++)
      await writeFile(join(`${dataDir}-backups`, `band-2020-01-0${index}.json`), '{}');
    await dailyLocalBackup(database, dataDir);
    const files = (await readdir(`${dataDir}-backups`)).sort();
    expect(files).toHaveLength(7);
    const backup = JSON.parse(await readFile(join(`${dataDir}-backups`, files.at(-1)!), 'utf8'));
    expect(backup.tables.members).toHaveLength(5);
    expect(backup.tables.practices.some((record: { id: string }) => record.id === id)).toBe(true);
    expect(
      backup.tables.practices.find((record: { id: string }) => record.id === id).practice_content,
    ).toBe('音阶、基本功');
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
