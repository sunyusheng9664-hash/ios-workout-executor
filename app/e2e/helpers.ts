import { expect, type Page } from '@playwright/test';
import type { UserSettings, WorkoutDraft, WorkoutRecord, WorkoutSnapshot } from '../src/domain/types';

export const DATABASE_NAME = 'workout-executor';

export async function openToday(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('heading', {
    name: '计划 3：腿 + 核心 + 胸肩手臂',
    exact: true
  })).toBeVisible();
}

export async function startVisibleWorkout(page: Page): Promise<void> {
  await page.getByRole('button', { name: /开始本次训练|继续训练/ }).click();
  await expect(page.getByRole('progressbar', { name: '训练进度' })).toBeVisible();
}

export async function moveToCompletion(page: Page): Promise<void> {
  for (let guard = 0; guard < 30; guard += 1) {
    const action = page.getByRole('button', { name: /^(下一项|填写完成记录)$/ });
    await expect(action).toBeVisible();
    if (await action.textContent() === '填写完成记录') {
      await action.click();
      await expect(page.getByRole('heading', { name: '完成本次训练' })).toBeVisible();
      return;
    }
    await action.click();
  }
  throw new Error('Workout did not reach completion within 30 steps');
}

export async function seedActiveDraft(page: Page, snapshot: WorkoutSnapshot, currentStepIndex = 0): Promise<WorkoutDraft> {
  const now = new Date().toISOString();
  const draft: WorkoutDraft = {
    id: crypto.randomUUID(),
    snapshot,
    startedAt: now,
    currentStepIndex,
    updatedAt: now
  };

  await page.evaluate(async ({ databaseName, value }) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName);
      request.addEventListener('success', () => resolve(request.result));
      request.addEventListener('error', () => reject(request.error));
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('drafts', 'readwrite');
      transaction.objectStore('drafts').put(value, 'active');
      transaction.addEventListener('complete', () => resolve());
      transaction.addEventListener('abort', () => reject(transaction.error));
      transaction.addEventListener('error', () => reject(transaction.error));
    });
    database.close();
  }, { databaseName: DATABASE_NAME, value: draft });

  return draft;
}

export async function clearWorkoutState(page: Page): Promise<void> {
  await page.evaluate(async (databaseName) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName);
      request.addEventListener('success', () => resolve(request.result));
      request.addEventListener('error', () => reject(request.error));
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(['drafts', 'records'], 'readwrite');
      transaction.objectStore('drafts').clear();
      transaction.objectStore('records').clear();
      transaction.addEventListener('complete', () => resolve());
      transaction.addEventListener('abort', () => reject(transaction.error));
      transaction.addEventListener('error', () => reject(transaction.error));
    });
    database.close();
  }, DATABASE_NAME);
}

export interface BrowserWorkoutState {
  draft: WorkoutDraft | null;
  records: WorkoutRecord[];
  settings: UserSettings;
}

export async function readWorkoutState(page: Page): Promise<BrowserWorkoutState> {
  return page.evaluate(async (databaseName) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName);
      request.addEventListener('success', () => resolve(request.result));
      request.addEventListener('error', () => reject(request.error));
    });
    const transaction = database.transaction(['drafts', 'records', 'settings']);
    const read = <T,>(request: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
      request.addEventListener('success', () => resolve(request.result));
      request.addEventListener('error', () => reject(request.error));
    });
    const [draft, records, settings] = await Promise.all([
      read(transaction.objectStore('drafts').get('active')),
      read(transaction.objectStore('records').getAll()),
      read(transaction.objectStore('settings').get('singleton'))
    ]);
    database.close();
    return {
      draft: (draft as WorkoutDraft | undefined) ?? null,
      records: records as WorkoutRecord[],
      settings: settings as UserSettings
    };
  }, DATABASE_NAME);
}

export async function waitForServiceWorkerControl(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  if (!await page.evaluate(() => Boolean(navigator.serviceWorker.controller))) {
    await page.reload();
    await expect(page.getByRole('heading', { name: '训练执行器' })).toBeVisible();
  }
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}
