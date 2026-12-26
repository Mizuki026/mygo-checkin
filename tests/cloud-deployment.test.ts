import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test, vi } from 'vitest';
import { waitForCloudFunction } from '../scripts/wait-cloud-function.js';

test('UpdateFailed 立即阻止前端发布，不继续等待或输出函数环境变量', async () => {
  const query = vi.fn().mockResolvedValue({
    Status: 'UpdateFailed',
    Environment: { Variables: [{ Key: 'CLOUDBASE_APIKEY', Value: 'private-runtime-key' }] },
  });
  const pause = vi.fn();
  const report = vi.fn();
  await expect(waitForCloudFunction(query, { attempts: 3, pause, report })).rejects.toThrow(
    'Cloud function deployment failed (UpdateFailed)',
  );
  expect(query).toHaveBeenCalledTimes(1);
  expect(pause).not.toHaveBeenCalled();
  expect(JSON.stringify(report.mock.calls)).not.toContain('private-runtime-key');
});

test.each(['CreateFailed', 'PublishFailed', 'Deleting', 'DeleteFailed', 'UnexpectedState'])(
  '终止或未知状态 %s 不作为仍在部署而等待',
  async (Status) => {
    const query = vi.fn().mockResolvedValue({ Status });
    const pause = vi.fn();
    await expect(
      waitForCloudFunction(query, { attempts: 3, pause, report: () => {} }),
    ).rejects.toThrow('Cloud function deployment failed');
    expect(query).toHaveBeenCalledTimes(1);
    expect(pause).not.toHaveBeenCalled();
  },
);

test('仅在平台确认 Active 后完成，支持 CLI 的 data 包装', async () => {
  const query = vi
    .fn()
    .mockResolvedValueOnce({ Status: 'Creating' })
    .mockResolvedValueOnce({ data: { Status: 'Updating' } })
    .mockResolvedValueOnce({ data: { Status: 'Active' } });
  const pause = vi.fn();
  await waitForCloudFunction(query, { attempts: 3, pause, report: () => {} });
  expect(query).toHaveBeenCalledTimes(3);
  expect(pause).toHaveBeenCalledTimes(2);
});

test('持续更新超时后退出，最后一次查询之后不再延迟', async () => {
  const query = vi.fn().mockResolvedValue({ Status: 'Updating' });
  const pause = vi.fn();
  await expect(
    waitForCloudFunction(query, { attempts: 2, pause, report: () => {} }),
  ).rejects.toThrow('last status: Updating');
  expect(query).toHaveBeenCalledTimes(2);
  expect(pause).toHaveBeenCalledTimes(1);
});

test.each([null, {}, { data: {} }, { Status: 'private-key\nsecret' }])(
  '详情格式不完整或异常时拒绝发布且不输出原始详情',
  async (detail) => {
    const report = vi.fn();
    await expect(waitForCloudFunction(async () => detail, { report })).rejects.toThrow(
      'Cannot read function status',
    );
    expect(report).not.toHaveBeenCalled();
  },
);

test('查询失败时拒绝发布，CLI 错误中的凭证不进入日志或错误消息', async () => {
  const report = vi.fn();
  await expect(
    waitForCloudFunction(
      async () => {
        throw new Error('private-runtime-key');
      },
      { report },
    ),
  ).rejects.toThrow('Cloud function query failed; website deployment stopped.');
  expect(report).not.toHaveBeenCalled();
});

test('未识别的状态值不进入日志或错误消息', async () => {
  const report = vi.fn();
  await expect(
    waitForCloudFunction(async () => ({ Status: 'PrivateRuntimeKey' }), { report }),
  ).rejects.toThrow('Cloud function deployment failed (unknown status)');
  expect(report).not.toHaveBeenCalled();
});

test('命令行入口缺少目标环境时返回非零退出码，阻止后续部署命令', () => {
  const result = spawnSync(
    process.execPath,
    [
      '--experimental-strip-types',
      fileURLToPath(new URL('../scripts/wait-cloud-function.ts', import.meta.url)),
    ],
    { env: { ...process.env, TCB_ENV_ID: '' }, encoding: 'utf8' },
  );
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('TCB_ENV_ID is required.');
  expect(result.stdout).toBe('');
});
