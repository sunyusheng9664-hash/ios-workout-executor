import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AppMeta, RecordStatus, UserSettings, WorkoutDraft, WorkoutRecord } from '../domain/types';

export const WORKOUT_DATABASE_NAME = 'workout-executor';
export const WORKOUT_DATABASE_VERSION = 1;

export interface WorkoutDatabaseSchema extends DBSchema {
  meta: {
    key: 'singleton';
    value: AppMeta;
  };
  settings: {
    key: 'singleton';
    value: UserSettings;
  };
  drafts: {
    key: 'active';
    value: WorkoutDraft;
  };
  records: {
    key: string;
    value: WorkoutRecord;
    indexes: {
      'by-completedAt': string;
      'by-status': RecordStatus;
    };
  };
}

const initialSettings = (): UserSettings => ({
  id: 'singleton',
  installHelpDismissed: false,
  lastBackupAt: null,
  storagePersisted: null
});

const initialMeta = (): AppMeta => ({
  id: 'singleton',
  schemaVersion: 1,
  planVersion: '2026-08-06-v5',
  installedAt: new Date().toISOString()
});

export async function openWorkoutDatabase(
  dbName = WORKOUT_DATABASE_NAME
): Promise<IDBPDatabase<WorkoutDatabaseSchema>> {
  const db = await openDB<WorkoutDatabaseSchema>(dbName, WORKOUT_DATABASE_VERSION, {
    upgrade(database, oldVersion, _newVersion, transaction) {
      if (oldVersion !== 0) return;

      database.createObjectStore('meta', { keyPath: 'id' });
      database.createObjectStore('settings', { keyPath: 'id' });
      database.createObjectStore('drafts');
      const records = database.createObjectStore('records', { keyPath: 'id' });
      records.createIndex('by-completedAt', 'completedAt');
      records.createIndex('by-status', 'status');

      transaction.objectStore('meta').put(initialMeta());
      transaction.objectStore('settings').put(initialSettings());
    }
  });

  db.onversionchange = () => db.close();
  return db;
}
