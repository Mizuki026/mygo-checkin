import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { openLocalDatabase } from '../server/database/pglite.js';
import { migrate } from '../server/database/migrate.js';
import type { Database } from '../server/database/types.js';
import { localAccounts, seedMembers } from '../server/local-seed.js';
import { BandService } from '../server/service.js';
import { handleApi } from '../server/api.js';
import { createBusinessRpc, handleCloudRequest } from '../server/cloud-rpc.js';
import { exportBackup, restoreBackup } from '../server/backup.js';
import type { ApiResponse, MonthlyRehearsalDuration, Rehearsal } from '../shared/contracts.js';

let database: Database;
let service: BandService;
let now = new Date();
const owner = localAccounts[0]!;
const uid = (index = 0) => `local:${localAccounts[index]!.username}`;
const bounds = { from: '2026-12-01', to: '2026-12-31' };
const input = (date = '2026-12-20', start = '18:00', end = '20:30') => ({
  id: randomUUID(),
  date,
  create: true,
  songs: ['春日影', '迷星叫'],
  startsAt: `${date}T${start}:00+08:00`,
  endsAt: `${date}T${end}:00+08:00`,
});
beforeAll(async () => {
  database = await openLocalDatabase();
  await migrate(database);
  await seedMembers(database);
  service = new BandService(database, () => now);
  await database.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;');
  await database.exec(
    await readFile(new URL('../database/cloud-permissions.sql', import.meta.url), 'utf8'),
  );
});
beforeEach(async () => {
  now = new Date('2026-12-24T12:00:00+08:00');
  await database.exec(
    'TRUNCATE app.attendance, app.rehearsal_songs, app.practice_songs, app.rehearsals, app.practices, app.songs',
  );
});
afterAll(async () => database?.close());

test('结束瞬间才累计全程，歌曲、人数及请假不放大时长', async () => {
  const record = input('2026-12-24', '10:00', '12:30');
  await service.saveRecord('rehearsal', owner, record);
  for (const [index, member] of localAccounts.entries())
    await service.setAttendance(member, {
      rehearsalId: record.id,
      status: index % 2 ? 'leave' : 'present',
    });
  expect(await service.monthlyRehearsalDuration()).toMatchObject({
    month: '2026-12',
    totalMinutes: 0,
    nextRefreshAt: expect.any(String),
  });
  now = new Date('2026-12-24T12:29:59.999+08:00');
  expect((await service.monthlyRehearsalDuration()).totalMinutes).toBe(0);
  now = new Date('2026-12-24T12:30:00+08:00');
  expect((await service.monthlyRehearsalDuration()).totalMinutes).toBe(150);
  expect(Date.parse((await service.monthlyRehearsalDuration()).nextRefreshAt)).toBe(
    Date.parse('2027-01-01T00:00:00+08:00'),
  );
  now = new Date('2026-12-24T12:30:00.001+08:00');
  expect((await service.monthlyRehearsalDuration()).totalMinutes).toBe(150);
});

test('修改时间、月份、未来结束时间后重算；旧编辑请求保留已有时间', async () => {
  const record = input();
  await service.saveRecord('rehearsal', owner, record);
  const old = { id: record.id, date: record.date, songs: record.songs, create: false };
  const preserved = (await service.saveRecord('rehearsal', owner, old)) as Rehearsal;
  expect(Date.parse(preserved.startsAt!)).toBe(Date.parse(record.startsAt));
  await service.saveRecord('rehearsal', owner, {
    ...record,
    create: false,
    endsAt: '2026-12-20T21:00:00+08:00',
  });
  expect((await service.monthlyRehearsalDuration()).totalMinutes).toBe(180);
  await service.saveRecord('rehearsal', owner, {
    ...record,
    create: false,
    endsAt: '2026-12-25T21:00:00+08:00',
  });
  expect((await service.monthlyRehearsalDuration()).totalMinutes).toBe(0);
  await service.saveRecord('rehearsal', owner, {
    ...input('2026-11-30'),
    id: record.id,
    create: false,
  });
  expect((await service.monthlyRehearsalDuration()).totalMinutes).toBe(0);
  await expect(
    service.saveRecord('rehearsal', owner, { ...old, date: '2026-12-20' }),
  ).rejects.toMatchObject({ code: 'INVALID_INPUT', message: expect.stringContaining('起止时间') });
});

test('上海月边界、跨日跨月跨年：以开始月份归属，不截断或提前计入', async () => {
  const cross = { ...input('2026-12-31', '23:00'), endsAt: '2027-01-01T01:00:00+08:00' };
  await service.saveRecord('rehearsal', owner, cross);
  const normal = { ...input('2026-12-30', '23:00'), endsAt: '2026-12-31T01:00:00+08:00' };
  await service.saveRecord('rehearsal', owner, normal);
  now = new Date('2026-12-31T23:59:59.999+08:00');
  expect(await service.monthlyRehearsalDuration()).toMatchObject({
    month: '2026-12',
    totalMinutes: 120,
  });
  now = new Date('2026-12-31T16:00:00Z');
  expect(await service.monthlyRehearsalDuration()).toMatchObject({
    month: '2027-01',
    totalMinutes: 0,
  });
  now = new Date('2027-01-01T02:00:00+08:00');
  expect((await service.monthlyRehearsalDuration()).totalMinutes).toBe(0);
});

test('取消从全部集体统计移除；所有成员禁止写出勤；恢复保留原记录', async () => {
  const record = input();
  await service.saveRecord('rehearsal', owner, record);
  await service.setAttendance(owner, { rehearsalId: record.id, status: 'present' });
  await service.setAttendance(localAccounts[1]!, { rehearsalId: record.id, status: 'leave' });
  const before = (await service.rehearsals())[0]!;
  for (let i = 0; i < 2; i++)
    await service.setCancelled(owner, { rehearsalId: record.id, cancelled: true });
  expect((await service.monthlyRehearsalDuration()).totalMinutes).toBe(0);
  const cancelled = await service.statistics(bounds);
  expect(cancelled.rehearsalCount).toBe(0);
  for (const member of cancelled.members)
    expect(member).toMatchObject({ present: 0, leave: 0, absent: 0 });
  for (const member of localAccounts)
    for (const status of ['present', 'leave'])
      await expect(
        service.setAttendance(member, { rehearsalId: record.id, status }),
      ).rejects.toMatchObject({ code: 'CONFLICT' });
  expect((await service.rehearsals())[0]!.attendance).toEqual(before.attendance);
  for (let i = 0; i < 2; i++)
    await service.setCancelled(owner, { rehearsalId: record.id, cancelled: false });
  expect((await service.rehearsals())[0]!.attendance).toEqual(before.attendance);
  expect((await service.monthlyRehearsalDuration()).totalMinutes).toBe(150);
  const restored = await service.statistics(bounds);
  expect(restored.rehearsalCount).toBe(1);
  expect(restored.members.find((m) => m.memberId === owner.id)).toMatchObject({
    present: 1,
    absent: 0,
  });
  expect(restored.members.find((m) => m.memberId === localAccounts[1]!.id)).toMatchObject({
    leave: 1,
    absent: 0,
  });
  expect(restored.members.find((m) => m.memberId === localAccounts[2]!.id)).toMatchObject({
    absent: 1,
  });
});

test('只有创建者可改时间、取消与恢复；未登录和非成员不能读汇总', async () => {
  const record = input();
  await service.saveRecord('rehearsal', owner, record);
  await expect(
    service.saveRecord('rehearsal', localAccounts[1]!, { ...record, create: false }),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  for (const cancelled of [true, false])
    await expect(
      service.setCancelled(localAccounts[1]!, { rehearsalId: record.id, cancelled }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  for (const actor of [undefined, 'outsider'])
    expect(
      (await handleApi(service, actor, { action: 'rehearsals.monthly-duration' })).error?.code,
    ).toBe(actor ? 'FORBIDDEN' : 'UNAUTHENTICATED');
  for (let i = 0; i < 5; i++)
    expect(
      (await handleApi(service, uid(i), { action: 'rehearsals.monthly-duration' })).data,
    ).toMatchObject({ totalMinutes: 150 });
  expect(
    (
      await handleApi(service, uid(), {
        action: 'rehearsals.monthly-duration',
        data: { month: '2020-01' },
      })
    ).error?.code,
  ).toBe('INVALID_INPUT');
  await expect(
    service.setCancelled(owner, { rehearsalId: randomUUID(), cancelled: true }),
  ).rejects.toMatchObject({ code: 'NOT_FOUND' });
});

test('修改排练的歌单写入失败时，日期和起止时间一并回滚', async () => {
  const record = input();
  await service.saveRecord('rehearsal', owner, record);
  const before = await service.rehearsals();
  await database.exec(`CREATE FUNCTION app.fail_duration_song() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION '模拟排练歌单失败'; END $$;
    CREATE TRIGGER fail_duration_song BEFORE INSERT ON app.rehearsal_songs FOR EACH ROW EXECUTE FUNCTION app.fail_duration_song();`);
  try {
    await expect(
      service.saveRecord('rehearsal', owner, {
        ...input('2026-12-21'),
        id: record.id,
        create: false,
        songs: ['不能写入的歌'],
      }),
    ).rejects.toThrow('模拟排练歌单失败');
  } finally {
    await database.exec(
      'DROP TRIGGER fail_duration_song ON app.rehearsal_songs; DROP FUNCTION app.fail_duration_song();',
    );
  }
  expect(await service.rehearsals()).toEqual(before);
  expect((await service.monthlyRehearsalDuration()).totalMinutes).toBe(150);
});

test.each([
  { startsAt: undefined, endsAt: undefined },
  { endsAt: undefined },
  { startsAt: null },
  { startsAt: '2026-12-20T18:00:00' },
  { startsAt: '2026-02-30T18:00:00+08:00' },
  { startsAt: '2026-12-20T18:00:01+08:00' },
  { endsAt: '2026-12-20T18:00:00+08:00' },
  { endsAt: '2026-12-20T17:00:00+08:00' },
  { date: '2026-12-21' },
  { cancelled: true },
])('非法时间或越权字段被拒绝且不写入：%j', async (patch) => {
  await expect(
    service.saveRecord('rehearsal', owner, { ...input(), ...patch }),
  ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  expect(await service.rehearsals()).toHaveLength(0);
});

test('历史无时间记录不计时长，但保留次数统计，可仅改歌单或补齐时间', async () => {
  const record = input();
  await database.query(
    'INSERT INTO app.rehearsals(id, rehearsal_date, created_by) VALUES ($1,$2,$3)',
    [record.id, record.date, owner.id],
  );
  expect((await service.rehearsals())[0]).toMatchObject({
    startsAt: null,
    endsAt: null,
    cancelled: false,
  });
  expect((await service.monthlyRehearsalDuration()).totalMinutes).toBe(0);
  expect((await service.statistics(bounds)).rehearsalCount).toBe(1);
  await service.saveRecord('rehearsal', owner, {
    id: record.id,
    date: record.date,
    songs: ['春日影'],
    create: false,
  });
  expect((await service.monthlyRehearsalDuration()).totalMinutes).toBe(0);
  await service.saveRecord('rehearsal', owner, { ...record, create: false });
  expect((await service.monthlyRehearsalDuration()).totalMinutes).toBe(150);
});

test('云端与本地复用时间和取消规则，直接 RPC 无法绕过时间与出勤校验', async () => {
  const rpc = createBusinessRpc(
    { envId: 'test-env', apiKey: 'test-key' },
    async (_url, options) => {
      const body = JSON.parse(options!.body as string);
      await database.exec('SET ROLE service_role');
      try {
        const result = await database.query<{ result: ApiResponse<unknown> }>(
          'SELECT public.band_api($1,$2,$3::jsonb) AS result',
          [body.p_auth_user_id, body.p_action, JSON.stringify(body.p_data)],
        );
        return Response.json(result.rows[0]!.result);
      } finally {
        await database.exec('RESET ROLE');
      }
    },
  );
  const call = (action: string, data: unknown = {}, actor = uid()) =>
    handleCloudRequest({ action, data }, async () => actor, rpc);
  const record = input();
  expect((await call('rehearsals.save', record)).error).toBeNull();
  expect((await call('rehearsals.monthly-duration')).data).toMatchObject({
    month: expect.any(String),
    totalMinutes: expect.any(Number),
  });
  expect(
    (await call('rehearsals.set-cancelled', { rehearsalId: record.id, cancelled: true }, uid(1)))
      .error?.code,
  ).toBe('FORBIDDEN');
  expect(
    (await call('rehearsals.set-cancelled', { rehearsalId: record.id, cancelled: true })).error,
  ).toBeNull();
  expect(
    (await call('attendance.set', { rehearsalId: record.id, status: 'present' })).error?.code,
  ).toBe('CONFLICT');
  const direct = await database.query<{ result: ApiResponse<unknown> }>(
    "SELECT public.band_api($1,'rehearsals.save',$2::jsonb) AS result",
    [
      uid(),
      JSON.stringify({
        ...record,
        id: randomUUID(),
        startsAt: '2026-12-20T18:00:01+08:00',
        songs: [{ title: '春日影', normalized: '春日影' }],
      }),
    ],
  );
  expect(direct.rows[0]!.result.error?.code).toBe('INVALID_INPUT');
});

test('新备份恢复保留时间、取消和出勤；旧备份缺省字段正确恢复', async () => {
  const record = input();
  await service.saveRecord('rehearsal', owner, record);
  await service.setAttendance(owner, { rehearsalId: record.id, status: 'present' });
  await service.setCancelled(owner, { rehearsalId: record.id, cancelled: true });
  const backup = JSON.parse(JSON.stringify(await exportBackup(database)));
  for (const legacy of [false, true]) {
    const copy = structuredClone(backup);
    if (legacy)
      for (const row of copy.tables.rehearsals)
        for (const key of ['starts_at', 'ends_at', 'cancelled']) delete row[key];
    const restored = await openLocalDatabase();
    try {
      await migrate(restored);
      await restoreBackup(restored, copy);
      const restoredService = new BandService(restored, () => now);
      const result = (await restoredService.rehearsals())[0]!;
      expect(result.cancelled).toBe(!legacy);
      expect(result.attendance).toEqual([{ memberId: owner.id, status: 'present' }]);
      if (legacy) expect(result.startsAt).toBeNull();
      else {
        expect(Date.parse(result.startsAt!)).toBe(Date.parse(record.startsAt));
        await expect(
          restoredService.setAttendance(owner, { rehearsalId: record.id, status: 'leave' }),
        ).rejects.toMatchObject({ code: 'CONFLICT' });
        await restoredService.setCancelled(owner, { rehearsalId: record.id, cancelled: false });
        expect((await restoredService.monthlyRehearsalDuration()).totalMinutes).toBe(150);
      }
    } finally {
      await restored.close();
    }
  }
});

test('已有003数据库升级和重复迁移保留历史记录与出勤', async () => {
  const old = await openLocalDatabase();
  try {
    await old.exec(
      'CREATE SCHEMA app; CREATE TABLE app.schema_migrations(name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now());',
    );
    for (const name of ['001_initial.sql', '002_business_rpc.sql', '003_backup_rpc.sql']) {
      await old.exec(
        await readFile(new URL(`../database/migrations/${name}`, import.meta.url), 'utf8'),
      );
      await old.query('INSERT INTO app.schema_migrations(name) VALUES ($1)', [name]);
    }
    await seedMembers(old);
    const record = input();
    await old.query('INSERT INTO app.rehearsals(id,rehearsal_date,created_by) VALUES ($1,$2,$3)', [
      record.id,
      record.date,
      owner.id,
    ]);
    const songId = randomUUID();
    await old.query(
      "INSERT INTO app.songs(id,title,normalized_title) VALUES ($1,'春日影','春日影')",
      [songId],
    );
    await old.query(
      'INSERT INTO app.rehearsal_songs(rehearsal_id,song_id,position) VALUES ($1,$2,0)',
      [record.id, songId],
    );
    await old.query(
      "INSERT INTO app.attendance(rehearsal_id,member_id,status) VALUES ($1,$2,'leave')",
      [record.id, owner.id],
    );
    await migrate(old);
    await migrate(old);
    const upgraded = new BandService(old, () => now);
    expect((await upgraded.rehearsals())[0]).toMatchObject({
      id: record.id,
      startsAt: null,
      endsAt: null,
      cancelled: false,
      attendance: [{ memberId: owner.id, status: 'leave' }],
    });
    expect((await upgraded.monthlyRehearsalDuration()).totalMinutes).toBe(0);
  } finally {
    await old.close();
  }
});
