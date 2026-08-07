import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestPersistentStorage } from '../src/data/storageProtection';
import { createWorkoutRepository } from '../src/data/workoutRepository';

const databaseNames: string[] = [];
const originalStorageDescriptor = Object.getOwnPropertyDescriptor(navigator, 'storage');

const deleteDatabase = (name: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.addEventListener('success', () => resolve());
    request.addEventListener('error', () => reject(request.error));
  });

afterEach(async () => {
  await Promise.all(databaseNames.splice(0).map(deleteDatabase));
  if (originalStorageDescriptor) Object.defineProperty(navigator, 'storage', originalStorageDescriptor);
  else delete (navigator as Navigator & { storage?: StorageManager }).storage;
});

const repositoryForTest = async () => {
  const name = `storage-protection-test-${crypto.randomUUID()}`;
  databaseNames.push(name);
  return createWorkoutRepository(name);
};

describe('requestPersistentStorage', () => {
  it('checks the current persistence state first and saves a successful request', async () => {
    const repository = await repositoryForTest();
    const persisted = vi.fn().mockResolvedValue(false);
    const persist = vi.fn().mockResolvedValue(true);

    await expect(requestPersistentStorage(repository, { persisted, persist })).resolves.toBe(true);

    expect(persisted).toHaveBeenCalledBefore(persist);
    expect(await repository.getSettings()).toMatchObject({ storagePersisted: true });
  });

  it('saves a false result without blocking repository use', async () => {
    const repository = await repositoryForTest();

    await expect(
      requestPersistentStorage(repository, { persisted: async () => false, persist: async () => false })
    ).resolves.toBe(false);

    expect(await repository.getSettings()).toMatchObject({ storagePersisted: false });
  });

  it('returns null after a false persisted response when persist is unavailable', async () => {
    const repository = await repositoryForTest();
    const persisted = vi.fn().mockResolvedValue(false);

    await expect(requestPersistentStorage(repository, { persisted })).resolves.toBeNull();
    expect(persisted).toHaveBeenCalledTimes(1);
    expect(await repository.getSettings()).toMatchObject({ storagePersisted: null });
  });

  it('reads persisted state even when persist is unavailable', async () => {
    const repository = await repositoryForTest();
    const persisted = vi.fn().mockResolvedValue(true);
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { persisted } });

    await expect(requestPersistentStorage(repository)).resolves.toBe(true);

    expect(persisted).toHaveBeenCalledTimes(1);
    expect(await repository.getSettings()).toMatchObject({ storagePersisted: true });
  });

  it('returns null when reading the browser storage capability throws', async () => {
    const repository = await repositoryForTest();
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      get: () => {
        throw new Error('CAPABILITY_READ_FAILED');
      }
    });

    await expect(requestPersistentStorage(repository)).resolves.toBeNull();
    expect(await repository.getSettings()).toMatchObject({ storagePersisted: null });
  });
});
