import type {
  BackupEnvelope,
  ExercisePerformance,
  ImportPreview,
  UserSettings,
  WorkoutDraft,
  WorkoutRecord,
  WorkoutRepository,
  WorkoutSnapshot,
  WorkoutStepSnapshot
} from '../domain/types';

type UnknownObject = Record<string, unknown>;

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const invalidBackup = (): never => {
  throw new Error('INVALID_BACKUP');
};

const asObject = (value: unknown): UnknownObject => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return invalidBackup();
  return value as UnknownObject;
};

const requiredString = (value: unknown): string => {
  if (typeof value !== 'string' || value.length === 0) return invalidBackup();
  return value;
};

const requiredUuid = (value: unknown): string => {
  const uuid = requiredString(value);
  if (!uuidPattern.test(uuid)) return invalidBackup();
  return uuid;
};

const utcIsoDate = (value: unknown): string => {
  const date = requiredString(value);
  if (Number.isNaN(new Date(date).getTime()) || new Date(date).toISOString() !== date) return invalidBackup();
  return date;
};

const nullableUtcIsoDate = (value: unknown): string | null => {
  if (value === null) return null;
  return utcIsoDate(value);
};

const nullableString = (value: unknown): string | null => {
  if (value === null) return null;
  if (typeof value !== 'string') return invalidBackup();
  return value;
};

const requiredStringArray = (value: unknown): string[] => {
  if (!Array.isArray(value)) return invalidBackup();
  return value.map(requiredString);
};

const parseSnapshot = (value: unknown): WorkoutSnapshot => {
  const source = asObject(value);
  const category = source.category;
  if (category !== 'main' && category !== 'recovery' && category !== 'cardio') return invalidBackup();
  if (!Array.isArray(source.steps)) return invalidBackup();

  return {
    templateId: requiredString(source.templateId),
    title: requiredString(source.title),
    category,
    planVersion: requiredString(source.planVersion),
    steps: source.steps.map(parseStepSnapshot)
  };
};

const parseStepSnapshot = (value: unknown): WorkoutStepSnapshot => {
  const source = asObject(value);
  const prescription = asObject(source.prescription);
  const sets = prescription.sets;
  if (sets !== '3–4' && (!Number.isInteger(sets) || (sets as number) <= 0)) return invalidBackup();

  return {
    stepId: requiredString(source.stepId),
    exerciseId: requiredString(source.exerciseId),
    exerciseName: requiredString(source.exerciseName),
    imagePath: requiredString(source.imagePath),
    prescription: {
      sets: sets as number | '3–4',
      target: requiredString(prescription.target)
    },
    cues: requiredStringArray(source.cues),
    commonMistakes: requiredStringArray(source.commonMistakes)
  };
};

const parsePerformance = (value: unknown): ExercisePerformance => {
  const source = asObject(value);
  const load = source.load;
  if (load !== null && (typeof load !== 'number' || !Number.isFinite(load))) return invalidBackup();
  if (!Number.isInteger(source.orderIndex) || (source.orderIndex as number) < 0) return invalidBackup();

  return {
    exerciseId: requiredString(source.exerciseId),
    orderIndex: source.orderIndex as number,
    load,
    loadUnit: nullableString(source.loadUnit),
    actualTarget: nullableString(source.actualTarget),
    deviationNote: nullableString(source.deviationNote)
  };
};

const parseDraft = (value: unknown): WorkoutDraft => {
  const source = asObject(value);
  if (!Number.isInteger(source.currentStepIndex) || (source.currentStepIndex as number) < 0) return invalidBackup();
  const snapshot = parseSnapshot(source.snapshot);
  const currentStepIndex = source.currentStepIndex as number;
  if (snapshot.steps.length === 0 || currentStepIndex >= snapshot.steps.length) return invalidBackup();

  return {
    id: requiredUuid(source.id),
    snapshot,
    startedAt: utcIsoDate(source.startedAt),
    currentStepIndex,
    updatedAt: utcIsoDate(source.updatedAt)
  };
};

const parseRecord = (value: unknown): WorkoutRecord => {
  const source = asObject(value);
  if (source.status !== 'completed' && source.status !== 'undone') return invalidBackup();
  if (!Array.isArray(source.performances)) return invalidBackup();
  const entryMethod = source.entryMethod === undefined ? 'live' : source.entryMethod;
  if (entryMethod !== 'live' && entryMethod !== 'backfill') return invalidBackup();

  return {
    id: requiredUuid(source.id),
    snapshot: parseSnapshot(source.snapshot),
    startedAt: utcIsoDate(source.startedAt),
    completedAt: utcIsoDate(source.completedAt),
    updatedAt: utcIsoDate(source.updatedAt),
    status: source.status,
    performances: source.performances.map(parsePerformance),
    note: nullableString(source.note),
    entryMethod
  };
};

const parseSettings = (value: unknown): UserSettings => {
  const source = asObject(value);
  if (source.id !== 'singleton' || typeof source.installHelpDismissed !== 'boolean') return invalidBackup();
  if (source.storagePersisted !== null && typeof source.storagePersisted !== 'boolean') return invalidBackup();

  return {
    id: 'singleton',
    installHelpDismissed: source.installHelpDismissed,
    lastBackupAt: nullableUtcIsoDate(source.lastBackupAt),
    storagePersisted: source.storagePersisted
  };
};

const sameValue = (left: unknown, right: unknown): boolean => JSON.stringify(left) === JSON.stringify(right);

const mergeByUpdatedAt = <T extends { id: string; updatedAt: string }>(
  local: T[],
  incoming: T[]
): Map<string, T> => {
  const merged = new Map(local.map((item) => [item.id, item]));
  for (const item of incoming) {
    const existing = merged.get(item.id);
    if (!existing || (!sameValue(existing, item) && item.updatedAt > existing.updatedAt)) merged.set(item.id, item);
  }
  return merged;
};

const canonicalEnvelope = (envelope: BackupEnvelope): BackupEnvelope => parseBackup(JSON.stringify(envelope));

export async function createBackup(repository: WorkoutRepository, exportedAt = new Date().toISOString()): Promise<BackupEnvelope> {
  const [meta, settings, draft, records] = await Promise.all([
    repository.getMeta(),
    repository.getSettings(),
    repository.getActiveDraft(),
    repository.getRecords()
  ]);

  return {
    format: 'workout-executor-backup',
    schemaVersion: 1,
    exportedAt: utcIsoDate(exportedAt),
    planVersion: meta.planVersion,
    drafts: draft ? [draft] : [],
    records,
    settings
  };
}

export function parseBackup(serialized: string): BackupEnvelope {
  let value: unknown;
  try {
    value = JSON.parse(serialized);
  } catch {
    throw new Error('INVALID_BACKUP_JSON');
  }

  const source = asObject(value);
  if (source.schemaVersion !== 1) throw new Error('UNSUPPORTED_SCHEMA_VERSION');
  if (source.format !== 'workout-executor-backup' || !Array.isArray(source.drafts) || !Array.isArray(source.records)) {
    return invalidBackup();
  }
  if (source.drafts.length > 1) return invalidBackup();

  const drafts = source.drafts.map(parseDraft);
  const records = source.records.map(parseRecord);
  if (new Set(records.map((record) => record.id)).size !== records.length) return invalidBackup();

  return {
    format: 'workout-executor-backup',
    schemaVersion: 1,
    exportedAt: utcIsoDate(source.exportedAt),
    planVersion: requiredString(source.planVersion),
    drafts,
    records,
    settings: parseSettings(source.settings)
  };
}

export function previewImport(localEnvelope: BackupEnvelope, incomingEnvelope: BackupEnvelope): ImportPreview {
  const local = canonicalEnvelope(localEnvelope);
  const incoming = canonicalEnvelope(incomingEnvelope);
  const localRecords = new Map(local.records.map((record) => [record.id, record]));
  let add = 0;
  let update = 0;
  let skip = 0;

  for (const record of incoming.records) {
    const existing = localRecords.get(record.id);
    if (!existing) add += 1;
    else if (sameValue(existing, record) || record.updatedAt <= existing.updatedAt) skip += 1;
    else update += 1;
  }

  const incomingDraft = incoming.drafts[0];
  if (incomingDraft) {
    const localDraft = local.drafts[0];
    if (!localDraft) add += 1;
    else if (sameValue(localDraft, incomingDraft) || incomingDraft.updatedAt <= localDraft.updatedAt) skip += 1;
    else update += 1;
  }

  return { add, update, skip };
}

/**
 * Import call order: createBackup(repository) -> download that returned envelope
 * -> mergeBackup(preImportBackup, parsedIncomingBackup) -> repository.replaceAll(merged).
 * This keeps the pre-import backup available before the only write transaction starts.
 */
export function mergeBackup(localEnvelope: BackupEnvelope, incomingEnvelope: BackupEnvelope): BackupEnvelope {
  const local = canonicalEnvelope(localEnvelope);
  const incoming = canonicalEnvelope(incomingEnvelope);
  const records = [...mergeByUpdatedAt(local.records, incoming.records).values()];
  const localDraft = local.drafts[0];
  const incomingDraft = incoming.drafts[0];
  const drafts = !localDraft
    ? incomingDraft
      ? [incomingDraft]
      : []
    : !incomingDraft || sameValue(localDraft, incomingDraft) || localDraft.updatedAt >= incomingDraft.updatedAt
      ? [localDraft]
      : [incomingDraft];
  const lastBackupAt =
    local.settings.lastBackupAt === null
      ? incoming.settings.lastBackupAt
      : incoming.settings.lastBackupAt === null || local.settings.lastBackupAt >= incoming.settings.lastBackupAt
        ? local.settings.lastBackupAt
        : incoming.settings.lastBackupAt;

  return {
    format: 'workout-executor-backup',
    schemaVersion: 1,
    exportedAt: local.exportedAt,
    planVersion: local.planVersion,
    drafts,
    records,
    settings: {
      id: 'singleton',
      installHelpDismissed: local.settings.installHelpDismissed || incoming.settings.installHelpDismissed,
      lastBackupAt,
      storagePersisted: local.settings.storagePersisted
    }
  };
}

export function backupFilename(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `workout-executor-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}.json`;
}
