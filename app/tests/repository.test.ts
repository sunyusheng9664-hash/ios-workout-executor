import { afterEach, describe, expect, it } from 'vitest';
import { createWorkoutRepository } from '../src/data/workoutRepository';
import { resolveNextWorkout } from '../src/domain/resolveNextWorkout';
import { workoutPlanV6 } from '../src/domain/workoutPlanV6';
import type {
  AppMeta,
  ExercisePerformance,
  UserSettings,
  WorkoutDraft,
  WorkoutRecord,
  WorkoutSnapshot
} from '../src/domain/types';

const databaseNames: string[] = [];

const deleteDatabase = (name: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.addEventListener('success', () => resolve());
    request.addEventListener('error', () => reject(request.error));
  });

afterEach(async () => {
  await Promise.all(databaseNames.splice(0).map(deleteDatabase));
});

const repositoryForTest = async () => {
  const name = `workout-repository-test-${crypto.randomUUID()}`;
  databaseNames.push(name);
  return createWorkoutRepository(name);
};

const seedVersionOneDatabase = async (
  name: string,
  meta: AppMeta,
  draft: WorkoutDraft,
  record: WorkoutRecord
): Promise<void> => {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.addEventListener('upgradeneeded', () => {
      const database = request.result;
      database.createObjectStore('meta', { keyPath: 'id' });
      database.createObjectStore('settings', { keyPath: 'id' });
      database.createObjectStore('drafts');
      const records = database.createObjectStore('records', { keyPath: 'id' });
      records.createIndex('by-completedAt', 'completedAt');
      records.createIndex('by-status', 'status');

      const transaction = request.transaction;
      if (!transaction) throw new Error('MISSING_UPGRADE_TRANSACTION');
      transaction.objectStore('meta').put(meta);
      transaction.objectStore('settings').put({
        id: 'singleton',
        installHelpDismissed: false,
        lastBackupAt: null,
        storagePersisted: null
      } satisfies UserSettings);
      transaction.objectStore('drafts').put(draft, 'active');
      transaction.objectStore('records').put(record);
    });
    request.addEventListener('success', () => {
      request.result.close();
      resolve();
    });
    request.addEventListener('error', () => reject(request.error));
  });
};

const legsSnapshot = (): WorkoutSnapshot => ({
  templateId: 'legs-core',
  title: '腿 + 核心',
  category: 'main',
  planVersion: '2026-08-06-v5',
  steps: []
});

const pullSnapshot = (): WorkoutSnapshot => ({
  templateId: 'pull-posture',
  title: '拉 + 体态',
  category: 'main',
  planVersion: '2026-08-06-v5',
  steps: []
});

const blankPerformance = (): ExercisePerformance => ({
  exerciseId: 'bodyweight-squat',
  orderIndex: 0,
  load: null,
  loadUnit: null,
  actualTarget: null,
  deviationNote: null
});

describe('WorkoutRepository', () => {
  it('initializes singleton meta and settings', async () => {
    const repository = await repositoryForTest();

    await expect(repository.getMeta()).resolves.toMatchObject({
      id: 'singleton',
      schemaVersion: 1,
      planVersion: '2026-08-10-v6'
    });
    await expect(repository.getSettings()).resolves.toEqual({
      id: 'singleton',
      installHelpDismissed: false,
      lastBackupAt: null,
      storagePersisted: null
    });
  });

  it('updates only metadata when opening a v1 database with persisted v5 snapshots', async () => {
    const name = `workout-repository-test-${crypto.randomUUID()}`;
    databaseNames.push(name);
    const legacyDraft: WorkoutDraft = {
      id: 'legacy-draft',
      snapshot: legsSnapshot(),
      startedAt: '2026-08-07T08:00:00.000Z',
      currentStepIndex: 2,
      updatedAt: '2026-08-07T08:05:00.000Z'
    };
    const legacyRecord: WorkoutRecord = {
      id: 'legacy-record',
      snapshot: pullSnapshot(),
      startedAt: '2026-08-06T08:00:00.000Z',
      completedAt: '2026-08-06T09:00:00.000Z',
      updatedAt: '2026-08-06T09:00:00.000Z',
      status: 'completed',
      performances: [],
      note: null
    };
    const legacyMeta: AppMeta = {
      id: 'singleton',
      schemaVersion: 1,
      planVersion: '2026-08-06-v5',
      installedAt: '2026-08-06T00:00:00.000Z'
    };
    await seedVersionOneDatabase(name, legacyMeta, legacyDraft, legacyRecord);
    const draftBefore = structuredClone(legacyDraft);
    const recordBefore = structuredClone(legacyRecord);

    const repository = await createWorkoutRepository(name);

    await expect(repository.getMeta()).resolves.toEqual({
      ...legacyMeta,
      planVersion: '2026-08-10-v6'
    });
    await expect(repository.getActiveDraft()).resolves.toEqual(draftBefore);
    await expect(repository.getRecords()).resolves.toEqual([recordBefore]);
  });

  it('rejects starting a second draft while an active draft exists', async () => {
    const repository = await repositoryForTest();
    await repository.startDraft(legsSnapshot(), '2026-08-07T08:00:00.000Z');

    await expect(repository.startDraft(pullSnapshot(), '2026-08-07T08:01:00.000Z')).rejects.toThrow(
      'ACTIVE_DRAFT_EXISTS'
    );
  });

  it('persists a draft index after reopening the same database', async () => {
    const name = `workout-repository-test-${crypto.randomUUID()}`;
    databaseNames.push(name);
    const repository = await createWorkoutRepository(name);
    const draft = await repository.startDraft(legsSnapshot(), '2026-08-07T08:00:00.000Z');
    await repository.updateDraftIndex(draft.id, 3, '2026-08-07T08:05:00.000Z');

    const reopened = await createWorkoutRepository(name);

    await expect(reopened.getActiveDraft()).resolves.toMatchObject({
      id: draft.id,
      currentStepIndex: 3,
      updatedAt: '2026-08-07T08:05:00.000Z'
    });
  });

  it('allows exactly one concurrent confirmation and rejects the duplicate as already completed', async () => {
    const repository = await repositoryForTest();
    const draft = await repository.startDraft(legsSnapshot(), '2026-08-07T08:00:00.000Z');
    const completedAt = '2026-08-07T09:00:00.000Z';

    const results = await Promise.allSettled([
      repository.completeDraft(draft.id, [], null, completedAt),
      repository.completeDraft(draft.id, [], null, completedAt)
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(results.find((result) => result.status === 'fulfilled')).toMatchObject({
      status: 'fulfilled',
      value: { id: draft.id, status: 'completed', completedAt }
    });
    expect(results.find((result) => result.status === 'rejected')).toMatchObject({
      status: 'rejected',
      reason: expect.objectContaining({ message: 'ALREADY_COMPLETED' })
    });
    await expect(repository.getActiveDraft()).resolves.toBeNull();
    await expect(repository.getRecords()).resolves.toHaveLength(1);
  });

  it('rolls back completion when IndexedDB cannot clone a record value', async () => {
    const repository = await repositoryForTest();
    const draft = await repository.startDraft(legsSnapshot(), '2026-08-07T08:00:00.000Z');
    const unserializablePerformance: ExercisePerformance = {
      ...blankPerformance(),
      deviationNote: (() => undefined) as unknown as string | null
    };

    await expect(
      repository.completeDraft(draft.id, [unserializablePerformance], null, '2026-08-07T09:00:00.000Z')
    ).rejects.toMatchObject({ name: 'DataCloneError' });
    await expect(repository.getRecords()).resolves.toHaveLength(0);
    await expect(repository.getActiveDraft()).resolves.toMatchObject({ id: draft.id });
  });

  it('preserves blank performance values as null', async () => {
    const repository = await repositoryForTest();
    const draft = await repository.startDraft(legsSnapshot(), '2026-08-07T08:00:00.000Z');

    await repository.completeDraft(draft.id, [blankPerformance()], null, '2026-08-07T09:00:00.000Z');

    await expect(repository.getRecords()).resolves.toMatchObject([
      { performances: [blankPerformance()] }
    ]);
  });

  it('keeps the saved workout snapshot when the live plan data changes', async () => {
    const repository = await repositoryForTest();
    const snapshot = legsSnapshot();
    const draft = await repository.startDraft(snapshot, '2026-08-07T08:00:00.000Z');
    snapshot.title = '已变更的实时计划';

    await repository.completeDraft(draft.id, [], null, '2026-08-07T09:00:00.000Z');

    expect((await repository.getRecords())[0].snapshot.title).toBe('腿 + 核心');
  });

  it('returns completed history newest first', async () => {
    const repository = await repositoryForTest();
    const first = await repository.startDraft(legsSnapshot(), '2026-08-06T08:00:00.000Z');
    await repository.completeDraft(first.id, [], null, '2026-08-06T09:00:00.000Z');
    const second = await repository.startDraft(pullSnapshot(), '2026-08-07T08:00:00.000Z');
    await repository.completeDraft(second.id, [], null, '2026-08-07T09:00:00.000Z');

    expect((await repository.getRecords()).map((record) => record.id)).toEqual([second.id, first.id]);
  });

  it('marks only today\'s latest completion undone while retaining it for history and resolution', async () => {
    const repository = await repositoryForTest();
    const draft = await repository.startDraft(legsSnapshot(), '2026-08-07T08:00:00.000Z');
    await repository.completeDraft(draft.id, [], null, '2026-08-07T09:00:00.000Z');

    await repository.undoLatestCompletion('2026-08-07T12:00:00.000Z');

    const records = await repository.getRecords();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ id: draft.id, status: 'undone' });
    expect(resolveNextWorkout(workoutPlanV6, records, null).template.id).toBe('plan-3');
  });
});
