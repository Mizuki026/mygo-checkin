import { readFileSync } from 'node:fs';
import pg from 'pg';
import type { Database, SqlClient } from './types.js';

export function openPostgresDatabase(): Database {
  if (!process.env.PGHOST || !process.env.PGUSER || !process.env.PGPASSWORD) {
    throw new Error('请配置 PGHOST、PGUSER 和 PGPASSWORD。');
  }
  const pool = new pg.Pool({
    host: process.env.PGHOST,
    port: Number(process.env.PGPORT || 5432),
    database: process.env.PGDATABASE || 'postgres',
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    ssl:
      process.env.PGSSL === 'false'
        ? false
        : {
            rejectUnauthorized: true,
            ...(process.env.PGSSL_CA_FILE
              ? { ca: readFileSync(process.env.PGSSL_CA_FILE, 'utf8') }
              : {}),
          },
    max: 3,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 30000,
  });
  const clientOf = (client: pg.Pool | pg.PoolClient): SqlClient => ({
    async query<T>(sql: string, parameters: unknown[] = []) {
      return { rows: (await client.query(sql, parameters)).rows as T[] };
    },
    async exec(sql) {
      await client.query(sql);
    },
  });
  return {
    ...clientOf(pool),
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await work(clientOf(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}
