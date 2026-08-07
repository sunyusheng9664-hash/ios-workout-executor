import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, test } from '@playwright/test';
import { cleanupTemporaryRoot, prepareProductionCopy } from './production-server.js';

const digest = async (path: string): Promise<string> =>
  createHash('sha256').update(await readFile(path)).digest('hex');

test('rebuilds a clean temporary production copy without allowing mutations to reach workspace dist', async () => {
  const fixtureRoot = join(tmpdir(), `workout-executor-e2e-${process.pid}-${randomUUID()}`);
  const source = join(fixtureRoot, 'workspace-dist');
  const target = join(fixtureRoot, 'served-dist');
  const sourceWorker = join(source, 'sw.js');
  const targetWorker = join(target, 'sw.js');

  try {
    await mkdir(source, { recursive: true });
    await mkdir(target, { recursive: true });
    await writeFile(sourceWorker, 'production-worker');
    await writeFile(join(source, 'index.html'), '<main>production</main>');
    await writeFile(join(target, 'stale.txt'), 'must disappear');
    const workspaceHash = await digest(sourceWorker);

    await prepareProductionCopy(source, target);

    await expect(readFile(join(target, 'stale.txt'))).rejects.toThrow();
    expect(await digest(targetWorker)).toBe(workspaceHash);
    await writeFile(targetWorker, 'mutated-test-worker');
    expect(await digest(targetWorker)).not.toBe(workspaceHash);
    expect(await digest(sourceWorker)).toBe(workspaceHash);

    await prepareProductionCopy(source, target);
    expect(await digest(targetWorker)).toBe(workspaceHash);
    expect(await digest(sourceWorker)).toBe(workspaceHash);

    await cleanupTemporaryRoot(fixtureRoot);
    await expect(readFile(targetWorker)).rejects.toThrow();
  } finally {
    await rm(fixtureRoot, { recursive: true, force: true });
  }
});
