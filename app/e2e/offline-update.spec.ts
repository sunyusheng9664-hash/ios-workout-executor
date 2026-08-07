import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { openToday, startVisibleWorkout, waitForServiceWorkerControl } from './helpers';

const serviceWorkerPath = fileURLToPath(new URL('../dist/sw.js', import.meta.url));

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
  await openToday(page);
  await waitForServiceWorkerControl(page);
  await startVisibleWorkout(page);
  await expect(page.getByRole('heading', { name: '泡沫轴放松目标区域' })).toBeVisible();
  await page.getByRole('button', { name: '退出训练' }).click();
  await expect(page.getByRole('button', { name: '继续训练' })).toBeVisible();

  const originalServiceWorker = await readFile(serviceWorkerPath, 'utf8');
  try {
    await writeFile(serviceWorkerPath, `${originalServiceWorker}\n// e2e-update-${Date.now()}\n`, 'utf8');
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await registration.update();
    });

    await expect(page.getByText('发现新版本')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: '完成训练后更新' })).toBeDisabled();
    const resume = page.getByRole('button', { name: '继续训练' });
    await expect(resume).toBeEnabled();
    await resume.click();
    await expect(page.getByRole('heading', { name: '泡沫轴放松目标区域' })).toBeVisible();
    await expect(page).toHaveURL(/\/workout$/);
  } finally {
    await writeFile(serviceWorkerPath, originalServiceWorker, 'utf8');
  }
});
