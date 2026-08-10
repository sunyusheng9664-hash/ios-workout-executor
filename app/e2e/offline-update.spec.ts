import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { openToday, startVisibleWorkout, waitForServiceWorkerControl } from './helpers';
import { readOwnedRun } from './production-server.js';

const runToken = process.env.WORKOUT_E2E_RUN_TOKEN;
if (!runToken) throw new Error('WORKOUT_E2E_RUN_TOKEN_NOT_CONFIGURED');
const digest = async (path: string): Promise<string> =>
  createHash('sha256').update(await readFile(path)).digest('hex');

test('the production service worker keeps the shell, plan, and exercise image usable offline', async ({ context, page }) => {
  await openToday(page);
  await waitForServiceWorkerControl(page);
  await page.goto('/plan');
  await expect(page.getByRole('heading', { name: '训练计划' })).toBeVisible();

  try {
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: '训练执行器' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '训练计划' })).toBeVisible();
    await page.getByRole('link', { name: '泡沫轴腿部放松' }).click();
    const image = page.getByRole('img', { name: '泡沫轴腿部放松动作示意图' });
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  } finally {
    await context.setOffline(false);
  }
});

test('a real waiting service worker defers reload while a draft stays resumable', async ({ page }) => {
  const owner = await readOwnedRun(runToken);
  const builtServiceWorkerPath = join(owner.buildDist, 'sw.js');
  const servedServiceWorkerPath = join(owner.servedDist, 'sw.js');
  await openToday(page);
  await waitForServiceWorkerControl(page);
  await startVisibleWorkout(page);
  await expect(page.getByRole('heading', { name: '泡沫轴腿部放松' })).toBeVisible();
  await page.getByRole('button', { name: '退出训练' }).click();
  await expect(page.getByRole('button', { name: '继续训练' })).toBeVisible();

  const buildHash = await digest(builtServiceWorkerPath);
  const originalServedWorker = await readFile(servedServiceWorkerPath, 'utf8');
  expect(await digest(servedServiceWorkerPath)).toBe(buildHash);
  try {
    await writeFile(servedServiceWorkerPath, `${originalServedWorker}\n// e2e-update-${Date.now()}\n`, 'utf8');
    expect(await digest(servedServiceWorkerPath)).not.toBe(buildHash);
    expect(await digest(builtServiceWorkerPath)).toBe(buildHash);
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await registration.update();
    });

    await expect.poll(() => page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return registration.waiting?.state ?? null;
    }), { timeout: 20_000 }).toBe('installed');
    await expect(page.getByText('发现新版本')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: '完成训练后更新' })).toBeDisabled();
    const resume = page.getByRole('button', { name: '继续训练' });
    await expect(resume).toBeEnabled();
    await resume.click();
    await expect(page.getByRole('heading', { name: '泡沫轴腿部放松' })).toBeVisible();
    await expect(page).toHaveURL(/\/workout$/);
  } finally {
    await writeFile(servedServiceWorkerPath, originalServedWorker, 'utf8');
    expect(await digest(builtServiceWorkerPath)).toBe(buildHash);
  }
});
