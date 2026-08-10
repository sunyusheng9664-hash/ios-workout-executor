import type { WorkoutRepository } from '../domain/types';

export interface PersistentStorageApi {
  persisted?: () => Promise<boolean>;
  persist?: () => Promise<boolean>;
}

export async function requestPersistentStorage(
  repository: WorkoutRepository,
  storage?: PersistentStorageApi
): Promise<boolean | null> {
  let result: boolean | null = null;

  try {
    const browserStorage =
      storage ?? (typeof navigator === 'undefined' ? undefined : (navigator.storage as PersistentStorageApi | undefined));
    if (typeof browserStorage?.persisted === 'function') {
      result = (await browserStorage.persisted())
        ? true
        : typeof browserStorage.persist === 'function'
          ? await browserStorage.persist()
          : null;
    }
  } catch {
    result = null;
  }

  const settings = await repository.getSettings();
  await repository.saveSettings({ ...settings, storagePersisted: result });
  return result;
}
