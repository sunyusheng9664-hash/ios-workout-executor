import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HistoryPage } from '../src/features/history/HistoryPage';
import { composeWorkout } from '../src/domain/composeWorkout';
import { workoutPlanV5 } from '../src/domain/workoutPlanV5';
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
  snapshot: composeWorkout(template, workoutPlanV5),
  startedAt: completedAt,
  completedAt,
  updatedAt: completedAt,
  status,
  performances: [],
  note: null
});

describe('HistoryPage', () => {
  it('counts only completed main sessions and lists records newest first with undone status', async () => {
    const repository = await repositoryForTest();
    await repository.replaceAll({
      format: 'workout-executor-backup',
      schemaVersion: 1,
      exportedAt: '2026-08-07T08:00:00.000Z',
      planVersion: workoutPlanV5.version,
      drafts: [],
      records: [
        record('d6af0ff3-1a1c-4cc2-9b03-99dcc0995b60', workoutPlanV5.mainSequence[0], '2026-08-04T08:00:00.000Z'),
        record('783a63b9-a592-439e-8ecf-6eea3f123001', workoutPlanV5.mainSequence[1], '2026-08-06T08:00:00.000Z'),
        record('49bbdd7e-7671-4de7-b54d-2603c2b71836', workoutPlanV5.mainSequence[2], '2026-08-07T08:00:00.000Z', 'undone'),
        record('4c72813f-bd2b-41c3-91ff-21f06a9b4596', workoutPlanV5.auxiliary[1], '2026-08-05T08:00:00.000Z'),
        record('78001138-84ec-43fd-9d52-201a2b05b2e8', workoutPlanV5.mainSequence[3], '2026-07-30T08:00:00.000Z')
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
    const newest = screen.getByText('背 + 二头 + 体态改善');
    const older = screen.getByText('腿 + 核心');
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
      workoutPlanV5.mainSequence[0],
      '2026-08-06T08:00:00.000Z'
    );
    const incoming: BackupEnvelope = {
      format: 'workout-executor-backup',
      schemaVersion: 1,
      exportedAt: '2026-08-07T08:00:00.000Z',
      planVersion: workoutPlanV5.version,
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
    expect(screen.getByRole('button', { name: '确认导入' })).toBeInTheDocument();
  });
});
