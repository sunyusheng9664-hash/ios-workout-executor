import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HistoryPage } from '../src/features/history/HistoryPage';
import { SettingsSheet } from '../src/features/history/SettingsSheet';
import { composeWorkout } from '../src/domain/composeWorkout';
import { workoutPlanV6 } from '../src/domain/workoutPlanV6';
import { createWorkoutRepository } from '../src/data/workoutRepository';
import type { BackupEnvelope, WorkoutRecord, WorkoutTemplate } from '../src/domain/types';

const databaseNames: string[] = [];

const repositoryForTest = async () => {
  const name = `history-page-${crypto.randomUUID()}`;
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

const record = (id: string, template: WorkoutTemplate, completedAt: string, status: WorkoutRecord['status'] = 'completed'): WorkoutRecord => ({
  id,
  snapshot: composeWorkout(template, workoutPlanV6),
  startedAt: completedAt,
  completedAt,
  updatedAt: completedAt,
  status,
  performances: [],
  note: null,
  entryMethod: 'live'
});

describe('HistoryPage', () => {
  it('creates a backfill from the selected plan and local date time', async () => {
    const user = userEvent.setup();
    const repository = await repositoryForTest();
    const createdAt = new Date('2026-08-10T12:00:00.000Z');

    render(<HistoryPage repository={repository} now={() => createdAt} />);
    await screen.findByRole('heading', { name: '训练历史' });
    await user.click(screen.getByRole('button', { name: '补记训练' }));
    await user.selectOptions(screen.getByLabelText('训练计划'), 'plan-2');
    fireEvent.change(screen.getByLabelText('训练日期'), { target: { value: '2026-08-05' } });
    fireEvent.change(screen.getByLabelText('训练时间'), { target: { value: '18:30' } });
    await user.click(screen.getByRole('button', { name: '保存补记' }));

    const history = screen.getByRole('region', { name: '训练记录' });
    expect(await within(history).findByText('计划 2：胸 + 背 + 肩')).toBeInTheDocument();
    expect(within(history).getByText('补记')).toBeInTheDocument();
    await expect(repository.getRecords()).resolves.toEqual([
      expect.objectContaining({
        snapshot: expect.objectContaining({ templateId: 'plan-2' }),
        entryMethod: 'backfill',
        performances: [],
        startedAt: new Date(2026, 7, 5, 18, 30).toISOString(),
        completedAt: new Date(2026, 7, 5, 18, 30).toISOString(),
        updatedAt: '2026-08-10T12:00:00.000Z'
      })
    ]);
  });

  it('disables backfill while an active draft exists', async () => {
    const repository = await repositoryForTest();
    await repository.startDraft(composeWorkout(workoutPlanV6.mainSequence[0], workoutPlanV6), '2026-08-10T08:00:00.000Z');

    render(<HistoryPage repository={repository} now={() => new Date('2026-08-10T12:00:00.000Z')} />);

    expect(await screen.findByText('请先继续或完成当前训练')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '补记训练' })).toBeDisabled();
  });

  it('only deletes a backfill after a second confirmation', async () => {
    const user = userEvent.setup();
    const repository = await repositoryForTest();
    const liveDraft = await repository.startDraft(composeWorkout(workoutPlanV6.mainSequence[0], workoutPlanV6), '2026-08-09T08:00:00.000Z');
    const liveRecord = await repository.completeDraft(liveDraft.id, [], null, '2026-08-09T09:00:00.000Z');
    const backfill = await repository.createBackfill(
      composeWorkout(workoutPlanV6.mainSequence[1], workoutPlanV6),
      '2026-08-08T18:30:00.000Z',
      '2026-08-10T12:00:00.000Z',
      null
    );

    render(<HistoryPage repository={repository} now={() => new Date('2026-08-10T12:00:00.000Z')} />);
    await screen.findByText('计划 3：腿 + 核心 + 胸肩手臂');

    const liveItem = screen.getByText(liveRecord.snapshot.title).closest('li');
    expect(liveItem).not.toBeNull();
    expect(within(liveItem!).queryByRole('button', { name: '删除补记' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '删除补记' }));
    expect(screen.getByText('确认删除这条补记？')).toBeInTheDocument();
    await expect(repository.getRecords()).resolves.toHaveLength(2);

    await user.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() => expect(screen.queryByText('计划 2：胸 + 背 + 肩')).not.toBeInTheDocument());
    await expect(repository.getRecords()).resolves.toEqual([expect.objectContaining({ id: liveRecord.id })]);
    expect((await repository.getRecords()).find((entry) => entry.id === backfill.id)).toBeUndefined();
  });

  it('counts only completed main sessions and lists records newest first with undone status', async () => {
    const repository = await repositoryForTest();
    await repository.replaceAll({
      format: 'workout-executor-backup',
      schemaVersion: 1,
      exportedAt: '2026-08-07T08:00:00.000Z',
      planVersion: workoutPlanV6.version,
      drafts: [],
      records: [
        record('d6af0ff3-1a1c-4cc2-9b03-99dcc0995b60', workoutPlanV6.mainSequence[0], '2026-08-04T08:00:00.000Z'),
        record('783a63b9-a592-439e-8ecf-6eea3f123001', workoutPlanV6.mainSequence[1], '2026-08-06T08:00:00.000Z'),
        record('49bbdd7e-7671-4de7-b54d-2603c2b71836', workoutPlanV6.mainSequence[2], '2026-08-07T08:00:00.000Z', 'undone'),
        record('4c72813f-bd2b-41c3-91ff-21f06a9b4596', workoutPlanV6.auxiliary[1], '2026-08-05T08:00:00.000Z'),
        record('78001138-84ec-43fd-9d52-201a2b05b2e8', workoutPlanV6.mainSequence[3], '2026-07-30T08:00:00.000Z')
      ],
      settings: {
        id: 'singleton',
        installHelpDismissed: false,
        lastBackupAt: '2026-08-06T10:30:00.000Z',
        storagePersisted: true
      }
    });

    render(<HistoryPage repository={repository} now={() => new Date('2026-08-07T12:00:00.000Z')} />);

    expect(await screen.findByText('2/4')).toBeInTheDocument();
    expect(screen.getByText('累计主训练 3 次')).toBeInTheDocument();
    const newest = screen.getByText('计划 4：背部强化 + 后链补足');
    const older = screen.getByText('计划 3：腿 + 核心 + 胸肩手臂');
    expect(newest.compareDocumentPosition(older) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('已撤销')).toBeInTheDocument();
    expect(screen.queryByText(/重量趋势/)).not.toBeInTheDocument();
  });

  it('shows storage and backup state, then previews a selected import', async () => {
    const user = userEvent.setup();
    const repository = await repositoryForTest();
    const settings = await repository.getSettings();
    await repository.saveSettings({ ...settings, storagePersisted: true, lastBackupAt: '2026-08-06T10:30:00.000Z' });
    const incomingRecord = record(
      'd6af0ff3-1a1c-4cc2-9b03-99dcc0995b60',
      workoutPlanV6.mainSequence[0],
      '2026-08-06T08:00:00.000Z'
    );
    const incoming: BackupEnvelope = {
      format: 'workout-executor-backup',
      schemaVersion: 1,
      exportedAt: '2026-08-07T08:00:00.000Z',
      planVersion: workoutPlanV6.version,
      drafts: [],
      records: [incomingRecord],
      settings: { ...settings, lastBackupAt: null }
    };

    render(<HistoryPage repository={repository} now={() => new Date('2026-08-07T12:00:00.000Z')} />);
    await screen.findByRole('heading', { name: '训练历史' });
    await user.click(screen.getByRole('button', { name: '设置' }));

    expect(screen.getByText('持久存储已启用')).toBeInTheDocument();
    expect(screen.getByText(/最近备份.*2026/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '导出备份' })).toBeInTheDocument();

    const file = new File([JSON.stringify(incoming)], 'incoming.json', { type: 'application/json' });
    await user.upload(screen.getByLabelText('选择备份文件'), file);

    expect(await screen.findByText('新增 1')).toBeInTheDocument();
    expect(screen.getByText('更新 0')).toBeInTheDocument();
    expect(screen.getByText('跳过 0')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '生成导入前备份' })).toBeInTheDocument();
  });

  it('exports a downloadable backup and persists its visible timestamp', async () => {
    const user = userEvent.setup();
    const repository = await repositoryForTest();
    const downloaded: BackupEnvelope[] = [];

    render(
      <HistoryPage
        repository={repository}
        now={() => new Date('2026-08-07T12:00:00.000Z')}
        downloadBackup={async (envelope) => { downloaded.push(envelope); }}
      />
    );
    await screen.findByRole('heading', { name: '训练历史' });
    await user.click(screen.getByRole('button', { name: '设置' }));
    await user.click(screen.getByRole('button', { name: '导出备份' }));

    expect(await screen.findByText('备份已下载。')).toBeInTheDocument();
    expect(downloaded).toHaveLength(1);
    expect(downloaded[0].settings.lastBackupAt).toBe('2026-08-07T12:00:00.000Z');
    expect((await repository.getSettings()).lastBackupAt).toBe('2026-08-07T12:00:00.000Z');
  });

  it('requires a resolved pre-import download and a second user confirmation before writing', async () => {
    const user = userEvent.setup();
    const repository = await repositoryForTest();
    const settings = await repository.getSettings();
    let replaceCalls = 0;
    const guardedRepository = {
      ...repository,
      replaceAll: async (...args: Parameters<typeof repository.replaceAll>) => {
        replaceCalls += 1;
        return repository.replaceAll(...args);
      }
    };
    let resolveDownload!: () => void;
    const pendingDownload = new Promise<void>((resolve) => { resolveDownload = resolve; });
    const incoming: BackupEnvelope = {
      format: 'workout-executor-backup',
      schemaVersion: 1,
      exportedAt: '2026-08-07T08:00:00.000Z',
      planVersion: workoutPlanV6.version,
      drafts: [],
      records: [record('d6af0ff3-1a1c-4cc2-9b03-99dcc0995b60', workoutPlanV6.mainSequence[0], '2026-08-06T08:00:00.000Z')],
      settings
    };

    render(
      <HistoryPage
        repository={guardedRepository}
        now={() => new Date('2026-08-07T12:00:00.000Z')}
        downloadBackup={() => pendingDownload}
      />
    );
    await screen.findByRole('heading', { name: '训练历史' });
    await user.click(screen.getByRole('button', { name: '设置' }));
    await user.upload(
      screen.getByLabelText('选择备份文件'),
      new File([JSON.stringify(incoming)], 'incoming.json', { type: 'application/json' })
    );
    await user.click(await screen.findByRole('button', { name: '生成导入前备份' }));

    expect(screen.queryByRole('button', { name: '我已保存备份，继续导入' })).not.toBeInTheDocument();
    expect(replaceCalls).toBe(0);
    expect(await repository.getRecords()).toHaveLength(0);

    await act(async () => { resolveDownload(); });
    expect(await screen.findByRole('button', { name: '我已保存备份，继续导入' })).toBeInTheDocument();
    expect(replaceCalls).toBe(0);
    expect(await repository.getRecords()).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: '我已保存备份，继续导入' }));
    expect(await screen.findByText('导入完成。')).toBeInTheDocument();
    expect(replaceCalls).toBe(1);
    expect(await repository.getRecords()).toHaveLength(1);
  });

  it('keeps local data untouched when the pre-import downloader rejects', async () => {
    const user = userEvent.setup();
    const repository = await repositoryForTest();
    const settings = await repository.getSettings();
    let replaceCalls = 0;
    const guardedRepository = {
      ...repository,
      replaceAll: async (...args: Parameters<typeof repository.replaceAll>) => {
        replaceCalls += 1;
        return repository.replaceAll(...args);
      }
    };
    const incoming: BackupEnvelope = {
      format: 'workout-executor-backup',
      schemaVersion: 1,
      exportedAt: '2026-08-07T08:00:00.000Z',
      planVersion: workoutPlanV6.version,
      drafts: [],
      records: [record('d6af0ff3-1a1c-4cc2-9b03-99dcc0995b60', workoutPlanV6.mainSequence[0], '2026-08-06T08:00:00.000Z')],
      settings
    };

    render(
      <HistoryPage
        repository={guardedRepository}
        now={() => new Date('2026-08-07T12:00:00.000Z')}
        downloadBackup={async () => { throw new Error('DOWNLOAD_BLOCKED'); }}
      />
    );
    await screen.findByRole('heading', { name: '训练历史' });
    await user.click(screen.getByRole('button', { name: '设置' }));
    await user.upload(
      screen.getByLabelText('选择备份文件'),
      new File([JSON.stringify(incoming)], 'incoming.json', { type: 'application/json' })
    );
    await user.click(await screen.findByRole('button', { name: '生成导入前备份' }));

    expect(await screen.findByText('导入前备份下载失败，尚未写入任何数据。')).toBeInTheDocument();
    expect(replaceCalls).toBe(0);
    expect(await repository.getRecords()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: '我已保存备份，继续导入' })).not.toBeInTheDocument();
  });

  it('opens as a true modal, traps focus, closes with Escape, and restores the opener', async () => {
    const user = userEvent.setup();
    const repository = await repositoryForTest();

    render(<HistoryPage repository={repository} now={() => new Date('2026-08-07T12:00:00.000Z')} />);
    await screen.findByRole('heading', { name: '训练历史' });
    const opener = screen.getByRole('button', { name: '设置' });
    await user.click(opener);

    const close = screen.getByRole('button', { name: '关闭' });
    expect(close).toHaveFocus();
    expect(screen.getByTestId('history-surface')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('history-surface')).toHaveAttribute('inert');

    const fileInput = screen.getByLabelText('选择备份文件');
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(fileInput).toHaveFocus();
    fireEvent.keyDown(fileInput, { key: 'Tab' });
    expect(close).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: '设置与备份' })).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('keeps focus on the dialog while a slow operation disables every control', async () => {
    const user = userEvent.setup();
    const repository = await repositoryForTest();
    const settings = await repository.getSettings();
    let resolveDownload!: () => void;
    const pendingDownload = new Promise<void>((resolve) => { resolveDownload = resolve; });

    render(
      <SettingsSheet
        repository={repository}
        settings={settings}
        now={() => new Date('2026-08-07T12:00:00.000Z')}
        onClose={() => undefined}
        onChanged={() => undefined}
        downloadBackup={() => pendingDownload}
      />
    );
    await user.click(screen.getByRole('button', { name: '导出备份' }));

    const dialog = screen.getByRole('dialog', { name: '设置与备份' });
    expect(screen.getByRole('button', { name: '关闭' })).toBeDisabled();
    expect(dialog).toHaveAttribute('tabindex', '-1');
    expect(dialog).toHaveFocus();
    expect(fireEvent.keyDown(dialog, { key: 'Tab' })).toBe(false);
    expect(dialog).toHaveFocus();
    expect(fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true })).toBe(false);
    expect(dialog).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: '设置与备份' })).toBeInTheDocument();
    expect(dialog).toHaveFocus();

    await act(async () => { resolveDownload(); });
    expect(await screen.findByText('备份已下载。')).toBeInTheDocument();
  });

  it('cannot close during a pending download and ignores completion after unmount', async () => {
    const user = userEvent.setup();
    const repository = await repositoryForTest();
    const settings = await repository.getSettings();
    const incoming: BackupEnvelope = {
      format: 'workout-executor-backup',
      schemaVersion: 1,
      exportedAt: '2026-08-07T08:00:00.000Z',
      planVersion: workoutPlanV6.version,
      drafts: [],
      records: [record('d6af0ff3-1a1c-4cc2-9b03-99dcc0995b60', workoutPlanV6.mainSequence[0], '2026-08-06T08:00:00.000Z')],
      settings
    };
    let resolveDownload!: () => void;
    const pendingDownload = new Promise<void>((resolve) => { resolveDownload = resolve; });
    let changed = 0;

    const view = render(
      <SettingsSheet
        repository={repository}
        settings={settings}
        now={() => new Date('2026-08-07T12:00:00.000Z')}
        onClose={() => undefined}
        onChanged={() => { changed += 1; }}
        downloadBackup={() => pendingDownload}
      />
    );
    await user.upload(
      screen.getByLabelText('选择备份文件'),
      new File([JSON.stringify(incoming)], 'incoming.json', { type: 'application/json' })
    );
    await user.click(await screen.findByRole('button', { name: '生成导入前备份' }));
    expect(screen.getByRole('button', { name: '关闭' })).toBeDisabled();

    view.unmount();
    await act(async () => { resolveDownload(); });

    expect(changed).toBe(0);
    expect(await repository.getRecords()).toHaveLength(0);
  });

  it('ignores a stale history load after the repository changes', async () => {
    const pendingBase = await repositoryForTest();
    const currentRepository = await repositoryForTest();
    const settings = await pendingBase.getSettings();
    let resolveRecords!: (records: WorkoutRecord[]) => void;
    let resolveSettings!: (value: typeof settings) => void;
    const pendingRepository = {
      ...pendingBase,
      getRecords: () => new Promise<WorkoutRecord[]>((resolve) => { resolveRecords = resolve; }),
      getSettings: () => new Promise<typeof settings>((resolve) => { resolveSettings = resolve; })
    };
    await currentRepository.replaceAll({
      format: 'workout-executor-backup',
      schemaVersion: 1,
      exportedAt: '2026-08-07T08:00:00.000Z',
      planVersion: workoutPlanV6.version,
      drafts: [],
      records: [record('d6af0ff3-1a1c-4cc2-9b03-99dcc0995b60', workoutPlanV6.mainSequence[0], '2026-08-06T08:00:00.000Z')],
      settings
    });

    const view = render(<HistoryPage repository={pendingRepository} />);
    view.rerender(<HistoryPage repository={currentRepository} />);
    expect(await screen.findByText('计划 3：腿 + 核心 + 胸肩手臂')).toBeInTheDocument();

    await act(async () => {
      resolveRecords([record('783a63b9-a592-439e-8ecf-6eea3f123001', workoutPlanV6.mainSequence[1], '2026-08-07T08:00:00.000Z')]);
      resolveSettings(settings);
    });

    expect(screen.getByText('计划 3：腿 + 核心 + 胸肩手臂')).toBeInTheDocument();
    expect(screen.queryByText('计划 2：胸 + 背 + 肩')).not.toBeInTheDocument();
  });
});
