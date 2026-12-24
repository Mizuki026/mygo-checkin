import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import { openLocalDatabase } from '../server/database/pglite.js';
import { migrate } from '../server/database/migrate.js';
import { localAccounts, seedMembers } from '../server/local-seed.js';
import { BandService } from '../server/service.js';
import { exportBackup, restoreBackup } from '../server/backup.js';
import type { Database } from '../server/database/types.js';
import type { ApiResponse, Rehearsal } from '../shared/contracts.js';

const owner = localAccounts[0]!;
const clock = () => new Date('2026-12-24T12:00:00+08:00');
async function rpc<T>(db: Database, action: string, data: unknown = {}): Promise<T> {
  const result = (
    await db.query<{ result: ApiResponse<T> }>(
      'SELECT public.band_api($1,$2,$3::jsonb) AS result',
      [`local:${owner.username}`, action, JSON.stringify(data)],
    )
  ).rows[0]!.result;
  expect(result.error).toBeNull();
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

test.each(['fresh', 'deployed-005', 'existing-004'] as const)(
  '%s：两个功能共存，升级与重复迁移保留内容、时间及出勤',
  async (scenario) => {
    const db = await openLocalDatabase();
    const historicalId = randomUUID();
    try {
      if (scenario === 'fresh') {
        await migrate(db);
        await seedMembers(db);
      } else {
        await db.exec(
          'CREATE SCHEMA app; CREATE TABLE app.schema_migrations(name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now());',
        );
        const files = [
          '001_initial.sql',
          '002_business_rpc.sql',
          '003_backup_rpc.sql',
          scenario === 'deployed-005' ? '005_practice_content.sql' : '004_rehearsal_duration.sql',
        ];
        for (const file of files) {
          await db.exec(
            await readFile(new URL(`../database/migrations/${file}`, import.meta.url), 'utf8'),
          );
          await db.query('INSERT INTO app.schema_migrations(name) VALUES ($1)', [file]);
        }
        await seedMembers(db);
        await rpc(db, 'rehearsals.save', {
          id: historicalId,
          date: '2026-12-20',
          create: true,
          ...(scenario === 'deployed-005'
            ? { songs: [], practiceContent: '已上线的纯内容历史排练' }
            : {
                songs: [{ title: '春日影', normalized: '春日影' }],
                startsAt: '2026-12-20T18:00:00+08:00',
                endsAt: '2026-12-20T19:00:00+08:00',
              }),
        });
        await rpc(db, 'attendance.set', { rehearsalId: historicalId, status: 'present' });
        await migrate(db);
      }
      await migrate(db);
      expect((await db.query('SELECT name FROM app.schema_migrations')).rows).toHaveLength(6);
      const service = new BandService(db, clock);
      const baselineMinutes = scenario === 'existing-004' ? 60 : 0;
      expect((await service.monthlyRehearsalDuration()).totalMinutes).toBe(baselineMinutes);
      if (scenario !== 'fresh') {
        const historical = (await service.rehearsals()).find(
          (record) => record.id === historicalId,
        )!;
        expect(historical.attendance).toEqual([{ memberId: owner.id, status: 'present' }]);
        expect(historical.practiceContent).toBe(
          scenario === 'deployed-005' ? '已上线的纯内容历史排练' : '',
        );
        if (scenario === 'deployed-005') expect(historical.startsAt).toBeNull();
        else expect(Date.parse(historical.startsAt!)).toBe(Date.parse('2026-12-20T18:00:00+08:00'));
      }

      const input = {
        id: randomUUID(),
        date: '2026-12-21',
        create: true,
        songs: [],
        practiceContent: '节奏配合\n即兴',
        startsAt: '2026-12-21T18:00:00+08:00',
        endsAt: '2026-12-21T20:30:00+08:00',
      };
      // 公开RPC与本地服务交叉操作同一条同时具有时长和内容的排练。
      const created = await rpc<Rehearsal>(db, 'rehearsals.save', input);
      expect(created).toMatchObject({
        songs: [],
        practiceContent: input.practiceContent,
        cancelled: false,
      });
      expect((await service.monthlyRehearsalDuration()).totalMinutes).toBe(baselineMinutes + 150);
      const marked = await rpc<Rehearsal>(db, 'attendance.set', {
        rehearsalId: input.id,
        status: 'present',
      });
      expect(marked.practiceContent).toBe(input.practiceContent);
      expect(Date.parse(marked.startsAt!)).toBe(Date.parse(input.startsAt));
      const { practiceContent: _content, startsAt: _start, endsAt: _end, ...oldInput } = input;
      const preserved = (await service.saveRecord('rehearsal', owner, {
        ...oldInput,
        create: false,
      })) as Rehearsal;
      expect(preserved).toEqual(marked);
      await rpc(db, 'rehearsals.set-cancelled', { rehearsalId: input.id, cancelled: true });
      expect((await service.monthlyRehearsalDuration()).totalMinutes).toBe(baselineMinutes);
      const savedAttendance = (await service.rehearsals()).find(
        (record) => record.id === input.id,
      )!.attendance;
      await expect(
        service.setAttendance(owner, { rehearsalId: input.id, status: 'leave' }),
      ).rejects.toMatchObject({ code: 'CONFLICT' });

      const target = await openLocalDatabase();
      try {
        await migrate(target);
        await restoreBackup(target, JSON.parse(JSON.stringify(await exportBackup(db))));
        const restored = new BandService(target, clock);
        const row = (await restored.rehearsals()).find((record) => record.id === input.id)!;
        expect(row).toMatchObject({
          cancelled: true,
          practiceContent: input.practiceContent,
          attendance: savedAttendance,
        });
        expect(Date.parse(row.endsAt!)).toBe(Date.parse(input.endsAt));
        await restored.setCancelled(owner, { rehearsalId: input.id, cancelled: false });
        expect((await restored.monthlyRehearsalDuration()).totalMinutes).toBe(
          baselineMinutes + 150,
        );
        expect(
          (await restored.rehearsals()).find((record) => record.id === input.id)!.attendance,
        ).toEqual(savedAttendance);
      } finally {
        await target.close();
      }
    } finally {
      await db.close();
    }
  },
);
