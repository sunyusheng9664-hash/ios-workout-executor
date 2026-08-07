import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestPersistentStorage } from '../src/data/storageProtection';
import { createWorkoutRepository } from '../src/data/workoutRepository';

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

  it('returns null when the browser storage persistence API is unavailable', async () => {
    const repository = await repositoryForTest();

    await expect(requestPersistentStorage(repository, undefined)).resolves.toBeNull();
    expect(await repository.getSettings()).toMatchObject({ storagePersisted: null });
  });
});
