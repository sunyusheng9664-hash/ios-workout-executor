import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../src/app/routes';
import { ErrorBoundary } from '../src/app/ErrorBoundary';
import { composeWorkout } from '../src/domain/composeWorkout';
import { workoutPlanV6 } from '../src/domain/workoutPlanV6';
import { createWorkoutRepository } from '../src/data/workoutRepository';

const databaseNames: string[] = [];

const repositoryForTest = async () => {
  const name = `app-shell-${crypto.randomUUID()}`;
  databaseNames.push(name);
  return createWorkoutRepository(name);
};

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  await Promise.all(databaseNames.splice(0).map((name) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.addEventListener('success', () => resolve());
    request.addEventListener('error', () => reject(request.error));
  })));
});

describe('AppShell routes', () => {
  it('exposes exactly the three primary tabs', async () => {
    const repository = await repositoryForTest();
    render(
      <MemoryRouter initialEntries={['/plan']}>
        <AppRoutes repository={repository} />
      </MemoryRouter>
    );

    const navigation = screen.getByRole('navigation', { name: '主要导航' });
    expect(Array.from(navigation.querySelectorAll('a')).map((link) => link.textContent)).toEqual(['今日', '计划', '历史']);
  });

  it('keeps workout and exercise detail routes outside the tab shell', async () => {
    const repository = await repositoryForTest();
    await repository.startDraft(composeWorkout(workoutPlanV6.mainSequence[0], workoutPlanV6), '2026-08-07T08:00:00.000Z');
    const workoutView = render(
      <MemoryRouter initialEntries={['/workout']}>
        <AppRoutes repository={repository} />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: '计划 3：腿 + 核心 + 胸肩手臂' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: '主要导航' })).not.toBeInTheDocument();
    workoutView.unmount();

    render(
      <MemoryRouter initialEntries={['/plan/exercises/seated-leg-extension?templateId=plan-3&stepId=plan-3-seated-leg-extension']}>
        <AppRoutes repository={repository} />
      </MemoryRouter>
    );
    expect(screen.getByRole('img', { name: '坐姿腿屈伸动作示意图' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: '主要导航' })).not.toBeInTheDocument();
  });

  it('isolates the entire tab shell while settings is modal', async () => {
    const user = userEvent.setup();
    const repository = await repositoryForTest();
    render(
      <MemoryRouter initialEntries={['/history']}>
        <AppRoutes repository={repository} />
      </MemoryRouter>
    );
    await screen.findByRole('heading', { name: '训练历史' });
    const navigation = screen.getByRole('navigation', { name: '主要导航' });

    await user.click(screen.getByRole('button', { name: '设置' }));

    expect(navigation.closest('[inert]')).not.toBeNull();
    expect(navigation.closest('[aria-hidden="true"]')).not.toBeNull();
  });
});

describe('ErrorBoundary', () => {
  it('offers safe recovery and a backup entry after a render failure', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const Broken = () => { throw new Error('BROKEN_RENDER'); };

    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>
    );

    expect(screen.getByRole('heading', { name: '页面暂时无法打开' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '重新加载' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '打开备份设置' })).toHaveAttribute('href', '/history?settings=1');
    expect(screen.getByText('本地数据没有被清除')).toBeInTheDocument();
  });
});
