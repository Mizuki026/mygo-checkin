import type {
  Bootstrap,
  Member,
  MonthlyRehearsalDuration,
  Practice,
  Rehearsal,
  Statistics,
} from '../shared/contracts.js';
import { shanghaiToday } from '../shared/contracts.js';
import type { Database } from './database/types.js';
import { AppError } from './errors.js';
import {
  prepareAttendance,
  prepareCancellation,
  prepareRange,
  prepareRecord,
} from './validation.js';

const businessErrors = {
  P1010: 'UNAUTHENTICATED',
  P1011: 'FORBIDDEN',
  P1012: 'INVALID_INPUT',
  P1013: 'NOT_FOUND',
  P1014: 'CONFLICT',
} as const;

// 本地与维护脚本通过 SQL 调用和云端相同的数据库业务函数。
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

  private async call<T>(action: string, data: unknown = {}, memberId?: string): Promise<T> {
    try {
      const result = await this.database.query<{ result: T }>(
        'SELECT app.band_dispatch($1, $2::jsonb, $3::uuid, $4::date) AS result',
        [action, JSON.stringify(data), memberId ?? null, shanghaiToday(this.now())],
      );
      return result.rows[0]!.result;
    } catch (error) {
      const databaseError = error as { code?: string; message?: string };
      if (databaseError.code && databaseError.code in businessErrors)
        throw new AppError(
          businessErrors[databaseError.code as keyof typeof businessErrors],
          databaseError.message || '请求未能完成。',
        );
      throw error;
    }
  }

  bootstrap(member: Member): Promise<Bootstrap> {
    return this.call('bootstrap', {}, member.id);
  }
  rehearsals(): Promise<Rehearsal[]> {
    return this.call('rehearsals.list');
  }
  practices(): Promise<Practice[]> {
    return this.call('practices.list');
  }
  async saveRecord(
    type: 'rehearsal' | 'practice',
    member: Member,
    input: unknown,
  ): Promise<Rehearsal | Practice> {
    return this.call(
      type === 'rehearsal' ? 'rehearsals.save' : 'practices.save',
      prepareRecord(input, type),
      member.id,
    );
  }
  async setAttendance(member: Member, input: unknown): Promise<Rehearsal> {
    return this.call('attendance.set', prepareAttendance(input), member.id);
  }
  async setCancelled(member: Member, input: unknown): Promise<Rehearsal> {
    return this.call('rehearsals.set-cancelled', prepareCancellation(input), member.id);
  }
  async monthlyRehearsalDuration(): Promise<MonthlyRehearsalDuration> {
    const result = await this.database.query<{ result: MonthlyRehearsalDuration }>(
      'SELECT app.band_monthly_rehearsal_duration($1::timestamptz) AS result',
      [this.now().toISOString()],
    );
    return result.rows[0]!.result;
  }
  async statistics(input: unknown): Promise<Statistics> {
    return this.call('statistics', prepareRange(input));
  }
}
