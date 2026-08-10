import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import {
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  unlink,
  writeFile
} from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { build, preview } from 'vite';

const OWNER_MARKER = '.workout-executor-owner.json';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const unsafeRoot = () => new Error('UNSAFE_OWNED_ROOT');
const unsafePath = () => new Error('UNSAFE_OWNED_PATH');

const realTemporaryDirectory = () => realpath(tmpdir());

const locatorPathFor = async (runToken) => {
  if (!UUID.test(runToken)) throw unsafeRoot();
  return join(await realTemporaryDirectory(), `workout-executor-e2e-run-${runToken}.json`);
};

const writeJsonExclusive = (path, value) => writeFile(
  path,
  `${JSON.stringify(value)}\n`,
  { encoding: 'utf8', flag: 'wx', mode: 0o600 }
);

const removeFreshlyCreatedRoot = async (root, realTmp) => {
  const entry = await lstat(root);
  const actualRoot = await realpath(root);
  if (
    !entry.isDirectory()
    || entry.isSymbolicLink()
    || actualRoot !== root
    || dirname(actualRoot) !== realTmp
    || !basename(actualRoot).startsWith('workout-executor-e2e-')
  ) throw unsafeRoot();
  await rm(actualRoot, { recursive: true, force: false });
};

export async function createOwnedTemporaryRoot(runToken) {
  if (!UUID.test(runToken)) throw unsafeRoot();
  const realTmp = await realTemporaryDirectory();
  const root = await mkdtemp(join(realTmp, 'workout-executor-e2e-'));
  const ownerToken = randomUUID();
  const owner = {
    root,
    buildDist: join(root, 'build-dist'),
    servedDist: join(root, 'served-dist'),
    markerPath: join(root, OWNER_MARKER),
    locatorPath: await locatorPathFor(runToken),
    runToken,
    ownerToken
  };
  const marker = { version: 1, ...owner };
  try {
    await writeJsonExclusive(owner.markerPath, marker);
    await writeJsonExclusive(owner.locatorPath, marker);
    return owner;
  } catch (error) {
    await removeFreshlyCreatedRoot(root, realTmp);
    throw error;
  }
}

const parseJsonFile = async (path) => JSON.parse(await readFile(path, 'utf8'));

const assertRegularFile = async (path, errorFactory) => {
  const entry = await lstat(path);
  if (!entry.isFile() || entry.isSymbolicLink()) throw errorFactory();
};

const assertOwnedRoot = async (owner) => {
  const requiredStrings = ['root', 'buildDist', 'servedDist', 'markerPath', 'locatorPath', 'runToken', 'ownerToken'];
  if (
    !owner
    || requiredStrings.some((key) => typeof owner[key] !== 'string')
    || !UUID.test(owner.runToken)
    || !UUID.test(owner.ownerToken)
  ) throw unsafeRoot();
  const realTmp = await realTemporaryDirectory();
  const lexicalRoot = resolve(owner.root);
  let rootEntry;
  try {
    rootEntry = await lstat(lexicalRoot);
  } catch {
    throw unsafeRoot();
  }
  if (!rootEntry.isDirectory() || rootEntry.isSymbolicLink()) throw unsafeRoot();
  const actualRoot = await realpath(lexicalRoot);
  if (
    actualRoot !== lexicalRoot
    || dirname(actualRoot) !== realTmp
    || !basename(actualRoot).startsWith('workout-executor-e2e-')
  ) throw unsafeRoot();

  const expected = {
    buildDist: join(actualRoot, 'build-dist'),
    servedDist: join(actualRoot, 'served-dist'),
    markerPath: join(actualRoot, OWNER_MARKER),
    locatorPath: await locatorPathFor(owner.runToken)
  };
  if (Object.entries(expected).some(([key, value]) => resolve(owner[key]) !== value)) throw unsafeRoot();

  try {
    await assertRegularFile(expected.markerPath, unsafeRoot);
    await assertRegularFile(expected.locatorPath, unsafeRoot);
    const [marker, locator] = await Promise.all([
      parseJsonFile(expected.markerPath),
      parseJsonFile(expected.locatorPath)
    ]);
    for (const record of [marker, locator]) {
      if (
        record.version !== 1
        || record.root !== actualRoot
        || record.runToken !== owner.runToken
        || record.ownerToken !== owner.ownerToken
      ) throw unsafeRoot();
    }
  } catch (error) {
    if (error?.message === 'UNSAFE_OWNED_ROOT') throw error;
    throw unsafeRoot();
  }
  return actualRoot;
};

export async function readOwnedRun(runToken) {
  const locatorPath = await locatorPathFor(runToken);
  try {
    await assertRegularFile(locatorPath, unsafeRoot);
  } catch (error) {
    if (error?.code === 'ENOENT') throw new Error('OWNED_RUN_NOT_FOUND');
    throw error;
  }
  const record = await parseJsonFile(locatorPath);
  const owner = {
    root: record.root,
    buildDist: record.buildDist,
    servedDist: record.servedDist,
    markerPath: record.markerPath,
    locatorPath: record.locatorPath,
    runToken: record.runToken,
    ownerToken: record.ownerToken
  };
  await assertOwnedRoot(owner);
  return owner;
}

const pathWithin = (parent, candidate) => {
  const fromParent = relative(parent, candidate);
  return fromParent.length > 0 && !isAbsolute(fromParent) && !fromParent.startsWith('..');
};

const assertOwnedPath = async (owner, candidate, { mustExist }) => {
  const root = await assertOwnedRoot(owner);
  const lexicalPath = resolve(candidate);
  if (!pathWithin(root, lexicalPath)) throw unsafePath();
  try {
    const entry = await lstat(lexicalPath);
    if (entry.isSymbolicLink()) throw unsafePath();
    const actualPath = await realpath(lexicalPath);
    if (!pathWithin(root, actualPath)) throw unsafePath();
  } catch (error) {
    if (error?.message === 'UNSAFE_OWNED_PATH') throw error;
    if (error?.code !== 'ENOENT' || mustExist) throw unsafePath();
  }
  return lexicalPath;
};

const assertTreeHasNoSymlinks = async (root) => {
  const entries = await readdir(root, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(root, entry.name);
    const metadata = await lstat(path);
    if (metadata.isSymbolicLink()) throw unsafePath();
    if (metadata.isDirectory()) await assertTreeHasNoSymlinks(path);
  }
};

export async function prepareProductionCopy(owner) {
  const source = await assertOwnedPath(owner, owner.buildDist, { mustExist: true });
  const target = await assertOwnedPath(owner, owner.servedDist, { mustExist: false });
  await assertTreeHasNoSymlinks(source);
  await rm(target, { recursive: true, force: true });
  await mkdir(target);
  await cp(source, target, { recursive: true });
}

export async function removeOwnedTemporaryRoot(owner) {
  const root = await assertOwnedRoot(owner);
  const locatorPath = await locatorPathFor(owner.runToken);
  const finalEntry = await lstat(root);
  if (!finalEntry.isDirectory() || finalEntry.isSymbolicLink() || await realpath(root) !== root) throw unsafeRoot();
  await unlink(locatorPath);
  await rm(root, { recursive: true, force: false });
}

const runTypeCheck = async (cwd, env) => {
  const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  await new Promise((resolveBuild, rejectBuild) => {
    const child = spawn(npmCommand, ['exec', 'tsc', '--', '-b'], { cwd, env, stdio: 'inherit' });
    child.once('error', rejectBuild);
    child.once('exit', (code, signal) => {
      if (code === 0) resolveBuild();
      else rejectBuild(new Error(`TypeScript build failed (${signal ?? code ?? 'unknown'})`));
    });
  });
};

export async function runProductionBuild(owner, cwd, env = process.env) {
  await assertOwnedRoot(owner);
  await assertOwnedPath(owner, owner.buildDist, { mustExist: false });
  await runTypeCheck(cwd, env);
  await build({
    configFile: join(cwd, 'vite.config.ts'),
    root: cwd,
    build: { outDir: owner.buildDist, emptyOutDir: true }
  });
  await assertOwnedPath(owner, owner.buildDist, { mustExist: true });
  await assertTreeHasNoSymlinks(owner.buildDist);
}

export async function shutdownPreviewAndCleanup(previewServer, owner) {
  let closeError;
  try {
    await previewServer.close();
  } catch (error) {
    closeError = error;
  }
  await removeOwnedTemporaryRoot(owner);
  if (closeError) throw closeError;
}

export async function runProductionServer({
  cwd = process.cwd(),
  runToken,
  port = 4173,
  env = process.env
}) {
  const owner = await createOwnedTemporaryRoot(runToken);
  try {
    await runProductionBuild(owner, cwd, env);
    await prepareProductionCopy(owner);
    const previewServer = await preview({
      configFile: false,
      root: cwd,
      build: { outDir: owner.servedDist },
      preview: { host: '127.0.0.1', port, strictPort: port !== 0 }
    });
    let shutdownPromise;
    return {
      owner,
      previewServer,
      shutdown: () => {
        shutdownPromise ??= shutdownPreviewAndCleanup(previewServer, owner);
        return shutdownPromise;
      }
    };
  } catch (error) {
    await removeOwnedTemporaryRoot(owner);
    throw error;
  }
}

const startFromCommandLine = async () => {
  const runToken = process.env.WORKOUT_E2E_RUN_TOKEN;
  if (!runToken) throw new Error('E2E_RUN_TOKEN_NOT_CONFIGURED');
  let activeServer;
  let signalReceived = false;
  let exiting = false;
  const stop = async (exitCode) => {
    if (exiting) return;
    exiting = true;
    if (activeServer) await activeServer.shutdown();
    process.exit(exitCode);
  };
  const onSignal = () => {
    signalReceived = true;
    if (activeServer) void stop(0).catch((error) => {
      console.error(error);
      process.exit(1);
    });
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  try {
    activeServer = await runProductionServer({ cwd: process.cwd(), runToken });
    if (signalReceived) await stop(0);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  void startFromCommandLine();
}
