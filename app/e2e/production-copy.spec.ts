import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, rmdir, stat, symlink, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, test } from '@playwright/test';
import { preview } from 'vite';
import { runBodyWithCleanup, runCleanupSteps } from './fixture-cleanup.js';
import {
  createOwnedTemporaryRoot,
  prepareProductionCopy,
  readOwnedRun,
  removeOwnedTemporaryRoot,
  runProductionBuild,
  runProductionServer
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

const ignoreMissing = async (operation: () => Promise<void>): Promise<void> => {
  try {
    await operation();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
};

type OwnedTemporaryRoot = Awaited<ReturnType<typeof createOwnedTemporaryRoot>>;

const pathExists = async (path: string): Promise<boolean> => {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
};

const assertOwnedRecord = (record: Record<string, unknown>, owner: OwnedTemporaryRoot): void => {
  if (
    record.root !== owner.root
    || record.runToken !== owner.runToken
    || record.ownerToken !== owner.ownerToken
  ) throw new Error('UNSAFE_TEST_FIXTURE_OWNER');
};

const removeOwnedRootFallback = async (owner: OwnedTemporaryRoot): Promise<void> => {
  if (!await pathExists(owner.root)) return;
  const [rootEntry, actualRoot, realTmp] = await Promise.all([
    lstat(owner.root),
    realpath(owner.root),
    realpath(tmpdir())
  ]);
  if (
    !rootEntry.isDirectory()
    || rootEntry.isSymbolicLink()
    || actualRoot !== owner.root
    || dirname(actualRoot) !== realTmp
    || !basename(actualRoot).startsWith('workout-executor-e2e-')
  ) throw new Error('UNSAFE_TEST_FIXTURE_ROOT');
  const markerEntry = await lstat(owner.markerPath);
  if (!markerEntry.isFile() || markerEntry.isSymbolicLink()) throw new Error('UNSAFE_TEST_FIXTURE_MARKER');
  assertOwnedRecord(JSON.parse(await readFile(owner.markerPath, 'utf8')), owner);
  await rm(actualRoot, { recursive: true, force: false });
};

const unlinkOwnedLocator = async (owner: OwnedTemporaryRoot): Promise<void> => {
  if (!await pathExists(owner.locatorPath)) return;
  const [entry, actualLocator, realTmp] = await Promise.all([
    lstat(owner.locatorPath),
    realpath(owner.locatorPath),
    realpath(tmpdir())
  ]);
  if (
    !entry.isFile()
    || entry.isSymbolicLink()
    || actualLocator !== owner.locatorPath
    || dirname(actualLocator) !== realTmp
  ) throw new Error('UNSAFE_TEST_FIXTURE_LOCATOR');
  assertOwnedRecord(JSON.parse(await readFile(owner.locatorPath, 'utf8')), owner);
  await unlink(owner.locatorPath);
};

const cleanupOwnedFixture = async (owner: OwnedTemporaryRoot): Promise<void> => runCleanupSteps([
  async () => {
    if (await pathExists(owner.root) && await pathExists(owner.locatorPath)) {
      await removeOwnedTemporaryRoot(owner);
    }
  },
  () => removeOwnedRootFallback(owner),
  () => unlinkOwnedLocator(owner)
]);

test('copies and removes only paths carrying this run ownership marker', async () => {
  const owner = await createOwnedTemporaryRoot(randomUUID());
  await runBodyWithCleanup(async () => {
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

  }, () => cleanupOwnedFixture(owner));
  await expect(stat(owner.root)).rejects.toMatchObject({ code: 'ENOENT' });
  await expect(stat(owner.locatorPath)).rejects.toMatchObject({ code: 'ENOENT' });
});

test('rejects symlink and external paths without deleting an external sentinel', async () => {
  const owner = await createOwnedTemporaryRoot(randomUUID());
  const collisionRoot = `${owner.root}-parked`;
  const collisionSentinel = join(collisionRoot, 'collision-sentinel.txt');
  let external: string | undefined;
  let parkingParent: string | undefined;
  let parkedRoot: string | undefined;
  let collisionCreated = false;
  let ownerRemoved = false;
  let ownerParked = false;
  let ownerRootIsSymlink = false;

  const cleanupOwner = async () => {
    if (ownerRemoved) return;
    if (ownerRootIsSymlink) {
      await unlink(owner.root);
      ownerRootIsSymlink = false;
    }
    if (ownerParked) {
      if (!parkedRoot) throw new Error('OWNED_PARKING_PATH_MISSING');
      await rename(parkedRoot, owner.root);
      ownerParked = false;
    }
    await removeOwnedTemporaryRoot(owner);
    ownerRemoved = true;
  };

  await runBodyWithCleanup(async () => {
    const realTmp = await realpath(tmpdir());
    external = await mkdtemp(join(realTmp, 'workout-executor-external-sentinel-'));
    parkingParent = await mkdtemp(join(realTmp, 'workout-executor-e2e-parking-'));
    parkedRoot = join(parkingParent, 'parked-owner');
    const sentinel = join(external, 'keep.txt');
    await mkdir(collisionRoot);
    collisionCreated = true;
    await writeFile(collisionSentinel, 'keep', { flag: 'wx' });
    await writeFile(sentinel, 'keep');

    await mkdir(owner.buildDist);
    await writeFile(join(owner.buildDist, 'index.html'), '<main>production</main>');
    await symlink(external, owner.servedDist, 'dir');
    await expect(prepareProductionCopy(owner)).rejects.toThrow('UNSAFE_OWNED_PATH');
    expect(await readFile(sentinel, 'utf8')).toBe('keep');

    await expect(removeOwnedTemporaryRoot({ ...owner, root: external })).rejects.toThrow('UNSAFE_OWNED_ROOT');
    expect(await readFile(sentinel, 'utf8')).toBe('keep');

    await rename(owner.root, parkedRoot);
    ownerParked = true;
    await symlink(external, owner.root, 'dir');
    ownerRootIsSymlink = true;
    await expect(removeOwnedTemporaryRoot(owner)).rejects.toThrow('UNSAFE_OWNED_ROOT');
    expect(await readFile(sentinel, 'utf8')).toBe('keep');
    await unlink(owner.root);
    ownerRootIsSymlink = false;
    await rename(parkedRoot, owner.root);
    ownerParked = false;
    await removeOwnedTemporaryRoot(owner);
    ownerRemoved = true;
    expect(await readFile(collisionSentinel, 'utf8')).toBe('keep');
  }, () => runCleanupSteps([
    cleanupOwner,
    async () => { if (parkingParent) await rm(parkingParent, { recursive: true, force: true }); },
    async () => { if (external) await rm(external, { recursive: true, force: true }); },
    async () => {
      if (!collisionCreated) return;
      await runCleanupSteps([
        () => ignoreMissing(() => unlink(collisionSentinel)),
        () => ignoreMissing(() => rmdir(collisionRoot))
      ]);
    },
    async () => {
      if (!ownerRootIsSymlink) return;
      const entry = await lstat(owner.root);
      if (!entry.isSymbolicLink()) throw new Error('UNSAFE_TEST_FIXTURE_SYMLINK');
      await unlink(owner.root);
      ownerRootIsSymlink = false;
    },
    () => cleanupOwnedFixture(owner)
  ]));
});

test('builds the production PWA directly into owned temporary storage', async () => {
  const owner = await createOwnedTemporaryRoot(randomUUID());
  const workspaceDist = join(process.cwd(), 'dist');
  await runBodyWithCleanup(async () => {
    const before = await optionalTreeDigest(workspaceDist);
    await runProductionBuild(owner, process.cwd());
    expect((await stat(join(owner.buildDist, 'sw.js'))).isFile()).toBe(true);
    expect((await stat(join(owner.buildDist, 'manifest.webmanifest'))).isFile()).toBe(true);
    const manifest = JSON.parse(
      await readFile(join(owner.buildDist, 'manifest.webmanifest'), 'utf8')
    ) as Record<string, unknown>;
    expect(manifest).toMatchObject({
      name: '训练执行器',
      short_name: '训练执行器',
      lang: 'zh-CN'
    });
    expect(await optionalTreeDigest(workspaceDist)).toBe(before);
  }, () => cleanupOwnedFixture(owner));
  await expect(stat(owner.root)).rejects.toMatchObject({ code: 'ENOENT' });
  await expect(stat(owner.locatorPath)).rejects.toMatchObject({ code: 'ENOENT' });
});

test('closes a real preview server before removing its owned files', async () => {
  const owner = await createOwnedTemporaryRoot(randomUUID());
  let server: Awaited<ReturnType<typeof preview>> | undefined;
  let previewClosed = false;
  let url: string | undefined;
  await runBodyWithCleanup(async () => {
    await mkdir(owner.servedDist);
    await writeFile(join(owner.servedDist, 'index.html'), '<main>lifecycle</main>');
    server = await preview({
      configFile: false,
      root: process.cwd(),
      build: { outDir: owner.servedDist },
      preview: { host: '127.0.0.1', port: 0 }
    });
    const address = server.httpServer.address();
    if (!address || typeof address === 'string') throw new Error('PREVIEW_ADDRESS_UNAVAILABLE');
    url = `http://127.0.0.1:${address.port}`;
    expect(await (await fetch(url)).text()).toContain('lifecycle');
  }, () => runCleanupSteps([
    async () => {
      if (!server || previewClosed) return;
      await server.close();
      previewClosed = true;
    },
    () => cleanupOwnedFixture(owner)
  ]));
  if (!url) throw new Error('PREVIEW_URL_UNAVAILABLE');
  await expect(fetch(url)).rejects.toThrow();
  await expect(stat(owner.root)).rejects.toMatchObject({ code: 'ENOENT' });
  await expect(stat(owner.locatorPath)).rejects.toMatchObject({ code: 'ENOENT' });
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
