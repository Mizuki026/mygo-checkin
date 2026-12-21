import { z } from 'zod';
import type { ApiResponse } from '../shared/contracts.js';
import { AppError, errorResponse } from './errors.js';
import { BandService } from './service.js';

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

export async function handleApi(
  service: BandService,
  authUserId: string | undefined,
  input: unknown,
): Promise<ApiResponse<unknown>> {
  try {
    const member = await service.member(authUserId);
    const parsed = request.safeParse(input);
    if (!parsed.success) throw new AppError('INVALID_INPUT', '请求内容不正确。');
    const { action, data } = parsed.data;
    let result: unknown;
    switch (action) {
      case 'bootstrap':
        result = await service.bootstrap(member);
        break;
      case 'rehearsals.list':
        result = await service.rehearsals();
        break;
      case 'rehearsals.save':
        result = await service.saveRecord('rehearsal', member, data);
        break;
      case 'attendance.set':
        result = await service.setAttendance(member, data);
        break;
      case 'practices.list':
        result = await service.practices();
        break;
      case 'practices.save':
        result = await service.saveRecord('practice', member, data);
        break;
      case 'statistics':
        result = await service.statistics(data);
        break;
    }
    return { data: result, error: null };
  } catch (error) {
    if (!(error instanceof AppError))
      console.error('Business request failed', {
        type: error instanceof Error ? error.name : 'unknown',
      });
    return errorResponse(error);
  }
}
