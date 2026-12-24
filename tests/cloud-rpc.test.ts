import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { createBusinessRpc, handleCloudRequest } from '../server/cloud-rpc.js';
import { openLocalDatabase } from '../server/database/pglite.js';
import { migrate } from '../server/database/migrate.js';
import { localAccounts, seedMembers } from '../server/local-seed.js';
import { BandService } from '../server/service.js';
import type { Database } from '../server/database/types.js';
import type {
  ApiResponse,
  Bootstrap,
  Rehearsal,
  Practice,
  Statistics,
} from '../shared/contracts.js';

let database: Database;
beforeAll(async () => {
  database = await openLocalDatabase();
  await migrate(database);
  await seedMembers(database);
  await database.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;');
  await database.exec(
    await readFile(new URL('../database/cloud-permissions.sql', import.meta.url), 'utf8'),
  );
});
afterAll(async () => database?.close());

const uid = (index = 0) => `local:${localAccounts[index]!.username}`;
const call = async <T>(actor: string | null, action: string, data: unknown = {}) => {
  return (
    await database.query<{ result: ApiResponse<T> }>(
      'SELECT public.band_api($1, $2, $3::jsonb) AS result',
      [actor, action, JSON.stringify(data)],
    )
  ).rows[0]!.result;
};
const unwrap = <T>(value: ApiResponse<T>): T => {
  expect(value.error).toBeNull();
  if (value.error) throw new Error(value.error.message);
  return value.data;
};

test('HTTPS 请求使用固定端点及服务端凭证，身份来自平台上下文，七个动作保持契约', async () => {
  const fetcher = vi.fn<typeof fetch>(async (url, options) => {
    expect(url).toBe('https://my-env.api.tcloudbasegateway.com/v1/rdb/rest/rpc/band_api');
    expect(options?.redirect).toBe('error');
    expect((options?.headers as Record<string, string>).Authorization).toBe(
      'Bearer server-only-key',
    );
    expect(options?.signal).toBeInstanceOf(AbortSignal);
    const body = JSON.parse(options!.body as string);
    await database.exec('SET ROLE service_role');
    try {
      return Response.json(await call(body.p_auth_user_id, body.p_action, body.p_data));
    } finally {
      await database.exec('RESET ROLE');
    }
  });
  const rpc = createBusinessRpc({ envId: 'my-env', apiKey: 'server-only-key' }, fetcher);
  const request = (action: string, data?: unknown, actor = uid()) =>
    handleCloudRequest({ action, data }, async () => actor, rpc);
  const boot = unwrap(await request('bootstrap')) as Bootstrap;
  expect(boot.currentMember.id).toBe(localAccounts[0]!.id);
  expect(boot.members).toHaveLength(5);
  const record = {
    id: randomUUID(),
    date: '2020-01-01',
    create: true,
    songs: ["Don't stop; '); DROP TABLE app.members; --", 'ＡＢＣ', 'abc'],
  };
  const saved = unwrap(
    await request('rehearsals.save', {
      ...record,
      startsAt: '2020-01-01T18:00:00+08:00',
      endsAt: '2020-01-01T20:00:00+08:00',
    }),
  ) as Rehearsal;
  expect(saved.songs.map((song) => song.title)).toEqual([record.songs[0], 'abc']);
  unwrap(await request('attendance.set', { rehearsalId: record.id, status: 'leave' }));
  unwrap(await request('attendance.set', { rehearsalId: record.id, status: 'present' }));
  const rehearsals = unwrap(await request('rehearsals.list')) as Rehearsal[];
  expect(rehearsals[0]!.attendance).toEqual([
    { memberId: boot.currentMember.id, status: 'present' },
  ]);
  const practice = { ...record, id: randomUUID() };
  unwrap(await request('practices.save', practice));
  const practices = unwrap(await request('practices.list')) as Practice[];
  expect(practices[0]!.memberId).toBe(boot.currentMember.id);
  const stats = unwrap(
    await request('statistics', { from: '2020-01-01', to: '2020-01-31' }),
  ) as Statistics;
  expect(stats.members.find((member) => member.memberId === boot.currentMember.id)).toMatchObject({
    present: 1,
    leave: 0,
    absent: 0,
    practiceCount: 1,
    practiceDays: 1,
  });
  expect((await request('rehearsals.save', { ...record, create: false }, uid(1))).error?.code).toBe(
    'FORBIDDEN',
  );
  expect(
    (await request('practices.save', { ...practice, create: false }, uid(1))).error?.code,
  ).toBe('FORBIDDEN');
  expect(unwrap(await request('practices.save', { ...practice, songs: ['不能覆盖'] }))).toEqual(
    practices[0],
  );
  expect((await request('practices.save', practice, uid(1))).error?.code).toBe('CONFLICT');
  const local = new BandService(database);
  expect(await local.rehearsals()).toEqual(unwrap(await request('rehearsals.list')));
  expect(await local.practices()).toEqual(unwrap(await request('practices.list')));
  expect(await local.statistics({ from: '2020-01-01', to: '2020-01-31' })).toEqual(stats);
});

test('数据库拒绝未登录、非成员、未知动作及伪造成员字段', async () => {
  expect((await call(null, 'bootstrap')).error?.code).toBe('UNAUTHENTICATED');
  expect((await call('not-a-member', 'bootstrap')).error?.code).toBe('FORBIDDEN');
  expect((await call(uid(), 'arbitrary.sql', { sql: 'SELECT 1' })).error?.code).toBe(
    'INVALID_INPUT',
  );
  expect(
    (
      await call(uid(), 'attendance.set', {
        rehearsalId: randomUUID(),
        status: 'present',
        memberId: localAccounts[1]!.id,
      })
    ).error?.code,
  ).toBe('INVALID_INPUT');
  expect(
    (
      await call(uid(), 'practices.save', {
        id: 'invalid',
        date: '2020-01-01',
        create: true,
        songs: [],
      })
    ).error?.code,
  ).toBe('INVALID_INPUT');
});

test('公开 RPC 中途失败时回滚新记录、部分歌曲及已有记录修改', async () => {
  const data = {
    id: randomUUID(),
    date: '2020-01-01',
    create: true,
    songs: [{ title: 'old', normalized: 'old' }],
  };
  const previous = unwrap(await call<Practice>(uid(), 'practices.save', data));
  const invalidSongs = [
    { title: 'first', normalized: 'first' },
    { title: '', normalized: 'empty' },
  ];
  const update = await call(uid(), 'practices.save', {
    ...data,
    date: '2020-01-02',
    create: false,
    songs: invalidSongs,
  });
  expect(update.error?.code).toBe('INVALID_INPUT');
  const createId = randomUUID();
  expect(
    (await call(uid(), 'practices.save', { ...data, id: createId, songs: invalidSongs })).error
      ?.code,
  ).toBe('INVALID_INPUT');
  const records = unwrap(await call<Practice[]>(uid(), 'practices.list'));
  expect(records.find((record) => record.id === data.id)).toEqual(previous);
  expect(records.some((record) => record.id === createId)).toBe(false);
  expect(
    (await database.query("SELECT id FROM app.songs WHERE normalized_title = 'first'")).rows,
  ).toHaveLength(0);
});

test('客户端角色不能执行公开 RPC、内部函数或访问业务表，服务端角色可执行 RPC', async () => {
  for (const role of ['anon', 'authenticated']) {
    await database.exec(`SET ROLE ${role}`);
    try {
      await expect(call(uid(), 'bootstrap')).rejects.toMatchObject({ code: '42501' });
      await expect(database.query('SELECT * FROM app.members')).rejects.toMatchObject({
        code: '42501',
      });
      await expect(
        database.query("SELECT app.band_dispatch('practices.list', '{}', NULL, CURRENT_DATE)"),
      ).rejects.toMatchObject({ code: '42501' });
    } finally {
      await database.exec('RESET ROLE');
    }
  }
  await database.exec('SET ROLE service_role');
  try {
    expect(unwrap(await call<Bootstrap>(uid(), 'bootstrap')).members).toHaveLength(5);
  } finally {
    await database.exec('RESET ROLE');
  }
});

test('云函数拒绝伪造 UID、越权字段和非法参数，未登录不请求数据库', async () => {
  const rpc = vi.fn().mockResolvedValue({ data: {}, error: null });
  expect(
    (await handleCloudRequest({ action: 'bootstrap', uid: uid() }, async () => undefined, rpc))
      .error?.code,
  ).toBe('UNAUTHENTICATED');
  expect(
    (await handleCloudRequest({ action: 'bootstrap', uid: uid(1) }, async () => uid(), rpc)).error
      ?.code,
  ).toBe('INVALID_INPUT');
  expect(
    (
      await handleCloudRequest(
        {
          action: 'attendance.set',
          data: { rehearsalId: randomUUID(), status: 'leave', memberId: 'other' },
        },
        async () => uid(),
        rpc,
      )
    ).error?.code,
  ).toBe('INVALID_INPUT');
  expect(rpc).not.toHaveBeenCalled();
});

test.each(['network', 'http', 'json', 'contract', 'config'])(
  'HTTPS %s 失败不会泄露密钥，也不自动重试写入',
  async (mode) => {
    const secret = 'private-server-secret';
    const fetcher = vi.fn<typeof fetch>(async () => {
      if (mode === 'network') throw new Error(secret);
      if (mode === 'http') return new Response(secret, { status: 403 });
      if (mode === 'json') return new Response('not json');
      return Response.json({ unexpected: secret });
    });
    const rpc = createBusinessRpc(
      { envId: 'my-env', apiKey: mode === 'config' ? undefined : secret },
      fetcher,
    );
    const result = await handleCloudRequest(
      {
        action: 'practices.save',
        data: { id: randomUUID(), date: '2020-01-01', create: true, songs: ['歌'] },
      },
      async () => uid(),
      rpc,
    );
    expect(result.error?.code).toBe('INTERNAL');
    expect(JSON.stringify(result)).not.toContain(secret);
    expect(fetcher).toHaveBeenCalledTimes(mode === 'config' ? 0 : 1);
  },
);
