import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type {
  Attendance,
  Bootstrap,
  Member,
  Practice,
  Rehearsal,
  Song,
  Statistics,
} from '../shared/contracts.js';
import { shanghaiToday } from '../shared/contracts.js';
import type { Database, SqlClient } from './database/types.js';
import { AppError, deny } from './errors.js';

const date = z.iso.date();
const record = z
  .object({
    id: z.uuid(),
    date,
    songs: z.array(z.string().trim().min(1).max(100)).min(1).max(30),
    create: z.boolean(),
  })
  .strict();
const range = z
  .object({ from: date, to: date })
  .strict()
  .refine((value) => value.from <= value.to);
const attendance = z
  .object({ rehearsalId: z.uuid(), status: z.enum(['present', 'leave']) })
  .strict();
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError('INVALID_INPUT', '请检查日期、歌曲和填写内容。');
  return result.data;
}
interface RehearsalRow {
  id: string;
  date: string;
  createdBy: string;
  songs: Song[];
  attendance: Attendance[];
}
interface PracticeRow {
  id: string;
  date: string;
  memberId: string;
  songs: Song[];
}

export class BandService {
  constructor(
    private database: Database,
    private now: () => Date = () => new Date(),
  ) {}

  async member(authUserId: string | undefined): Promise<Member> {
    if (!authUserId) throw new AppError('UNAUTHENTICATED', '请先登录。');
    const result = await this.database.query<Member>(
      'SELECT id, display_name AS "displayName" FROM app.members WHERE auth_user_id = $1',
      [authUserId],
    );
    if (!result.rows[0]) throw new AppError('FORBIDDEN', '此账号尚未加入乐队，请联系创建者。');
    return result.rows[0];
  }
  async bootstrap(member: Member): Promise<Bootstrap> {
    const [members, songs] = await Promise.all([
      this.database.query<Member>(
        'SELECT id, display_name AS "displayName" FROM app.members ORDER BY display_name, id',
      ),
      this.database.query<Song>('SELECT id, title FROM app.songs ORDER BY title, id'),
    ]);
    return {
      currentMember: member,
      members: members.rows,
      songs: songs.rows,
      today: shanghaiToday(this.now()),
    };
  }
  async rehearsals(client: SqlClient = this.database, id?: string): Promise<Rehearsal[]> {
    const result = await client.query<RehearsalRow>(
      `
      SELECT r.id, r.rehearsal_date::text AS date, r.created_by AS "createdBy",
        COALESCE((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title) ORDER BY rs.position)
          FROM app.rehearsal_songs rs JOIN app.songs s ON s.id = rs.song_id WHERE rs.rehearsal_id = r.id), '[]'::jsonb) AS songs,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('memberId', a.member_id, 'status', a.status))
          FROM app.attendance a WHERE a.rehearsal_id = r.id), '[]'::jsonb) AS attendance
      FROM app.rehearsals r ${id ? 'WHERE r.id = $1' : ''}
      ORDER BY r.rehearsal_date DESC, r.created_at DESC, r.id`,
      id ? [id] : [],
    );
    return result.rows;
  }
  async practices(client: SqlClient = this.database, id?: string): Promise<Practice[]> {
    const result = await client.query<PracticeRow>(
      `
      SELECT p.id, p.practice_date::text AS date, p.member_id AS "memberId",
        COALESCE((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title) ORDER BY ps.position)
          FROM app.practice_songs ps JOIN app.songs s ON s.id = ps.song_id WHERE ps.practice_id = p.id), '[]'::jsonb) AS songs
      FROM app.practices p ${id ? 'WHERE p.id = $1' : ''}
      ORDER BY p.practice_date DESC, p.created_at DESC, p.id`,
      id ? [id] : [],
    );
    return result.rows;
  }
  private async replaceSongs(
    client: SqlClient,
    type: 'rehearsal' | 'practice',
    id: string,
    titles: string[],
  ): Promise<void> {
    const unique = [
      ...new Map(titles.map((title) => [title.normalize('NFKC').toLowerCase(), title])).entries(),
    ];
    await client.query(`DELETE FROM app.${type}_songs WHERE ${type}_id = $1`, [id]);
    for (const [position, [normalized, title]] of unique.entries()) {
      const song = await client.query<{ id: string }>(
        `
        INSERT INTO app.songs(id, title, normalized_title) VALUES ($1, $2, $3)
        ON CONFLICT(normalized_title) DO UPDATE SET normalized_title = EXCLUDED.normalized_title RETURNING id`,
        [randomUUID(), title, normalized],
      );
      await client.query(
        `INSERT INTO app.${type}_songs(${type}_id, song_id, position) VALUES ($1, $2, $3)`,
        [id, song.rows[0]!.id, position],
      );
    }
  }
  async saveRecord(
    type: 'rehearsal' | 'practice',
    member: Member,
    input: unknown,
  ): Promise<Rehearsal | Practice> {
    const value = parse(record, input);
    return this.database.transaction(async (client) => {
      const table = type === 'rehearsal' ? 'rehearsals' : 'practices';
      const dateColumn = type === 'rehearsal' ? 'rehearsal_date' : 'practice_date';
      const ownerColumn = type === 'rehearsal' ? 'created_by' : 'member_id';
      let changed = true;
      if (value.create) {
        const created = await client.query(
          `INSERT INTO app.${table}(id, ${dateColumn}, ${ownerColumn}) VALUES ($1, $2, $3) ON CONFLICT(id) DO NOTHING RETURNING id`,
          [value.id, value.date, member.id],
        );
        if (!created.rows.length) {
          const existing = await client.query<{ owner: string }>(
            `SELECT ${ownerColumn} AS owner FROM app.${table} WHERE id = $1`,
            [value.id],
          );
          if (existing.rows[0]?.owner !== member.id)
            throw new AppError('CONFLICT', '记录编号已存在，请重新创建。');
          changed = false;
        }
      } else {
        const existing = await client.query<{ owner: string }>(
          `SELECT ${ownerColumn} AS owner FROM app.${table} WHERE id = $1 FOR UPDATE`,
          [value.id],
        );
        if (!existing.rows[0]) throw new AppError('NOT_FOUND', '这条记录不存在。');
        if (existing.rows[0].owner !== member.id) throw deny();
        await client.query(
          `UPDATE app.${table} SET ${dateColumn} = $1, updated_at = now() WHERE id = $2 AND ${ownerColumn} = $3`,
          [value.date, value.id, member.id],
        );
      }
      if (changed) await this.replaceSongs(client, type, value.id, value.songs);
      const result =
        type === 'rehearsal'
          ? await this.rehearsals(client, value.id)
          : await this.practices(client, value.id);
      return result[0]!;
    });
  }
  async setAttendance(member: Member, input: unknown): Promise<Rehearsal> {
    const value = parse(attendance, input);
    return this.database.transaction(async (client) => {
      if (
        !(await client.query('SELECT id FROM app.rehearsals WHERE id = $1', [value.rehearsalId]))
          .rows.length
      )
        throw new AppError('NOT_FOUND', '这次排练不存在。');
      await client.query(
        `INSERT INTO app.attendance(rehearsal_id, member_id, status) VALUES ($1, $2, $3)
        ON CONFLICT(rehearsal_id, member_id) DO UPDATE SET status = EXCLUDED.status, updated_at = now()`,
        [value.rehearsalId, member.id, value.status],
      );
      return (await this.rehearsals(client, value.rehearsalId))[0]!;
    });
  }
  async statistics(input: unknown): Promise<Statistics> {
    const { from, to } = parse(range, input);
    const today = shanghaiToday(this.now());
    const { rows } = await this.database.query<{
      memberId: string;
      present: number;
      leave: number;
      rehearsalCount: number;
      practiceDays: number;
      practiceCount: number;
      songs: { songId: string; title: string; count: number }[];
    }>(
      `
      WITH eligible AS (
        SELECT id FROM app.rehearsals WHERE rehearsal_date BETWEEN $1::date AND $2::date AND rehearsal_date <= $3::date
      ), group_counts AS (
        SELECT a.member_id, count(*) FILTER (WHERE status = 'present')::int AS present,
          count(*) FILTER (WHERE status = 'leave')::int AS leave
        FROM app.attendance a JOIN eligible e ON e.id = a.rehearsal_id GROUP BY a.member_id
      ), individual AS (
        SELECT id, member_id, practice_date FROM app.practices WHERE practice_date BETWEEN $1::date AND $2::date
      ), practice_counts AS (
        SELECT member_id, count(*)::int AS count, count(DISTINCT practice_date)::int AS days FROM individual GROUP BY member_id
      ), song_counts AS (
        SELECT p.member_id, s.id, s.title, count(DISTINCT p.id)::int AS count FROM individual p
        JOIN app.practice_songs ps ON ps.practice_id = p.id JOIN app.songs s ON s.id = ps.song_id
        GROUP BY p.member_id, s.id, s.title
      )
      SELECT m.id AS "memberId", COALESCE(g.present, 0) AS present, COALESCE(g.leave, 0) AS leave,
        (SELECT count(*)::int FROM eligible) AS "rehearsalCount", COALESCE(p.days, 0) AS "practiceDays", COALESCE(p.count, 0) AS "practiceCount",
        COALESCE((SELECT jsonb_agg(jsonb_build_object('songId', sc.id, 'title', sc.title, 'count', sc.count) ORDER BY sc.count DESC, sc.title)
          FROM song_counts sc WHERE sc.member_id = m.id), '[]'::jsonb) AS songs
      FROM app.members m LEFT JOIN group_counts g ON g.member_id = m.id LEFT JOIN practice_counts p ON p.member_id = m.id ORDER BY m.display_name, m.id`,
      [from, to, today],
    );
    return {
      from,
      to,
      today,
      rehearsalCount: rows[0]?.rehearsalCount ?? 0,
      members: rows.map((row) => ({
        memberId: row.memberId,
        present: row.present,
        leave: row.leave,
        absent: row.rehearsalCount - row.present - row.leave,
        practiceDays: row.practiceDays,
        practiceCount: row.practiceCount,
        songs: row.songs,
      })),
    };
  }
}
