import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TodayPage } from '../src/features/today/TodayPage';
import { composeWorkout } from '../src/domain/composeWorkout';
import { workoutPlanV5 } from '../src/domain/workoutPlanV5';
import { createWorkoutRepository } from '../src/data/workoutRepository';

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
    expect(screen.getByRole('link', { name: '开始本次训练' })).toBeInTheDocument();
  });

  it('offers to continue an active draft', async () => {
    const repository = await repositoryForTest();
    await repository.startDraft(composeWorkout(workoutPlanV5.mainSequence[0], workoutPlanV5), '2026-08-07T07:00:00.000Z');

    await renderPage(repository);

    expect(screen.getByRole('link', { name: '继续训练' })).toBeInTheDocument();
  });

  it('shows the last completed workout and advances the main sequence', async () => {
    const repository = await repositoryForTest();
    const draft = await repository.startDraft(
      composeWorkout(workoutPlanV5.mainSequence[0], workoutPlanV5),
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
});
