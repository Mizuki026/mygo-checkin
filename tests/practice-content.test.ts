import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { openLocalDatabase } from '../server/database/pglite.js';
import { migrate } from '../server/database/migrate.js';
import { localAccounts, seedMembers } from '../server/local-seed.js';
import { BandService } from '../server/service.js';
import { handleApi } from '../server/api.js';
import { createBusinessRpc, handleCloudRequest } from '../server/cloud-rpc.js';
import { exportBackup, restoreBackup } from '../server/backup.js';
import type { ApiResponse, Statistics } from '../shared/contracts.js';
import type { Database } from '../server/database/types.js';

let database: Database;
let service: BandService;
const uid = (index = 0) => `local:${localAccounts[index]!.username}`;
const record = (practiceContent = '音阶、基本功', songs: string[] = []) => ({
  id: randomUUID(),
  date: '2026-12-20',
  songs,
  practiceContent,
  create: true,
});
const unwrap = <T>(response: ApiResponse<T>): T => {
  expect(response.error).toBeNull();
  if (response.error) throw new Error(response.error.message);
  return response.data;
};
const rpc = createBusinessRpc({ envId: 'test-env', apiKey: 'test-key' }, async (_url, options) => {
  const body = JSON.parse(options!.body as string);
  await database.exec('SET ROLE service_role');
  try {
    const result = await database.query<{ result: unknown }>(
      'SELECT public.band_api($1, $2, $3::jsonb) AS result',
      [body.p_auth_user_id, body.p_action, JSON.stringify(body.p_data)],
    );
    return Response.json(result.rows[0]!.result);
  } finally {
    await database.exec('RESET ROLE');
  }
});

beforeAll(async () => {
  database = await openLocalDatabase();
  await migrate(database);
  await seedMembers(database);
  service = new BandService(database, () => new Date('2026-12-21T10:00:00Z'));
  await database.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;');
  await database.exec(
    await readFile(new URL('../database/cloud-permissions.sql', import.meta.url), 'utf8'),
  );
});
beforeEach(async () => {
  await database.exec(
    'TRUNCATE app.attendance, app.rehearsal_songs, app.practice_songs, app.rehearsals, app.practices, app.songs',
  );
});
afterAll(async () => database?.close());

for (const transport of ['local', 'cloud'] as const) {
  const call = (action: string, rawData: unknown = {}, member = 0) => {
    const data =
      action === 'rehearsals.save'
        ? {
            startsAt: '2026-12-20T18:00:00+08:00',
            endsAt: '2026-12-20T20:00:00+08:00',
            ...(rawData as object),
          }
        : rawData;
    return transport === 'local'
      ? handleApi(service, uid(member), { action, data })
      : handleCloudRequest({ action, data }, async () => uid(member), rpc);
  };
  describe(`${transport} 练习内容`, () => {
    for (const kind of ['rehearsals', 'practices']) {
      test(`${kind} 支持三种组合、跨账号读取及旧请求保留内容`, async () => {
        const input = record('  节奏配合\r\n即兴　');
        expect(unwrap(await call(`${kind}.save`, input))).toMatchObject({
          songs: [],
          practiceContent: '节奏配合\n即兴',
        });
        expect(unwrap(await call(`${kind}.list`, {}, 1))).toMatchObject([
          { id: input.id, practiceContent: '节奏配合\n即兴' },
        ]);
        const { practiceContent: _ignored, ...oldInput } = input;
        expect(unwrap(await call(`${kind}.save`, { ...oldInput, create: false }))).toMatchObject({
          practiceContent: '节奏配合\n即兴',
        });
        expect(
          unwrap(await call(`${kind}.save`, { ...input, create: false, songs: ['春日影'] })),
        ).toMatchObject({ songs: [{ title: '春日影' }] });
        expect(
          unwrap(
            await call(`${kind}.save`, {
              ...input,
              create: false,
              songs: ['春日影'],
              practiceContent: '',
            }),
          ),
        ).toMatchObject({ practiceContent: '' });
        expect((await call(`${kind}.save`, { ...oldInput, create: false })).error?.code).toBe(
          'INVALID_INPUT',
        );
        expect(
          unwrap(
            await call(`${kind}.save`, {
              ...record(),
              practiceContent: undefined,
              songs: ['春日影'],
            }),
          ),
        ).toMatchObject({ practiceContent: '' });
      });
      test(`${kind} 拒绝空组合、非法内容和越权，失败不改变原记录`, async () => {
        const input = record();
        const saved = unwrap(await call(`${kind}.save`, input));
        for (const practiceContent of ['', ' \t\r\n　\u00a0\ufeff', null, 1, '练'.repeat(2001)]) {
          expect(
            (await call(`${kind}.save`, { ...input, create: false, practiceContent })).error?.code,
          ).toBe('INVALID_INPUT');
          expect(
            (await call(`${kind}.save`, { ...input, id: randomUUID(), practiceContent })).error
              ?.code,
          ).toBe('INVALID_INPUT');
        }
        expect(
          (await call(`${kind}.save`, { ...input, create: false, practiceContent: '越权' }, 1))
            .error?.code,
        ).toBe('FORBIDDEN');
        expect(unwrap(await call(`${kind}.list`))).toEqual([saved]);
        expect(
          unwrap(await call(`${kind}.save`, { ...input, practiceContent: '重试不覆盖' })),
        ).toEqual(saved);
      });
      test(`${kind} Unicode 码点上限、纯文本及完整空白规则`, async () => {
        const whitespace =
          '\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
        const text = '🎸'.repeat(2000);
        const input = record(whitespace + text + whitespace);
        expect(unwrap(await call(`${kind}.save`, input))).toMatchObject({ practiceContent: text });
        expect((await call(`${kind}.save`, record(text + '🎸'))).error?.code).toBe('INVALID_INPUT');
        expect((await call(`${kind}.save`, record(whitespace))).error?.code).toBe('INVALID_INPUT');
        const literal = '<script>alert(1)</script>\n**基本功**';
        expect(unwrap(await call(`${kind}.save`, record(literal)))).toMatchObject({
          practiceContent: literal,
        });
      });
    }
    test('无歌曲记录参与次数和天数统计，签到响应保留共享内容', async () => {
      await call('practices.save', record());
      await call('practices.save', record());
      await call('practices.save', record('配合', ['春日影', '春日影']));
      const rehearsal = record('节奏配合、即兴');
      unwrap(await call('rehearsals.save', rehearsal));
      for (const status of ['leave', 'present']) {
        expect(
          unwrap(await call('attendance.set', { rehearsalId: rehearsal.id, status })),
        ).toMatchObject({ practiceContent: rehearsal.practiceContent });
      }
      const stats = unwrap(
        await call('statistics', { from: '2026-12-01', to: '2026-12-31' }),
      ) as Statistics;
      expect(
        stats.members.find((member) => member.memberId === localAccounts[0]!.id),
      ).toMatchObject({
        practiceDays: 1,
        practiceCount: 3,
        present: 1,
        leave: 0,
        songs: [{ title: '春日影', count: 1 }],
      });
    });
  });
}

test('直接数据库 RPC 也验证内容与最终组合，并保留省略的内容', async () => {
  const call = async (data: unknown) =>
    (
      await database.query<{ result: ApiResponse<unknown> }>(
        "SELECT public.band_api($1, 'practices.save', $2::jsonb) AS result",
        [uid(), JSON.stringify(data)],
      )
    ).rows[0]!.result;
  const whitespace =
    '\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
  const input = record(whitespace + '音阶\r\n基本功' + whitespace);
  expect(unwrap(await call(input))).toMatchObject({ practiceContent: '音阶\n基本功' });
  const { practiceContent: _ignored, ...oldInput } = input;
  expect(unwrap(await call({ ...oldInput, create: false }))).toMatchObject({
    practiceContent: '音阶\n基本功',
  });
  for (const content of ['', '\t\n　\ufeff', null, 1, '🎸'.repeat(2001)]) {
    expect((await call({ ...input, create: false, practiceContent: content })).error?.code).toBe(
      'INVALID_INPUT',
    );
  }
  expect(
    unwrap(
      await call({
        ...input,
        create: false,
        practiceContent: whitespace + '🎸'.repeat(2000) + whitespace,
      }),
    ),
  ).toMatchObject({ practiceContent: '🎸'.repeat(2000) });
});

test('歌曲关联失败回滚内容、日期和歌曲修改', async () => {
  const input = record();
  const before = await service.saveRecord('practice', localAccounts[0]!, input);
  await database.exec(`CREATE FUNCTION app.fail_content_song() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION '模拟歌曲失败'; END $$;
    CREATE TRIGGER fail_content_song BEFORE INSERT ON app.practice_songs FOR EACH ROW EXECUTE FUNCTION app.fail_content_song();`);
  try {
    await expect(
      service.saveRecord('practice', localAccounts[0]!, {
        ...input,
        create: false,
        date: '2026-12-19',
        songs: ['失败歌曲'],
        practiceContent: '不能保存',
      }),
    ).rejects.toThrow('模拟歌曲失败');
  } finally {
    await database.exec(
      'DROP TRIGGER fail_content_song ON app.practice_songs; DROP FUNCTION app.fail_content_song();',
    );
  }
  expect(await service.practices()).toEqual([before]);
});

test('新旧备份完整恢复；无效内容及空组合使恢复整体回滚', async () => {
  await service.saveRecord('rehearsal', localAccounts[0]!, {
    ...record('节奏配合'),
    startsAt: '2026-12-20T18:00:00+08:00',
    endsAt: '2026-12-20T20:00:00+08:00',
  });
  await service.saveRecord('practice', localAccounts[0]!, record());
  const backup = JSON.parse(JSON.stringify(await exportBackup(database)));
  const cloudBackup = (
    await database.query<{ backup: typeof backup }>('SELECT public.band_backup() AS backup')
  ).rows[0]!.backup;
  const restore = async (data: unknown, expectedError?: string) => {
    const target = await openLocalDatabase();
    try {
      await migrate(target);
      if (expectedError) {
        await expect(restoreBackup(target, data)).rejects.toThrow(expectedError);
        expect((await target.query('SELECT * FROM app.members')).rows).toHaveLength(0);
      } else {
        await restoreBackup(target, data);
        const restored = new BandService(target);
        expect(await restored.rehearsals()).toEqual(await service.rehearsals());
        expect(await restored.practices()).toEqual(await service.practices());
      }
    } finally {
      await target.close();
    }
  };
  await restore(backup);
  // SQL RPC 和本地驱动的日期序列化不同，以恢复后的完整业务记录验证一致性。
  await restore(cloudBackup);
  for (const content of [null, 1, '练'.repeat(2001), '　\t\n']) {
    const invalid = structuredClone(backup);
    invalid.tables.practices[0].practice_content = content;
    await restore(invalid, '练习内容');
  }
  // 真实旧格式备份只含歌曲，缺失新增列。
  await database.exec(
    'TRUNCATE app.attendance, app.rehearsal_songs, app.practice_songs, app.rehearsals, app.practices, app.songs',
  );
  for (const type of ['rehearsal', 'practice'] as const) {
    const data = record('', ['春日影']);
    await service.saveRecord(
      type,
      localAccounts[0]!,
      type === 'rehearsal'
        ? { ...data, startsAt: '2026-12-20T18:00:00+08:00', endsAt: '2026-12-20T20:00:00+08:00' }
        : data,
    );
  }
  const legacy = JSON.parse(JSON.stringify(await exportBackup(database)));
  for (const table of ['rehearsals', 'practices'])
    for (const row of legacy.tables[table]) delete row.practice_content;
  await restore(legacy);
});
