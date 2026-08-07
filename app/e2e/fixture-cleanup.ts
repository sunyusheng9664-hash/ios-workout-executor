export async function runCleanupSteps(steps: Array<() => Promise<void>>): Promise<void> {
  const errors: unknown[] = [];
  for (const step of steps) {
    try {
      await step();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) throw new AggregateError(errors, 'Multiple cleanup steps failed');
}

export async function runBodyWithCleanup<T>(
  body: () => Promise<T>,
  cleanup: () => Promise<void>
): Promise<T> {
  let result: T | undefined;
  let bodyError: unknown;
  let cleanupError: unknown;
  try {
    result = await body();
  } catch (error) {
    bodyError = error;
  }
  try {
    await cleanup();
  } catch (error) {
    cleanupError = error;
  }
  if (bodyError !== undefined && cleanupError !== undefined) {
    throw new AggregateError([bodyError, cleanupError], 'Test body and cleanup both failed');
  }
  if (bodyError !== undefined) throw bodyError;
  if (cleanupError !== undefined) throw cleanupError;
  return result as T;
}
