import { z } from 'zod';
import { AppError } from './errors.js';
import { shanghaiToday } from '../shared/contracts.js';
import {
  normalizePracticeContent,
  practiceContentLength,
  PRACTICE_CONTENT_LIMIT,
  PRACTICE_CONTENT_TOO_LONG,
  RECORD_CONTENT_REQUIRED,
} from '../shared/practice-content.js';

const date = z.iso.date();
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError('INVALID_INPUT', '请检查日期、歌曲和填写内容。');
  return result.data;
}
const request = z
  .object({
    action: z.enum([
      'bootstrap',
      'rehearsals.list',
      'rehearsals.save',
      'rehearsals.set-cancelled',
      'rehearsals.monthly-duration',
      'attendance.set',
      'practices.list',
      'practices.save',
      'statistics',
    ]),
    data: z.unknown().optional(),
  })
  .strict();
export const parseRequest = (value: unknown) => parse(request, value);
const recordFields = {
  id: z.uuid(),
  date,
  create: z.boolean(),
  songs: z.array(z.string().trim().min(1).max(100)).max(30),
  practiceContent: z.string().optional(),
};
const timestamp = z.iso
  .datetime({ offset: true })
  .refine((value) => Date.parse(value) % 60000 === 0);
export function prepareRecord(value: unknown, kind: 'rehearsal' | 'practice' = 'practice') {
  const parsed = parse(
    z
      .object({
        ...recordFields,
        ...(kind === 'rehearsal'
          ? { startsAt: timestamp.optional(), endsAt: timestamp.optional() }
          : {}),
      })
      .strict(),
    value,
  );
  if (kind === 'rehearsal') {
    const timed = parsed as typeof parsed & { startsAt?: string; endsAt?: string };
    if (timed.create && (!timed.startsAt || !timed.endsAt))
      throw new AppError(
        'INVALID_INPUT',
        '请填写排练开始和结束时间；若正在使用旧版本，请刷新应用。',
      );
    if (
      Boolean(timed.startsAt) !== Boolean(timed.endsAt) ||
      (timed.startsAt &&
        timed.endsAt &&
        (Date.parse(timed.endsAt) <= Date.parse(timed.startsAt) ||
          shanghaiToday(new Date(timed.startsAt)) !== timed.date))
    )
      throw new AppError(
        'INVALID_INPUT',
        '请同时填写有效的起止时间，结束须晚于开始，排练日期须为开始日期。',
      );
  }
  const practiceContent =
    parsed.practiceContent === undefined
      ? undefined
      : normalizePracticeContent(parsed.practiceContent);
  if (
    practiceContent !== undefined &&
    practiceContentLength(practiceContent) > PRACTICE_CONTENT_LIMIT
  )
    throw new AppError('INVALID_INPUT', PRACTICE_CONTENT_TOO_LONG);
  if (!parsed.songs.length && (parsed.create || practiceContent !== undefined) && !practiceContent)
    throw new AppError('INVALID_INPUT', RECORD_CONTENT_REQUIRED);
  return {
    ...parsed,
    ...(practiceContent !== undefined ? { practiceContent } : {}),
    songs: [
      ...new Map(
        parsed.songs.map((title) => [title.normalize('NFKC').toLowerCase(), title]),
      ).entries(),
    ].map(([normalized, title]) => ({ normalized, title })),
  };
}
export const prepareCancellation = (value: unknown) =>
  parse(z.object({ rehearsalId: z.uuid(), cancelled: z.boolean() }).strict(), value);
export const prepareEmpty = (value: unknown) => parse(z.object({}).strict(), value ?? {});
export const prepareAttendance = (value: unknown) =>
  parse(
    z
      .object({
        rehearsalId: z.uuid(),
        status: z.enum(['present', 'leave']),
      })
      .strict(),
    value,
  );
export const prepareRange = (value: unknown) =>
  parse(
    z
      .object({ from: date, to: date })
      .strict()
      .refine((value) => value.from <= value.to),
    value,
  );
export function prepareCloudRequest(value: unknown) {
  const result = parseRequest(value);
  switch (result.action) {
    case 'rehearsals.save':
      return { ...result, data: prepareRecord(result.data, 'rehearsal') };
    case 'practices.save':
      return { ...result, data: prepareRecord(result.data) };
    case 'rehearsals.set-cancelled':
      return { ...result, data: prepareCancellation(result.data) };
    case 'rehearsals.monthly-duration':
      return { ...result, data: prepareEmpty(result.data) };
    case 'attendance.set':
      return { ...result, data: prepareAttendance(result.data) };
    case 'statistics':
      return { ...result, data: prepareRange(result.data) };
    default:
      return { ...result, data: {} };
  }
}
