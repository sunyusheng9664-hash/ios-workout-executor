import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, test } from '@playwright/test';
import { openToday, startVisibleWorkout, waitForServiceWorkerControl } from './helpers';

const servedDist = process.env.WORKOUT_E2E_DIST_DIR;
if (!servedDist) throw new Error('WORKOUT_E2E_DIST_DIR_NOT_CONFIGURED');
const workspaceServiceWorkerPath = resolve(process.cwd(), 'dist/sw.js');
const servedServiceWorkerPath = join(servedDist, 'sw.js');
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
    await page.getByRole('link', { name: '徒手深蹲' }).click();
    const image = page.getByRole('img', { name: '徒手深蹲动作示意图' });
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  } finally {
    await context.setOffline(false);
  }
});

test('a real waiting service worker defers reload while a draft stays resumable', async ({ page }) => {
  expect(resolve(servedDist)).not.toBe(resolve(process.cwd(), 'dist'));
  const pathWithinTemporaryRoot = relative(resolve(tmpdir()), resolve(servedDist));
  expect(isAbsolute(pathWithinTemporaryRoot) || pathWithinTemporaryRoot.startsWith('..')).toBe(false);
  await openToday(page);
  await waitForServiceWorkerControl(page);
  await startVisibleWorkout(page);
  await expect(page.getByRole('heading', { name: '泡沫轴放松目标区域' })).toBeVisible();
  await page.getByRole('button', { name: '退出训练' }).click();
  await expect(page.getByRole('button', { name: '继续训练' })).toBeVisible();

  const workspaceHash = await digest(workspaceServiceWorkerPath);
  const originalServedWorker = await readFile(servedServiceWorkerPath, 'utf8');
  expect(await digest(servedServiceWorkerPath)).toBe(workspaceHash);
  try {
    await writeFile(servedServiceWorkerPath, `${originalServedWorker}\n// e2e-update-${Date.now()}\n`, 'utf8');
    expect(await digest(servedServiceWorkerPath)).not.toBe(workspaceHash);
    expect(await digest(workspaceServiceWorkerPath)).toBe(workspaceHash);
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
    await expect(page.getByRole('heading', { name: '泡沫轴放松目标区域' })).toBeVisible();
    await expect(page).toHaveURL(/\/workout$/);
  } finally {
    await writeFile(servedServiceWorkerPath, originalServedWorker, 'utf8');
    expect(await digest(workspaceServiceWorkerPath)).toBe(workspaceHash);
  }
});
