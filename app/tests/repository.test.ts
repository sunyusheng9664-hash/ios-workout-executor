import { afterEach, describe, expect, it } from 'vitest';
import { createWorkoutRepository } from '../src/data/workoutRepository';
import { resolveNextWorkout } from '../src/domain/resolveNextWorkout';
import { workoutPlanV6 } from '../src/domain/workoutPlanV6';
import type { ExercisePerformance, WorkoutSnapshot } from '../src/domain/types';
import {
  legacyDraftSnapshot,
  legacyRecordSnapshot,
  legacyVersionOneFixture,
  seedVersionOneDatabase
} from './helpers/legacy-v1-database';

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

const legsSnapshot = (): WorkoutSnapshot => legacyDraftSnapshot();

const pullSnapshot = (): WorkoutSnapshot => legacyRecordSnapshot();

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
    const { meta: legacyMeta, draft: legacyDraft, record: legacyRecord } = legacyVersionOneFixture();

    expect(legacyDraft.snapshot.steps).toHaveLength(2);
    expect(legacyDraft.currentStepIndex).toBeGreaterThanOrEqual(0);
    expect(legacyDraft.currentStepIndex).toBeLessThan(legacyDraft.snapshot.steps.length);
    expect(new Set(legacyDraft.snapshot.steps.map(({ imagePath }) => imagePath)).size).toBe(2);
    expect(legacyRecord.snapshot.steps).toHaveLength(2);
    expect(new Set(legacyRecord.snapshot.steps.map(({ imagePath }) => imagePath)).size).toBe(2);

    await seedVersionOneDatabase(name, { meta: legacyMeta, draft: legacyDraft, record: legacyRecord });
    const draftBefore = structuredClone(legacyDraft);
    const recordBefore = structuredClone(legacyRecord);

    const repository = await createWorkoutRepository(name);

    await expect(repository.getMeta()).resolves.toEqual({
      ...legacyMeta,
      planVersion: '2026-08-10-v6'
    });
    await expect(repository.getActiveDraft()).resolves.toEqual(draftBefore);
    await expect(repository.getRecords()).resolves.toEqual([{ ...recordBefore, entryMethod: 'live' }]);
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

  it('marks a normally completed draft as a live record', async () => {
    const repository = await repositoryForTest();
    const draft = await repository.startDraft(legsSnapshot(), '2026-08-07T08:00:00.000Z');

    await expect(repository.completeDraft(draft.id, [], null, '2026-08-07T09:00:00.000Z')).resolves.toMatchObject({
      entryMethod: 'live'
    });
  });

  it('creates a completed backfill with its supplied time, note, and no performances', async () => {
    const repository = await repositoryForTest();

    await expect(
      repository.createBackfill(legsSnapshot(), '2026-08-08T12:00:00.000Z', '2026-08-10T08:00:00.000Z', '旅行补记')
    ).resolves.toMatchObject({
      snapshot: legsSnapshot(),
      startedAt: '2026-08-08T12:00:00.000Z',
      completedAt: '2026-08-08T12:00:00.000Z',
      updatedAt: '2026-08-10T08:00:00.000Z',
      status: 'completed',
      entryMethod: 'backfill',
      performances: [],
      note: '旅行补记'
    });
  });

  it('rejects a backfill while an active draft exists', async () => {
    const repository = await repositoryForTest();
    await repository.startDraft(legsSnapshot(), '2026-08-10T07:00:00.000Z');

    await expect(
      repository.createBackfill(pullSnapshot(), '2026-08-08T12:00:00.000Z', '2026-08-10T08:00:00.000Z', null)
    ).rejects.toThrow('ACTIVE_DRAFT_EXISTS');
  });

  it('rejects a future backfill completion time', async () => {
    const repository = await repositoryForTest();

    await expect(
      repository.createBackfill(legsSnapshot(), '2026-08-10T08:00:00.001Z', '2026-08-10T08:00:00.000Z', null)
    ).rejects.toThrow('BACKFILL_IN_FUTURE');
  });

  it('rejects backfill timestamps that are not canonical UTC ISO strings', async () => {
    const repository = await repositoryForTest();

    await expect(
      repository.createBackfill(legsSnapshot(), '2026-08-08T20:00:00+08:00', '2026-08-10T08:00:00.000Z', null)
    ).rejects.toThrow('INVALID_BACKFILL_TIME');
    await expect(
      repository.createBackfill(legsSnapshot(), '2026-08-08T12:00:00.000Z', '2026-08-10T16:00:00+08:00', null)
    ).rejects.toThrow('INVALID_BACKFILL_TIME');
  });

  it('rejects a backfill timestamp with a normalized invalid calendar date', async () => {
    const repository = await repositoryForTest();

    await expect(
      repository.createBackfill(legsSnapshot(), '2026-02-30T12:00:00.000Z', '2026-08-10T08:00:00.000Z', null)
    ).rejects.toThrow('INVALID_BACKFILL_TIME');
  });

  it('deletes a backfilled record', async () => {
    const repository = await repositoryForTest();
    const backfill = await repository.createBackfill(
      legsSnapshot(),
      '2026-08-08T12:00:00.000Z',
      '2026-08-10T08:00:00.000Z',
      null
    );

    await repository.deleteBackfill(backfill.id);

    await expect(repository.getRecords()).resolves.toEqual([]);
  });

  it('refuses to delete a live record as a backfill', async () => {
    const repository = await repositoryForTest();
    const draft = await repository.startDraft(legsSnapshot(), '2026-08-07T08:00:00.000Z');
    const record = await repository.completeDraft(draft.id, [], null, '2026-08-07T09:00:00.000Z');

    await expect(repository.deleteBackfill(record.id)).rejects.toThrow('BACKFILL_DELETE_NOT_ALLOWED');
    await expect(repository.getRecords()).resolves.toHaveLength(1);
  });

  it('reports a missing backfill record', async () => {
    const repository = await repositoryForTest();

    await expect(repository.deleteBackfill('missing-record')).rejects.toThrow('RECORD_NOT_FOUND');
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
