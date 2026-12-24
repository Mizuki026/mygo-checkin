import { defineConfig, devices } from '@playwright/test';
const webPort = process.env.BAND_E2E_WEB_PORT || '5174';
const serverPort = process.env.BAND_E2E_SERVER_PORT || '4011';
const baseURL = `http://127.0.0.1:${webPort}`;
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 45000,
  expect: { timeout: 10000 },
  use: {
    baseURL,
    trace: 'retain-on-failure',
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
  },
  projects: [
    { name: 'mobile-chromium', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
  ],
  webServer: {
    command: 'node scripts/dev.mjs',
    url: baseURL,
    timeout: 120000,
    reuseExistingServer: false,
    env: {
      BAND_E2E: 'true',
      WEB_PORT: webPort,
      SERVER_PORT: serverPort,
      BAND_DATA_DIR: `.local/e2e-${Date.now()}`,
    },
  },
});
