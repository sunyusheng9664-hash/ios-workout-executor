import { describe, expect, it } from 'vitest';
import { runBodyWithCleanup, runCleanupSteps } from '../e2e/fixture-cleanup';

describe('fixture cleanup', () => {
  it('preserves both the body error and cleanup error when both fail', async () => {
    const bodyError = new Error('BODY_FAILED');
    const cleanupError = new Error('CLEANUP_FAILED');
    let caught: unknown;

    try {
      await runBodyWithCleanup(
        async () => { throw bodyError; },
        async () => { throw cleanupError; }
      );
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(AggregateError);
    expect((caught as AggregateError).message).toBe('Test body and cleanup both failed');
    expect((caught as AggregateError).errors).toEqual([bodyError, cleanupError]);
  });

  it('runs every cleanup step and aggregates every failure', async () => {
    const calls: string[] = [];
    const firstError = new Error('FIRST_CLEANUP_FAILED');
    const thirdError = new Error('THIRD_CLEANUP_FAILED');
    let caught: unknown;

    try {
      await runCleanupSteps([
        async () => { calls.push('first'); throw firstError; },
        async () => { calls.push('second'); },
        async () => { calls.push('third'); throw thirdError; }
      ]);
    } catch (error) {
      caught = error;
    }

    expect(calls).toEqual(['first', 'second', 'third']);
    expect(caught).toBeInstanceOf(AggregateError);
    expect((caught as AggregateError).errors).toEqual([firstError, thirdError]);
  });
});
