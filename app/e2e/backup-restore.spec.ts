import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { clearWorkoutState, moveToCompletion, openToday, readWorkoutState, startVisibleWorkout } from './helpers';

test('a readable browser download plus explicit user confirmation restores the exact protected state', async ({ page }) => {
  await openToday(page);
  await page.getByRole('button', { name: '不再提示' }).click();
  await startVisibleWorkout(page);
  await moveToCompletion(page);
  await page.getByRole('button', { name: '确认完成' }).click();
  await expect(page.getByText('累计完成 1 次主训练')).toBeVisible();
  await page.getByRole('link', { name: '返回今日' }).click();

  await page.getByRole('button', { name: '开始本次训练' }).click();
  await expect(page.getByRole('heading', { name: '背阔肌泡沫轴放松' })).toBeVisible();
  await page.getByRole('button', { name: '下一项' }).click();
  await expect(page.getByRole('heading', { name: '俯卧交替抬手抬腿' })).toBeVisible();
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

  const protectedState = await readWorkoutState(page);
  expect(protectedState.records).toHaveLength(1);
  expect(protectedState.draft).toMatchObject({
    currentStepIndex: 1,
    snapshot: { templateId: 'plan-2' }
  });
  expect(protectedState.settings).toMatchObject({
    installHelpDismissed: true,
    lastBackupAt: expect.any(String)
  });

  await page.getByLabel('选择备份文件').setInputFiles({
    name: 'corrupted-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"schemaVersion": 1, "format": "broken"}')
  });
  await expect(page.getByText('无法读取这个备份文件，请选择有效的 JSON 备份。')).toBeVisible();
  expect(await readWorkoutState(page)).toEqual(protectedState);
  await page.getByRole('button', { name: '关闭' }).click();
  await page.getByRole('link', { name: '今日' }).click();
  await expect(page.getByRole('heading', { name: '计划 2：胸 + 背 + 肩' })).toBeVisible();
  await page.getByRole('button', { name: '继续训练' }).click();
  await expect(page.getByRole('heading', { name: '俯卧交替抬手抬腿' })).toBeVisible();
  await expect(page.getByText(/动作 2 \/ /)).toBeVisible();
  await page.getByRole('button', { name: '退出训练' }).click();
  await page.getByRole('link', { name: '历史' }).click();
  await expect(page.getByText('累计主训练 1 次')).toBeVisible();

  await page.getByRole('button', { name: '设置' }).click();
  await clearWorkoutState(page);
  const beforeValidImport = await readWorkoutState(page);
  expect(beforeValidImport).toMatchObject({
    draft: null,
    records: [],
    settings: {
      installHelpDismissed: true,
      lastBackupAt: expect.any(String)
    }
  });
  await page.getByLabel('选择备份文件').setInputFiles(exportedBackupPath!);
  await expect(page.getByText('新增 2')).toBeVisible();
  await expect(page.getByRole('button', { name: '我已保存备份，继续导入' })).toHaveCount(0);
  expect(await readWorkoutState(page)).toEqual(beforeValidImport);

  const secondConfirmation = page.getByRole('button', { name: '我已保存备份，继续导入' });
  const preImportDownloadPromise = page.waitForEvent('download');
  const firstGate = Promise.race([
    preImportDownloadPromise.then(() => 'download'),
    secondConfirmation.waitFor({ state: 'visible' }).then(() => 'confirmation')
  ]);
  await page.getByRole('button', { name: '生成导入前备份' }).click();
  expect(await firstGate).toBe('download');
  const preImportDownload = await preImportDownloadPromise;
  expect(preImportDownload.suggestedFilename()).toMatch(/^workout-executor-backup-.*\.json$/);
  const preImportPath = await preImportDownload.path();
  expect(preImportPath).not.toBeNull();
  expect(JSON.parse(await readFile(preImportPath!, 'utf8'))).toMatchObject({
    format: 'workout-executor-backup',
    schemaVersion: 1
  });
  await expect(page.getByText('导入前备份已下载，请确认保存后继续。')).toBeVisible();
  await expect(secondConfirmation).toBeVisible();
  expect(await readWorkoutState(page)).toEqual(beforeValidImport);

  await secondConfirmation.click();
  await expect(page.getByText('导入完成。')).toBeVisible();
  const afterImport = await readWorkoutState(page);
  expect(afterImport.records).toEqual(protectedState.records);
  expect(afterImport.draft).toEqual(protectedState.draft);
  expect(afterImport.settings).toMatchObject({
    installHelpDismissed: true,
    lastBackupAt: expect.any(String)
  });
  await page.getByRole('button', { name: '关闭' }).click();

  await expect(page.getByText('累计主训练 1 次')).toBeVisible();
  await expect(page.getByRole('region', { name: '训练记录' }).getByRole('listitem')).toHaveCount(1);
  await page.getByRole('link', { name: '今日' }).click();
  await expect(page.getByRole('heading', { name: '计划 2：胸 + 背 + 肩' })).toBeVisible();
  await page.getByRole('button', { name: '继续训练' }).click();
  await expect(page.getByRole('heading', { name: '俯卧交替抬手抬腿' })).toBeVisible();
  await expect(page.getByText(/动作 2 \/ /)).toBeVisible();
});
