import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { openLocalDatabase } from '../server/database/pglite.js';
import { migrate } from '../server/database/migrate.js';
import type { Database } from '../server/database/types.js';
import { localAccounts, seedMembers } from '../server/local-seed.js';
import { BandService } from '../server/service.js';
import { handleApi } from '../server/api.js';
import { monthRange, shanghaiToday } from '../shared/contracts.js';
import { exportBackup, restoreBackup } from '../server/backup.js';

let database: Database;
let service: BandService;
const [one, two] = localAccounts;
const uid = (index: number) => `local:${localAccounts[index]!.username}`;
const bounds = { from: '2026-12-01', to: '2026-12-31' };
const record = (date = '2026-12-20', songs = ['海阔天空']) => ({
  id: randomUUID(),
  date,
  songs,
  create: true,
});
const timed = <T extends { date: string }>(input: T) => ({
  ...input,
  startsAt: `${input.date}T18:00:00+08:00`,
  endsAt: `${input.date}T20:30:00+08:00`,
});
const saveRehearsal = (
  member: typeof one,
  input: { id: string; date: string; songs: string[]; create: boolean },
) => service.saveRecord('rehearsal', member!, timed(input));
const statsFor = async (index = 0) =>
  (await service.statistics(bounds)).members.find(
    (item) => item.memberId === localAccounts[index]!.id,
  )!;

beforeAll(async () => {
  database = await openLocalDatabase();
  await migrate(database);
  await seedMembers(database);
  service = new BandService(database, () => new Date('2026-12-21T10:00:00Z'));
});
beforeEach(async () => {
  await database.exec(
    'TRUNCATE app.attendance, app.rehearsal_songs, app.practice_songs, app.rehearsals, app.practices, app.songs',
  );
});
afterAll(async () => database?.close());

describe('身份与权限', () => {
  test('未登录和已登录的非成员不能进入业务接口', async () => {
    expect((await handleApi(service, undefined, { action: 'bootstrap' })).error?.code).toBe(
      'UNAUTHENTICATED',
    );
    expect((await handleApi(service, 'unlisted-user', { action: 'bootstrap' })).error?.code).toBe(
      'FORBIDDEN',
    );
  });
  test('所有成员都能读取排练与个人记录', async () => {
    await saveRehearsal(one!, record());
    await service.saveRecord('practice', one!, record());
    for (let index = 0; index < 5; index++) {
      expect(
        (await handleApi(service, uid(index), { action: 'rehearsals.list' })).data,
      ).toHaveLength(1);
      expect(
        (await handleApi(service, uid(index), { action: 'practices.list' })).data,
      ).toHaveLength(1);
    }
  });
  test('排练仅创建者可修改，个人练习仅本人可修改', async () => {
    for (const type of ['rehearsal', 'practice'] as const) {
      const input = record();
      await service.saveRecord(type, one!, type === 'rehearsal' ? timed(input) : input);
      await expect(
        service.saveRecord(type, two!, { ...input, create: false, songs: ['倔强'] }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(
        (await service.saveRecord(type, one!, { ...input, create: false, songs: ['倔强'] }))
          .songs[0]?.title,
      ).toBe('倔强');
    }
  });
  test('拒绝伪造成员 ID 和所有者字段', async () => {
    const rehearsal = record();
    await saveRehearsal(one!, rehearsal);
    const response = await handleApi(service, uid(0), {
      action: 'attendance.set',
      data: { rehearsalId: rehearsal.id, status: 'present', memberId: two!.id },
    });
    expect(response.error?.code).toBe('INVALID_INPUT');
    expect((await service.rehearsals())[0]?.attendance).toHaveLength(0);
    const forged = await handleApi(service, uid(0), {
      action: 'practices.save',
      data: { ...record(), memberId: two!.id },
    });
    expect(forged.error?.code).toBe('INVALID_INPUT');
  });
});

describe('写入与一致性', () => {
  test('重复创建请求幂等，不覆盖已经保存的数据', async () => {
    const input = record();
    await service.saveRecord('practice', one!, input);
    await service.saveRecord('practice', one!, { ...input, songs: ['其他歌曲'] });
    expect(await service.practices()).toHaveLength(1);
    expect((await service.practices())[0]?.songs[0]?.title).toBe('海阔天空');
    await expect(service.saveRecord('practice', two!, input)).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });
  test('非法日期、空歌单、不存在的记录均不会写入', async () => {
    await expect(saveRehearsal(one!, record('2026-02-30'))).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    await expect(saveRehearsal(one!, record('2026-12-20', []))).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    await expect(
      service.saveRecord('practice', one!, { ...record(), create: false }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      service.setAttendance(one!, { rehearsalId: randomUUID(), status: 'present' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await service.rehearsals()).toHaveLength(0);
  });
  test('歌曲去重并复用，特殊字符作为普通数据保存', async () => {
    const title = "Don't stop; SELECT * FROM music";
    await service.saveRecord(
      'practice',
      one!,
      record('2026-12-20', [' 海阔天空 ', '海阔天空', title]),
    );
    await service.saveRecord('practice', two!, record());
    expect(
      (await service.practices()).find((item) => item.memberId === one!.id)?.songs,
    ).toHaveLength(2);
    expect((await database.query('SELECT id FROM app.songs')).rows).toHaveLength(2);
  });
  test('歌曲写入失败时主记录和前面的歌曲一并回滚', async () => {
    await database.exec(`CREATE FUNCTION app.fail_second_song() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.position = 1 THEN RAISE EXCEPTION '模拟关联写入失败'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER fail_second_song BEFORE INSERT ON app.practice_songs FOR EACH ROW EXECUTE FUNCTION app.fail_second_song();`);
    try {
      await expect(
        service.saveRecord('practice', one!, record('2026-12-20', ['第一首', '第二首'])),
      ).rejects.toThrow('模拟关联写入失败');
    } finally {
      await database.exec(
        'DROP TRIGGER fail_second_song ON app.practice_songs; DROP FUNCTION app.fail_second_song();',
      );
    }
    expect(await service.practices()).toHaveLength(0);
    expect((await database.query('SELECT id FROM app.songs')).rows).toHaveLength(0);
  });
});

describe('统计规则', () => {
  test('出勤、请假、缺席以及事后补记，符合 PRD 的 1/1/1 → 2/1/0', async () => {
    const records = [record('2026-12-18'), record('2026-12-19'), record('2026-12-20')];
    for (const value of records) await saveRehearsal(one!, value);
    await service.setAttendance(one!, { rehearsalId: records[0]!.id, status: 'present' });
    await service.setAttendance(one!, { rehearsalId: records[1]!.id, status: 'leave' });
    expect(await statsFor()).toMatchObject({ present: 1, leave: 1, absent: 1 });
    await service.setAttendance(one!, { rehearsalId: records[2]!.id, status: 'present' });
    expect(await statsFor()).toMatchObject({ present: 2, leave: 1, absent: 0 });
    expect(await statsFor(1)).toMatchObject({ present: 0, leave: 0, absent: 3 });
  });
  test('请假和出勤互斥；重复签到不增加次数', async () => {
    const rehearsal = record();
    await saveRehearsal(one!, rehearsal);
    for (const status of ['leave', 'present', 'present'] as const)
      await service.setAttendance(one!, { rehearsalId: rehearsal.id, status });
    expect((await service.rehearsals())[0]?.attendance).toHaveLength(1);
    expect(await statsFor()).toMatchObject({ present: 1, leave: 0, absent: 0 });
  });
  test('未来排练即使提前请假也不计入统计；今天按上海时区判断', async () => {
    for (const day of ['2026-12-21', '2026-12-22']) {
      const rehearsal = record(day);
      await saveRehearsal(one!, rehearsal);
      await service.setAttendance(one!, { rehearsalId: rehearsal.id, status: 'leave' });
    }
    const midnight = new BandService(database, () => new Date('2026-12-20T16:05:00Z'));
    const stats = await midnight.statistics(bounds);
    expect(stats.today).toBe('2026-12-21');
    expect(stats.rehearsalCount).toBe(1);
    expect(stats.members.find((item) => item.memberId === one!.id)).toMatchObject({
      leave: 1,
      absent: 0,
    });
  });
  test('同日多次、多首歌曲不会放大次数，集体出勤独立', async () => {
    await service.saveRecord(
      'practice',
      one!,
      record('2026-12-20', ['海阔天空', '倔强', '海阔天空']),
    );
    await service.saveRecord('practice', one!, record('2026-12-20', ['海阔天空']));
    const stats = await statsFor();
    expect(stats).toMatchObject({ practiceDays: 1, practiceCount: 2, present: 0, absent: 0 });
    expect(stats.songs.map((item) => [item.title, item.count])).toEqual([
      ['海阔天空', 2],
      ['倔强', 1],
    ]);
    expect(await statsFor(1)).toMatchObject({ practiceDays: 0, practiceCount: 0, songs: [] });
  });
  test('修改日期和歌单后按新发生日期计算，不按提交日期计算', async () => {
    const input = record('2026-11-30', ['旧歌曲']);
    await service.saveRecord('practice', one!, input);
    expect((await statsFor()).practiceCount).toBe(0);
    await service.saveRecord('practice', one!, {
      ...input,
      create: false,
      date: '2026-12-01',
      songs: ['新歌曲'],
    });
    expect((await statsFor()).songs.map((song) => song.title)).toEqual(['新歌曲']);
    const rehearsal = record('2026-12-20');
    await saveRehearsal(one!, rehearsal);
    await saveRehearsal(one!, {
      ...rehearsal,
      create: false,
      date: '2027-01-01',
    });
    expect((await statsFor()).absent).toBe(0);
  });
  test('日期区间包含起止日，倒置日期被拒绝', async () => {
    await service.saveRecord('practice', one!, record('2026-12-01'));
    await service.saveRecord('practice', one!, record('2026-12-31'));
    expect((await statsFor()).practiceCount).toBe(2);
    await expect(
      service.statistics({ from: '2026-12-31', to: '2026-12-01' }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
  test('闰年月范围与上海跨日正确', () => {
    expect(monthRange('2028-02-14')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(shanghaiToday(new Date('2026-12-31T16:01:00Z'))).toBe('2027-01-01');
  });
});

test('一致性备份可恢复到新数据库，保留权限归属和统计，拒绝覆盖已有数据', async () => {
  const rehearsal = record();
  await saveRehearsal(one!, rehearsal);
  await service.setAttendance(two!, { rehearsalId: rehearsal.id, status: 'leave' });
  await service.saveRecord('practice', one!, record('2026-12-20', ['海阔天空', '倔强']));
  const backup = JSON.parse(JSON.stringify(await exportBackup(database)));
  expect(JSON.stringify(backup)).not.toContain('password_hash');
  const restored = await openLocalDatabase();
  try {
    await migrate(restored);
    await restoreBackup(restored, backup);
    const restoredService = new BandService(restored, () => new Date('2026-12-21T10:00:00Z'));
    expect(await restoredService.statistics(bounds)).toEqual(await service.statistics(bounds));
    expect((await restoredService.rehearsals())[0]?.createdBy).toBe(one!.id);
    await expect(restoreBackup(restored, backup)).rejects.toThrow('恢复目标必须是空数据库');
    expect(await restoredService.practices()).toHaveLength(1);
  } finally {
    await restored.close();
  }
});
