import type {
  AppMeta,
  UserSettings,
  WorkoutDraft,
  WorkoutRecord,
  WorkoutSnapshot
} from '../../src/domain/types';

export const legacyDraftSnapshot = (): WorkoutSnapshot => ({
  templateId: 'legs-core',
  title: '腿 + 核心',
  category: 'main',
  planVersion: '2026-08-06-v5',
  steps: [
    {
      stepId: 'common-warmup-foam-roll-target',
      exerciseId: 'foam-roll-target',
      exerciseName: '泡沫轴放松目标区域',
      imagePath: '/exercises/foam-roll-target.webp',
      prescription: { sets: 1, target: '3–5 分钟' },
      cues: ['缓慢滚动目标肌群'],
      commonMistakes: ['直接压关节']
    },
    {
      stepId: 'legs-core-bodyweight-squat',
      exerciseId: 'bodyweight-squat',
      exerciseName: '徒手深蹲',
      imagePath: '/exercises/bodyweight-squat.webp',
      prescription: { sets: 4, target: '10–12 次' },
      cues: ['膝盖朝脚尖方向'],
      commonMistakes: ['膝盖内扣']
    }
  ]
});

export const legacyRecordSnapshot = (): WorkoutSnapshot => ({
  templateId: 'pull-posture',
  title: '拉 + 体态',
  category: 'main',
  planVersion: '2026-08-06-v5',
  steps: [
    {
      stepId: 'pull-posture-seated-cable-row',
      exerciseId: 'seated-cable-row',
      exerciseName: '坐姿绳索划船',
      imagePath: '/exercises/seated-cable-row.webp',
      prescription: { sets: 4, target: '10–12 次' },
      cues: ['脊柱保持中立'],
      commonMistakes: ['身体大幅后仰']
    },
    {
      stepId: 'pull-posture-cable-reverse-fly',
      exerciseId: 'cable-reverse-fly',
      exerciseName: '绳索反向飞鸟',
      imagePath: '/exercises/cable-reverse-fly.webp',
      prescription: { sets: 3, target: '12–15 次' },
      cues: ['肩胛稳定'],
      commonMistakes: ['耸肩借力']
    }
  ]
});

export interface LegacyVersionOneFixture {
  meta: AppMeta;
  draft: WorkoutDraft;
  record: WorkoutRecord;
}

export const legacyVersionOneFixture = (): LegacyVersionOneFixture => ({
  meta: {
    id: 'singleton',
    schemaVersion: 1,
    planVersion: '2026-08-06-v5',
    installedAt: '2026-08-06T00:00:00.000Z'
  },
  draft: {
    id: 'legacy-draft',
    snapshot: legacyDraftSnapshot(),
    startedAt: '2026-08-07T08:00:00.000Z',
    currentStepIndex: 1,
    updatedAt: '2026-08-07T08:05:00.000Z'
  },
  record: {
    id: 'legacy-record',
    snapshot: legacyRecordSnapshot(),
    startedAt: '2026-08-06T08:00:00.000Z',
    completedAt: '2026-08-06T09:00:00.000Z',
    updatedAt: '2026-08-06T09:00:00.000Z',
    status: 'completed',
    performances: [],
    note: null
  }
});

export const seedVersionOneDatabase = async (
  name: string,
  fixture: LegacyVersionOneFixture
): Promise<void> => {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.addEventListener('upgradeneeded', () => {
      const database = request.result;
      database.createObjectStore('meta', { keyPath: 'id' });
      database.createObjectStore('settings', { keyPath: 'id' });
      database.createObjectStore('drafts');
      const records = database.createObjectStore('records', { keyPath: 'id' });
      records.createIndex('by-completedAt', 'completedAt');
      records.createIndex('by-status', 'status');

      const transaction = request.transaction;
      if (!transaction) throw new Error('MISSING_UPGRADE_TRANSACTION');
      transaction.objectStore('meta').put(fixture.meta);
      transaction.objectStore('settings').put({
        id: 'singleton',
        installHelpDismissed: false,
        lastBackupAt: null,
        storagePersisted: null
      } satisfies UserSettings);
      transaction.objectStore('drafts').put(fixture.draft, 'active');
      transaction.objectStore('records').put(fixture.record);
    });
    request.addEventListener('success', () => {
      request.result.close();
      resolve();
    });
    request.addEventListener('error', () => reject(request.error));
  });
};
