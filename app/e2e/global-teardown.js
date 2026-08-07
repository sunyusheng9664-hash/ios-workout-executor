import { cleanupTemporaryRoot } from './production-server.js';

export default async function globalTeardown() {
  const temporaryRoot = process.env.WORKOUT_E2E_TEMP_ROOT;
  if (temporaryRoot) await cleanupTemporaryRoot(temporaryRoot);
}
