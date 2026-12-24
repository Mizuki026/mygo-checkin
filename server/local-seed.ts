import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import { defaultNames } from '../shared/band.js';
import { shanghaiToday } from '../shared/contracts.js';
import type { Database } from './database/types.js';
import { BandService } from './service.js';

const previousNames = ['阿川', '小野', '大树', '可乐', '阿北'];
export const localAccounts = defaultNames.map((displayName, index) => ({
  id: `00000000-0000-4000-8000-00000000000${index + 1}`,
  username: `member${index + 1}`,
  displayName,
  password: `BandLocal!0${index + 1}`,
}));

export async function seedMembers(database: Database): Promise<void> {
  await database.transaction(async (client) => {
    for (const [index, account] of localAccounts.entries()) {
      // 旧库只替换同一体验账号的原始默认名，保留自定义姓名及所有外键。
      await client.query(
        `INSERT INTO app.members AS m (id, auth_user_id, display_name) VALUES ($1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name
         WHERE m.auth_user_id = EXCLUDED.auth_user_id AND m.display_name = $4`,
        [account.id, `local:${account.username}`, account.displayName, previousNames[index]],
      );
    }
  });
}
export async function seedLocal(database: Database): Promise<void> {
  if (
    (
      await database.query(
        "SELECT id FROM app.members WHERE auth_user_id NOT LIKE 'local:%' LIMIT 1",
      )
    ).rows.length
  )
    throw new Error('该数据库包含云端成员身份，不能作为本地体验数据库启动。');
  await database.exec(`CREATE TABLE IF NOT EXISTS app.local_credentials (
    member_id UUID PRIMARY KEY REFERENCES app.members(id), username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL);`);
  const existing = await database.query('SELECT id FROM app.members LIMIT 1');
  await seedMembers(database);
  for (const account of localAccounts) {
    if (
      (
        await database.query('SELECT member_id FROM app.local_credentials WHERE member_id = $1', [
          account.id,
        ])
      ).rows.length
    )
      continue;
    await database.query(
      'INSERT INTO app.local_credentials(member_id, username, password_hash) VALUES ($1, $2, $3)',
      [account.id, account.username, await hash(account.password, 10)],
    );
  }
  if (existing.rows.length) return;
  const service = new BandService(database);
  const daysAgo = (days: number) => shanghaiToday(new Date(Date.now() - days * 86400000));
  const owner = { id: localAccounts[0]!.id, displayName: localAccounts[0]!.displayName };
  const recentId = randomUUID();
  await service.saveRecord('rehearsal', owner, {
    id: recentId,
    date: daysAgo(1),
    startsAt: `${daysAgo(1)}T18:00:00+08:00`,
    endsAt: `${daysAgo(1)}T20:30:00+08:00`,
    songs: ['春日影', '迷星叫', '壱雫空'],
    create: true,
  });
  for (const account of localAccounts.slice(0, 4))
    await service.setAttendance(account, {
      rehearsalId: recentId,
      status: account.username === 'member4' ? 'leave' : 'present',
    });
  await service.saveRecord('rehearsal', owner, {
    id: randomUUID(),
    date: daysAgo(6),
    startsAt: `${daysAgo(6)}T18:00:00+08:00`,
    endsAt: `${daysAgo(6)}T20:30:00+08:00`,
    songs: ['迷星叫', '壱雫空'],
    create: true,
  });
  await service.saveRecord('rehearsal', owner, {
    id: randomUUID(),
    date: daysAgo(-2),
    startsAt: `${daysAgo(-2)}T18:00:00+08:00`,
    endsAt: `${daysAgo(-2)}T20:30:00+08:00`,
    songs: ['春日影', '壱雫空'],
    create: true,
  });
  for (const account of localAccounts.slice(0, 3))
    await service.saveRecord('practice', account, {
      id: randomUUID(),
      date: daysAgo(0),
      songs: ['春日影', '迷星叫'],
      create: true,
    });
}
