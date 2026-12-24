import { z } from 'zod';
import { AppError } from './errors.js';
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
      'attendance.set',
      'practices.list',
      'practices.save',
      'statistics',
    ]),
    data: z.unknown().optional(),
  })
  .strict();
export const parseRequest = (value: unknown) => parse(request, value);
export function prepareRecord(value: unknown) {
  const parsed = parse(
    z
      .object({
        id: z.uuid(),
        date,
        create: z.boolean(),
        songs: z.array(z.string().trim().min(1).max(100)).max(30),
        practiceContent: z.string().optional(),
      })
      .strict(),
    value,
  );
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
    case 'practices.save':
      return { ...result, data: prepareRecord(result.data) };
    case 'attendance.set':
      return { ...result, data: prepareAttendance(result.data) };
    case 'statistics':
      return { ...result, data: prepareRange(result.data) };
    default:
      return { ...result, data: {} };
  }
}
