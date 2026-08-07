import { expect, test } from '@playwright/test';
import { clearWorkoutState, moveToCompletion, openToday, startVisibleWorkout } from './helpers';

test('a downloaded backup restores history, sequence, and exact draft after the guarded import flow', async ({ page }) => {
  await openToday(page);
  await startVisibleWorkout(page);
  await moveToCompletion(page);
  await page.getByRole('button', { name: '确认完成' }).click();
  await expect(page.getByText('累计完成 1 次主训练')).toBeVisible();
  await page.getByRole('link', { name: '返回今日' }).click();

  await page.getByRole('button', { name: '开始本次训练' }).click();
  await expect(page.getByRole('heading', { name: '泡沫轴放松目标区域' })).toBeVisible();
  await page.getByRole('button', { name: '下一项' }).click();
  await expect(page.getByRole('heading', { name: '弹力带过顶绕环' })).toBeVisible();
  await page.getByRole('button', { name: '退出训练' }).click();
  await expect(page.getByRole('button', { name: '继续训练' })).toBeVisible();

  await page.getByRole('link', { name: '历史' }).click();
  await page.getByRole('button', { name: '设置' }).click();
  const exportDownloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出备份' }).click();
  const exportedBackup = await exportDownloadPromise;
  const exportedBackupPath = await exportedBackup.path();
  expect(exportedBackupPath).not.toBeNull();
  await expect(page.getByText('备份已下载。')).toBeVisible();

  await clearWorkoutState(page);
  await page.getByLabel('选择备份文件').setInputFiles({
    name: 'corrupted-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"schemaVersion": 1, "format": "broken"}')
  });
  await expect(page.getByText('无法读取这个备份文件，请选择有效的 JSON 备份。')).toBeVisible();
  await page.getByRole('button', { name: '关闭' }).click();
  await page.getByRole('link', { name: '今日' }).click();
  await expect(page.getByRole('heading', { name: '腿 + 核心' })).toBeVisible();
  await expect(page.getByRole('button', { name: '开始本次训练' })).toBeVisible();
  await page.getByRole('link', { name: '历史' }).click();
  await expect(page.getByText('还没有训练记录。')).toBeVisible();

  await page.getByRole('button', { name: '设置' }).click();
  await page.getByLabel('选择备份文件').setInputFiles(exportedBackupPath!);
  await expect(page.getByText('新增 2')).toBeVisible();
  const preImportDownloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '生成导入前备份' }).click();
  await preImportDownloadPromise;
  await expect(page.getByText('导入前备份已下载，请确认保存后继续。')).toBeVisible();
  await expect(page.getByRole('button', { name: '我已保存备份，继续导入' })).toBeVisible();
  await page.getByRole('button', { name: '我已保存备份，继续导入' }).click();
  await expect(page.getByText('导入完成。')).toBeVisible();
  await page.getByRole('button', { name: '关闭' }).click();

  await expect(page.getByText('累计主训练 1 次')).toBeVisible();
  await expect(page.getByRole('region', { name: '训练记录' }).getByRole('listitem')).toHaveCount(1);
  await page.getByRole('link', { name: '今日' }).click();
  await expect(page.getByRole('heading', { name: '胸 + 肩 + 三头' })).toBeVisible();
  await page.getByRole('button', { name: '继续训练' }).click();
  await expect(page.getByRole('heading', { name: '弹力带过顶绕环' })).toBeVisible();
  await expect(page.getByText(/动作 2 \/ /)).toBeVisible();
});
