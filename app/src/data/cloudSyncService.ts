import type {
  BackupEnvelope,
  UserSettings,
  WorkoutDraft,
  WorkoutRecord,
  WorkoutRepository
} from '../domain/types';
import { createBackup } from './backupService';

/**
 * 腾讯云 CloudBase 多设备云同步。
 *
 * 架构：本地 IndexedDB 仍是训练时的即时读写数据源；云端按用户（邮箱账号）
 * 结构化保存记录副本，支持多设备登录同一账号后双向同步：
 * - 集合 records：每条训练记录一个文档（_id = recordId，字段含 userId），
 *   Agent / 分析侧可直接按 userId 查询做数据分析。
 * - 集合 drafts / settings：按用户保存活动草稿与设置。
 * - 集合 deletedRecords：删除墓碑，保证补记删除在设备间传播。
 * - 集合 userProfiles：用户档案（邮箱 → uid 关联，供分析侧定位用户）。
 *
 * 同步规则：记录按 updatedAt 最新胜出合并；本地写操作后防抖推送；
 * 应用启动与登录后拉取云端合并恢复。未配置 VITE_CLOUDBASE_ENV_ID 时整体禁用。
 */

const readEnvId = (): string => {
  const value = import.meta.env.VITE_CLOUDBASE_ENV_ID as string | undefined;
  return typeof value === 'string' ? value : '';
};
const readRegion = (): string => {
  const value = import.meta.env.VITE_CLOUDBASE_REGION as string | undefined;
  return typeof value === 'string' && value.length > 0 ? value : 'ap-shanghai';
};
const isCloudSyncEnabled = (): boolean => readEnvId().length > 0;

/** 集合名统一带 workout_ 前缀，避免与同环境内其他项目（sys_* 等）冲突。 */
const COLLECTION_RECORDS = 'workout_records';
const COLLECTION_DRAFTS = 'workout_drafts';
const COLLECTION_SETTINGS = 'workout_settings';
const COLLECTION_DELETED = 'workout_deleted_records';
const COLLECTION_PROFILES = 'workout_user_profiles';

export interface CloudUser {
  uid: string;
  email: string;
}

export interface CloudSyncState {
  enabled: boolean;
  user: CloudUser | null;
  phase: 'idle' | 'sending-code' | 'verifying' | 'syncing' | 'restoring';
  lastSyncAt: string | null;
  lastError: string | null;
}

let state: CloudSyncState = {
  enabled: isCloudSyncEnabled(),
  user: null,
  phase: 'idle',
  lastSyncAt: null,
  lastError: null
};

const listeners = new Set<() => void>();

const setState = (patch: Partial<CloudSyncState>): void => {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
};

export const subscribeCloudSync = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const getCloudSyncState = (): CloudSyncState => state;

/** 运行时使用的最小 CloudBase 客户端接口（运行时完全兼容 SDK v3）。 */
interface CloudbaseDb {
  collection(name: string): {
    doc(id: string): {
      get(): Promise<{ data: unknown[] }>;
      set(data: Record<string, unknown>): Promise<unknown>;
      remove(): Promise<unknown>;
    };
    where(condition: Record<string, unknown>): {
      get(): Promise<{ data: unknown[] }>;
    };
  };
}

interface CloudbaseAuth {
  signInWithOtp(params: { email: string }): Promise<{
    data?: { verifyOtp?: (params: { token: string }) => Promise<{ error?: Error | null }> };
    error?: Error | null;
  }>;
  getSession(): Promise<{
    data?: { user?: { id?: string; email?: string; is_anonymous?: boolean } };
    error?: Error | null;
  }>;
  getUser(): Promise<{
    data?: { user?: { id?: string; email?: string; is_anonymous?: boolean } };
    error?: Error | null;
  }>;
  signOut(): Promise<unknown>;
}

interface CloudbaseClient {
  database(): CloudbaseDb;
  auth(): CloudbaseAuth;
}

let appPromise: Promise<CloudbaseClient> | null = null;
let pendingVerifyOtp: ((params: { token: string }) => Promise<{ error?: Error | null }>) | null = null;

async function getApp(): Promise<CloudbaseClient> {
  if (!isCloudSyncEnabled()) throw new Error('CLOUD_SYNC_DISABLED');
  if (!appPromise) {
    appPromise = import('@cloudbase/js-sdk').then(({ default: cloudbase }) =>
      cloudbase.init({ env: readEnvId(), region: readRegion() })
    );
  }
  return appPromise;
}

async function getCurrentSession(app: CloudbaseClient): Promise<CloudUser | null> {
  const { data, error } = await app.auth().getSession();
  if (error || !data?.user?.id || data.user.is_anonymous) return null;
  return { uid: data.user.id, email: data.user.email ?? '' };
}

/** 提取可读错误信息：兼容 SDK 抛出的普通对象（非 Error 实例）。 */
const errorMessage = (error: unknown): string => {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'object' && error !== null) {
    // CloudBase SDK 常见错误形状：{ error: { code, message } } / { code, message } / { errCode, errMsg }
    const source = (error as Record<string, unknown>).error ?? error;
    const candidate = source as Record<string, unknown>;
    const message =
      candidate.message ?? candidate.errMsg ?? candidate.error_message ?? candidate.Message;
    if (typeof message === 'string' && message.length > 0) return message;
    const code = candidate.code ?? candidate.errCode ?? candidate.error_code;
    if (typeof code === 'string' && code.length > 0) return `错误码 ${code}`;
    try {
      return JSON.stringify(candidate);
    } catch {
      return String(error);
    }
  }
  return String(error);
};

/**
 * 应用启动时调用：恢复本地持久化的登录会话。
 * 已登录返回用户信息；未登录 / 未启用返回 null，不抛错。
 */
export async function restoreSession(): Promise<CloudUser | null> {
  if (!isCloudSyncEnabled()) return null;
  try {
    const app = await getApp();
    const user = await getCurrentSession(app);
    setState({ user });
    return user;
  } catch {
    return null;
  }
}

/** 发送邮箱验证码（登录或注册共用）。 */
export async function sendLoginCode(email: string): Promise<void> {
  if (!isCloudSyncEnabled()) throw new Error('CLOUD_SYNC_DISABLED');
  setState({ phase: 'sending-code', lastError: null });
  try {
    const app = await getApp();
    const { data, error } = await app.auth().signInWithOtp({ email });
    if (error) throw error;
    if (!data?.verifyOtp) throw new Error('OTP_UNAVAILABLE');
    pendingVerifyOtp = data.verifyOtp;
    setState({ phase: 'idle' });
  } catch (error) {
    pendingVerifyOtp = null;
    setState({ phase: 'idle', lastError: errorMessage(error) });
    throw error;
  }
}

/** 用邮箱验证码完成登录，成功后立即拉取云端数据。 */
export async function verifyLoginCode(
  code: string,
  repository: WorkoutRepository
): Promise<CloudUser> {
  if (!isCloudSyncEnabled()) throw new Error('CLOUD_SYNC_DISABLED');
  if (!pendingVerifyOtp) throw new Error('SEND_CODE_FIRST');
  setState({ phase: 'verifying', lastError: null });
  try {
    const app = await getApp();
    const { error } = await pendingVerifyOtp({ token: code });
    if (error) throw error;
    const { data, error: userError } = await app.auth().getUser();
    if (userError || !data?.user?.id || data.user.is_anonymous) throw new Error('LOGIN_STATE_MISSING');
    const user: CloudUser = { uid: data.user.id, email: data.user.email ?? '' };
    setState({ user });
    // 登录后立即拉取并合并该账号的云端数据
    await pullAll(repository);
    return user;
  } catch (error) {
    setState({ phase: 'idle', lastError: errorMessage(error) });
    throw error;
  }
}

/** 退出登录（保留本地数据）。 */
export async function signOutCloud(): Promise<void> {
  try {
    if (isCloudSyncEnabled()) {
      const app = await getApp();
      await app.auth().signOut();
    }
  } finally {
    pendingVerifyOtp = null;
    setState({ user: null, lastSyncAt: null });
  }
}

const requireUser = async (app: CloudbaseClient): Promise<CloudUser | null> =>
  getCurrentSession(app);

/** 云端记录文档 → 本地 WorkoutRecord（去掉 userId 等同步字段）。 */
const cloudRecordToLocal = (document: unknown): WorkoutRecord => {
  const { userId: _userId, ...record } = document as WorkoutRecord & { userId: string };
  return record as WorkoutRecord;
};

const readCloudRecords = async (app: CloudbaseClient, uid: string): Promise<WorkoutRecord[]> => {
  const result = await app.database().collection(COLLECTION_RECORDS).where({ userId: uid }).get();
  return (result.data as (WorkoutRecord & { userId: string })[]).map(cloudRecordToLocal);
};

interface CloudTombstone {
  recordId: string;
}

const readCloudTombstones = async (app: CloudbaseClient, uid: string): Promise<CloudTombstone[]> => {
  const result = await app.database().collection(COLLECTION_DELETED).where({ userId: uid }).get();
  return (result.data as CloudTombstone[]).map((item) => ({ recordId: item.recordId }));
};

interface CloudStateBundle {
  draft: WorkoutDraft | null;
  settings: UserSettings | null;
}

const readCloudStateBundle = async (app: CloudbaseClient, uid: string): Promise<CloudStateBundle> => {
  const [draftResult, settingsResult] = await Promise.all([
    app.database().collection(COLLECTION_DRAFTS).doc(`draft-${uid}`).get(),
    app.database().collection(COLLECTION_SETTINGS).doc(`settings-${uid}`).get()
  ]);
  const draftDoc = draftResult.data[0] as { draft?: WorkoutDraft | null } | undefined;
  const settingsDoc = settingsResult.data[0] as { settings?: UserSettings } | undefined;
  return {
    draft: draftDoc?.draft ?? null,
    settings: settingsDoc?.settings ?? null
  };
};

const ensureUserProfile = async (app: CloudbaseClient, user: CloudUser): Promise<void> => {
  await app.database().collection(COLLECTION_PROFILES).doc(user.uid).set({
    userId: user.uid,
    email: user.email,
    schemaVersion: 1,
    createdAt: new Date().toISOString()
  });
};

/** 记录合并：按 updatedAt 最新胜出。 */
export function mergeRecords(
  local: WorkoutRecord[],
  remote: WorkoutRecord[]
): WorkoutRecord[] {
  const merged = new Map(local.map((item) => [item.id, item]));
  for (const item of remote) {
    const existing = merged.get(item.id);
    if (!existing || item.updatedAt > existing.updatedAt) merged.set(item.id, item);
  }
  return [...merged.values()];
}

const mergeDraft = (local: WorkoutDraft | null, remote: WorkoutDraft | null): WorkoutDraft | null => {
  if (!local) return remote;
  if (!remote) return local;
  return remote.updatedAt > local.updatedAt ? remote : local;
};

const mergeSettings = (local: UserSettings, remote: UserSettings | null): UserSettings => {
  if (!remote) return local;
  const lastBackupAt =
    local.lastBackupAt === null
      ? remote.lastBackupAt
      : remote.lastBackupAt === null || local.lastBackupAt >= remote.lastBackupAt
        ? local.lastBackupAt
        : remote.lastBackupAt;
  return {
    id: 'singleton',
    installHelpDismissed: local.installHelpDismissed || remote.installHelpDismissed,
    lastBackupAt,
    storagePersisted: local.storagePersisted
  };
};

const recordsChanged = (left: WorkoutRecord[], right: WorkoutRecord[]): boolean =>
  JSON.stringify(left) !== JSON.stringify(right);

/**
 * 拉取云端数据并与本地合并（updatedAt 最新胜出），有变化则写回本地。
 * 未登录时静默跳过；仅应在登录后调用。
 */
export async function pullAll(repository: WorkoutRepository): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  const app = await getApp();
  const user = await requireUser(app);
  if (!user) return;
  setState({ phase: 'restoring', lastError: null });
  try {
    const [remoteRecords, tombstones, remoteBundle, localRecords, localDraft, localSettings] =
      await Promise.all([
        readCloudRecords(app, user.uid),
        readCloudTombstones(app, user.uid),
        readCloudStateBundle(app, user.uid),
        repository.getRecords(),
        repository.getActiveDraft(),
        repository.getSettings()
      ]);

    const tombstoneIds = new Set(tombstones.map((item) => item.recordId));
    const mergedRecords = mergeRecords(localRecords, remoteRecords)
      .filter((record) => !tombstoneIds.has(record.id));
    const mergedDraft = mergeDraft(localDraft, remoteBundle.draft);
    const mergedSettings = mergeSettings(localSettings, remoteBundle.settings);

    if (
      recordsChanged(mergedRecords, localRecords)
      || mergedDraft?.id !== localDraft?.id
      || mergedDraft?.updatedAt !== localDraft?.updatedAt
      || mergedSettings.lastBackupAt !== localSettings.lastBackupAt
      || mergedSettings.installHelpDismissed !== localSettings.installHelpDismissed
    ) {
      const meta = await repository.getMeta();
      const envelope: BackupEnvelope = {
        format: 'workout-executor-backup',
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        planVersion: meta.planVersion,
        drafts: mergedDraft ? [mergedDraft] : [],
        records: mergedRecords,
        settings: mergedSettings
      };
      await repository.replaceAll(envelope);
    }
    setState({ phase: 'idle', lastSyncAt: new Date().toISOString() });
  } catch (error) {
    setState({ phase: 'idle', lastError: errorMessage(error) });
  }
}

/**
 * 把本地数据全量对齐到云端（记录逐条 upsert、草稿/设置按用户覆盖、
 * 已删除记录写入墓碑）。未登录时静默跳过。
 */
export async function pushAll(repository: WorkoutRepository): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  const app = await getApp();
  const user = await requireUser(app);
  if (!user) return;
  setState({ phase: 'syncing', lastError: null });
  try {
    const records = await repository.getRecords();
    const tombstones = await readCloudTombstones(app, user.uid);
    const tombstoneIds = new Set(tombstones.map((item) => item.recordId));

    for (const record of records) {
      if (tombstoneIds.has(record.id)) continue;
      await app.database().collection(COLLECTION_RECORDS).doc(record.id).set({ userId: user.uid, ...record });
    }

    const draft = await repository.getActiveDraft();
    await app.database().collection(COLLECTION_DRAFTS).doc(`draft-${user.uid}`).set({
      userId: user.uid,
      draft,
      updatedAt: new Date().toISOString()
    });

    const settings = await repository.getSettings();
    const updatedSettings: UserSettings = { ...settings, lastBackupAt: new Date().toISOString() };
    await repository.saveSettings(updatedSettings);
    await app.database().collection(COLLECTION_SETTINGS).doc(`settings-${user.uid}`).set({
      userId: user.uid,
      settings: updatedSettings
    });

    await ensureUserProfile(app, user);
    setState({ phase: 'idle', lastSyncAt: updatedSettings.lastBackupAt });
  } catch (error) {
    setState({ phase: 'idle', lastError: errorMessage(error) });
  }
}

/**
 * 记录删除传播：写入墓碑并从云端集合移除文档。
 * 其他设备拉取时按墓碑删除本地对应记录。
 */
export async function markRecordDeleted(recordId: string): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  try {
    const app = await getApp();
    const user = await requireUser(app);
    if (!user) return;
    await app.database().collection(COLLECTION_DELETED).doc(recordId).set({
      userId: user.uid,
      recordId,
      deletedAt: new Date().toISOString()
    });
    await app.database().collection(COLLECTION_RECORDS).doc(recordId).remove().catch(() => undefined);
    setState({ phase: 'idle', lastSyncAt: new Date().toISOString() });
  } catch (error) {
    setState({ phase: 'idle', lastError: errorMessage(error) });
  }
}

const WRITE_METHODS = [
  'startDraft',
  'updateDraftIndex',
  'completeDraft',
  'createBackfill',
  'deleteBackfill',
  'undoLatestCompletion',
  'replaceAll'
] as const;

function createPushScheduler(
  repository: WorkoutRepository,
  debounceMs: number
): { schedulePush: (immediate: boolean) => void } {
  let timer: number | null = null;

  const schedulePush = (immediate: boolean): void => {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
    const run = (): void => {
      void pushAll(repository);
    };
    if (immediate) run();
    else timer = window.setTimeout(run, debounceMs);
  };

  return { schedulePush };
}

function wrapWrite<Args extends unknown[], Result>(
  method: (...args: Args) => Promise<Result>,
  schedulePush: (immediate: boolean) => void,
  immediate: boolean
): (...args: Args) => Promise<Result> {
  return async (...args: Args): Promise<Result> => {
    const result = await method(...args);
    schedulePush(immediate);
    return result;
  };
}

/**
 * 包装 repository：本地写操作后自动防抖推送云端。
 * 完成训练 / 导入立即推送；删除补记额外传播墓碑。
 * 未启用云端或未登录时，推送静默跳过，本地功能不受影响。
 */
export function withCloudSync(
  repository: WorkoutRepository,
  options?: { debounceMs?: number }
): WorkoutRepository {
  if (!isCloudSyncEnabled()) return repository;

  const debounceMs = options?.debounceMs ?? 2500;
  const { schedulePush } = createPushScheduler(repository, debounceMs);

  const wrapped: WorkoutRepository = {
    ...repository,
    startDraft: wrapWrite(repository.startDraft, schedulePush, false),
    updateDraftIndex: wrapWrite(repository.updateDraftIndex, schedulePush, false),
    completeDraft: wrapWrite(repository.completeDraft, schedulePush, true),
    createBackfill: wrapWrite(repository.createBackfill, schedulePush, false),
    undoLatestCompletion: wrapWrite(repository.undoLatestCompletion, schedulePush, false),
    replaceAll: wrapWrite(repository.replaceAll, schedulePush, true),
    deleteBackfill: async (id: string): Promise<void> => {
      await repository.deleteBackfill(id);
      await markRecordDeleted(id);
      schedulePush(false);
    }
  };
  return wrapped;
}

/** 导出测试用：构造当前云端备份包（诊断/导出时使用）。 */
export async function createCloudBackup(repository: WorkoutRepository): Promise<BackupEnvelope> {
  return createBackup(repository, new Date().toISOString());
}
