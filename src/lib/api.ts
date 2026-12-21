import type { ApiAction, ApiResponse, ErrorCode } from '../../shared/contracts';

export const isLocal =
  import.meta.env.VITE_APP_MODE === 'local' ||
  (!import.meta.env.VITE_APP_MODE && import.meta.env.DEV);
export class ApiError extends Error {
  constructor(
    message: string,
    public code?: ErrorCode,
  ) {
    super(message);
  }
}
let cloudPromise: Promise<ReturnType<(typeof import('@cloudbase/js-sdk'))['init']>> | undefined;
async function cloud() {
  if (!import.meta.env.VITE_CLOUDBASE_ENV_ID)
    throw new ApiError('请先填写 CloudBase 环境配置，或使用 npm run dev 启动本地版本。');
  cloudPromise ??= import('@cloudbase/js-sdk').then(({ default: sdk }) =>
    sdk.init({
      env: import.meta.env.VITE_CLOUDBASE_ENV_ID,
      region: 'ap-shanghai',
      accessKey: import.meta.env.VITE_CLOUDBASE_PUBLISHABLE_KEY || undefined,
      persistence: 'local',
    }),
  );
  return cloudPromise;
}
function unwrap<T>(response: ApiResponse<T>): T {
  if (response.error) {
    if (response.error.code === 'UNAUTHENTICATED')
      window.dispatchEvent(new Event('band:session-expired'));
    throw new ApiError(response.error.message, response.error.code);
  }
  return response.data;
}
async function http<T>(path: string, data?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: data === undefined ? 'GET' : 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: data === undefined ? {} : { 'Content-Type': 'application/json' },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new ApiError(
      navigator.onLine ? '连接暂时中断，请稍后重试。' : '当前处于离线状态，联网后再试。',
    );
  }
  let body: ApiResponse<T>;
  try {
    body = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new ApiError('数据服务暂时不可用，请稍后重试。');
  }
  if (!response.ok && !body.error) throw new ApiError('请求未能完成，请稍后重试。');
  return unwrap(body);
}
export async function api<T>(action: ApiAction, data?: unknown): Promise<T> {
  if (isLocal) return http<T>('/api', { action, data });
  try {
    const app = await cloud();
    const response = await app.callFunction({
      name: import.meta.env.VITE_CLOUDBASE_FUNCTION || 'band-api',
      data: { action, data },
    });
    return unwrap(
      (typeof response.result === 'string'
        ? JSON.parse(response.result)
        : response.result) as ApiResponse<T>,
    );
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError('连接云端失败，请检查网络后重试。');
  }
}
export async function hasSession(): Promise<boolean> {
  if (isLocal) return Boolean(await http('/api/session'));
  const { data, error } = await (await cloud()).auth().getSession();
  if (error) throw new ApiError('登录状态读取失败，请重新登录。');
  return Boolean(data.session);
}
export async function login(username: string, password: string): Promise<void> {
  if (isLocal) {
    await http('/api/login', { username, password });
    return;
  }
  const { error } = await (await cloud()).auth().signInWithPassword({ username, password });
  if (error) throw new ApiError('账号或密码不正确，请确认后重试。');
}
export async function logout(): Promise<void> {
  if (isLocal) {
    await http('/api/logout', {});
    return;
  }
  await (await cloud()).auth().signOut();
}
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : '操作未完成，请重试。';
}
