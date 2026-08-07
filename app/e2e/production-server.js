import { cp, mkdir, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { preview } from 'vite';

export async function prepareProductionCopy(source, target) {
  await rm(target, { recursive: true, force: true });
  await mkdir(dirname(target), { recursive: true });
  await cp(source, target, { recursive: true });
}

const isWithin = (parent, candidate) => {
  const pathFromParent = relative(resolve(parent), resolve(candidate));
  return pathFromParent.length > 0 && !isAbsolute(pathFromParent) && !pathFromParent.startsWith('..');
};

export async function cleanupTemporaryRoot(root) {
  const resolvedRoot = resolve(root);
  const safeName = /^workout-executor-e2e-\d+-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (dirname(resolvedRoot) !== resolve(tmpdir()) || !safeName.test(basename(resolvedRoot))) {
    throw new Error('UNSAFE_E2E_TEMP_ROOT');
  }
  await rm(resolvedRoot, { recursive: true, force: true });
}

const runProductionBuild = async () => {
  const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  await new Promise((resolveBuild, rejectBuild) => {
    const child = spawn(npmCommand, ['run', 'build'], {
      cwd: process.cwd(),
      env: process.env,
      stdio: 'inherit'
    });
    child.once('error', rejectBuild);
    child.once('exit', (code, signal) => {
      if (code === 0) resolveBuild();
      else rejectBuild(new Error(`Production build failed (${signal ?? code ?? 'unknown'})`));
    });
  });
};

const start = async () => {
  const temporaryRoot = process.env.WORKOUT_E2E_TEMP_ROOT;
  const servedDist = process.env.WORKOUT_E2E_DIST_DIR;
  if (!temporaryRoot || !servedDist) throw new Error('E2E_TEMP_PATH_NOT_CONFIGURED');

  const workspaceDist = resolve(process.cwd(), 'dist');
  if (!isWithin(tmpdir(), temporaryRoot) || !isWithin(temporaryRoot, servedDist)) {
    throw new Error('E2E_DIST_MUST_BE_TEMPORARY');
  }
  if (resolve(servedDist) === workspaceDist) throw new Error('E2E_DIST_MUST_BE_TEMPORARY');

  await runProductionBuild();
  await prepareProductionCopy(workspaceDist, servedDist);

  await preview({
    configFile: false,
    root: process.cwd(),
    build: { outDir: servedDist },
    preview: {
      host: '127.0.0.1',
      port: 4173,
      strictPort: true
    }
  });

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await cleanupTemporaryRoot(temporaryRoot);
  };

  process.once('SIGINT', () => { void stop().finally(() => process.exit(0)); });
  process.once('SIGTERM', () => { void stop().finally(() => process.exit(0)); });
};

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  start().catch(async (error) => {
    console.error(error);
    const temporaryRoot = process.env.WORKOUT_E2E_TEMP_ROOT;
    if (temporaryRoot) {
      try {
        await cleanupTemporaryRoot(temporaryRoot);
      } catch (cleanupError) {
        console.error(cleanupError);
      }
    }
    process.exitCode = 1;
  });
}
