import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../src/app/routes';
import { composeWorkout } from '../src/domain/composeWorkout';
import { workoutPlanV5 } from '../src/domain/workoutPlanV5';
import { createWorkoutRepository } from '../src/data/workoutRepository';
import type { WorkoutRepository, WorkoutSnapshot } from '../src/domain/types';

const NOW = new Date('2026-08-07T08:00:00.000Z');
const databaseNames: string[] = [];

const deleteDatabase = (name: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.addEventListener('success', () => resolve());
    request.addEventListener('error', () => reject(request.error));
  });

const repositoryForTest = async (): Promise<WorkoutRepository> => {
  const name = `session-flow-${crypto.randomUUID()}`;
  databaseNames.push(name);
  return createWorkoutRepository(name);
};

afterEach(async () => {
  cleanup();
  await Promise.all(databaseNames.splice(0).map(deleteDatabase));
});

const renderApp = (repository: WorkoutRepository, initialEntry = '/') =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AppRoutes repository={repository} now={() => NOW} />
    </MemoryRouter>
  );

const mainSnapshot = (): WorkoutSnapshot => composeWorkout(workoutPlanV5.mainSequence[0], workoutPlanV5);

const compactMainSnapshot = (stepCount = 2): WorkoutSnapshot => {
  const snapshot = mainSnapshot();
  return { ...snapshot, steps: snapshot.steps.slice(3, 3 + stepCount) };
};

const openCompletion = async (repository: WorkoutRepository, snapshot = compactMainSnapshot(1)) => {
  await repository.startDraft(snapshot, NOW.toISOString());
  renderApp(repository, '/workout');
  await screen.findByRole('heading', { name: snapshot.steps[0].exerciseName });
  const user = userEvent.setup();
  for (let index = 1; index < snapshot.steps.length; index += 1) {
    await user.click(screen.getByRole('button', { name: '下一项' }));
    await screen.findByRole('heading', { name: snapshot.steps[index].exerciseName });
  }
  await user.click(screen.getByRole('button', { name: '填写完成记录' }));
  await screen.findByRole('heading', { name: '完成本次训练' });
  return user;
};

describe('guided workout session', () => {
  it('starts durably at the first warmup before showing the session', async () => {
    const repository = await repositoryForTest();
    const user = userEvent.setup();
    renderApp(repository);

    await user.click(await screen.findByRole('button', { name: '开始本次训练' }));

    expect(await screen.findByRole('heading', { name: '泡沫轴放松目标区域' })).toBeInTheDocument();
    expect(screen.getByText('动作 1 / 8')).toBeInTheDocument();
    await expect(repository.getActiveDraft()).resolves.toMatchObject({
      currentStepIndex: 0,
      snapshot: { templateId: 'legs-core' }
    });
  });

  it('persists exact next and previous indices', async () => {
    const repository = await repositoryForTest();
    await repository.startDraft(mainSnapshot(), NOW.toISOString());
    const user = userEvent.setup();
    renderApp(repository, '/workout');
    await screen.findByRole('heading', { name: '泡沫轴放松目标区域' });

    await user.click(screen.getByRole('button', { name: '下一项' }));
    expect(await screen.findByRole('heading', { name: '弹力带过顶绕环' })).toBeInTheDocument();
    await expect(repository.getActiveDraft()).resolves.toMatchObject({ currentStepIndex: 1 });

    await user.click(screen.getByRole('button', { name: '上一项' }));
    expect(await screen.findByRole('heading', { name: '泡沫轴放松目标区域' })).toBeInTheDocument();
    await expect(repository.getActiveDraft()).resolves.toMatchObject({ currentStepIndex: 0 });
  });

  it('resumes the same exercise after unmounting and remounting', async () => {
    const repository = await repositoryForTest();
    const draft = await repository.startDraft(mainSnapshot(), NOW.toISOString());
    await repository.updateDraftIndex(draft.id, 2, NOW.toISOString());

    const firstMount = renderApp(repository, '/workout');
    expect(await screen.findByRole('heading', { name: '毛毛虫爬' })).toBeInTheDocument();
    firstMount.unmount();

    renderApp(repository, '/workout');
    expect(await screen.findByRole('heading', { name: '毛毛虫爬' })).toBeInTheDocument();
    expect(screen.getByText('动作 3 / 8')).toBeInTheDocument();
  });

  it('finishes an in-flight index write even if the page unmounts', async () => {
    const repository = await repositoryForTest();
    await repository.startDraft(mainSnapshot(), NOW.toISOString());
    const view = renderApp(repository, '/workout');
    await screen.findByRole('heading', { name: '泡沫轴放松目标区域' });

    fireEvent.click(screen.getByRole('button', { name: '下一项' }));
    view.unmount();

    await expect.poll(async () => (await repository.getActiveDraft())?.currentStepIndex).toBe(1);
  });

  it('opens completion only after the final action', async () => {
    const repository = await repositoryForTest();
    const snapshot = compactMainSnapshot(2);
    await repository.startDraft(snapshot, NOW.toISOString());
    const user = userEvent.setup();
    renderApp(repository, '/workout');

    await screen.findByRole('heading', { name: '徒手深蹲' });
    await user.click(screen.getByRole('button', { name: '下一项' }));
    expect(await screen.findByRole('heading', { name: '坐姿腿屈伸' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '填写完成记录' }));

    expect(await screen.findByRole('heading', { name: '完成本次训练' })).toBeInTheDocument();
    await expect(repository.getActiveDraft()).resolves.toMatchObject({ currentStepIndex: 1 });
  });

  it('completes with no fabricated performances when every field is empty', async () => {
    const repository = await repositoryForTest();
    const user = await openCompletion(repository);

    await user.click(screen.getByRole('button', { name: '确认完成' }));

    expect(await screen.findByText('累计完成 1 次主训练')).toBeInTheDocument();
    await expect(repository.getActiveDraft()).resolves.toBeNull();
    const records = await repository.getRecords();
    expect(records).toHaveLength(1);
    expect(records[0].performances).toEqual([]);
  });

  it('stores an explicit deviation without inheriting a blank load', async () => {
    const repository = await repositoryForTest();
    const user = await openCompletion(repository);

    await user.type(screen.getByRole('textbox', { name: '徒手深蹲偏差' }), '  左膝不适，少做 2 次  ');
    await user.click(screen.getByRole('button', { name: '确认完成' }));

    await screen.findByText('累计完成 1 次主训练');
    const [record] = await repository.getRecords();
    expect(record.performances).toEqual([{
      exerciseId: 'bodyweight-squat',
      orderIndex: 0,
      load: null,
      loadUnit: null,
      actualTarget: null,
      deviationNote: '左膝不适，少做 2 次'
    }]);
  });

  it('stores explicitly entered load and actual target', async () => {
    const repository = await repositoryForTest();
    const user = await openCompletion(repository);

    await user.type(screen.getByRole('spinbutton', { name: '徒手深蹲负重（kg）' }), '20');
    await user.type(screen.getByRole('textbox', { name: '徒手深蹲实际次数或时长' }), ' 11 次 ');
    await user.click(screen.getByRole('button', { name: '确认完成' }));

    await screen.findByText('累计完成 1 次主训练');
    const [record] = await repository.getRecords();
    expect(record.performances).toEqual([{
      exerciseId: 'bodyweight-squat',
      orderIndex: 0,
      load: 20,
      loadUnit: 'kg',
      actualTarget: '11 次',
      deviationNote: null
    }]);
  });

  it('disables confirmation immediately and makes rapid double confirmation idempotent', async () => {
    const repository = await repositoryForTest();
    await openCompletion(repository);
    const confirm = screen.getByRole('button', { name: '确认完成' });

    act(() => {
      fireEvent.click(confirm);
      fireEvent.click(confirm);
    });
    expect(confirm).toBeDisabled();

    expect(await screen.findByText('累计完成 1 次主训练')).toBeInTheDocument();
    expect(await repository.getRecords()).toHaveLength(1);
  });

  it('shows only a real previous explicit performance for the current exercise', async () => {
    const repository = await repositoryForTest();
    const previous = await repository.startDraft(compactMainSnapshot(1), '2026-08-06T07:00:00.000Z');
    await repository.completeDraft(previous.id, [{
      exerciseId: 'bodyweight-squat',
      orderIndex: 0,
      load: 16,
      loadUnit: 'kg',
      actualTarget: '10 次',
      deviationNote: null
    }], null, '2026-08-06T08:00:00.000Z');
    await repository.startDraft(compactMainSnapshot(1), NOW.toISOString());

    renderApp(repository, '/workout');

    const previousRegion = await screen.findByRole('region', { name: '上次明确记录' });
    expect(within(previousRegion).getByText('16 kg · 10 次')).toBeInTheDocument();
    expect(screen.queryByText(/趋势/)).not.toBeInTheDocument();
  });

  it('does not present an all-null legacy performance as an explicit record', async () => {
    const repository = await repositoryForTest();
    const previous = await repository.startDraft(compactMainSnapshot(1), '2026-08-06T07:00:00.000Z');
    await repository.completeDraft(previous.id, [{
      exerciseId: 'bodyweight-squat',
      orderIndex: 0,
      load: null,
      loadUnit: null,
      actualTarget: null,
      deviationNote: null
    }], null, '2026-08-06T08:00:00.000Z');
    await repository.startDraft(compactMainSnapshot(1), NOW.toISOString());

    renderApp(repository, '/workout');
    await screen.findByRole('heading', { name: '徒手深蹲' });

    expect(screen.queryByRole('region', { name: '上次明确记录' })).not.toBeInTheDocument();
  });
});

describe('completion sequence and same-day undo', () => {
  it('completing recovery does not advance the main workout sequence', async () => {
    const repository = await repositoryForTest();
    const legs = await repository.startDraft(mainSnapshot(), '2026-08-05T07:00:00.000Z');
    await repository.completeDraft(legs.id, [], null, '2026-08-05T08:00:00.000Z');
    const recovery = composeWorkout(workoutPlanV5.auxiliary[0], workoutPlanV5);
    const user = await openCompletion(repository, { ...recovery, steps: recovery.steps.slice(3, 4) });

    await user.click(screen.getByRole('button', { name: '确认完成' }));
    await screen.findByText('已记录 1 次恢复训练');
    await user.click(screen.getByRole('link', { name: '返回今日' }));

    expect(await screen.findByRole('heading', { name: '胸 + 肩 + 三头' })).toBeInTheDocument();
  });

  it('same-day confirmation undo restores the previous next workout', async () => {
    const repository = await repositoryForTest();
    const draft = await repository.startDraft(mainSnapshot(), '2026-08-07T07:00:00.000Z');
    await repository.completeDraft(draft.id, [], null, NOW.toISOString());
    const user = userEvent.setup();
    renderApp(repository);

    expect(await screen.findByRole('heading', { name: '胸 + 肩 + 三头' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '撤销刚才完成' }));
    expect(screen.getByText('确认撤销这次完成记录？')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '确认撤销' }));

    expect(await screen.findByRole('heading', { name: '腿 + 核心' })).toBeInTheDocument();
    expect((await repository.getRecords())[0].status).toBe('undone');
    expect(screen.queryByRole('button', { name: '撤销刚才完成' })).not.toBeInTheDocument();
  });
});
