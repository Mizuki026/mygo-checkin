import cloudbase from '@cloudbase/node-sdk';
import { openPostgresDatabase } from './database/postgres.js';
import { BandService } from './service.js';
import { handleApi } from './api.js';
import { AppError, errorResponse } from './errors.js';

const app = cloudbase.init({ env: process.env.TCB_ENV || process.env.CLOUDBASE_ENV_ID });
let service: BandService | undefined;

export async function main(
  event: unknown,
  context: Parameters<ReturnType<typeof app.auth>['getAuthContext']>[0],
) {
  try {
    const { uid } = await app.auth().getAuthContext(context);
    if (!uid) return errorResponse(new AppError('UNAUTHENTICATED', '请先登录。'));
    // 仅使用平台上下文中的 uid，不接受 event 中的用户身份。
    service ??= new BandService(openPostgresDatabase());
    return await handleApi(service, uid, event);
  } catch (error) {
    console.error('Cloud entry failed', { type: error instanceof Error ? error.name : 'unknown' });
    return errorResponse(error);
  }
}
