import { expect, test } from '@playwright/test';
import { moveToCompletion, startVisibleWorkout } from './helpers';

test('fresh data starts plan 3 at its first preparation step and resumes the exact saved step after page recreation', async ({ context, page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '计划 3：腿 + 核心 + 胸肩手臂' })).toBeVisible();
  await startVisibleWorkout(page);
  await expect(page.getByRole('heading', { name: '泡沫轴腿部放松' })).toBeVisible();

  await page.getByRole('button', { name: '下一项' }).click();
  await page.getByRole('button', { name: '下一项' }).click();
  await expect(page.getByRole('heading', { name: '毛毛虫爬' })).toBeVisible();
  await expect(page.getByText('动作 3 / 7')).toBeVisible();

  await page.close();
  const resumedPage = await context.newPage();
  await resumedPage.goto('/');
  await expect(resumedPage.getByRole('heading', { name: '计划 3：腿 + 核心 + 胸肩手臂' })).toBeVisible();
  await resumedPage.getByRole('button', { name: '继续训练' }).click();
  await expect(resumedPage.getByRole('heading', { name: '毛毛虫爬' })).toBeVisible();
  await expect(resumedPage.getByText('动作 3 / 7')).toBeVisible();
  await moveToCompletion(resumedPage);
  await resumedPage.getByRole('button', { name: '确认完成' }).click();
  await resumedPage.getByRole('link', { name: '返回今日' }).click();
  await expect(resumedPage.getByRole('heading', { name: '计划 2：胸 + 背 + 肩' })).toBeVisible();
});

test('double confirmation stores one main completion, advances to push, and recovery does not advance again', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '计划 3：腿 + 核心 + 胸肩手臂' })).toBeVisible();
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
  await expect(page.getByRole('heading', { name: '计划 2：胸 + 背 + 肩' })).toBeVisible();
  await page.getByRole('link', { name: '历史' }).click();
  await expect(page.getByText('累计主训练 1 次')).toBeVisible();
  await expect(page.getByRole('region', { name: '训练记录' }).getByRole('listitem')).toHaveCount(1);

  await page.getByRole('link', { name: '计划' }).click();
  await page.getByRole('button', { name: '开始恢复训练' }).click();
  await expect(page.getByRole('heading', { name: '背部与肩部泡沫轴放松' })).toBeVisible();
  await moveToCompletion(page);
  await page.getByRole('button', { name: '确认完成' }).click();
  await expect(page.getByText('已记录 1 次恢复训练')).toBeVisible();
  await page.getByRole('link', { name: '返回今日' }).click();

  await expect(page.getByRole('heading', { name: '计划 2：胸 + 背 + 肩' })).toBeVisible();
});
