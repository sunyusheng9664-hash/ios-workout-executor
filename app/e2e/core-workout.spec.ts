import { expect, test } from '@playwright/test';
import { composeWorkout } from '../src/domain/composeWorkout';
import { workoutPlanV5 } from '../src/domain/workoutPlanV5';
import { moveToCompletion, openToday, seedActiveDraft, startVisibleWorkout } from './helpers';

test('fresh data starts legs at the common warmup and resumes the exact saved step after page recreation', async ({ context, page }) => {
  await openToday(page);
  await startVisibleWorkout(page);
  await expect(page.getByRole('heading', { name: '泡沫轴放松目标区域' })).toBeVisible();

  await page.getByRole('button', { name: '下一项' }).click();
  await page.getByRole('button', { name: '下一项' }).click();
  await expect(page.getByRole('heading', { name: '毛毛虫爬' })).toBeVisible();
  await expect(page.getByText('动作 3 / 8')).toBeVisible();

  await page.close();
  const resumedPage = await context.newPage();
  await resumedPage.goto('/');
  await expect(resumedPage.getByRole('heading', { name: '腿 + 核心' })).toBeVisible();
  await resumedPage.getByRole('button', { name: '继续训练' }).click();
  await expect(resumedPage.getByRole('heading', { name: '毛毛虫爬' })).toBeVisible();
  await expect(resumedPage.getByText('动作 3 / 8')).toBeVisible();
});

test('double confirmation stores one main completion, advances to push, and recovery does not advance again', async ({ page }) => {
  await openToday(page);
  await startVisibleWorkout(page);
  await moveToCompletion(page);

  const confirmation = page.getByRole('button', { name: '确认完成' });
  await confirmation.evaluate((button) => {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await expect(page.getByRole('heading', { name: '训练完成' })).toBeVisible();
  await expect(page.getByText('累计完成 1 次主训练')).toHaveCount(1);

  await page.getByRole('link', { name: '返回今日' }).click();
  await expect(page.getByRole('heading', { name: '胸 + 肩 + 三头' })).toBeVisible();
  await page.getByRole('link', { name: '历史' }).click();
  await expect(page.getByText('累计主训练 1 次')).toBeVisible();
  await expect(page.getByRole('region', { name: '训练记录' }).getByRole('listitem')).toHaveCount(1);

  const recoverySnapshot = composeWorkout(workoutPlanV5.auxiliary[0], workoutPlanV5);
  await seedActiveDraft(page, recoverySnapshot);
  await page.goto('/workout');
  await expect(page.getByRole('heading', { name: '泡沫轴放松目标区域' })).toBeVisible();
  await moveToCompletion(page);
  await page.getByRole('button', { name: '确认完成' }).click();
  await expect(page.getByText('已记录 1 次恢复训练')).toBeVisible();
  await page.getByRole('link', { name: '返回今日' }).click();

  await expect(page.getByRole('heading', { name: '胸 + 肩 + 三头' })).toBeVisible();
});
