import { defineConfig } from '@playwright/test';
import { randomUUID } from 'node:crypto';

delete process.env.NO_COLOR;
delete process.env.WORKOUT_E2E_TEMP_ROOT;
delete process.env.WORKOUT_E2E_DIST_DIR;

const inheritedRunToken = process.env.TEST_WORKER_INDEX === undefined
  ? undefined
  : process.env.WORKOUT_E2E_RUN_TOKEN;
const runToken = inheritedRunToken ?? randomUUID();
process.env.WORKOUT_E2E_RUN_TOKEN = runToken;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: {
    timeout: 10_000
  },
  reporter: 'line',
  outputDir: 'test-results',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    browserName: 'chromium',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    hasTouch: true,
    isMobile: true,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off'
  },
  webServer: {
    command: process.platform === 'win32'
      ? 'node e2e/production-server.js'
      : 'exec node e2e/production-server.js',
    env: {
      ...process.env,
      WORKOUT_E2E_RUN_TOKEN: runToken
    },
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    timeout: 120_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 }
  }
});
