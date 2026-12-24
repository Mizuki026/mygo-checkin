export type AttendanceStatus = 'present' | 'leave';
export interface Member {
  id: string;
  displayName: string;
}
export interface Song {
  id: string;
  title: string;
}
export interface Attendance {
  memberId: string;
  status: AttendanceStatus;
}
export interface Rehearsal {
  id: string;
  date: string;
  createdBy: string;
  startsAt: string | null;
  endsAt: string | null;
  cancelled: boolean;
  songs: Song[];
  practiceContent: string;
  attendance: Attendance[];
}
export interface Practice {
  id: string;
  date: string;
  memberId: string;
  songs: Song[];
  practiceContent: string;
}
export interface MemberStatistics {
  memberId: string;
  present: number;
  leave: number;
  absent: number;
  practiceDays: number;
  practiceCount: number;
  songs: { songId: string; title: string; count: number }[];
}
export interface Statistics {
  from: string;
  to: string;
  today: string;
  rehearsalCount: number;
  members: MemberStatistics[];
}
export interface Bootstrap {
  currentMember: Member;
  members: Member[];
  songs: Song[];
  today: string;
}
export interface RecordInput {
  id: string;
  date: string;
  songs: string[];
  practiceContent?: string;
}
export interface RehearsalInput extends RecordInput {
  startsAt?: string;
  endsAt?: string;
}
export interface MonthlyRehearsalDuration {
  month: string;
  totalMinutes: number;
  serverNow: string;
  nextRefreshAt: string;
}
export interface Range {
  from: string;
  to: string;
}
export type ApiAction =
  | 'bootstrap'
  | 'rehearsals.list'
  | 'rehearsals.save'
  | 'rehearsals.set-cancelled'
  | 'rehearsals.monthly-duration'
  | 'attendance.set'
  | 'practices.list'
  | 'practices.save'
  | 'statistics';
export type ErrorCode =
  'UNAUTHENTICATED' | 'FORBIDDEN' | 'INVALID_INPUT' | 'NOT_FOUND' | 'CONFLICT' | 'INTERNAL';
export type ApiResponse<T> =
  { data: T; error: null } | { data: null; error: { code: ErrorCode; message: string } };

export function shanghaiToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
export function monthRange(date: string): Range {
  const [year, month] = date.split('-').map(Number);
  return {
    from: `${date.slice(0, 7)}-01`,
    to: `${date.slice(0, 7)}-${new Date(Date.UTC(year!, month!, 0)).getUTCDate()}`,
  };
}
