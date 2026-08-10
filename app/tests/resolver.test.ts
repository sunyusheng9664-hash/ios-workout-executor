import { describe, expect, it } from 'vitest';
import { resolveNextWorkout } from '../src/domain/resolveNextWorkout';
import type {
  WorkoutCategory,
  WorkoutDraft,
  WorkoutRecord,
  WorkoutSnapshot,
  WorkoutStepSnapshot
} from '../src/domain/types';
import { workoutPlanV6 } from '../src/domain/workoutPlanV6';

const snapshot = (templateId: string, category: WorkoutCategory): WorkoutSnapshot => ({
  templateId,
  title: templateId,
  category,
  planVersion: '2026-08-10-v6',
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
  note: null,
  entryMethod: 'live'
});

const draftAt = (currentStepIndex: number): WorkoutDraft => ({
  id: 'active-draft',
  snapshot: snapshot('plan-4', 'main'),
  startedAt: '2026-08-10T10:00:00.000Z',
  currentStepIndex,
  updatedAt: '2026-08-10T10:00:00.000Z'
});

const legacySnapshotStep: WorkoutStepSnapshot = {
  stepId: 'legs-core-bodyweight-squat',
  exerciseId: 'bodyweight-squat',
  exerciseName: '徒手深蹲',
  imagePath: '/exercises/bodyweight-squat.webp',
  prescription: { sets: 4, target: '10–12 次' },
  cues: ['膝盖朝脚尖方向'],
  commonMistakes: ['膝盖内扣']
};

describe('resolveNextWorkout', () => {
  it('starts with plan 3 when history is empty', () => {
    expect(resolveNextWorkout(workoutPlanV6, [], null).template.id).toBe('plan-3');
  });

  it('recovery does not advance the main sequence', () => {
    const records = [
      record('plan-3', 'main', '2026-08-01T10:00:00.000Z'),
      record('recovery', 'recovery', '2026-08-02T10:00:00.000Z')
    ];

    expect(resolveNextWorkout(workoutPlanV6, records, null).template.id).toBe('plan-2');
  });

  it('ignores undone and cardio records when choosing the latest completed main workout', () => {
    const records = [
      record('plan-2', 'main', '2026-08-04T10:00:00.000Z'),
      record('plan-1', 'main', '2026-08-06T10:00:00.000Z', 'undone'),
      record('easy-run', 'cardio', '2026-08-07T10:00:00.000Z')
    ];

    expect(resolveNextWorkout(workoutPlanV6, records, null).template.id).toBe('plan-4');
  });

  it('wraps from plan 1 to plan 3', () => {
    const records = [record('plan-1', 'main', '2026-08-07T10:00:00.000Z')];

    expect(resolveNextWorkout(workoutPlanV6, records, null).template.id).toBe('plan-3');
  });

  it('continues from plan 4 to plan 1', () => {
    const at = '2026-08-09T10:00:00.000Z';

    expect(resolveNextWorkout(workoutPlanV6, [record('plan-4', 'main', at)], null).template.id)
      .toBe('plan-1');
  });

  it('uses the later update when completed main workouts have the same completion time', () => {
    const completedAt = '2026-08-09T10:00:00.000Z';
    const sameTimeRecords = [
      { ...record('plan-3', 'main', completedAt), updatedAt: '2026-08-09T10:01:00.000Z' },
      { ...record('plan-4', 'main', completedAt), updatedAt: '2026-08-09T10:02:00.000Z' }
    ];

    expect(resolveNextWorkout(workoutPlanV6, sameTimeRecords, null).template.id).toBe('plan-1');
  });

  it('does not let an older backfill override a later live main workout', () => {
    const records = [
      { ...record('plan-3', 'main', '2026-08-09T10:00:00.000Z'), entryMethod: 'live' as const },
      { ...record('plan-4', 'main', '2026-08-08T10:00:00.000Z'), entryMethod: 'backfill' as const }
    ];

    expect(resolveNextWorkout(workoutPlanV6, records, null).template.id).toBe('plan-2');
  });

  it('reconstructs a display template from a persisted v5 draft snapshot', () => {
    const legacyDraft: WorkoutDraft = {
      ...draftAt(2),
      snapshot: {
        templateId: 'legs-core',
        title: '腿 + 核心',
        category: 'main',
        planVersion: '2026-08-06-v5',
        steps: [legacySnapshotStep]
      }
    };

    expect(resolveNextWorkout(workoutPlanV6, [], legacyDraft)).toMatchObject({
      mode: 'resume',
      draft: legacyDraft,
      template: { id: 'legs-core', title: '腿 + 核心', category: 'main', steps: [] }
    });
  });
});
