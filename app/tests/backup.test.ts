import { afterEach, describe, expect, it } from 'vitest';
import {
  backupFilename,
  createBackup,
  mergeBackup,
  parseBackup,
  previewImport
} from '../src/data/backupService';
import { createWorkoutRepository } from '../src/data/workoutRepository';
import type { BackupEnvelope, WorkoutDraft, WorkoutRecord, WorkoutSnapshot } from '../src/domain/types';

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
  const name = `backup-test-${crypto.randomUUID()}`;
  databaseNames.push(name);
  return createWorkoutRepository(name);
};

const snapshot = (): WorkoutSnapshot => ({
  templateId: 'legs-core',
  title: '腿 + 核心',
  category: 'main',
  planVersion: '2026-08-06-v5',
  steps: []
});

const validDraftSnapshot = (): WorkoutSnapshot => ({
  ...snapshot(),
  steps: [{
    stepId: 'legs-core-bodyweight-squat',
    exerciseId: 'bodyweight-squat',
    exerciseName: '徒手深蹲',
    imagePath: '/exercises/bodyweight-squat.webp',
    prescription: { sets: 4, target: '10–12 次' },
    cues: ['双脚约与肩同宽'],
    commonMistakes: ['膝盖内扣']
  }]
});

const record = (id: string, updatedAt: string, title = '腿 + 核心'): WorkoutRecord => ({
  id,
  snapshot: { ...snapshot(), title },
  startedAt: '2026-08-07T00:00:00.000Z',
  completedAt: '2026-08-07T01:00:00.000Z',
  updatedAt,
  status: 'completed',
  performances: [],
  note: null,
  entryMethod: 'live'
});

const draft = (id: string, updatedAt: string, title = '腿 + 核心'): WorkoutDraft => ({
  id,
  snapshot: { ...validDraftSnapshot(), title },
  startedAt: '2026-08-07T00:00:00.000Z',
  currentStepIndex: 0,
  updatedAt
});

const envelope = (overrides: Partial<BackupEnvelope> = {}): BackupEnvelope => ({
  format: 'workout-executor-backup',
  schemaVersion: 1,
  exportedAt: '2026-08-07T02:00:00.000Z',
  planVersion: '2026-08-06-v5',
  drafts: [],
  records: [],
  settings: {
    id: 'singleton',
    installHelpDismissed: false,
    lastBackupAt: null,
    storagePersisted: null
  },
  ...overrides
});

describe('backupService', () => {
  it('creates a complete portable envelope and local filename', async () => {
    const repository = await repositoryForTest();
    const activeDraft = await repository.startDraft(validDraftSnapshot(), '2026-08-07T00:00:00.000Z');
    await repository.completeDraft(activeDraft.id, [], null, '2026-08-07T01:00:00.000Z');
    const newDraft = await repository.startDraft(validDraftSnapshot(), '2026-08-07T02:00:00.000Z');

    const backup = await createBackup(repository, '2026-08-07T03:00:00.000Z');

    expect(backup).toMatchObject({
      format: 'workout-executor-backup',
      schemaVersion: 1,
      exportedAt: '2026-08-07T03:00:00.000Z',
      drafts: [{ id: newDraft.id }],
      records: [{ id: activeDraft.id }]
    });
    expect(backupFilename(new Date('2026-08-07T09:05:00+08:00'))).toBe(
      'workout-executor-backup-2026-08-07-0905.json'
    );
  });

  it('rebuilds only a valid known backup schema', () => {
    const id = 'd6af0ff3-1a1c-4cc2-9b03-99dcc0995b60';
    const valid = envelope({ records: [record(id, '2026-08-07T01:00:00.000Z')], unexpected: 'ignored' } as Partial<BackupEnvelope>);

    expect(parseBackup(JSON.stringify(valid))).toEqual(envelope({ records: [record(id, '2026-08-07T01:00:00.000Z')] }));
    expect(() => parseBackup('{"schemaVersion":99}')).toThrow('UNSUPPORTED_SCHEMA_VERSION');
    expect(() => parseBackup('{')).toThrow('INVALID_BACKUP_JSON');
    expect(() => parseBackup(JSON.stringify(envelope({ records: [record('not-a-uuid', '2026-08-07T01:00:00.000Z')] })))).toThrow(
      'INVALID_BACKUP'
    );
    expect(() => parseBackup(JSON.stringify(envelope({ records: [{ ...record(id, '2026-08-07T01:00:00.000Z'), status: 'other' }] })))).toThrow(
      'INVALID_BACKUP'
    );
    expect(() => parseBackup(JSON.stringify(envelope({ records: [{ ...record(id, '2026-08-07T01:00:00.000Z'), snapshot: { ...snapshot(), title: undefined } }] })))).toThrow(
      'INVALID_BACKUP'
    );
    expect(() => parseBackup(JSON.stringify(envelope({ exportedAt: '2026-08-07T10:00:00+08:00' })))).toThrow(
      'INVALID_BACKUP'
    );
  });

  it('defaults records without an entry method to live when parsing a legacy backup', () => {
    const id = 'd6af0ff3-1a1c-4cc2-9b03-99dcc0995b60';
    const legacyRecord = { ...record(id, '2026-08-07T01:00:00.000Z') } as Record<string, unknown>;
    delete legacyRecord.entryMethod;

    expect(parseBackup(JSON.stringify({ ...envelope(), records: [legacyRecord] }))).toEqual(
      envelope({ records: [record(id, '2026-08-07T01:00:00.000Z')] })
    );
  });

  it('round-trips a backfilled record entry method', () => {
    const id = 'd6af0ff3-1a1c-4cc2-9b03-99dcc0995b60';
    const backup = envelope({
      records: [{ ...record(id, '2026-08-07T01:00:00.000Z'), entryMethod: 'backfill' }]
    });

    expect(parseBackup(JSON.stringify(backup))).toEqual(backup);
  });

  it('rejects a backup record with an unsupported entry method', () => {
    const id = 'd6af0ff3-1a1c-4cc2-9b03-99dcc0995b60';

    expect(() => parseBackup(JSON.stringify({
      ...envelope(),
      records: [{ ...record(id, '2026-08-07T01:00:00.000Z'), entryMethod: 'manual' }]
    }))).toThrow('INVALID_BACKUP');
  });

  it('rejects empty and out-of-range active drafts before import can change real data', async () => {
    const repository = await repositoryForTest();
    const existing = await repository.startDraft(validDraftSnapshot(), '2026-08-07T00:00:00.000Z');
    const before = await createBackup(repository, '2026-08-07T01:00:00.000Z');
    const candidate = draft(existing.id, '2026-08-07T02:00:00.000Z');

    expect(() => parseBackup(JSON.stringify(envelope({
      drafts: [{ ...candidate, snapshot: { ...candidate.snapshot, steps: [] } }]
    })))).toThrow('INVALID_BACKUP');
    expect(() => parseBackup(JSON.stringify(envelope({
      drafts: [{ ...candidate, currentStepIndex: candidate.snapshot.steps.length }]
    })))).toThrow('INVALID_BACKUP');

    expect(await createBackup(repository, '2026-08-07T03:00:00.000Z')).toEqual({
      ...before,
      exportedAt: '2026-08-07T03:00:00.000Z'
    });
  });

  it('round-trips empty optional performance and note strings', () => {
    const id = 'd6af0ff3-1a1c-4cc2-9b03-99dcc0995b60';
    const backup = envelope({
      records: [
        {
          ...record(id, '2026-08-07T01:00:00.000Z'),
          performances: [
            {
              exerciseId: 'bodyweight-squat',
              orderIndex: 0,
              load: null,
              loadUnit: '',
              actualTarget: '',
              deviationNote: ''
            }
          ],
          note: ''
        }
      ]
    });

    expect(parseBackup(JSON.stringify(backup))).toEqual(backup);
  });

  it('round-trips the exact variable set count used by the v6 plan', () => {
    const variableSetDraft = draft(
      'd6af0ff3-1a1c-4cc2-9b03-99dcc0995b60',
      '2026-08-10T02:00:00.000Z'
    );
    variableSetDraft.snapshot.planVersion = '2026-08-10-v6';
    variableSetDraft.snapshot.steps[0].prescription.sets = '3–4';
    const backup = envelope({
      planVersion: '2026-08-10-v6',
      drafts: [variableSetDraft]
    });

    expect(parseBackup(JSON.stringify(backup))).toEqual(backup);
  });

  it('rejects every non-integer set string other than the exact v6 range', () => {
    const invalidDraft = draft(
      'd6af0ff3-1a1c-4cc2-9b03-99dcc0995b60',
      '2026-08-10T02:00:00.000Z'
    );
    invalidDraft.snapshot.steps[0].prescription.sets = '2–4' as '3–4';

    expect(() => parseBackup(JSON.stringify(envelope({ drafts: [invalidDraft] }))))
      .toThrow('INVALID_BACKUP');
  });

  it('counts incoming additions, updates, and identical records without counting settings', () => {
    const sameId = 'd6af0ff3-1a1c-4cc2-9b03-99dcc0995b60';
    const updateId = '783a63b9-a592-439e-8ecf-6eea3f123001';
    const localOnlyId = '49bbdd7e-7671-4de7-b54d-2603c2b71836';
    const incomingOnlyId = '4c72813f-bd2b-41c3-91ff-21f06a9b4596';
    const local = envelope({
      records: [
        record(sameId, '2026-08-07T01:00:00.000Z'),
        record(updateId, '2026-08-07T01:00:00.000Z', '旧标题'),
        record(localOnlyId, '2026-08-07T01:00:00.000Z')
      ]
    });
    const incoming = envelope({
      records: [
        record(sameId, '2026-08-07T01:00:00.000Z'),
        record(updateId, '2026-08-07T02:00:00.000Z', '新标题'),
        record(incomingOnlyId, '2026-08-07T01:00:00.000Z')
      ]
    });

    expect(previewImport(local, incoming)).toEqual({ add: 1, update: 1, skip: 1 });
  });

  it('keeps local-only records, skips identical IDs, and takes the newest version for duplicate IDs', async () => {
    const repository = await repositoryForTest();
    const sameId = 'd6af0ff3-1a1c-4cc2-9b03-99dcc0995b60';
    const updateId = '783a63b9-a592-439e-8ecf-6eea3f123001';
    const localOnlyId = '49bbdd7e-7671-4de7-b54d-2603c2b71836';
    const incomingOnlyId = '4c72813f-bd2b-41c3-91ff-21f06a9b4596';
    const local = envelope({
      records: [
        record(sameId, '2026-08-07T01:00:00.000Z'),
        record(updateId, '2026-08-07T01:00:00.000Z', '旧标题'),
        record(localOnlyId, '2026-08-07T01:00:00.000Z')
      ]
    });
    const incoming = envelope({
      records: [
        record(sameId, '2026-08-07T01:00:00.000Z'),
        record(updateId, '2026-08-07T02:00:00.000Z', '新标题'),
        record(incomingOnlyId, '2026-08-07T01:00:00.000Z')
      ]
    });

    await repository.replaceAll(local);
    await repository.replaceAll(mergeBackup(await createBackup(repository, '2026-08-07T03:00:00.000Z'), incoming));

    expect(await repository.getRecords()).toEqual(
      expect.arrayContaining([
        record(sameId, '2026-08-07T01:00:00.000Z'),
        record(updateId, '2026-08-07T02:00:00.000Z', '新标题'),
        record(localOnlyId, '2026-08-07T01:00:00.000Z'),
        record(incomingOnlyId, '2026-08-07T01:00:00.000Z')
      ])
    );
  });

  it('retains only the newest active draft and merges portable settings without replacing device storage state', () => {
    const local = envelope({
      drafts: [draft('d6af0ff3-1a1c-4cc2-9b03-99dcc0995b60', '2026-08-07T03:00:00.000Z', '本地草稿')],
      settings: {
        id: 'singleton',
        installHelpDismissed: false,
        lastBackupAt: '2026-08-07T03:00:00.000Z',
        storagePersisted: true
      }
    });
    const incoming = envelope({
      drafts: [draft('783a63b9-a592-439e-8ecf-6eea3f123001', '2026-08-07T04:00:00.000Z', '导入草稿')],
      settings: {
        id: 'singleton',
        installHelpDismissed: true,
        lastBackupAt: '2026-08-07T02:00:00.000Z',
        storagePersisted: false
      }
    });

    expect(mergeBackup(local, incoming)).toMatchObject({
      drafts: [{ id: '783a63b9-a592-439e-8ecf-6eea3f123001' }],
      settings: {
        installHelpDismissed: true,
        lastBackupAt: '2026-08-07T03:00:00.000Z',
        storagePersisted: true
      }
    });
  });

  it('rejects malformed imports before any repository write begins', async () => {
    const repository = await repositoryForTest();
    const existing = await repository.startDraft(snapshot(), '2026-08-07T00:00:00.000Z');
    const before = await createBackup(repository, '2026-08-07T01:00:00.000Z');

    expect(() => parseBackup(JSON.stringify(envelope({ drafts: [{ ...draft(existing.id, '2026-08-07T00:00:00.000Z'), updatedAt: 'not-a-date' }] })))).toThrow(
      'INVALID_BACKUP'
    );

    expect(await createBackup(repository, '2026-08-07T02:00:00.000Z')).toEqual({
      ...before,
      exportedAt: '2026-08-07T02:00:00.000Z'
    });
  });

  it('leaves all stores unchanged when a real IndexedDB restore transaction fails', async () => {
    const repository = await repositoryForTest();
    const local = envelope({ records: [record('d6af0ff3-1a1c-4cc2-9b03-99dcc0995b60', '2026-08-07T01:00:00.000Z')] });
    await repository.replaceAll(local);
    const invalidForIndexedDb = envelope({
      records: [
        {
          ...record('783a63b9-a592-439e-8ecf-6eea3f123001', '2026-08-07T02:00:00.000Z'),
          performances: [{ exerciseId: 'squat', orderIndex: 0, load: null, loadUnit: null, actualTarget: null, deviationNote: (() => undefined) as unknown as string }]
        }
      ]
    });

    await expect(repository.replaceAll(invalidForIndexedDb)).rejects.toMatchObject({ name: 'DataCloneError' });
    expect(await createBackup(repository, '2026-08-07T03:00:00.000Z')).toEqual({
      ...local,
      exportedAt: '2026-08-07T03:00:00.000Z',
      planVersion: '2026-08-10-v6'
    });
  });
});
