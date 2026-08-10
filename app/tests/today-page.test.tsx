import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { TodayPage } from '../src/features/today/TodayPage';
import { composeWorkout } from '../src/domain/composeWorkout';
import { workoutPlanV6 } from '../src/domain/workoutPlanV6';
import { createWorkoutRepository } from '../src/data/workoutRepository';
import type { WorkoutDraft, WorkoutRepository, WorkoutSnapshot } from '../src/domain/types';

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
  await screen.findByRole('heading', { name: '计划 3：腿 + 核心 + 胸肩手臂' });
};

const legacySnapshot: WorkoutSnapshot = {
  templateId: 'legs-core',
  title: '腿 + 核心',
  category: 'main',
  planVersion: '2026-08-06-v5',
  steps: [{
    stepId: 'legs-core-bodyweight-squat',
    exerciseId: 'bodyweight-squat',
    exerciseName: '徒手深蹲',
    imagePath: '/exercises/bodyweight-squat.webp',
    prescription: { sets: 4, target: '10–12 次' },
    cues: ['膝盖朝脚尖方向'],
    commonMistakes: ['膝盖内扣']
  }]
};

describe('TodayPage', () => {
  it('shows plan 3 as one self-contained sequence without a shared-warmup badge', async () => {
    const repository = await repositoryForTest();

    await renderPage(repository);

    expect(within(screen.getByRole('region', { name: '上次训练' })).getByText('还没有完成记录')).toBeInTheDocument();
    const preview = screen.getByRole('region', { name: '本次训练内容' });
    const preparatory = within(preview).getByText('泡沫轴腿部放松');
    const formal = within(preview).getByText('坐姿腿屈伸');
    expect(preparatory.compareDocumentPosition(formal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(preview).getByText('绳索下压')).toBeInTheDocument();
    expect(within(preview).queryByText('热身开始')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '开始本次训练' })).toBeInTheDocument();
  });

  it('offers to continue an active draft', async () => {
    const repository = await repositoryForTest();
    await repository.startDraft(composeWorkout(workoutPlanV6.mainSequence[0], workoutPlanV6), '2026-08-07T07:00:00.000Z');

    await renderPage(repository);

    expect(screen.getByRole('button', { name: '继续训练' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '切换本次计划' })).not.toBeInTheDocument();
  });

  it('lets the next main workout be manually selected before it is saved as a draft', async () => {
    const user = userEvent.setup();
    const repository = await repositoryForTest();

    await renderPage(repository);

    await user.click(screen.getByRole('button', { name: '切换本次计划' }));
    await user.click(screen.getByRole('button', { name: '计划 1：肩部稳定 + 手臂基础' }));

    expect(screen.getByText('已手动选择')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: '本次训练内容' })).getByText('绳索直立划船')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '开始本次训练' }));

    await waitFor(async () => {
      await expect(repository.getActiveDraft()).resolves.toMatchObject({
        snapshot: { templateId: 'plan-1' }
      });
    });
  });

  it('previews a persisted legacy draft from its immutable snapshot', async () => {
    const repository = await repositoryForTest();
    await repository.startDraft(legacySnapshot, '2026-08-07T07:00:00.000Z');

    render(
      <MemoryRouter>
        <TodayPage repository={repository} now={() => new Date('2026-08-07T08:00:00.000Z')} />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: '腿 + 核心' })).toBeInTheDocument();
    const preview = screen.getByRole('region', { name: '本次训练内容' });
    expect(within(preview).getByText('徒手深蹲')).toBeInTheDocument();
    expect(within(preview).getByText('1 个动作')).toBeInTheDocument();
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

    expect(await screen.findByRole('heading', { name: '计划 2：胸 + 背 + 肩' })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: '上次训练' })).getByText('计划 3：腿 + 核心 + 胸肩手臂')).toBeInTheDocument();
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
