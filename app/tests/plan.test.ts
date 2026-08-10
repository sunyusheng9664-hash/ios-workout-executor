import { describe, expect, it } from 'vitest';
import { composeWorkout } from '../src/domain/composeWorkout';
import { workoutPlanV6 } from '../src/domain/workoutPlanV6';

const projection = (exerciseId: string, sets: number | '3–4', target: string) =>
  `${exerciseId}|${sets}|${target}`;

const stepsFor = (templateId: string) => {
  const template = [...workoutPlanV6.mainSequence, ...workoutPlanV6.auxiliary]
    .find((item) => item.id === templateId);
  if (!template) throw new Error(`missing template: ${templateId}`);
  return template.steps.map((step) =>
    projection(step.exerciseId, step.prescription.sets, step.prescription.target)
  );
};

describe('workoutPlanV6', () => {
  it('encodes the exact version-six sequence and self-contained plan 3', () => {
    expect(workoutPlanV6.id).toBe('personal-standard-plan');
    expect(workoutPlanV6.version).toBe('2026-08-10-v6');
    expect(workoutPlanV6.mainSequence.map(({ id }) => id)).toEqual([
      'plan-3',
      'plan-2',
      'plan-4',
      'plan-1'
    ]);
    expect(workoutPlanV6.mainSequence[0].steps.map(({ exerciseId }) => exerciseId)).toEqual([
      'foam-roll-legs',
      'supine-knee-bent-medicine-ball-overhead-lower',
      'inchworm',
      'seated-leg-extension',
      'incline-machine-chest-press',
      'cable-front-raise',
      'cable-triceps-pushdown'
    ]);
    expect(stepsFor('plan-3')).toEqual([
      'foam-roll-legs|1|3–5 分钟',
      'supine-knee-bent-medicine-ball-overhead-lower|3|10–12 次',
      'inchworm|2|8 次',
      'seated-leg-extension|3|12–15 次',
      'incline-machine-chest-press|3|10–12 次',
      'cable-front-raise|3|12–15 次',
      'cable-triceps-pushdown|3|12–15 次'
    ]);
  });

  it('encodes the exact self-contained plan 2', () => {
    expect(workoutPlanV6.mainSequence[1].steps.map(({ exerciseId }) => exerciseId)).toEqual([
      'foam-roll-lats',
      'prone-alternating-superman',
      'band-overhead-pass-through',
      'machine-chest-press',
      'seated-cable-row',
      'seated-barbell-shoulder-press',
      'cable-triceps-pushdown'
    ]);
    expect(stepsFor('plan-2')).toEqual([
      'foam-roll-lats|1|3–5 分钟',
      'prone-alternating-superman|2|每侧 12 次',
      'band-overhead-pass-through|2|10–15 次',
      'machine-chest-press|3–4|8–12 次',
      'seated-cable-row|4|10–12 次',
      'seated-barbell-shoulder-press|3|8–10 次',
      'cable-triceps-pushdown|3|12–15 次'
    ]);
  });

  it('encodes the exact self-contained plan 4', () => {
    expect(workoutPlanV6.mainSequence[2].steps.map(({ exerciseId }) => exerciseId)).toEqual([
      'band-face-pull',
      'lat-pulldown',
      'seated-cable-row',
      'romanian-deadlift',
      'hip-thrust',
      'dead-bug',
      'calf-raise'
    ]);
    expect(stepsFor('plan-4')).toEqual([
      'band-face-pull|3|12–15 次',
      'lat-pulldown|4|10–12 次',
      'seated-cable-row|3|10–12 次',
      'romanian-deadlift|4|8–10 次',
      'hip-thrust|3|12–15 次',
      'dead-bug|3|每侧 10 次',
      'calf-raise|3|15–20 次'
    ]);
  });

  it('encodes the exact self-contained plan 1', () => {
    expect(workoutPlanV6.mainSequence[3].steps.map(({ exerciseId }) => exerciseId)).toEqual([
      'foam-roll-back-shoulder',
      'band-overhead-pass-through',
      'prone-alternating-superman',
      'cable-upright-row',
      'dumbbell-lying-triceps-extension',
      'barbell-curl'
    ]);
    expect(stepsFor('plan-1')).toEqual([
      'foam-roll-back-shoulder|1|3–5 分钟',
      'band-overhead-pass-through|2|10–15 次',
      'prone-alternating-superman|3|每侧 12 次',
      'cable-upright-row|3|10–12 次',
      'dumbbell-lying-triceps-extension|3|10–12 次',
      'barbell-curl|3|10–12 次'
    ]);
  });

  it('provides complete exercise guidance', () => {
    expect(workoutPlanV6.exercises.every((exercise) => exercise.imagePath === `/exercises/${exercise.id}.webp`)).toBe(true);
    expect(workoutPlanV6.exercises.every((exercise) => exercise.cues.length >= 1 && exercise.cues.length <= 3)).toBe(true);
    expect(workoutPlanV6.exercises.every((exercise) => exercise.commonMistakes.length >= 1)).toBe(true);
  });

  it('keeps the upright-row safety boundary inside the three visible cues', () => {
    const uprightRow = workoutPlanV6.exercises.find(({ id }) => id === 'cable-upright-row');

    expect(uprightRow?.cues).toEqual([
      '使用轻重量，肘部不高于肩。',
      '全程保持无痛，不用耸肩或借力。',
      '出现刺痛、卡顿或不适加重时立即停止，并寻求专业评估。'
    ]);
    expect(uprightRow?.cues).toHaveLength(3);
  });

  it('aligns recovery with Wednesday foam rolling followed by the three stretches', () => {
    expect(workoutPlanV6.auxiliary.find(({ id }) => id === 'recovery')?.steps.map(({ exerciseId }) => exerciseId))
      .toEqual([
        'foam-roll-back-shoulder',
        'doorway-chest-stretch',
        'lat-stretch',
        'thoracic-rotation'
      ]);
  });

  it('composes only the selected template steps without sharing mutable snapshots', () => {
    const snapshot = composeWorkout(workoutPlanV6.mainSequence[0], workoutPlanV6);

    expect(snapshot.steps).toHaveLength(7);
    expect(snapshot.steps[0].exerciseId).toBe('foam-roll-legs');
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.steps)).toBe(true);
    expect(Object.isFrozen(snapshot.steps[0])).toBe(true);
    expect(snapshot.steps[0]).not.toBe(workoutPlanV6.mainSequence[0].steps[0]);
  });
});
