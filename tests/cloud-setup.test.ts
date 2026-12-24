import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import { buildCloudSql } from '../scripts/cloud-sql.js';
import { openLocalDatabase } from '../server/database/pglite.js';
import { migrate } from '../server/database/migrate.js';
import { localAccounts, seedMembers } from '../server/local-seed.js';
import { restoreBackup } from '../server/backup.js';
import { downloadCloudBackup } from '../server/cloud-rpc.js';

const members = localAccounts.map((account) => ({
  authUserId: `local:${account.username}`,
  displayName: account.displayName,
}));

test('控制台部署 SQL 可升级已有001环境并重复执行，保留成员ID和历史记录', async () => {
  const database = await openLocalDatabase();
  try {
    await database.exec(
      'CREATE SCHEMA app; CREATE TABLE app.schema_migrations(name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now()); CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;',
    );
    await database.exec(
      await readFile(new URL('../database/migrations/001_initial.sql', import.meta.url), 'utf8'),
    );
    await database.query('INSERT INTO app.schema_migrations(name) VALUES ($1)', [
      '001_initial.sql',
    ]);
    await seedMembers(database);
    await database.query(
      "INSERT INTO app.practices(id,practice_date,member_id) VALUES ('f0000000-0000-4000-8000-000000000001','2020-01-01',$1)",
      [localAccounts[0]!.id],
    );
    await database.exec(`
      INSERT INTO app.songs(id,title,normalized_title) VALUES ('f0000000-0000-4000-8000-000000000002','春日影','春日影');
      INSERT INTO app.practice_songs(practice_id,song_id,position) VALUES ('f0000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000002',0);`);
    const before = (await database.query('SELECT * FROM app.members ORDER BY id')).rows;
    const sql = await buildCloudSql(members);
    await database.exec(sql);
    await database.exec(sql);
    expect((await database.query('SELECT * FROM app.members ORDER BY id')).rows).toEqual(before);
    expect((await database.query('SELECT * FROM app.practices')).rows).toHaveLength(1);
    expect((await database.query('SELECT * FROM app.schema_migrations')).rows).toHaveLength(4);
    expect((await database.query('SELECT * FROM app.songs')).rows).toHaveLength(3);
    const backup = await downloadCloudBackup(
      { envId: 'test-env', apiKey: 'secret' },
      async (url) => {
        expect(url).toBe('https://test-env.api.tcloudbasegateway.com/v1/rdb/rest/rpc/band_backup');
        await database.exec('SET ROLE service_role');
        try {
          return Response.json(
            (await database.query<{ backup: unknown }>('SELECT public.band_backup() AS backup'))
              .rows[0]!.backup,
          );
        } finally {
          await database.exec('RESET ROLE');
        }
      },
    );
    expect(backup.tables.members).toHaveLength(5);
    expect(Object.keys(backup.tables)).toHaveLength(7);
    expect(JSON.stringify(backup)).not.toContain('secret');
    const restored = await openLocalDatabase();
    try {
      await migrate(restored);
      await restoreBackup(restored, backup);
      expect((await restored.query('SELECT * FROM app.practices')).rows).toEqual(
        (await database.query('SELECT * FROM app.practices')).rows,
      );
    } finally {
      await restored.close();
    }
    for (const role of ['anon', 'authenticated']) {
      await database.exec(`SET ROLE ${role}`);
      try {
        await expect(database.query('SELECT public.band_backup()')).rejects.toMatchObject({
          code: '42501',
        });
      } finally {
        await database.exec('RESET ROLE');
      }
    }
    const conflict = await buildCloudSql(
      members.map((member, index) =>
        index === 0 ? { ...member, authUserId: 'different-user' } : member,
      ),
    );
    await expect(database.exec(conflict)).rejects.toThrow('现有成员与导入名单不一致');
    await database.exec('ROLLBACK');
    expect((await database.query('SELECT * FROM app.members ORDER BY id')).rows).toEqual(before);
  } finally {
    await database.close();
  }
});

test('空环境安装失败时回滚，不创建不完整的业务表', async () => {
  const database = await openLocalDatabase();
  try {
    const sql = await buildCloudSql(members);
    await expect(database.exec(sql)).rejects.toThrow('缺少 service_role');
    await database.exec('ROLLBACK');
    expect(
      (
        await database.query(
          "SELECT table_name FROM information_schema.tables WHERE table_schema='app'",
        )
      ).rows,
    ).toHaveLength(0);
  } finally {
    await database.close();
  }
});

test('成员UID必须使用字符串，禁止重复、缺少成员或通过姓名注入SQL', async () => {
  await expect(buildCloudSql(members.slice(1))).rejects.toThrow();
  await expect(buildCloudSql(members.map(() => members[0]))).rejects.toThrow();
  await expect(
    buildCloudSql(members.map((member) => ({ ...member, authUserId: 2135638582118916097 }))),
  ).rejects.toThrow();
  const database = await openLocalDatabase();
  try {
    await database.exec('CREATE ROLE service_role;');
    const values = members.map((member, index) =>
      index ? member : { ...member, displayName: "name'); DROP SCHEMA app CASCADE; --" },
    );
    await database.exec(await buildCloudSql(values));
    expect(
      (
        await database.query<{ display_name: string }>(
          'SELECT display_name FROM app.members WHERE auth_user_id=$1',
          [members[0]!.authUserId],
        )
      ).rows[0]!.display_name,
    ).toBe(values[0]!.displayName);
  } finally {
    await database.close();
  }
});
