import type { WorkoutDraft, WorkoutPlan, WorkoutRecord, WorkoutTemplate } from './types';

export interface NextWorkoutResolution {
  mode: 'start' | 'resume';
  template: WorkoutTemplate;
  draft: WorkoutDraft | null;
}

export function resolveNextWorkout(
  plan: WorkoutPlan,
  records: WorkoutRecord[],
  draft: WorkoutDraft | null
): NextWorkoutResolution {
  if (draft) {
    return {
      mode: 'resume',
      template: {
        id: draft.snapshot.templateId,
        title: draft.snapshot.title,
        category: draft.snapshot.category,
        steps: []
      },
      draft
    };
  }

  const latestCompletedMain = records
    .filter((record) => record.status === 'completed' && record.snapshot.category === 'main')
    .sort((left, right) =>
      Date.parse(right.completedAt) - Date.parse(left.completedAt) ||
      Date.parse(right.updatedAt) - Date.parse(left.updatedAt)
    )[0];

  if (!latestCompletedMain) {
    return { mode: 'start', template: plan.mainSequence[0], draft: null };
  }

  const lastIndex = plan.mainSequence.findIndex(
    (template) => template.id === latestCompletedMain.snapshot.templateId
  );
  const nextIndex = lastIndex < 0 ? 0 : (lastIndex + 1) % plan.mainSequence.length;

  return { mode: 'start', template: plan.mainSequence[nextIndex], draft: null };
}
