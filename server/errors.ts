import type { ApiResponse, ErrorCode } from '../shared/contracts.js';

export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}
export const deny = () => new AppError('FORBIDDEN', '这条记录只能由本人或创建者修改。');
export function errorResponse(error: unknown): ApiResponse<never> {
  if (error instanceof AppError)
    return { data: null, error: { code: error.code, message: error.message } };
  return {
    data: null,
    error: { code: 'INTERNAL', message: '暂时无法保存或读取数据，请稍后重试。' },
  };
}
