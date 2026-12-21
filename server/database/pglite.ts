import { PGlite, type Transaction } from '@electric-sql/pglite';
import type { Database, SqlClient } from './types.js';

function clientOf(client: PGlite | Transaction): SqlClient {
  return {
    async query<T>(sql: string, parameters: unknown[] = []) {
      return { rows: (await client.query<T>(sql, parameters)).rows };
    },
    async exec(sql) {
      await client.exec(sql);
    },
  };
}
export async function openLocalDatabase(dataDir?: string): Promise<Database> {
  const database = new PGlite(dataDir);
  await database.waitReady;
  return {
    ...clientOf(database),
    transaction: (work) => database.transaction((client) => work(clientOf(client))),
    close: () => database.close(),
  };
}
