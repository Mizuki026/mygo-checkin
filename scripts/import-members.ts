import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { openPostgresDatabase } from '../server/database/postgres.js';

const file = process.argv[2];
if (!file)
  throw new Error(
    '用法：npm run members:import -- members.json；每项包含 authUserId 和 displayName，共5项。',
  );
const members = z
  .array(
    z
      .object({
        authUserId: z.string().trim().min(1),
        displayName: z.string().trim().min(1).max(40),
      })
      .strict(),
  )
  .length(5)
  .parse(JSON.parse(await readFile(file, 'utf8')));
if (new Set(members.map((member) => member.authUserId)).size !== 5)
  throw new Error('5位成员必须使用不同的 CloudBase 用户 ID。');
const database = openPostgresDatabase();
try {
  await database.transaction(async (client) => {
    if ((await client.query('SELECT id FROM app.members LIMIT 1')).rows.length)
      throw new Error('已有成员，不会覆盖。请通过受控数据库维护流程调整身份映射。');
    for (const member of members)
      await client.query(
        'INSERT INTO app.members(id, auth_user_id, display_name) VALUES ($1, $2, $3)',
        [randomUUID(), member.authUserId, member.displayName],
      );
  });
  console.log('5位成员初始化完成。');
} finally {
  await database.close();
}
