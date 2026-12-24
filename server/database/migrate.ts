import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import type { Database } from './types.js';

export async function migrate(database: Database): Promise<void> {
  await database.exec(
    'CREATE SCHEMA IF NOT EXISTS app; CREATE TABLE IF NOT EXISTS app.schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now());',
  );
  const directory = fileURLToPath(new URL('../../database/migrations/', import.meta.url));
  const names = (await readdir(directory)).filter((file) => file.endsWith('.sql')).sort();
  // 跨版本业务函数互有依赖，整批迁移失败时不能留下中间版本。
  await database.transaction(async (client) => {
    for (const name of names) {
      const applied = await client.query('SELECT name FROM app.schema_migrations WHERE name = $1', [
        name,
      ]);
      if (applied.rows.length) continue;
      await client.exec(await readFile(join(directory, name), 'utf8'));
      await client.query('INSERT INTO app.schema_migrations(name) VALUES ($1)', [name]);
    }
  });
}
