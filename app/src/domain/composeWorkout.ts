import type { ExerciseDefinition, WorkoutPlan, WorkoutSnapshot, WorkoutStep, WorkoutStepSnapshot, WorkoutTemplate } from './types';

const freeze = <T>(value: T): T => Object.freeze(value) as T;

const snapshotStep = (step: WorkoutStep, exercise: ExerciseDefinition): WorkoutStepSnapshot =>
  freeze({
    stepId: step.id,
    exerciseId: exercise.id,
    exerciseName: exercise.name,
    imagePath: exercise.imagePath,
    prescription: freeze({ ...step.prescription }),
    cues: freeze([...exercise.cues]),
    commonMistakes: freeze([...exercise.commonMistakes])
  });

export function composeWorkout(template: WorkoutTemplate, plan: WorkoutPlan): WorkoutSnapshot {
  const exercises = new Map(plan.exercises.map((exercise) => [exercise.id, exercise]));
  const sourceSteps = [...plan.warmup, ...template.steps];
  const steps = sourceSteps.map((step) => {
    const exercise = exercises.get(step.exerciseId);
    if (!exercise) throw new Error(`UNKNOWN_EXERCISE:${step.exerciseId}`);
    return snapshotStep(step, exercise);
  });

  return freeze({
    templateId: template.id,
    title: template.title,
    category: template.category,
    planVersion: plan.version,
    steps: freeze(steps)
  });
}
