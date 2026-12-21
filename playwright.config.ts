import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 45000,
  expect: { timeout: 10000 },
  use: {
    baseURL: 'http://127.0.0.1:5174',
    trace: 'retain-on-failure',
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
  },
  projects: [
    { name: 'mobile-chromium', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
  ],
  webServer: {
    command: 'node scripts/dev.mjs',
    url: 'http://127.0.0.1:5174',
    timeout: 120000,
    reuseExistingServer: false,
    env: {
      BAND_E2E: 'true',
      WEB_PORT: '5174',
      SERVER_PORT: '4011',
      BAND_DATA_DIR: `.local/e2e-${Date.now()}`,
    },
  },
});
