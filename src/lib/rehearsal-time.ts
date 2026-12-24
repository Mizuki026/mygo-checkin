export function formatDuration(minutes: number): string {
  return `${Math.floor(minutes / 60)}小时${minutes % 60}分钟`;
}

const localTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function shanghaiDateTimeInput(timestamp: string): string {
  return localTime.format(new Date(timestamp)).replace(' ', 'T');
}

export function rehearsalTimeLabel(startsAt: string | null, endsAt: string | null): string {
  if (!startsAt || !endsAt) return '未设置排练时间';
  const start = shanghaiDateTimeInput(startsAt);
  const end = shanghaiDateTimeInput(endsAt);
  return `${start.replace('T', ' ')} — ${start.slice(0, 10) === end.slice(0, 10) ? end.slice(11) : end.replace('T', ' ')}`;
}
