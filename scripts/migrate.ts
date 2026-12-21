import 'dotenv/config';
import { openPostgresDatabase } from '../server/database/postgres.js';
import { migrate } from '../server/database/migrate.js';
const database = openPostgresDatabase();
try {
  await migrate(database);
  console.log('数据库迁移完成。下一步运行成员初始化及权限配置。');
} finally {
  await database.close();
}
