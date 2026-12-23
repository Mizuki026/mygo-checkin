import { z } from 'zod';
import type { ApiResponse } from '../shared/contracts.js';
import { AppError, errorResponse } from './errors.js';
import { prepareCloudRequest } from './validation.js';
import { backupSchema, type Backup } from './backup.js';

const responseSchema = z.union([
  z
    .object({ data: z.unknown(), error: z.null() })
    .strict()
    .refine((value) => 'data' in value),
  z
    .object({
      data: z.null(),
      error: z
        .object({
          code: z.enum([
            'UNAUTHENTICATED',
            'FORBIDDEN',
            'INVALID_INPUT',
            'NOT_FOUND',
            'CONFLICT',
            'INTERNAL',
          ]),
          message: z.string().min(1).max(300),
        })
        .strict(),
    })
    .strict(),
]);
type PreparedRequest = ReturnType<typeof prepareCloudRequest>;
export type BusinessRpc = (uid: string, request: PreparedRequest) => Promise<ApiResponse<unknown>>;

function cloudTransport(
  config: { envId?: string; apiKey?: string },
  fetcher: typeof fetch = fetch,
) {
  return async (name: 'band_api' | 'band_backup', body: unknown): Promise<unknown> => {
    if (!config.envId || !/^[a-z0-9-]+$/i.test(config.envId) || !config.apiKey)
      throw new AppError('INTERNAL', '云函数尚未配置环境 ID 或服务端 API Key。');
    const endpoint = `https://${config.envId}.api.tcloudbasegateway.com/v1/rdb/rest/rpc/${name}`;
    let response: Response;
    try {
      response = await fetcher(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
        body: JSON.stringify(body),
      });
    } catch {
      throw new AppError('INTERNAL', '云端连接暂时中断。若刚才正在保存，请刷新确认记录后再试。');
    }
    if (!response.ok)
      throw new AppError('INTERNAL', '数据库接口暂时不可用，请检查云端 RPC 和访问策略配置。');
    try {
      return await response.json();
    } catch {
      throw new AppError('INTERNAL', '数据库接口返回异常，请稍后重试。');
    }
  };
}

export function createBusinessRpc(
  config: { envId?: string; apiKey?: string },
  fetcher: typeof fetch = fetch,
): BusinessRpc {
  const send = cloudTransport(config, fetcher);
  return async (uid, request) => {
    const parsed = responseSchema.safeParse(
      await send('band_api', {
        p_auth_user_id: uid,
        p_action: request.action,
        p_data: request.data,
      }),
    );
    if (!parsed.success) throw new AppError('INTERNAL', '数据库接口返回异常，请稍后重试。');
    return parsed.data as ApiResponse<unknown>;
  };
}

export async function downloadCloudBackup(
  config: { envId?: string; apiKey?: string },
  fetcher: typeof fetch = fetch,
): Promise<Backup> {
  const parsed = backupSchema.safeParse(await cloudTransport(config, fetcher)('band_backup', {}));
  if (!parsed.success) throw new AppError('INTERNAL', '云端备份数据格式不正确。');
  return parsed.data;
}

export async function handleCloudRequest(
  event: unknown,
  verifiedUid: () => Promise<string | undefined>,
  rpc: BusinessRpc,
): Promise<ApiResponse<unknown>> {
  try {
    const uid = await verifiedUid();
    if (!uid) throw new AppError('UNAUTHENTICATED', '请先登录。');
    // 请求体只能包含 action 和 data，身份只来自平台可信上下文。
    return await rpc(uid, prepareCloudRequest(event));
  } catch (error) {
    return errorResponse(error);
  }
}
