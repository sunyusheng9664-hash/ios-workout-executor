import type { WorkoutRepository } from '../domain/types';

export interface PersistentStorageApi {
  persisted(): Promise<boolean>;
  persist(): Promise<boolean>;
}

const browserStorage = (): PersistentStorageApi | undefined => {
  if (typeof navigator === 'undefined') return undefined;
  const storage = navigator.storage;
  if (!storage || typeof storage.persisted !== 'function' || typeof storage.persist !== 'function') return undefined;
  return storage;
};

export async function requestPersistentStorage(
  repository: WorkoutRepository,
  storage: PersistentStorageApi | undefined = browserStorage()
): Promise<boolean | null> {
  let result: boolean | null = null;

  try {
    if (storage) result = (await storage.persisted()) || (await storage.persist());
  } catch {
    result = null;
  }

  const settings = await repository.getSettings();
  await repository.saveSettings({ ...settings, storagePersisted: result });
  return result;
}
