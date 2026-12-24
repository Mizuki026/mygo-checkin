import { z } from 'zod';
import type { Database } from './database/types.js';

export const backupTables = [
  'members',
  'songs',
  'rehearsals',
  'rehearsal_songs',
  'attendance',
  'practices',
  'practice_songs',
] as const;
export interface Backup {
  version: 1;
  createdAt: string;
  tables: Record<(typeof backupTables)[number], Record<string, unknown>[]>;
}

export const backupSchema = z
  .object({
    version: z.literal(1),
    createdAt: z.iso.datetime(),
    tables: z
      .object({
        members: z.array(z.record(z.string(), z.unknown())),
        songs: z.array(z.record(z.string(), z.unknown())),
        rehearsals: z.array(z.record(z.string(), z.unknown())),
        rehearsal_songs: z.array(z.record(z.string(), z.unknown())),
        attendance: z.array(z.record(z.string(), z.unknown())),
        practices: z.array(z.record(z.string(), z.unknown())),
        practice_songs: z.array(z.record(z.string(), z.unknown())),
      })
      .strict(),
  })
  .strict();

export async function exportBackup(database: Database): Promise<Backup> {
  return database.transaction(async (client) => {
    await client.exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const tables = {} as Backup['tables'];
    for (const table of backupTables)
      tables[table] = (await client.query(`SELECT * FROM app.${table}`)).rows;
    return { version: 1, createdAt: new Date().toISOString(), tables };
  });
}
export async function restoreBackup(database: Database, input: unknown): Promise<void> {
  const parsed = backupSchema.parse(input);
  const columns: Record<(typeof backupTables)[number], string[]> = {
    members: ['id', 'auth_user_id', 'display_name'],
    songs: ['id', 'title', 'normalized_title'],
    rehearsals: [
      'id',
      'rehearsal_date',
      'created_by',
      'created_at',
      'updated_at',
      'starts_at',
      'ends_at',
      'cancelled',
    ],
    rehearsal_songs: ['rehearsal_id', 'song_id', 'position'],
    attendance: ['rehearsal_id', 'member_id', 'status', 'created_at', 'updated_at'],
    practices: ['id', 'practice_date', 'member_id', 'created_at', 'updated_at'],
    practice_songs: ['practice_id', 'song_id', 'position'],
  };
  await database.transaction(async (client) => {
    for (const table of backupTables) {
      if ((await client.query(`SELECT 1 FROM app.${table} LIMIT 1`)).rows.length)
        throw new Error('恢复目标必须是空数据库，不会覆盖已有记录。');
      if (!parsed.tables[table]) throw new Error(`备份缺少 ${table} 表。`);
    }
    for (const table of backupTables)
      for (const row of parsed.tables[table]!) {
        if (Object.keys(row).some((column) => !columns[table].includes(column)))
          throw new Error('备份中含有不支持的字段。');
        const fields = columns[table];
        await client.query(
          `INSERT INTO app.${table}(${fields.join(',')}) VALUES (${fields.map((_, index) => `$${index + 1}`).join(',')})`,
          fields.map((column) => {
            if (table === 'rehearsals' && !(column in row)) {
              if (column === 'cancelled') return false;
              if (column === 'starts_at' || column === 'ends_at') return null;
            }
            return row[column];
          }),
        );
      }
  });
}
