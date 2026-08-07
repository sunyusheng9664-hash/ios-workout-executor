export type WorkoutCategory = 'main' | 'recovery' | 'cardio';
export type RecordStatus = 'completed' | 'undone';

export interface Prescription {
  sets: number;
  target: string;
}

export interface ExerciseDefinition {
  id: string;
  name: string;
  imagePath: string;
  cues: string[];
  commonMistakes: string[];
  alternativeExerciseId: string | null;
}

export interface WorkoutStep {
  id: string;
  exerciseId: string;
  prescription: Prescription;
}

export interface WorkoutTemplate {
  id: string;
  title: string;
  category: WorkoutCategory;
  steps: WorkoutStep[];
}

export interface WorkoutPlan {
  id: 'personal-standard-plan';
  version: '2026-08-06-v5';
  warmup: WorkoutStep[];
  exercises: ExerciseDefinition[];
  mainSequence: WorkoutTemplate[];
  auxiliary: WorkoutTemplate[];
}

export interface WorkoutStepSnapshot {
  stepId: string;
  exerciseId: string;
  exerciseName: string;
  imagePath: string;
  prescription: Prescription;
  cues: string[];
  commonMistakes: string[];
}

export interface WorkoutSnapshot {
  templateId: string;
  title: string;
  category: WorkoutCategory;
  planVersion: string;
  steps: WorkoutStepSnapshot[];
}

export interface WorkoutDraft {
  id: string;
  snapshot: WorkoutSnapshot;
  startedAt: string;
  currentStepIndex: number;
  updatedAt: string;
}

export interface ExercisePerformance {
  exerciseId: string;
  orderIndex: number;
  load: number | null;
  loadUnit: string | null;
  actualTarget: string | null;
  deviationNote: string | null;
}

export interface WorkoutRecord {
  id: string;
  snapshot: WorkoutSnapshot;
  startedAt: string;
  completedAt: string;
  updatedAt: string;
  status: RecordStatus;
  performances: ExercisePerformance[];
  note: string | null;
}
