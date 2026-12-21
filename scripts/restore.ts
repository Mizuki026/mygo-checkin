import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { openLocalDatabase } from '../server/database/pglite.js';
import { migrate } from '../server/database/migrate.js';
import { restoreBackup } from '../server/backup.js';
import { seedLocal } from '../server/local-seed.js';

const [source, target] = process.argv.slice(2);
if (!source || !target)
  throw new Error('用法：npm run db:restore -- 备份文件 新目录；目标目录必须不存在。');
const targetPath = resolve(target);
try {
  await access(targetPath);
  throw new Error('目标目录已存在，请使用新的空目录。');
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}
const backup = JSON.parse(await readFile(source, 'utf8'));
const database = await openLocalDatabase(targetPath);
try {
  await migrate(database);
  await restoreBackup(database, backup);
  // 只为本地身份重建开发密码；不复制或生成 CloudBase 账号密码。
  if (
    (await database.query("SELECT id FROM app.members WHERE auth_user_id LIKE 'local:%'")).rows
      .length === 5
  )
    await seedLocal(database);
  console.log(`已恢复至新目录：${targetPath}。原数据库未改动。`);
} finally {
  await database.close();
}
