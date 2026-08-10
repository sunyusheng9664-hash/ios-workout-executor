import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../src/app/routes';
import { composeWorkout } from '../src/domain/composeWorkout';
import { workoutPlanV6 } from '../src/domain/workoutPlanV6';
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

const mainSnapshot = (): WorkoutSnapshot => composeWorkout(workoutPlanV6.mainSequence[0], workoutPlanV6);

const compactMainSnapshot = (stepCount = 2): WorkoutSnapshot => {
  const snapshot = mainSnapshot();
  return { ...snapshot, steps: snapshot.steps.slice(3, 3 + stepCount) };
};

const deferred = <T,>() => {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((nextResolve, nextReject) => {
    resolve = nextResolve;
    reject = nextReject;
  });
  return { promise, resolve, reject };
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
  it('starts the manually selected plan 1 from today at its first saved step', async () => {
    const repository = await repositoryForTest();
    const user = userEvent.setup();

    renderApp(repository);

    await user.click(await screen.findByRole('button', { name: '切换本次计划' }));
    await user.click(screen.getByRole('button', { name: '计划 1：肩部稳定 + 手臂基础' }));
    await user.click(screen.getByRole('button', { name: '开始本次训练' }));

    expect(await screen.findByRole('heading', { name: '背部与肩部泡沫轴放松' })).toBeVisible();
  });

  it('shows the complete upright-row safety boundary during execution', async () => {
    const repository = await repositoryForTest();
    const planOne = composeWorkout(workoutPlanV6.mainSequence[3], workoutPlanV6);
    const uprightRow = planOne.steps.find(({ exerciseId }) => exerciseId === 'cable-upright-row');
    if (!uprightRow) throw new Error('MISSING_UPRIGHT_ROW');
    await repository.startDraft({ ...planOne, steps: [uprightRow] }, NOW.toISOString());

    renderApp(repository, '/workout');

    expect(await screen.findByRole('heading', { name: '绳索直立划船' })).toBeVisible();
    const guidance = screen.getByRole('region', { name: '动作要点' });
    expect(within(guidance).getByText('使用轻重量，肘部不高于肩。')).toBeVisible();
    expect(within(guidance).getByText('全程保持无痛，不用耸肩或借力。')).toBeVisible();
    expect(within(guidance).getByText('出现刺痛、卡顿或不适加重时立即停止，并寻求专业评估。')).toBeVisible();
    expect(within(guidance).getAllByRole('listitem')).toHaveLength(3);
  });

  it('starts durably at the first self-contained preparation action before showing the session', async () => {
    const repository = await repositoryForTest();
    const user = userEvent.setup();
    renderApp(repository);

    await user.click(await screen.findByRole('button', { name: '开始本次训练' }));

    expect(await screen.findByRole('heading', { name: '泡沫轴腿部放松' })).toBeInTheDocument();
    expect(screen.getByText('动作 1 / 7')).toBeInTheDocument();
    await expect(repository.getActiveDraft()).resolves.toMatchObject({
      currentStepIndex: 0,
      snapshot: { templateId: 'plan-3' }
    });
  });

  it('persists exact next and previous indices', async () => {
    const repository = await repositoryForTest();
    await repository.startDraft(mainSnapshot(), NOW.toISOString());
    const user = userEvent.setup();
    renderApp(repository, '/workout');
    await screen.findByRole('heading', { name: '泡沫轴腿部放松' });

    await user.click(screen.getByRole('button', { name: '下一项' }));
    expect(await screen.findByRole('heading', { name: '仰卧屈膝药球过顶下放' })).toBeInTheDocument();
    await expect(repository.getActiveDraft()).resolves.toMatchObject({ currentStepIndex: 1 });

    await user.click(screen.getByRole('button', { name: '上一项' }));
    expect(await screen.findByRole('heading', { name: '泡沫轴腿部放松' })).toBeInTheDocument();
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
    expect(screen.getByText('动作 3 / 7')).toBeInTheDocument();
  });

  it('finishes an in-flight index write even if the page unmounts', async () => {
    const repository = await repositoryForTest();
    await repository.startDraft(mainSnapshot(), NOW.toISOString());
    const view = renderApp(repository, '/workout');
    await screen.findByRole('heading', { name: '泡沫轴腿部放松' });

    fireEvent.click(screen.getByRole('button', { name: '下一项' }));
    view.unmount();

    await expect.poll(async () => (await repository.getActiveDraft())?.currentStepIndex).toBe(1);
  });

  it('persists the current index before exit returns to Today', async () => {
    const repository = await repositoryForTest();
    const snapshot = compactMainSnapshot(2);
    const draft = await repository.startDraft(snapshot, '2026-08-07T07:00:00.000Z');
    await repository.updateDraftIndex(draft.id, 1, '2026-08-07T07:05:00.000Z');
    const writeGate = deferred<void>();
    const delayedRepository: WorkoutRepository = {
      ...repository,
      updateDraftIndex: async (...args) => {
        await writeGate.promise;
        await repository.updateDraftIndex(...args);
      }
    };
    const user = userEvent.setup();
    renderApp(delayedRepository, '/workout');
    await screen.findByRole('heading', { name: '上斜器械推胸' });

    await user.click(screen.getByRole('button', { name: '退出训练' }));
    expect(screen.queryByRole('navigation', { name: '主要导航' })).not.toBeInTheDocument();

    writeGate.resolve();
    expect(await screen.findByRole('navigation', { name: '主要导航' })).toBeInTheDocument();
    await expect(repository.getActiveDraft()).resolves.toMatchObject({
      currentStepIndex: 1,
      updatedAt: NOW.toISOString()
    });
  });

  it('keeps the session open with recovery guidance when exit persistence fails', async () => {
    const repository = await repositoryForTest();
    await repository.startDraft(compactMainSnapshot(2), NOW.toISOString());
    const failingRepository: WorkoutRepository = {
      ...repository,
      updateDraftIndex: async () => { throw new Error('WRITE_FAILED'); }
    };
    const user = userEvent.setup();
    renderApp(failingRepository, '/workout');
    await screen.findByRole('heading', { name: '坐姿腿屈伸' });

    await user.click(screen.getByRole('button', { name: '退出训练' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('训练进度保存失败，请重试。');
    expect(screen.getByRole('heading', { name: '坐姿腿屈伸' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: '主要导航' })).not.toBeInTheDocument();
    await expect(repository.getActiveDraft()).resolves.not.toBeNull();
  });

  it('serializes rapid next and exit without skipping or dropping the next index', async () => {
    const repository = await repositoryForTest();
    await repository.startDraft(compactMainSnapshot(2), NOW.toISOString());
    const writeGate = deferred<void>();
    const delayedRepository: WorkoutRepository = {
      ...repository,
      updateDraftIndex: async (...args) => {
        await writeGate.promise;
        await repository.updateDraftIndex(...args);
      }
    };
    renderApp(delayedRepository, '/workout');
    await screen.findByRole('heading', { name: '坐姿腿屈伸' });

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: '下一项' }));
      fireEvent.click(screen.getByRole('button', { name: '退出训练' }));
    });
    writeGate.resolve();

    expect(await screen.findByRole('heading', { name: '上斜器械推胸' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: '主要导航' })).not.toBeInTheDocument();
    await expect(repository.getActiveDraft()).resolves.toMatchObject({ currentStepIndex: 1 });
  });

  it('clamps and durably repairs a non-empty draft with an out-of-range index', async () => {
    const repository = await repositoryForTest();
    const draft = await repository.startDraft(compactMainSnapshot(2), '2026-08-07T07:00:00.000Z');
    await repository.updateDraftIndex(draft.id, 99, '2026-08-07T07:05:00.000Z');

    renderApp(repository, '/workout');

    expect(await screen.findByRole('heading', { name: '上斜器械推胸' })).toBeInTheDocument();
    expect(screen.getByText('动作 2 / 2')).toBeInTheDocument();
    await expect.poll(async () => (await repository.getActiveDraft())?.currentStepIndex).toBe(1);
  });

  it('clears an empty invalid draft only after confirmation while preserving records and settings', async () => {
    const repository = await repositoryForTest();
    const settings = await repository.getSettings();
    await repository.saveSettings({ ...settings, installHelpDismissed: true });
    const completed = await repository.startDraft(compactMainSnapshot(1), '2026-08-06T07:00:00.000Z');
    await repository.completeDraft(completed.id, [], null, '2026-08-06T08:00:00.000Z');
    await repository.startDraft({ ...mainSnapshot(), steps: [] }, NOW.toISOString());
    const user = userEvent.setup();
    renderApp(repository, '/workout');

    expect(await screen.findByRole('heading', { name: '训练草稿需要处理' })).toBeInTheDocument();
    expect(screen.getByText('这个训练草稿没有可用动作。清除草稿不会删除训练记录或设置。')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '清除异常草稿' }));
    expect(screen.getByText('确认清除这个异常草稿？')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '确认清除' }));

    expect(await screen.findByRole('heading', { name: '计划 2：胸 + 背 + 肩' })).toBeInTheDocument();
    await expect(repository.getActiveDraft()).resolves.toBeNull();
    expect(await repository.getRecords()).toEqual([expect.objectContaining({ id: completed.id, status: 'completed' })]);
    await expect(repository.getSettings()).resolves.toMatchObject({ installHelpDismissed: true });
  });

  it('opens completion only after the final action', async () => {
    const repository = await repositoryForTest();
    const snapshot = compactMainSnapshot(2);
    await repository.startDraft(snapshot, NOW.toISOString());
    const user = userEvent.setup();
    renderApp(repository, '/workout');

    await screen.findByRole('heading', { name: '坐姿腿屈伸' });
    await user.click(screen.getByRole('button', { name: '下一项' }));
    expect(await screen.findByRole('heading', { name: '上斜器械推胸' })).toBeInTheDocument();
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

    await user.type(screen.getByRole('textbox', { name: '坐姿腿屈伸偏差' }), '  左膝不适，少做 2 次  ');
    await user.click(screen.getByRole('button', { name: '确认完成' }));

    await screen.findByText('累计完成 1 次主训练');
    const [record] = await repository.getRecords();
    expect(record.performances).toEqual([{
      exerciseId: 'seated-leg-extension',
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

    await user.type(screen.getByRole('spinbutton', { name: '坐姿腿屈伸负重（kg）' }), '20');
    await user.type(screen.getByRole('textbox', { name: '坐姿腿屈伸实际次数或时长' }), ' 11 次 ');
    await user.click(screen.getByRole('button', { name: '确认完成' }));

    await screen.findByText('累计完成 1 次主训练');
    const [record] = await repository.getRecords();
    expect(record.performances).toEqual([{
      exerciseId: 'seated-leg-extension',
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

  it('keeps a committed completion final when the post-commit count read fails', async () => {
    const repository = await repositoryForTest();
    let committed = false;
    const postCommitReadFailure: WorkoutRepository = {
      ...repository,
      completeDraft: async (...args) => {
        const record = await repository.completeDraft(...args);
        committed = true;
        return record;
      },
      getRecords: async () => {
        if (committed) throw new Error('POST_COMMIT_READ_FAILED');
        return repository.getRecords();
      }
    };
    const user = await openCompletion(postCommitReadFailure);

    await user.click(screen.getByRole('button', { name: '确认完成' }));

    expect(await screen.findByRole('heading', { name: '训练完成' })).toBeInTheDocument();
    expect(screen.getAllByText('本次主训练已记录')).toHaveLength(1);
    expect(screen.queryByText('完成记录保存失败，请重试。')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '确认完成' })).not.toBeInTheDocument();
    await expect(repository.getActiveDraft()).resolves.toBeNull();
    expect(await repository.getRecords()).toHaveLength(1);
  });

  it('shows only a real previous explicit performance for the current exercise', async () => {
    const repository = await repositoryForTest();
    const previous = await repository.startDraft(compactMainSnapshot(1), '2026-08-06T07:00:00.000Z');
    await repository.completeDraft(previous.id, [{
      exerciseId: 'seated-leg-extension',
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
      exerciseId: 'seated-leg-extension',
      orderIndex: 0,
      load: null,
      loadUnit: null,
      actualTarget: null,
      deviationNote: null
    }], null, '2026-08-06T08:00:00.000Z');
    await repository.startDraft(compactMainSnapshot(1), NOW.toISOString());

    renderApp(repository, '/workout');
    await screen.findByRole('heading', { name: '坐姿腿屈伸' });

    expect(screen.queryByRole('region', { name: '上次明确记录' })).not.toBeInTheDocument();
  });
});

describe('auxiliary workout entry points', () => {
  it('offers recovery, swimming, and easy-run starts from the real plan page', async () => {
    const repository = await repositoryForTest();

    renderApp(repository, '/plan');

    expect(await screen.findByRole('button', { name: '开始恢复训练' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '开始游泳' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '开始慢跑' })).toBeEnabled();
  });

  it('starts recovery through the shared repository and enters its first saved step', async () => {
    const repository = await repositoryForTest();
    const user = userEvent.setup();
    renderApp(repository, '/plan');

    await user.click(await screen.findByRole('button', { name: '开始恢复训练' }));

    expect(await screen.findByRole('heading', { name: '背部与肩部泡沫轴放松' })).toBeVisible();
    await expect(repository.getActiveDraft()).resolves.toMatchObject({
      currentStepIndex: 0,
      snapshot: { templateId: 'recovery', category: 'recovery' }
    });
  });

  it('does not replace an active draft from an auxiliary start control', async () => {
    const repository = await repositoryForTest();
    const existing = await repository.startDraft(mainSnapshot(), NOW.toISOString());
    renderApp(repository, '/plan');

    expect(await screen.findByText('已有训练进行中，请先继续或完成当前训练。')).toBeVisible();
    for (const name of ['开始恢复训练', '开始游泳', '开始慢跑']) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
    }
    await expect(repository.getActiveDraft()).resolves.toEqual(existing);
  });
});

describe('completion sequence and same-day undo', () => {
  it('completing recovery does not advance the main workout sequence', async () => {
    const repository = await repositoryForTest();
    const legs = await repository.startDraft(mainSnapshot(), '2026-08-05T07:00:00.000Z');
    await repository.completeDraft(legs.id, [], null, '2026-08-05T08:00:00.000Z');
    const recovery = composeWorkout(workoutPlanV6.auxiliary[0], workoutPlanV6);
    const user = await openCompletion(repository, { ...recovery, steps: recovery.steps.slice(3, 4) });

    await user.click(screen.getByRole('button', { name: '确认完成' }));
    await screen.findByText('已记录 1 次恢复训练');
    await user.click(screen.getByRole('link', { name: '返回今日' }));

    expect(await screen.findByRole('heading', { name: '计划 2：胸 + 背 + 肩' })).toBeInTheDocument();
  });

  it('same-day confirmation undo restores the previous next workout', async () => {
    const repository = await repositoryForTest();
    const draft = await repository.startDraft(mainSnapshot(), '2026-08-07T07:00:00.000Z');
    await repository.completeDraft(draft.id, [], null, NOW.toISOString());
    const user = userEvent.setup();
    renderApp(repository);

    expect(await screen.findByRole('heading', { name: '计划 2：胸 + 背 + 肩' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '撤销刚才完成' }));
    expect(screen.getByText('确认撤销这次完成记录？')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '确认撤销' }));

    expect(await screen.findByRole('heading', { name: '计划 3：腿 + 核心 + 胸肩手臂' })).toBeInTheDocument();
    expect((await repository.getRecords())[0].status).toBe('undone');
    expect(screen.queryByRole('button', { name: '撤销刚才完成' })).not.toBeInTheDocument();
  });

  it('rapid repeated undo activation changes only the newest of two same-day completions', async () => {
    const repository = await repositoryForTest();
    const first = await repository.startDraft(
      composeWorkout(workoutPlanV6.mainSequence[0], workoutPlanV6),
      '2026-08-07T05:00:00.000Z'
    );
    await repository.completeDraft(first.id, [], null, '2026-08-07T06:00:00.000Z');
    const second = await repository.startDraft(
      composeWorkout(workoutPlanV6.mainSequence[1], workoutPlanV6),
      '2026-08-07T06:30:00.000Z'
    );
    await repository.completeDraft(second.id, [], null, '2026-08-07T07:00:00.000Z');
    const user = userEvent.setup();
    renderApp(repository);
    await screen.findByRole('heading', { name: '计划 4：背部强化 + 后链补足' });
    await user.click(screen.getByRole('button', { name: '撤销刚才完成' }));
    const confirm = screen.getByRole('button', { name: '确认撤销' });

    act(() => {
      fireEvent.click(confirm);
      fireEvent.click(confirm);
    });

    expect(await screen.findByRole('heading', { name: '计划 2：胸 + 背 + 肩' })).toBeInTheDocument();
    const records = await repository.getRecords();
    expect(records.find((record) => record.id === second.id)?.status).toBe('undone');
    expect(records.find((record) => record.id === first.id)?.status).toBe('completed');
  });
});
