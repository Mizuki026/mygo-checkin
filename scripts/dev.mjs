import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const env = { ...process.env, VITE_APP_MODE: 'local' };
const processes = [
  spawn(process.execPath, ['--import', 'tsx', 'server/local.ts'], { cwd, env, stdio: 'inherit' }),
];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of processes) child.kill('SIGTERM');
  setTimeout(() => process.exit(code), 500).unref();
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
for (const child of processes) {
  child.on('error', (error) => {
    console.error(error.message);
    stop(1);
  });
  child.on('exit', (code) => {
    if (!stopping) stop(code ?? 1);
  });
}
let ready = false;
for (let attempt = 0; attempt < 120 && !stopping; attempt++) {
  try {
    ready = (
      await fetch(`http://127.0.0.1:${env.SERVER_PORT || 4010}/api/health`, {
        signal: AbortSignal.timeout(1000),
      })
    ).ok;
  } catch {
    /* 数据库第一次初始化需要一点时间。 */
  }
  if (ready) break;
  await new Promise((resolve) => setTimeout(resolve, 500));
}
if (!ready || stopping) {
  console.error('本地数据服务未就绪，请查看上方错误。');
  stop(1);
} else {
  const web = spawn(
    process.execPath,
    [
      resolve(cwd, 'node_modules/vite/bin/vite.js'),
      ...(env.BAND_E2E === 'true' ? ['--bypass-lock'] : []),
    ],
    {
      cwd,
      env,
      stdio: 'inherit',
    },
  );
  processes.push(web);
  web.on('error', (error) => {
    console.error(error.message);
    stop(1);
  });
  web.on('exit', (code) => {
    if (!stopping) stop(code ?? 1);
  });
}
