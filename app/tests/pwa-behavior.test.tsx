import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from '../src/app/AppShell';
import { AppRoutes } from '../src/app/routes';
import { createWorkoutRepository } from '../src/data/workoutRepository';
import { composeWorkout } from '../src/domain/composeWorkout';
import type { WorkoutRepository } from '../src/domain/types';
import { workoutPlanV6 } from '../src/domain/workoutPlanV6';
import {
  createPwaController,
  type PwaController,
  type ServiceWorkerRegistrationOptions
} from '../src/pwa/registerServiceWorker';

const databaseNames: string[] = [];
const controllers: PwaController[] = [];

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

const registrationHarness = (
  providedUpdateSW?: ReturnType<typeof vi.fn>,
  providedReloadPage?: ReturnType<typeof vi.fn>
) => {
  let callbacks: ServiceWorkerRegistrationOptions | null = null;
  const updateSW = providedUpdateSW ?? vi.fn(async (_reloadPage?: boolean) => undefined);
  const registerSW = vi.fn((options: ServiceWorkerRegistrationOptions) => {
    callbacks = options;
    return updateSW;
  });
  const reloadPage = providedReloadPage ?? vi.fn();
  const controller = createPwaController({ reloadPage });
  controllers.push(controller);
  controller.register(registerSW);
  return {
    controller,
    updateSW,
    reloadPage,
    registerSW,
    offlineReady: () => callbacks?.onOfflineReady(),
    needRefresh: () => callbacks?.onNeedRefresh(),
    needReload: () => callbacks?.onNeedReload?.()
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

const renderTodayShell = (repository: WorkoutRepository, controller: PwaController) =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <AppRoutes
        repository={repository}
        now={() => new Date('2026-08-07T08:00:00.000Z')}
        pwaController={controller}
      />
    </MemoryRouter>
  );

beforeEach(() => {
  setStandalone(false);
  setOnline(true);
});

afterEach(async () => {
  cleanup();
  controllers.splice(0).forEach((controller) => controller.dispose());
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

    expect(harness.registerSW).toHaveBeenCalledWith(expect.objectContaining({
      immediate: true,
      onNeedReload: expect.any(Function)
    }));
    harness.needRefresh();

    expect(await screen.findByText('发现新版本')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: '立即更新' })).toBeEnabled();
    expect(harness.updateSW).not.toHaveBeenCalled();
  });

  it('does not offer immediate refresh while an active workout exists', async () => {
    const repository = await repositoryForTest();
    await repository.startDraft(
      composeWorkout(workoutPlanV6.mainSequence[0], workoutPlanV6),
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
      composeWorkout(workoutPlanV6.mainSequence[0], workoutPlanV6),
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

  it('blocks a real workout start after the updater accepts and before controlling arrives', async () => {
    const repository = await repositoryForTest();
    const harness = registrationHarness();
    const user = userEvent.setup();
    renderTodayShell(repository, harness.controller);
    await screen.findByRole('button', { name: '开始本次训练' });
    harness.needRefresh();

    await user.click(await screen.findByRole('button', { name: '立即更新' }));
    await waitFor(() => expect(harness.updateSW).toHaveBeenCalledTimes(1));
    const blockedStart = screen.getAllByRole('button', { name: '等待安全更新…' })
      .find((button) => button.classList.contains('primary-action'));
    expect(blockedStart).toBeDisabled();
    await user.click(blockedStart!);

    await expect(repository.getActiveDraft()).resolves.toBeNull();
    expect(screen.getByRole('heading', { name: '计划 3：腿 + 核心 + 胸肩手臂' })).toBeInTheDocument();
    expect(harness.reloadPage).not.toHaveBeenCalled();
  });

  it('does not send a second update while the first accepted update is waiting to control', async () => {
    const repository = await repositoryForTest();
    const harness = registrationHarness();
    const user = userEvent.setup();
    renderShell(repository, harness.controller);
    harness.needRefresh();
    const update = await screen.findByRole('button', { name: '立即更新' });

    await user.click(update);
    await user.click(update);

    expect(harness.updateSW).toHaveBeenCalledTimes(1);
  });

  it('offers an explicit safe reload if controlling never arrives and rechecks the draft first', async () => {
    const repository = await repositoryForTest();
    const harness = registrationHarness();
    const user = userEvent.setup();
    const view = renderShell(repository, harness.controller);
    harness.needRefresh();
    await user.click(await screen.findByRole('button', { name: '立即更新' }));
    const manualReload = await screen.findByRole('button', { name: '重新载入应用' });
    const draft = await repository.startDraft(
      composeWorkout(workoutPlanV6.mainSequence[0], workoutPlanV6),
      '2026-08-07T08:00:00.000Z'
    );

    await user.click(manualReload);

    expect(await screen.findByRole('button', { name: '完成训练后更新' })).toBeDisabled();
    expect(harness.reloadPage).not.toHaveBeenCalled();

    await repository.completeDraft(draft.id, [], null, '2026-08-07T09:00:00.000Z');
    view.unmount();
    renderShell(repository, harness.controller);
    await user.click(await screen.findByRole('button', { name: '重新载入应用' }));
    expect(harness.reloadPage).toHaveBeenCalledTimes(1);
  });

  it('starts an accepted reload at most once', () => {
    const harness = registrationHarness();
    harness.needReload();

    harness.controller.reloadPage();
    harness.controller.reloadPage();

    expect(harness.reloadPage).toHaveBeenCalledTimes(1);
  });

  it('allows an accepted reload to be retried if navigation throws synchronously', () => {
    const reloadPage = vi.fn()
      .mockImplementationOnce(() => { throw new Error('RELOAD_FAILED'); })
      .mockImplementationOnce(() => undefined);
    const harness = registrationHarness(undefined, reloadPage);
    harness.needReload();

    expect(() => harness.controller.reloadPage()).toThrow('RELOAD_FAILED');
    expect(() => harness.controller.reloadPage()).not.toThrow();

    expect(reloadPage).toHaveBeenCalledTimes(2);
  });

  it('checks the final draft state on controlling and defers reload until training completes', async () => {
    const repository = await repositoryForTest();
    const harness = registrationHarness();
    const user = userEvent.setup();
    const view = renderShell(repository, harness.controller);
    harness.needRefresh();
    await user.click(await screen.findByRole('button', { name: '立即更新' }));
    const draft = await repository.startDraft(
      composeWorkout(workoutPlanV6.mainSequence[0], workoutPlanV6),
      '2026-08-07T08:00:00.000Z'
    );

    harness.needReload();

    expect(await screen.findByRole('button', { name: '完成训练后更新' })).toBeDisabled();
    expect(harness.reloadPage).not.toHaveBeenCalled();

    await repository.completeDraft(draft.id, [], null, '2026-08-07T09:00:00.000Z');
    view.unmount();
    renderShell(repository, harness.controller);
    await waitFor(() => expect(harness.reloadPage).toHaveBeenCalledTimes(1));
  });

  it('keeps an existing workout resumable while a controlling update waits', async () => {
    const repository = await repositoryForTest();
    await repository.startDraft(
      composeWorkout(workoutPlanV6.mainSequence[0], workoutPlanV6),
      '2026-08-07T08:00:00.000Z'
    );
    const harness = registrationHarness();
    const user = userEvent.setup();
    harness.needReload();
    renderTodayShell(repository, harness.controller);

    const resume = await screen.findByRole('button', { name: '继续训练' });
    expect(resume).toBeEnabled();
    await user.click(resume);

    expect(await screen.findByRole('heading', { name: '腿部泡沫轴放松' })).toBeInTheDocument();
    await expect(repository.getActiveDraft()).resolves.not.toBeNull();
    expect(harness.reloadPage).not.toHaveBeenCalled();
  });

  it('releases the global update gate when sending the update fails', async () => {
    const repository = await repositoryForTest();
    const updateSW = vi.fn(async () => { throw new Error('UPDATE_FAILED'); });
    const harness = registrationHarness(updateSW);
    const user = userEvent.setup();
    renderTodayShell(repository, harness.controller);
    await screen.findByRole('button', { name: '开始本次训练' });
    harness.needRefresh();

    await user.click(await screen.findByRole('button', { name: '立即更新' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('无法确认训练状态，请稍后重试');
    const start = screen.getByRole('button', { name: '开始本次训练' });
    expect(start).toBeEnabled();
    await user.click(start);
    await expect(repository.getActiveDraft()).resolves.not.toBeNull();
  });

  it('removes its browser connectivity listeners when disposed', () => {
    const harness = registrationHarness();
    harness.controller.dispose();

    window.dispatchEvent(new Event('offline'));
    harness.needRefresh();
    harness.offlineReady();

    expect(harness.controller.getSnapshot().online).toBe(true);
    expect(harness.controller.getSnapshot().needRefresh).toBe(false);
    expect(harness.controller.getSnapshot().offlineReady).toBe(false);
  });
});
