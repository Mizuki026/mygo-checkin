import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { openLocalDatabase } from '../server/database/pglite.js';
import { migrate } from '../server/database/migrate.js';
import { localAccounts, seedMembers } from '../server/local-seed.js';
import { BandService } from '../server/service.js';
import type { Database } from '../server/database/types.js';

async function legacyDatabase(): Promise<Database> {
  const database = await openLocalDatabase();
  await database.exec(
    'CREATE SCHEMA app; CREATE TABLE app.schema_migrations(name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now());',
  );
  for (const name of ['001_initial.sql', '002_business_rpc.sql', '003_backup_rpc.sql']) {
    await database.exec(
      await readFile(new URL(`../database/migrations/${name}`, import.meta.url), 'utf8'),
    );
    await database.query('INSERT INTO app.schema_migrations(name) VALUES ($1)', [name]);
  }
  await seedMembers(database);
  return database;
}

test('旧数据库升级及重复迁移保留日期、歌曲、归属、出勤和统计', async () => {
  const database = await legacyDatabase();
  try {
    const service = new BandService(database);
    const rehearsal = { id: randomUUID(), date: '2020-01-01', songs: ['春日影'], create: true };
    await database.query(
      "SELECT app.band_dispatch('rehearsals.save', $1::jsonb, $2::uuid, CURRENT_DATE)",
      [
        JSON.stringify({ ...rehearsal, songs: [{ title: '春日影', normalized: '春日影' }] }),
        localAccounts[0]!.id,
      ],
    );
    await service.setAttendance(localAccounts[1]!, { rehearsalId: rehearsal.id, status: 'leave' });
    await service.saveRecord('practice', localAccounts[0]!, { ...rehearsal, id: randomUUID() });
    const before = {
      rehearsals: await service.rehearsals(),
      practices: await service.practices(),
      statistics: await service.statistics({ from: '2020-01-01', to: '2020-01-31' }),
    };
    await migrate(database);
    await migrate(database);
    expect(await service.rehearsals()).toEqual(
      before.rehearsals.map((row) => ({
        ...row,
        practiceContent: '',
        startsAt: null,
        endsAt: null,
        cancelled: false,
      })),
    );
    expect(await service.practices()).toEqual(
      before.practices.map((row) => ({ ...row, practiceContent: '' })),
    );
    expect(await service.statistics({ from: '2020-01-01', to: '2020-01-31' })).toEqual(
      before.statistics,
    );
  } finally {
    await database.close();
  }
});

test('异常历史空记录阻止迁移，报告记录ID并整体回滚本次迁移', async () => {
  const database = await legacyDatabase();
  try {
    const id = randomUUID();
    await database.query(
      "INSERT INTO app.practices(id, practice_date, member_id) VALUES ($1, '2020-01-01', $2)",
      [id, localAccounts[0]!.id],
    );
    await expect(migrate(database)).rejects.toThrow(id);
    expect((await database.query('SELECT id FROM app.practices')).rows).toEqual([{ id }]);
    expect(
      (
        await database.query(
          "SELECT column_name FROM information_schema.columns WHERE table_schema = 'app' AND table_name = 'practices' AND column_name = 'practice_content'",
        )
      ).rows,
    ).toHaveLength(0);
    expect(
      (
        await database.query(
          "SELECT name FROM app.schema_migrations WHERE name = '005_practice_content.sql'",
        )
      ).rows,
    ).toHaveLength(0);
  } finally {
    await database.close();
  }
});
