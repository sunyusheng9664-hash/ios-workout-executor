import { describe, expect, it } from 'vitest';
import { composeWorkout } from '../src/domain/composeWorkout';
import { workoutPlanV5 } from '../src/domain/workoutPlanV5';

const projection = (exerciseId: string, sets: number, target: string) =>
  `${exerciseId}|${sets}|${target}`;

describe('workoutPlanV5', () => {
  it('encodes the exact version-five plan structure', () => {
    expect(workoutPlanV5.id).toBe('personal-standard-plan');
    expect(workoutPlanV5.version).toBe('2026-08-06-v5');
    expect(workoutPlanV5.warmup.map((step) => step.exerciseId)).toEqual([
      'foam-roll-target',
      'band-overhead-pass-through',
      'inchworm'
    ]);
    expect(workoutPlanV5.mainSequence.map((template) => template.id)).toEqual([
      'legs-core',
      'push',
      'pull-posture',
      'full-body'
    ]);
    expect(workoutPlanV5.auxiliary.map((template) => template.id)).toEqual([
      'recovery',
      'swimming',
      'easy-run'
    ]);
  });

  it('uses the prescribed warmup, main, and recovery movements verbatim', () => {
    const allTemplates = [...workoutPlanV5.mainSequence, ...workoutPlanV5.auxiliary];
    const stepsFor = (templateId: string) => {
      const template = allTemplates.find((item) => item.id === templateId);
      if (!template) throw new Error(`missing template: ${templateId}`);
      return template.steps.map((step) =>
        projection(step.exerciseId, step.prescription.sets, step.prescription.target)
      );
    };

    expect(workoutPlanV5.warmup.map((step) => projection(step.exerciseId, step.prescription.sets, step.prescription.target))).toEqual([
      'foam-roll-target|1|3–5 分钟',
      'band-overhead-pass-through|2|10–15 次',
      'inchworm|2|8–10 次'
    ]);
    expect(stepsFor('legs-core')).toEqual([
      'bodyweight-squat|4|10–12 次',
      'seated-leg-extension|3|12–15 次',
      'lunge|3|每侧 10 次',
      'medicine-ball-overhead-slam|3|10–12 次',
      'plank|3|30 秒'
    ]);
    expect(stepsFor('push')).toEqual([
      'machine-chest-press|3|8–12 次',
      'incline-machine-chest-press|3|10–12 次',
      'seated-barbell-shoulder-press|3|8–10 次',
      'cable-triceps-pushdown|3|12–15 次'
    ]);
    expect(stepsFor('recovery')).toEqual([
      'prone-alternating-superman|3|每侧 12 次',
      'doorway-chest-stretch|2|每侧 30 秒',
      'lat-stretch|2|每侧 30 秒',
      'thoracic-rotation|2|每侧 8–10 次'
    ]);
    expect(stepsFor('pull-posture')).toEqual([
      'seated-cable-row|4|10–12 次',
      'prone-alternating-superman|3|每侧 12 次',
      'band-face-pull|3|15 次',
      'barbell-curl|3|10–12 次',
      'cable-reverse-fly|3|12–15 次'
    ]);
    expect(stepsFor('full-body')).toEqual([
      'machine-chest-press|3|12 次',
      'seated-cable-row|3|12 次',
      'seated-leg-extension|3|15 次',
      'cable-triceps-pushdown|3|12–15 次',
      'barbell-curl|3|12 次',
      'plank|3|30 秒'
    ]);
  });

  it('provides complete action guidance and the one permitted alternative', () => {
    expect(workoutPlanV5.exercises).toHaveLength(23);
    expect(workoutPlanV5.exercises.every((exercise) => exercise.imagePath === `/exercises/${exercise.id}.webp`)).toBe(true);
    expect(workoutPlanV5.exercises.every((exercise) => exercise.cues.length >= 1 && exercise.cues.length <= 3)).toBe(true);
    expect(workoutPlanV5.exercises.every((exercise) => exercise.commonMistakes.length >= 1)).toBe(true);
    expect(workoutPlanV5.exercises.find((exercise) => exercise.id === 'cable-reverse-fly')).toMatchObject({
      name: '绳索反向飞鸟',
      alternativeExerciseId: 'dumbbell-reverse-fly'
    });
    expect(workoutPlanV5.exercises.filter((exercise) => exercise.alternativeExerciseId !== null)).toEqual([
      expect.objectContaining({ id: 'cable-reverse-fly', alternativeExerciseId: 'dumbbell-reverse-fly' })
    ]);
  });

  it('composes warmup once before the selected formal workout without sharing mutable snapshots', () => {
    const snapshot = composeWorkout(workoutPlanV5.mainSequence[0], workoutPlanV5);

    expect(snapshot.steps.map((step) => step.exerciseId)).toEqual([
      'foam-roll-target',
      'band-overhead-pass-through',
      'inchworm',
      'bodyweight-squat',
      'seated-leg-extension',
      'lunge',
      'medicine-ball-overhead-slam',
      'plank'
    ]);
    expect(snapshot.steps.filter((step) => step.exerciseId === 'inchworm')).toHaveLength(1);
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.steps)).toBe(true);
    expect(Object.isFrozen(snapshot.steps[0])).toBe(true);
    expect(snapshot.steps[0]).not.toBe(workoutPlanV5.warmup[0]);
  });
});
