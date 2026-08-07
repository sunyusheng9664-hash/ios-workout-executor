import { defineConfig } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { basename, dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

delete process.env.NO_COLOR;

const temporaryRootName = /^workout-executor-e2e-\d+-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const inheritedTemporaryRoot = process.env.WORKOUT_E2E_TEMP_ROOT;
if (inheritedTemporaryRoot) {
  const resolvedInheritedRoot = resolve(inheritedTemporaryRoot);
  if (dirname(resolvedInheritedRoot) !== resolve(tmpdir()) || !temporaryRootName.test(basename(resolvedInheritedRoot))) {
    throw new Error('UNSAFE_E2E_TEMP_ROOT');
  }
}
const temporaryRoot = inheritedTemporaryRoot
  ?? join(tmpdir(), `workout-executor-e2e-${process.pid}-${randomUUID()}`);
const servedDist = join(temporaryRoot, 'dist');
process.env.WORKOUT_E2E_TEMP_ROOT = temporaryRoot;
process.env.WORKOUT_E2E_DIST_DIR = servedDist;

export default defineConfig({
  testDir: './e2e',
  globalTeardown: './e2e/global-teardown.js',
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
    command: 'node e2e/production-server.js',
    env: {
      ...process.env,
      WORKOUT_E2E_TEMP_ROOT: temporaryRoot,
      WORKOUT_E2E_DIST_DIR: servedDist
    },
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    timeout: 120_000
  }
});
