import type { WorkoutDraft, WorkoutPlan, WorkoutRecord, WorkoutTemplate } from './types';

export interface NextWorkoutResolution {
  mode: 'start' | 'resume';
  template: WorkoutTemplate;
  draft: WorkoutDraft | null;
}

const allTemplates = (plan: WorkoutPlan): WorkoutTemplate[] => [
  ...plan.mainSequence,
  ...plan.auxiliary
];

const templateById = (plan: WorkoutPlan, id: string): WorkoutTemplate => {
  const template = allTemplates(plan).find((item) => item.id === id);
  if (!template) throw new Error(`UNKNOWN_WORKOUT_TEMPLATE:${id}`);
  return template;
};

export function resolveNextWorkout(
  plan: WorkoutPlan,
  records: WorkoutRecord[],
  draft: WorkoutDraft | null
): NextWorkoutResolution {
  if (draft) {
    return {
      mode: 'resume',
      template: templateById(plan, draft.snapshot.templateId),
      draft
    };
  }

  const latestCompletedMain = records
    .filter((record) => record.status === 'completed' && record.snapshot.category === 'main')
    .sort((left, right) => Date.parse(right.completedAt) - Date.parse(left.completedAt))[0];

  if (!latestCompletedMain) {
    return { mode: 'start', template: plan.mainSequence[0], draft: null };
  }

  const lastIndex = plan.mainSequence.findIndex(
    (template) => template.id === latestCompletedMain.snapshot.templateId
  );
  const nextIndex = lastIndex < 0 ? 0 : (lastIndex + 1) % plan.mainSequence.length;

  return { mode: 'start', template: plan.mainSequence[nextIndex], draft: null };
}
