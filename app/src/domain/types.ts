export type WorkoutCategory = 'main' | 'recovery' | 'cardio';
export type RecordStatus = 'completed' | 'undone';
export type RecordEntryMethod = 'live' | 'backfill';

export interface Prescription {
  sets: number | '3–4';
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
  version: string;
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
  entryMethod: RecordEntryMethod;
}

export interface UserSettings {
  id: 'singleton';
  installHelpDismissed: boolean;
  lastBackupAt: string | null;
  storagePersisted: boolean | null;
}

export interface AppMeta {
  id: 'singleton';
  schemaVersion: 1;
  planVersion: string;
  installedAt: string;
}

export interface BackupEnvelope {
  format: 'workout-executor-backup';
  schemaVersion: 1;
  exportedAt: string;
  planVersion: string;
  drafts: WorkoutDraft[];
  records: WorkoutRecord[];
  settings: UserSettings;
}

export interface ImportPreview {
  add: number;
  update: number;
  skip: number;
}

export interface WorkoutRepository {
  getMeta(): Promise<AppMeta>;
  getSettings(): Promise<UserSettings>;
  saveSettings(settings: UserSettings): Promise<void>;
  getActiveDraft(): Promise<WorkoutDraft | null>;
  getRecords(): Promise<WorkoutRecord[]>;
  startDraft(snapshot: WorkoutSnapshot, now: string): Promise<WorkoutDraft>;
  updateDraftIndex(id: string, index: number, now: string): Promise<void>;
  completeDraft(id: string, performances: ExercisePerformance[], note: string | null, now: string): Promise<WorkoutRecord>;
  createBackfill(snapshot: WorkoutSnapshot, completedAt: string, now: string, note: string | null): Promise<WorkoutRecord>;
  deleteBackfill(id: string): Promise<void>;
  undoLatestCompletion(now: string): Promise<void>;
  replaceAll(envelope: BackupEnvelope): Promise<void>;
}
