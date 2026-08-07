import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from '../src/app/AppShell';
import { createWorkoutRepository } from '../src/data/workoutRepository';
import { composeWorkout } from '../src/domain/composeWorkout';
import type { WorkoutRepository } from '../src/domain/types';
import { workoutPlanV5 } from '../src/domain/workoutPlanV5';
import {
  createPwaController,
  type PwaController,
  type ServiceWorkerRegistrationOptions
} from '../src/pwa/registerServiceWorker';

const databaseNames: string[] = [];

const deleteDatabase = (name: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.addEventListener('success', () => resolve());
    request.addEventListener('error', () => reject(request.error));
  });

const repositoryForTest = async (): Promise<WorkoutRepository> => {
  const name = `pwa-behavior-${crypto.randomUUID()}`;
  databaseNames.push(name);
  return createWorkoutRepository(name);
};

const setStandalone = (displayMode: boolean, navigatorFlag = false) => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn().mockReturnValue({
      matches: displayMode,
      media: '(display-mode: standalone)',
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    })
  });
  Object.defineProperty(navigator, 'standalone', { configurable: true, value: navigatorFlag });
};

const setOnline = (online: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: online });
};

const registrationHarness = () => {
  let callbacks: ServiceWorkerRegistrationOptions | null = null;
  const updateSW = vi.fn(async (_reloadPage?: boolean) => undefined);
  const registerSW = vi.fn((options: ServiceWorkerRegistrationOptions) => {
    callbacks = options;
    return updateSW;
  });
  const controller = createPwaController();
  controller.register(registerSW);
  return {
    controller,
    updateSW,
    registerSW,
    offlineReady: () => callbacks?.onOfflineReady(),
    needRefresh: () => callbacks?.onNeedRefresh()
  };
};

const renderShell = (repository: WorkoutRepository, controller: PwaController) =>
  render(
    <MemoryRouter>
      <Routes>
        <Route element={<AppShell repository={repository} pwaController={controller} />}>
          <Route index element={<p>训练首页</p>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  setStandalone(false);
  setOnline(true);
});

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  delete (navigator as Navigator & { standalone?: boolean }).standalone;
  await Promise.all(databaseNames.splice(0).map(deleteDatabase));
});

describe('installation help', () => {
  it('shows the Safari Add to Home Screen steps outside standalone mode', async () => {
    const repository = await repositoryForTest();
    const { controller } = registrationHarness();

    renderShell(repository, controller);

    expect(await screen.findByText('分享→添加到主屏幕→作为 Web App 打开')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '不再提示' })).toBeInTheDocument();
  });

  it.each([
    ['display mode', true, false],
    ['iOS navigator flag', false, true]
  ])('hides the instructions in standalone mode detected from %s', async (_label, displayMode, navigatorFlag) => {
    setStandalone(displayMode, navigatorFlag);
    const repository = await repositoryForTest();
    const harness = registrationHarness();

    renderShell(repository, harness.controller);
    harness.offlineReady();

    expect(await screen.findByText('已可离线使用')).toBeInTheDocument();
    expect(screen.queryByText('分享→添加到主屏幕→作为 Web App 打开')).not.toBeInTheDocument();
  });

  it('persists dismissal without blocking the rest of the app', async () => {
    const repository = await repositoryForTest();
    const { controller } = registrationHarness();
    const user = userEvent.setup();
    renderShell(repository, controller);

    await user.click(await screen.findByRole('button', { name: '不再提示' }));

    await waitFor(() => expect(screen.queryByText('分享→添加到主屏幕→作为 Web App 打开')).not.toBeInTheDocument());
    await expect(repository.getSettings()).resolves.toMatchObject({ installHelpDismissed: true });
    expect(screen.getByText('训练首页')).toBeInTheDocument();
  });

  it('keeps a recoverable prompt when dismissal persistence fails', async () => {
    const repository = await repositoryForTest();
    const saveSettings = vi.fn<WorkoutRepository['saveSettings']>()
      .mockRejectedValueOnce(new Error('WRITE_FAILED'))
      .mockImplementation((settings) => repository.saveSettings(settings));
    const failingRepository: WorkoutRepository = { ...repository, saveSettings };
    const { controller } = registrationHarness();
    const user = userEvent.setup();
    renderShell(failingRepository, controller);

    await user.click(await screen.findByRole('button', { name: '不再提示' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('未能保存关闭状态，请重试');
    expect(screen.getByText('分享→添加到主屏幕→作为 Web App 打开')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '不再提示' }));
    await expect(repository.getSettings()).resolves.toMatchObject({ installHelpDismissed: true });
  });
});

describe('offline and safe update state', () => {
  it('requires an online initialization until the service worker reports offline readiness', async () => {
    setOnline(false);
    const repository = await repositoryForTest();
    const harness = registrationHarness();
    renderShell(repository, harness.controller);

    expect(screen.getByRole('status')).toHaveTextContent('需要先联网完成初始化');

    harness.offlineReady();

    expect(await screen.findByText('已可离线使用')).toBeInTheDocument();
    expect(screen.queryByText('需要先联网完成初始化')).not.toBeInTheDocument();
  });

  it('registers immediately and announces a user-controlled update', async () => {
    const repository = await repositoryForTest();
    const harness = registrationHarness();
    renderShell(repository, harness.controller);

    expect(harness.registerSW).toHaveBeenCalledWith(expect.objectContaining({ immediate: true }));
    harness.needRefresh();

    expect(await screen.findByText('发现新版本')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: '立即更新' })).toBeEnabled();
    expect(harness.updateSW).not.toHaveBeenCalled();
  });

  it('does not offer immediate refresh while an active workout exists', async () => {
    const repository = await repositoryForTest();
    await repository.startDraft(
      composeWorkout(workoutPlanV5.mainSequence[0], workoutPlanV5),
      '2026-08-07T08:00:00.000Z'
    );
    const harness = registrationHarness();
    renderShell(repository, harness.controller);

    harness.needRefresh();

    expect(await screen.findByRole('button', { name: '完成训练后更新' })).toBeDisabled();
    expect(harness.updateSW).not.toHaveBeenCalled();
  });

  it('rechecks the active draft at click time and refuses to interrupt a newly started workout', async () => {
    const repository = await repositoryForTest();
    const harness = registrationHarness();
    const user = userEvent.setup();
    renderShell(repository, harness.controller);
    harness.needRefresh();
    const updateButton = await screen.findByRole('button', { name: '立即更新' });
    await repository.startDraft(
      composeWorkout(workoutPlanV5.mainSequence[0], workoutPlanV5),
      '2026-08-07T08:00:00.000Z'
    );

    await user.click(updateButton);

    expect(await screen.findByRole('button', { name: '完成训练后更新' })).toBeDisabled();
    expect(harness.updateSW).not.toHaveBeenCalled();
  });

  it('refreshes only after a click confirms there is no active draft', async () => {
    const repository = await repositoryForTest();
    const harness = registrationHarness();
    const user = userEvent.setup();
    renderShell(repository, harness.controller);
    harness.needRefresh();

    await user.click(await screen.findByRole('button', { name: '立即更新' }));

    await waitFor(() => expect(harness.updateSW).toHaveBeenCalledWith(true));
  });

  it('recovers from an initial draft check failure without weakening the click-time check', async () => {
    const repository = await repositoryForTest();
    const getActiveDraft = vi.fn<WorkoutRepository['getActiveDraft']>()
      .mockRejectedValueOnce(new Error('READ_FAILED'))
      .mockResolvedValue(null);
    const recoveringRepository: WorkoutRepository = { ...repository, getActiveDraft };
    const harness = registrationHarness();
    const user = userEvent.setup();
    renderShell(recoveringRepository, harness.controller);
    harness.needRefresh();

    expect(await screen.findByRole('alert')).toHaveTextContent('无法确认训练状态，请稍后重试');
    await user.click(screen.getByRole('button', { name: '重新确认' }));
    expect(await screen.findByRole('button', { name: '立即更新' })).toBeEnabled();
    expect(harness.updateSW).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: '立即更新' }));
    await waitFor(() => expect(harness.updateSW).toHaveBeenCalledWith(true));
    expect(getActiveDraft).toHaveBeenCalledTimes(3);
  });
});
