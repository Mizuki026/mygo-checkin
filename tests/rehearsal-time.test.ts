import { expect, test } from 'vitest';
import {
  formatDuration,
  rehearsalTimeLabel,
  shanghaiDateTimeInput,
} from '../src/lib/rehearsal-time';

test.each([
  [750, '12小时30分钟'],
  [180, '3小时0分钟'],
  [45, '0小时45分钟'],
  [0, '0小时0分钟'],
])('展示%s分钟', (minutes, expected) => {
  expect(formatDuration(minutes as number)).toBe(expected);
});
test('上海时间回填与设备时区无关，跨日详情包含两个日期', () => {
  expect(shanghaiDateTimeInput('2026-12-31T16:00:00Z')).toBe('2027-01-01T00:00');
  expect(rehearsalTimeLabel('2026-12-31T15:00:00Z', '2026-12-31T17:00:00Z')).toBe(
    '2026-12-31 23:00 — 2027-01-01 01:00',
  );
  expect(rehearsalTimeLabel('2026-12-20T10:00:00Z', '2026-12-20T12:30:00Z')).toBe(
    '2026-12-20 18:00 — 20:30',
  );
  expect(rehearsalTimeLabel(null, null)).toBe('未设置排练时间');
});
