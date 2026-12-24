import type { ApiResponse } from '../shared/contracts.js';
import { AppError, errorResponse } from './errors.js';
import { BandService } from './service.js';
import { parseRequest, prepareEmpty } from './validation.js';

export async function handleApi(
  service: BandService,
  authUserId: string | undefined,
  input: unknown,
): Promise<ApiResponse<unknown>> {
  try {
    const member = await service.member(authUserId);
    const { action, data } = parseRequest(input);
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
      case 'rehearsals.set-cancelled':
        result = await service.setCancelled(member, data);
        break;
      case 'rehearsals.monthly-duration':
        prepareEmpty(data);
        result = await service.monthlyRehearsalDuration();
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
