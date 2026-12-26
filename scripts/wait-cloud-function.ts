import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

type WaitOptions = {
  attempts?: number;
  pause?: () => Promise<void>;
  report?: (message: string) => void;
};

export async function waitForCloudFunction(
  query: () => Promise<unknown>,
  { attempts = 30, pause = () => setTimeout(5000), report = console.log }: WaitOptions = {},
) {
  let status = '';
  for (let attempt = 0; attempt < attempts; attempt++) {
    let result: unknown;
    try {
      result = await query();
    } catch {
      // CLI 错误可能包含完整详情或凭证，只输出固定错误。
      throw new Error('Cloud function query failed; website deployment stopped.');
    }
    const body = result as { data?: unknown } | null;
    const detail = (body?.data ?? body) as { Status?: unknown } | null;
    if (typeof detail?.Status !== 'string' || !/^[A-Za-z]+$/.test(detail.Status)) {
      throw new Error('Cannot read function status; website deployment stopped.');
    }
    status = detail.Status;
    const knownStates = [
      'Active',
      'Creating',
      'Updating',
      'Publishing',
      'CreateFailed',
      'UpdateFailed',
      'PublishFailed',
      'Deleting',
      'DeleteFailed',
    ];
    if (!knownStates.includes(status)) {
      throw new Error(
        'Cloud function deployment failed (unknown status); website deployment stopped.',
      );
    }
    report(`Function status: ${status}`);
    if (status === 'Active') return;
    if (!['Creating', 'Updating', 'Publishing'].includes(status)) {
      throw new Error(`Cloud function deployment failed (${status}); website deployment stopped.`);
    }
    if (attempt + 1 < attempts) await pause();
  }
  throw new Error(
    `Cloud function did not become Active (last status: ${status}); website deployment stopped.`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const envId = process.env.TCB_ENV_ID;
    if (!envId) throw new Error('TCB_ENV_ID is required.');
    const exec = promisify(execFile);
    await waitForCloudFunction(async () => {
      const { stdout } = await exec('tcb', ['fn', 'detail', 'band-api', '-e', envId, '--json'], {
        timeout: 30000,
        maxBuffer: 4 * 1024 * 1024,
      });
      return JSON.parse(stdout) as unknown;
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Cloud function verification failed.');
    process.exitCode = 1;
  }
}
