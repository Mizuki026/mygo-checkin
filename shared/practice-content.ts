export const PRACTICE_CONTENT_LIMIT = 2000;
export const RECORD_CONTENT_REQUIRED = '请至少添加一首歌曲或填写练习内容。';
export const PRACTICE_CONTENT_TOO_LONG = `练习内容不能超过${PRACTICE_CONTENT_LIMIT}个字。`;

// 与数据库 band_practice_content 使用相同的 ECMAScript 空白字符及换行规则。
export function normalizePracticeContent(value: string): string {
  return value.replace(/\r\n?/g, '\n').trim();
}

export function practiceContentLength(value: string): number {
  return Array.from(value).length;
}
