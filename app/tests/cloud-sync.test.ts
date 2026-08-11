import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  UserSettings,
  WorkoutDraft,
  WorkoutRecord,
  WorkoutSnapshot
} from '../src/domain/types';
import { createWorkoutRepository } from '../src/data/workoutRepository';

const sdkMock = vi.hoisted(() => ({ init: vi.fn() }));

vi.mock('@cloudbase/js-sdk', () => ({
  default: sdkMock
}));

type CloudSyncModule = typeof import('../src/data/cloudSyncService');

const databaseNames: string[] = [];

const deleteDatabase = (name: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.addEventListener('success', () => resolve());
    request.addEventListener('error', () => reject(request.error));
  });

afterEach(async () => {
  delete (import.meta.env as Record<string, unknown>).VITE_CLOUDBASE_ENV_ID;
  delete (import.meta.env as Record<string, unknown>).VITE_CLOUDBASE_REGION;
  sdkMock.init.mockReset();
  await Promise.all(databaseNames.splice(0).map(deleteDatabase));
});

const repositoryForTest = async () => {
  const name = `cloud-sync-test-${crypto.randomUUID()}`;
  databaseNames.push(name);
  return createWorkoutRepository(name);
};

const snapshot = (): WorkoutSnapshot => ({
  templateId: 'legs-core',
  title: '腿 + 核心',
  category: 'main',
  planVersion: '2026-08-10-v6',
  steps: []
});

const draftSnapshot = (): WorkoutSnapshot => ({
  ...snapshot(),
  steps: [{
    stepId: 'legs-core-bodyweight-squat',
    exerciseId: 'bodyweight-squat',
    exerciseName: '徒手深蹲',
    imagePath: '/exercises/bodyweight-squat.webp',
    prescription: { sets: 4, target: '10–12 次' },
    cues: ['双脚约与肩同宽'],
    commonMistakes: ['膝盖内扣']
  }]
});

const record = (id: string, completedAt: string, status: WorkoutRecord['status'] = 'completed'): WorkoutRecord => ({
  id,
  snapshot: snapshot(),
  startedAt: completedAt,
  completedAt,
  updatedAt: completedAt,
  status,
  performances: [],
  note: null,
  entryMethod: 'live'
});

const settings = (lastBackupAt: string | null = null): UserSettings => ({
  id: 'singleton',
  installHelpDismissed: false,
  lastBackupAt,
  storagePersisted: null
});

interface FakeCloud {
  readAll: (collection: string) => unknown[];
  readDoc: (collection: string, id: string) => unknown;
  setDoc: (collection: string, id: string, data: Record<string, unknown>) => void;
  removeDoc: (collection: string, id: string) => void;
  sessionUser: { id: string; email: string; is_anonymous?: boolean } | null;
  verifyCode: (token: string) => boolean;
}

const makeFakeCloud = (): FakeCloud => {
  const collections = new Map<string, Map<string, unknown>>();
  const col = (name: string): Map<string, unknown> => {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name) as Map<string, unknown>;
  };

  const cloud: FakeCloud = {
    readAll: (name) => [...col(name).values()],
    readDoc: (name, id) => col(name).get(id),
    setDoc: (name, id, data) => { col(name).set(id, data); },
    removeDoc: (name, id) => { col(name).delete(id); },
    sessionUser: null,
    verifyCode: (token) => token === '123456'
  };

  sdkMock.init.mockReturnValue({
    auth: () => ({
      signInWithOtp: async ({ email }: { email: string }) => ({
        data: {
          verifyOtp: async ({ token }: { token: string }) => {
            if (cloud.verifyCode(token)) {
              cloud.sessionUser = { id: 'uid-test', email, is_anonymous: false };
              return { error: null };
            }
            return { error: new Error('INVALID_CODE') };
          }
        },
        error: null
      }),
      getSession: async () => ({
        data: { user: cloud.sessionUser ?? undefined },
        error: null
      }),
      getUser: async () => ({
        data: { user: cloud.sessionUser ?? undefined },
        error: null
      }),
      signOut: async () => {
        cloud.sessionUser = null;
      }
    }),
    database: () => ({
      collection: (name: string) => {
        const store = col(name);
        return {
          doc: (id: string) => ({
            get: async () => ({ data: store.has(id) ? [store.get(id)] : [] }),
            set: async (data: Record<string, unknown>) => { store.set(id, data); },
            remove: async () => { store.delete(id); }
          }),
          where: (condition: Record<string, unknown>) => ({
            get: async () => ({
              data: [...store.values()].filter((doc) =>
                Object.entries(condition).every(
                  ([key, value]) => (doc as Record<string, unknown>)[key] === value
                )
              )
            })
          })
        };
      }
    })
  });

  return cloud;
};

const loadModule = async (): Promise<CloudSyncModule> => {
  vi.resetModules();
  const module = await import('../src/data/cloudSyncService');
  return module;
};

describe('mergeRecords', () => {
  it('按 updatedAt 最新胜出合并', async () => {
    const { mergeRecords } = await loadModule();
    const local = record('a0b1c2d3-0000-4000-8000-000000000001', '2026-08-09T01:00:00.000Z');
    const remoteNewer = { ...local, updatedAt: '2026-08-10T01:00:00.000Z' };

    const merged = mergeRecords([local], [remoteNewer]);

    expect(merged).toHaveLength(1);
    expect(merged[0].updatedAt).toBe('2026-08-10T01:00:00.000Z');
  });

  it('合并两端不同的记录', async () => {
    const { mergeRecords } = await loadModule();
    const left = record('a0b1c2d3-0000-4000-8000-000000000001', '2026-08-09T01:00:00.000Z');
    const right = record('a0b1c2d3-0000-4000-8000-000000000002', '2026-08-08T01:00:00.000Z');

    expect(mergeRecords([left], [right])).toHaveLength(2);
  });
});

describe('邮箱登录流程', () => {
  it('未配置环境时发送验证码抛错', async () => {
    const module = await loadModule();
    await expect(module.sendLoginCode('a@b.com')).rejects.toThrow();
  });

  it('发送验证码后可用验证码登录，并立即拉取云端数据', async () => {
    const cloud = makeFakeCloud();
    cloud.setDoc('workout_records', 'rec-1', { userId: 'uid-test', ...record('rec-1', '2026-08-09T01:00:00.000Z') });
    cloud.setDoc('workout_settings', 'settings-uid-test', { userId: 'uid-test', settings: settings('2026-08-09T02:00:00.000Z') });
    (import.meta.env as Record<string, unknown>).VITE_CLOUDBASE_ENV_ID = 'test-env';
    const module = await loadModule();
    const repository = await repositoryForTest();

    await module.sendLoginCode('a@b.com');
    const user = await module.verifyLoginCode('123456', repository);

    expect(user).toEqual({ uid: 'uid-test', email: 'a@b.com' });
    expect(module.getCloudSyncState().user).toEqual(user);
    // 登录后 pullAll：云端记录已合并进本地
    expect((await repository.getRecords())).toHaveLength(1);
  });

  it('验证码错误时登录失败', async () => {
    const cloud = makeFakeCloud();
    (import.meta.env as Record<string, unknown>).VITE_CLOUDBASE_ENV_ID = 'test-env';
    const module = await loadModule();
    const repository = await repositoryForTest();

    await module.sendLoginCode('a@b.com');
    await expect(module.verifyLoginCode('000000', repository)).rejects.toThrow();
    expect(module.getCloudSyncState().user).toBeNull();
  });

  it('退出登录后清除云端状态', async () => {
    const cloud = makeFakeCloud();
    (import.meta.env as Record<string, unknown>).VITE_CLOUDBASE_ENV_ID = 'test-env';
    const module = await loadModule();
    const repository = await repositoryForTest();

    await module.sendLoginCode('a@b.com');
    await module.verifyLoginCode('123456', repository);
    await module.signOutCloud();

    expect(module.getCloudSyncState().user).toBeNull();
    expect(cloud.sessionUser).toBeNull();
  });
});

describe('restoreSession', () => {
  it('已登录时恢复用户，未登录返回 null', async () => {
    const cloud = makeFakeCloud();
    cloud.sessionUser = { id: 'uid-test', email: 'a@b.com', is_anonymous: false };
    (import.meta.env as Record<string, unknown>).VITE_CLOUDBASE_ENV_ID = 'test-env';
    const module = await loadModule();

    const user = await module.restoreSession();

    expect(user).toEqual({ uid: 'uid-test', email: 'a@b.com' });
    expect(module.getCloudSyncState().user).toEqual(user);
  });
});

describe('pullAll', () => {
  it('云端有记录而本地为空时合并到本地', async () => {
    const cloud = makeFakeCloud();
    cloud.sessionUser = { id: 'uid-test', email: 'a@b.com', is_anonymous: false };
    cloud.setDoc('workout_records', 'rec-1', { userId: 'uid-test', ...record('rec-1', '2026-08-09T01:00:00.000Z') });
    cloud.setDoc('workout_records', 'rec-2', { userId: 'uid-test', ...record('rec-2', '2026-08-08T01:00:00.000Z') });
    (import.meta.env as Record<string, unknown>).VITE_CLOUDBASE_ENV_ID = 'test-env';
    const module = await loadModule();
    const repository = await repositoryForTest();

    await module.pullAll(repository);

    expect((await repository.getRecords())).toHaveLength(2);
  });

  it('墓碑记录不会恢复到本地', async () => {
    const cloud = makeFakeCloud();
    cloud.sessionUser = { id: 'uid-test', email: 'a@b.com', is_anonymous: false };
    cloud.setDoc('workout_records', 'rec-1', { userId: 'uid-test', ...record('rec-1', '2026-08-09T01:00:00.000Z') });
    cloud.setDoc('workout_deleted_records', 'rec-1', { userId: 'uid-test', recordId: 'rec-1', deletedAt: '2026-08-10T01:00:00.000Z' });
    (import.meta.env as Record<string, unknown>).VITE_CLOUDBASE_ENV_ID = 'test-env';
    const module = await loadModule();
    const repository = await repositoryForTest();

    await module.pullAll(repository);

    expect((await repository.getRecords())).toHaveLength(0);
  });

  it('未登录时静默跳过且不动本地数据', async () => {
    const cloud = makeFakeCloud();
    (import.meta.env as Record<string, unknown>).VITE_CLOUDBASE_ENV_ID = 'test-env';
    const module = await loadModule();
    const repository = await repositoryForTest();
    await repository.createBackfill(snapshot(), '2026-08-09T01:00:00.000Z', '2026-08-09T02:00:00.000Z', null);

    await expect(module.pullAll(repository)).resolves.toBeUndefined();
    expect((await repository.getRecords())).toHaveLength(1);
  });
});

describe('pushAll', () => {
  it('把本地记录、草稿、设置推送到云端并更新 lastBackupAt', async () => {
    const cloud = makeFakeCloud();
    cloud.sessionUser = { id: 'uid-test', email: 'a@b.com', is_anonymous: false };
    (import.meta.env as Record<string, unknown>).VITE_CLOUDBASE_ENV_ID = 'test-env';
    const module = await loadModule();
    const repository = await repositoryForTest();
    await repository.createBackfill(snapshot(), '2026-08-09T01:00:00.000Z', '2026-08-09T02:00:00.000Z', null);
    await repository.startDraft(draftSnapshot(), '2026-08-10T03:00:00.000Z');

    await module.pushAll(repository);

    expect(cloud.readAll('workout_records')).toHaveLength(1);
    expect((cloud.readAll('workout_records')[0] as { userId: string }).userId).toBe('uid-test');
    expect(cloud.readDoc('workout_drafts', 'draft-uid-test')).toBeTruthy();
    expect(cloud.readDoc('workout_user_profiles', 'uid-test')).toBeTruthy();
    const savedSettings = await repository.getSettings();
    expect(savedSettings.lastBackupAt).not.toBeNull();
  });

  it('已被墓碑标记的记录不会重新推送', async () => {
    const cloud = makeFakeCloud();
    cloud.sessionUser = { id: 'uid-test', email: 'a@b.com', is_anonymous: false };
    cloud.setDoc('workout_deleted_records', 'rec-1', { userId: 'uid-test', recordId: 'rec-1', deletedAt: '2026-08-10T01:00:00.000Z' });
    (import.meta.env as Record<string, unknown>).VITE_CLOUDBASE_ENV_ID = 'test-env';
    const module = await loadModule();
    const repository = await repositoryForTest();
    await repository.createBackfill(snapshot(), '2026-08-09T01:00:00.000Z', '2026-08-09T02:00:00.000Z', null);
    // 把这条记录标记为墓碑（模拟其他设备已删除）
    cloud.setDoc('workout_deleted_records', (await repository.getRecords())[0].id, {
      userId: 'uid-test',
      recordId: (await repository.getRecords())[0].id,
      deletedAt: '2026-08-10T01:00:00.000Z'
    });

    await module.pushAll(repository);

    expect(cloud.readAll('workout_records')).toHaveLength(0);
  });
});

describe('markRecordDeleted', () => {
  it('写入墓碑并移除云端记录', async () => {
    const cloud = makeFakeCloud();
    cloud.sessionUser = { id: 'uid-test', email: 'a@b.com', is_anonymous: false };
    cloud.setDoc('workout_records', 'rec-1', { userId: 'uid-test', ...record('rec-1', '2026-08-09T01:00:00.000Z') });
    (import.meta.env as Record<string, unknown>).VITE_CLOUDBASE_ENV_ID = 'test-env';
    const module = await loadModule();

    await module.markRecordDeleted('rec-1');

    expect(cloud.readDoc('workout_deleted_records', 'rec-1')).toBeTruthy();
    expect(cloud.readDoc('workout_records', 'rec-1')).toBeUndefined();
  });
});

describe('withCloudSync', () => {
  it('未配置环境 ID 时原样返回 repository', async () => {
    const module = await loadModule();
    const repository = await repositoryForTest();

    expect(module.withCloudSync(repository)).toBe(repository);
  });

  it('写操作完成后防抖推送到云端', async () => {
    const cloud = makeFakeCloud();
    cloud.sessionUser = { id: 'uid-test', email: 'a@b.com', is_anonymous: false };
    (import.meta.env as Record<string, unknown>).VITE_CLOUDBASE_ENV_ID = 'test-env';
    const module = await loadModule();
    const repository = await repositoryForTest();

    const synced = module.withCloudSync(repository, { debounceMs: 20 });
    await synced.startDraft(draftSnapshot(), '2026-08-10T03:00:00.000Z');

    expect(cloud.readAll('workout_drafts')).toHaveLength(0);

    await new Promise((resolve) => window.setTimeout(resolve, 120));

    expect(cloud.readAll('workout_drafts')).toHaveLength(1);
  });

  it('完成训练时立即推送', async () => {
    const cloud = makeFakeCloud();
    cloud.sessionUser = { id: 'uid-test', email: 'a@b.com', is_anonymous: false };
    (import.meta.env as Record<string, unknown>).VITE_CLOUDBASE_ENV_ID = 'test-env';
    const module = await loadModule();
    const repository = await repositoryForTest();

    const synced = module.withCloudSync(repository, { debounceMs: 20 });
    const started = await synced.startDraft(draftSnapshot(), '2026-08-10T03:00:00.000Z');
    await synced.completeDraft(started.id, [], null, '2026-08-10T03:30:00.000Z');

    await vi.waitFor(() => expect(cloud.readAll('workout_records')).toHaveLength(1));
  });

  it('删除补记时写入墓碑', async () => {
    const cloud = makeFakeCloud();
    cloud.sessionUser = { id: 'uid-test', email: 'a@b.com', is_anonymous: false };
    (import.meta.env as Record<string, unknown>).VITE_CLOUDBASE_ENV_ID = 'test-env';
    const module = await loadModule();
    const repository = await repositoryForTest();
    const created = await repository.createBackfill(snapshot(), '2026-08-09T01:00:00.000Z', '2026-08-09T02:00:00.000Z', null);

    const synced = module.withCloudSync(repository, { debounceMs: 20 });
    await synced.deleteBackfill(created.id);

    await vi.waitFor(() => expect(cloud.readDoc('workout_deleted_records', created.id)).toBeTruthy());
  });
});
