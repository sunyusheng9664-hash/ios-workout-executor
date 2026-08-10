import type { IDBPDatabase } from 'idb';
import { openWorkoutDatabase, type WorkoutDatabaseSchema } from './db';
import type {
  BackupEnvelope,
  ExercisePerformance,
  WorkoutDraft,
  WorkoutRecord,
  WorkoutRepository,
  WorkoutSnapshot
} from '../domain/types';

const ACTIVE_DRAFT_KEY = 'active';

const normalizeRecord = (record: WorkoutRecord): WorkoutRecord => ({
  ...record,
  entryMethod: record.entryMethod ?? 'live'
});

const isValidIsoTime = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false;
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) && date.toISOString() === value;
};

const sameLocalCalendarDate = (left: string, right: string): boolean => {
  const leftDate = new Date(left);
  const rightDate = new Date(right);

  return (
    leftDate.getFullYear() === rightDate.getFullYear() &&
    leftDate.getMonth() === rightDate.getMonth() &&
    leftDate.getDate() === rightDate.getDate()
  );
};

const newestRecords = async (database: IDBPDatabase<WorkoutDatabaseSchema>): Promise<WorkoutRecord[]> => {
  const transaction = database.transaction('records');
  const index = transaction.store.index('by-completedAt');
  const records: WorkoutRecord[] = [];
  let cursor = await index.openCursor(null, 'prev');

  while (cursor) {
    records.push(normalizeRecord(cursor.value));
    cursor = await cursor.continue();
  }

  await transaction.done;
  return records;
};

export async function createWorkoutRepository(dbName?: string): Promise<WorkoutRepository> {
  const database = await openWorkoutDatabase(dbName);

  return {
    async getMeta() {
      const meta = await database.get('meta', 'singleton');
      if (!meta) throw new Error('META_NOT_INITIALIZED');
      return meta;
    },

    async getSettings() {
      const settings = await database.get('settings', 'singleton');
      if (!settings) throw new Error('SETTINGS_NOT_INITIALIZED');
      return settings;
    },

    async saveSettings(settings) {
      await database.put('settings', settings);
    },

    async getActiveDraft() {
      return (await database.get('drafts', ACTIVE_DRAFT_KEY)) ?? null;
    },

    async getRecords() {
      return newestRecords(database);
    },

    async startDraft(snapshot: WorkoutSnapshot, now: string) {
      const transaction = database.transaction('drafts', 'readwrite');
      const existing = await transaction.store.get(ACTIVE_DRAFT_KEY);
      if (existing) {
        await transaction.done;
        throw new Error('ACTIVE_DRAFT_EXISTS');
      }

      const draft: WorkoutDraft = {
        id: crypto.randomUUID(),
        snapshot,
        startedAt: now,
        currentStepIndex: 0,
        updatedAt: now
      };
      await transaction.store.put(draft, ACTIVE_DRAFT_KEY);
      await transaction.done;
      return draft;
    },

    async updateDraftIndex(id, index, now) {
      const transaction = database.transaction('drafts', 'readwrite');
      const draft = await transaction.store.get(ACTIVE_DRAFT_KEY);
      if (!draft || draft.id !== id) {
        await transaction.done;
        throw new Error('DRAFT_NOT_FOUND');
      }

      await transaction.store.put({ ...draft, currentStepIndex: index, updatedAt: now }, ACTIVE_DRAFT_KEY);
      await transaction.done;
    },

    async completeDraft(id, performances: ExercisePerformance[], note, now) {
      const transaction = database.transaction(['drafts', 'records'], 'readwrite');
      const records = transaction.objectStore('records');
      const draftStore = transaction.objectStore('drafts');
      const existingRecord = await records.get(id);
      if (existingRecord) {
        await transaction.done;
        throw new Error('ALREADY_COMPLETED');
      }

      const draft = await draftStore.get(ACTIVE_DRAFT_KEY);
      if (!draft || draft.id !== id) {
        await transaction.done;
        throw new Error('DRAFT_NOT_FOUND');
      }

      const record: WorkoutRecord = {
        id: draft.id,
        snapshot: draft.snapshot,
        startedAt: draft.startedAt,
        completedAt: now,
        updatedAt: now,
        status: 'completed',
        performances,
        note,
        entryMethod: 'live'
      };
      await records.put(record);
      await draftStore.delete(ACTIVE_DRAFT_KEY);
      await transaction.done;
      return record;
    },

    async createBackfill(snapshot, completedAt, now, note) {
      const transaction = database.transaction(['drafts', 'records'], 'readwrite');
      const draftStore = transaction.objectStore('drafts');
      const records = transaction.objectStore('records');
      const activeDraft = await draftStore.get(ACTIVE_DRAFT_KEY);
      if (activeDraft) {
        await transaction.done;
        throw new Error('ACTIVE_DRAFT_EXISTS');
      }
      if (!isValidIsoTime(completedAt) || !isValidIsoTime(now)) {
        await transaction.done;
        throw new Error('INVALID_BACKFILL_TIME');
      }
      if (Date.parse(completedAt) > Date.parse(now)) {
        await transaction.done;
        throw new Error('BACKFILL_IN_FUTURE');
      }

      const record: WorkoutRecord = {
        id: crypto.randomUUID(),
        snapshot,
        startedAt: completedAt,
        completedAt,
        updatedAt: now,
        status: 'completed',
        performances: [],
        note,
        entryMethod: 'backfill'
      };
      await records.put(record);
      await transaction.done;
      return record;
    },

    async deleteBackfill(id) {
      const transaction = database.transaction('records', 'readwrite');
      const record = await transaction.store.get(id);
      if (!record) {
        await transaction.done;
        throw new Error('RECORD_NOT_FOUND');
      }
      if (normalizeRecord(record).entryMethod !== 'backfill') {
        await transaction.done;
        throw new Error('BACKFILL_DELETE_NOT_ALLOWED');
      }

      await transaction.store.delete(id);
      await transaction.done;
    },

    async undoLatestCompletion(now) {
      const transaction = database.transaction('records', 'readwrite');
      const index = transaction.store.index('by-completedAt');
      let cursor = await index.openCursor(null, 'prev');
      let latestCompletion: WorkoutRecord | null = null;

      while (cursor) {
        if (cursor.value.status === 'completed') {
          latestCompletion = normalizeRecord(cursor.value);
          break;
        }
        cursor = await cursor.continue();
      }

      if (!latestCompletion) {
        await transaction.done;
        throw new Error('UNDO_NOT_AVAILABLE');
      }
      if (!sameLocalCalendarDate(latestCompletion.completedAt, now)) {
        await transaction.done;
        throw new Error('UNDO_WINDOW_EXPIRED');
      }

      await transaction.store.put({ ...latestCompletion, status: 'undone', updatedAt: now });
      await transaction.done;
    },

    async replaceAll(envelope: BackupEnvelope) {
      if (envelope.drafts.length > 1) throw new Error('INVALID_BACKUP_DRAFTS');

      const transaction = database.transaction(['drafts', 'records', 'settings'], 'readwrite');
      try {
        const drafts = transaction.objectStore('drafts');
        const records = transaction.objectStore('records');
        await drafts.clear();
        await records.clear();
        if (envelope.drafts[0]) await drafts.put(envelope.drafts[0], ACTIVE_DRAFT_KEY);
        for (const record of envelope.records) await records.put(normalizeRecord(record));
        await transaction.objectStore('settings').put(envelope.settings);
        await transaction.done;
      } catch (error) {
        transaction.abort();
        await transaction.done.catch(() => undefined);
        throw error;
      }
    }
  };
}
