import { describe, expect, it } from 'vitest';
import { resolveNextWorkout } from '../src/domain/resolveNextWorkout';
import type { WorkoutCategory, WorkoutDraft, WorkoutRecord, WorkoutSnapshot } from '../src/domain/types';
import { workoutPlanV5 } from '../src/domain/workoutPlanV5';

const snapshot = (templateId: string, category: WorkoutCategory): WorkoutSnapshot => ({
  templateId,
  title: templateId,
  category,
  planVersion: '2026-08-06-v5',
  steps: []
});

const record = (
  templateId: string,
  category: WorkoutCategory,
  completedAt: string,
  status: 'completed' | 'undone' = 'completed'
): WorkoutRecord => ({
  id: `${templateId}-${completedAt}`,
  snapshot: snapshot(templateId, category),
  startedAt: completedAt,
  completedAt,
  updatedAt: completedAt,
  status,
  performances: [],
  note: null
});

const draftAt = (currentStepIndex: number): WorkoutDraft => ({
  id: 'active-draft',
  snapshot: snapshot('pull-posture', 'main'),
  startedAt: '2026-08-07T10:00:00.000Z',
  currentStepIndex,
  updatedAt: '2026-08-07T10:00:00.000Z'
});

describe('resolveNextWorkout', () => {
  it('starts with legs when history is empty', () => {
    expect(resolveNextWorkout(workoutPlanV5, [], null).template.id).toBe('legs-core');
  });

  it('recovery does not advance the main sequence', () => {
    const records = [
      record('legs-core', 'main', '2026-08-01T10:00:00.000Z'),
      record('recovery', 'recovery', '2026-08-02T10:00:00.000Z')
    ];

    expect(resolveNextWorkout(workoutPlanV5, records, null).template.id).toBe('push');
  });

  it('ignores undone and cardio records when choosing the latest completed main workout', () => {
    const records = [
      record('push', 'main', '2026-08-04T10:00:00.000Z'),
      record('full-body', 'main', '2026-08-06T10:00:00.000Z', 'undone'),
      record('easy-run', 'cardio', '2026-08-07T10:00:00.000Z')
    ];

    expect(resolveNextWorkout(workoutPlanV5, records, null).template.id).toBe('pull-posture');
  });

  it('wraps from full body to legs', () => {
    const records = [record('full-body', 'main', '2026-08-07T10:00:00.000Z')];

    expect(resolveNextWorkout(workoutPlanV5, records, null).template.id).toBe('legs-core');
  });

  it('an active draft wins over a new workout', () => {
    const resolution = resolveNextWorkout(workoutPlanV5, [], draftAt(3));

    expect(resolution.mode).toBe('resume');
    expect(resolution.template.id).toBe('pull-posture');
    expect(resolution.draft?.currentStepIndex).toBe(3);
  });
});
