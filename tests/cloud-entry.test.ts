import { beforeEach, expect, test, vi } from 'vitest';

const sdk = vi.hoisted(() => ({ getUserInfo: vi.fn() }));
const transport = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@cloudbase/node-sdk', () => ({
  default: { init: () => ({ auth: () => sdk }) },
}));
vi.mock('../server/cloud-rpc.js', async (original) => ({
  ...(await original<typeof import('../server/cloud-rpc.js')>()),
  createBusinessRpc: () => transport.rpc,
}));
import { main } from '../server/cloud.js';

beforeEach(() => {
  vi.resetAllMocks();
  transport.rpc.mockResolvedValue({ data: { ok: true }, error: null });
});

test('V2 入口每次从 SDK 读取当前用户，不依赖旧版 SCF context', async () => {
  sdk.getUserInfo.mockReturnValueOnce({ uid: 'member-1' }).mockReturnValueOnce({ uid: 'member-2' });
  expect((await main({ action: 'bootstrap' })).error).toBeNull();
  expect((await main({ action: 'bootstrap' })).error).toBeNull();
  expect(transport.rpc.mock.calls.map(([uid]) => uid)).toEqual(['member-1', 'member-2']);
});

test('V2 入口缺少可信身份时拒绝调用，不能通过请求体补充身份', async () => {
  sdk.getUserInfo.mockReturnValue({ uid: '' });
  const result = await main({ action: 'bootstrap', uid: 'member-1' });
  expect(result.error?.code).toBe('UNAUTHENTICATED');
  expect(transport.rpc).not.toHaveBeenCalled();
});
