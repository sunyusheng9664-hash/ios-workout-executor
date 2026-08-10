import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { TodayPage } from '../src/features/today/TodayPage';
import { composeWorkout } from '../src/domain/composeWorkout';
import { workoutPlanV6 } from '../src/domain/workoutPlanV6';
import { createWorkoutRepository } from '../src/data/workoutRepository';
import type { WorkoutDraft, WorkoutRepository } from '../src/domain/types';

const databaseNames: string[] = [];

const repositoryForTest = async () => {
  const name = `today-page-${crypto.randomUUID()}`;
  databaseNames.push(name);
  return createWorkoutRepository(name);
};

afterEach(async () => {
  cleanup();
  await Promise.all(databaseNames.splice(0).map((name) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.addEventListener('success', () => resolve());
    request.addEventListener('error', () => reject(request.error));
  })));
});

const renderPage = async (repository: Awaited<ReturnType<typeof repositoryForTest>>) => {
  render(
    <MemoryRouter>
      <TodayPage repository={repository} now={() => new Date('2026-08-07T08:00:00.000Z')} />
    </MemoryRouter>
  );
  await screen.findByRole('heading', { name: '腿 + 核心' });
};

describe('TodayPage', () => {
  it('shows the first main workout with warmups before formal actions', async () => {
    const repository = await repositoryForTest();

    await renderPage(repository);

    expect(within(screen.getByRole('region', { name: '上次训练' })).getByText('还没有完成记录')).toBeInTheDocument();
    const preview = screen.getByRole('region', { name: '本次训练内容' });
    const warmup = within(preview).getByText('泡沫轴放松目标区域');
    const formal = within(preview).getByText('徒手深蹲');
    expect(warmup.compareDocumentPosition(formal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('button', { name: '开始本次训练' })).toBeInTheDocument();
  });

  it('offers to continue an active draft', async () => {
    const repository = await repositoryForTest();
    await repository.startDraft(composeWorkout(workoutPlanV6.mainSequence[0], workoutPlanV6), '2026-08-07T07:00:00.000Z');

    await renderPage(repository);

    expect(screen.getByRole('button', { name: '继续训练' })).toBeInTheDocument();
  });

  it('shows the last completed workout and advances the main sequence', async () => {
    const repository = await repositoryForTest();
    const draft = await repository.startDraft(
      composeWorkout(workoutPlanV6.mainSequence[0], workoutPlanV6),
      '2026-08-06T07:00:00.000Z'
    );
    await repository.completeDraft(draft.id, [], null, '2026-08-06T08:00:00.000Z');

    render(
      <MemoryRouter>
        <TodayPage repository={repository} now={() => new Date('2026-08-07T08:00:00.000Z')} />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: '胸 + 肩 + 三头' })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: '上次训练' })).getByText('腿 + 核心')).toBeInTheDocument();
  });

  it('counts only completed main workouts in the current local week', async () => {
    const repository = await repositoryForTest();
    const mainDraft = await repository.startDraft(
      composeWorkout(workoutPlanV6.mainSequence[0], workoutPlanV6),
      '2026-08-04T07:00:00.000Z'
    );
    await repository.completeDraft(mainDraft.id, [], null, '2026-08-04T08:00:00.000Z');
    const auxiliaryDraft = await repository.startDraft(
      composeWorkout(workoutPlanV6.auxiliary[1], workoutPlanV6),
      '2026-08-05T07:00:00.000Z'
    );
    await repository.completeDraft(auxiliaryDraft.id, [], null, '2026-08-05T08:00:00.000Z');

    render(
      <MemoryRouter>
        <TodayPage repository={repository} now={() => new Date('2026-08-07T08:00:00.000Z')} />
      </MemoryRouter>
    );

    expect(await screen.findByText('1/4')).toBeInTheDocument();
  });

  it('disables start immediately and navigates only after the draft is durable', async () => {
    const user = userEvent.setup();
    const repository = await repositoryForTest();
    let startCalls = 0;
    let resolveStart!: (draft: WorkoutDraft) => void;
    const startResult = new Promise<WorkoutDraft>((resolve) => { resolveStart = resolve; });
    const controlledRepository: WorkoutRepository = {
      ...repository,
      startDraft: () => {
        startCalls += 1;
        return startResult;
      }
    };

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<TodayPage repository={controlledRepository} now={() => new Date('2026-08-07T08:00:00.000Z')} />} />
          <Route path="/workout" element={<h1>训练页面</h1>} />
        </Routes>
      </MemoryRouter>
    );

    const start = await screen.findByRole('button', { name: '开始本次训练' });
    await user.click(start);
    expect(start).toBeDisabled();
    expect(screen.queryByRole('heading', { name: '训练页面' })).not.toBeInTheDocument();
    await user.click(start);
    expect(startCalls).toBe(1);

    const snapshot = composeWorkout(workoutPlanV6.mainSequence[0], workoutPlanV6);
    await act(async () => {
      resolveStart({
        id: 'd6af0ff3-1a1c-4cc2-9b03-99dcc0995b60',
        snapshot,
        startedAt: '2026-08-07T08:00:00.000Z',
        currentStepIndex: 0,
        updatedAt: '2026-08-07T08:00:00.000Z'
      });
    });

    expect(await screen.findByRole('heading', { name: '训练页面' })).toBeInTheDocument();
  });
});
