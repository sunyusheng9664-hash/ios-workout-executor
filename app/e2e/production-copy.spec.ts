import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat, symlink, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, test } from '@playwright/test';
import { preview } from 'vite';
import {
  createOwnedTemporaryRoot,
  prepareProductionCopy,
  readOwnedRun,
  removeOwnedTemporaryRoot,
  runProductionBuild,
  runProductionServer,
  shutdownPreviewAndCleanup
} from './production-server.js';

const digest = async (path: string): Promise<string> =>
  createHash('sha256').update(await readFile(path)).digest('hex');

const treeDigest = async (root: string): Promise<string> => {
  const hash = createHash('sha256');
  const visit = async (directory: string, prefix = ''): Promise<void> => {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
      const relativePath = join(prefix, entry.name);
      const absolutePath = join(directory, entry.name);
      hash.update(`${entry.isDirectory() ? 'd' : 'f'}:${relativePath}\0`);
      if (entry.isDirectory()) await visit(absolutePath, relativePath);
      else hash.update(await readFile(absolutePath));
    }
  };
  await visit(root);
  return hash.digest('hex');
};

const optionalTreeDigest = async (root: string): Promise<string> => {
  try {
    return await treeDigest(root);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 'missing';
    throw error;
  }
};

test('copies and removes only paths carrying this run ownership marker', async () => {
  const owner = await createOwnedTemporaryRoot(randomUUID());
  try {
    await mkdir(owner.buildDist);
    await writeFile(join(owner.buildDist, 'sw.js'), 'production-worker');
    await writeFile(join(owner.buildDist, 'index.html'), '<main>production</main>');
    const buildHash = await digest(join(owner.buildDist, 'sw.js'));

    await prepareProductionCopy(owner);
    expect(await digest(join(owner.servedDist, 'sw.js'))).toBe(buildHash);
    await writeFile(join(owner.servedDist, 'sw.js'), 'mutated-test-worker');
    expect(await digest(join(owner.servedDist, 'sw.js'))).not.toBe(buildHash);
    expect(await digest(join(owner.buildDist, 'sw.js'))).toBe(buildHash);

    await prepareProductionCopy(owner);
    expect(await digest(join(owner.servedDist, 'sw.js'))).toBe(buildHash);
    expect((await readOwnedRun(owner.runToken)).root).toBe(owner.root);

    await removeOwnedTemporaryRoot(owner);
    await expect(stat(owner.root)).rejects.toMatchObject({ code: 'ENOENT' });
  } finally {
    await rm(owner.root, { recursive: true, force: true });
  }
});

test('rejects symlink and external paths without deleting an external sentinel', async () => {
  const owner = await createOwnedTemporaryRoot(randomUUID());
  const external = await mkdtemp(join(tmpdir(), 'workout-executor-external-sentinel-'));
  const sentinel = join(external, 'keep.txt');
  const parkedRoot = `${owner.root}-parked`;
  let ownerRemoved = false;
  await writeFile(sentinel, 'keep');

  try {
    await mkdir(owner.buildDist);
    await writeFile(join(owner.buildDist, 'index.html'), '<main>production</main>');
    await symlink(external, owner.servedDist, 'dir');
    await expect(prepareProductionCopy(owner)).rejects.toThrow('UNSAFE_OWNED_PATH');
    expect(await readFile(sentinel, 'utf8')).toBe('keep');

    await expect(removeOwnedTemporaryRoot({ ...owner, root: external })).rejects.toThrow('UNSAFE_OWNED_ROOT');
    expect(await readFile(sentinel, 'utf8')).toBe('keep');

    await rename(owner.root, parkedRoot);
    await symlink(external, owner.root, 'dir');
    await expect(removeOwnedTemporaryRoot(owner)).rejects.toThrow('UNSAFE_OWNED_ROOT');
    expect(await readFile(sentinel, 'utf8')).toBe('keep');
    await unlink(owner.root);
    await rename(parkedRoot, owner.root);
    await removeOwnedTemporaryRoot(owner);
    ownerRemoved = true;
  } finally {
    if (!ownerRemoved) {
      await rm(owner.root, { recursive: true, force: true });
      await rm(owner.locatorPath, { force: true });
    }
    await rm(parkedRoot, { recursive: true, force: true });
    await rm(external, { recursive: true, force: true });
  }
});

test('builds the production PWA directly into owned temporary storage', async () => {
  const owner = await createOwnedTemporaryRoot(randomUUID());
  const workspaceDist = join(process.cwd(), 'dist');
  try {
    const before = await optionalTreeDigest(workspaceDist);
    await runProductionBuild(owner, process.cwd());
    expect((await stat(join(owner.buildDist, 'sw.js'))).isFile()).toBe(true);
    expect((await stat(join(owner.buildDist, 'manifest.webmanifest'))).isFile()).toBe(true);
    expect(await optionalTreeDigest(workspaceDist)).toBe(before);
  } finally {
    await removeOwnedTemporaryRoot(owner);
  }
});

test('closes a real preview server before removing its owned files', async () => {
  const owner = await createOwnedTemporaryRoot(randomUUID());
  await mkdir(owner.servedDist);
  await writeFile(join(owner.servedDist, 'index.html'), '<main>lifecycle</main>');
  const server = await preview({
    configFile: false,
    root: process.cwd(),
    build: { outDir: owner.servedDist },
    preview: { host: '127.0.0.1', port: 0 }
  });
  const address = server.httpServer.address();
  if (!address || typeof address === 'string') throw new Error('PREVIEW_ADDRESS_UNAVAILABLE');
  const url = `http://127.0.0.1:${address.port}`;
  expect(await (await fetch(url)).text()).toContain('lifecycle');

  await shutdownPreviewAndCleanup(server, owner);

  await expect(fetch(url)).rejects.toThrow();
  await expect(stat(owner.root)).rejects.toMatchObject({ code: 'ENOENT' });
});

test('cleans the owned root when the production build cannot start', async () => {
  const runToken = randomUUID();
  await expect(runProductionServer({
    cwd: process.cwd(),
    runToken,
    port: 0,
    env: { ...process.env, PATH: '' }
  })).rejects.toThrow();
  await expect(readOwnedRun(runToken)).rejects.toThrow('OWNED_RUN_NOT_FOUND');
});
