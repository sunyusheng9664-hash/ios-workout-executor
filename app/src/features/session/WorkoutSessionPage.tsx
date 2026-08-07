import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createBackup } from '../../data/backupService';
import { SessionMachine } from '../../domain/sessionMachine';
import type { ExercisePerformance, WorkoutDraft, WorkoutRecord, WorkoutRepository } from '../../domain/types';

interface WorkoutSessionPageProps {
  repository: WorkoutRepository;
  now?: () => Date;
}

const SAFETY_COPY = '如出现明显头晕、恶心、视野发黑、接近晕厥、胸痛、心悸或异常气短，请立即停止训练并根据情况寻求医疗评估。';

const performanceSummary = (performance: ExercisePerformance): string => {
  const values: string[] = [];
  if (performance.load !== null) values.push(`${performance.load} ${performance.loadUnit ?? 'kg'}`.trim());
  if (performance.actualTarget) values.push(performance.actualTarget);
  if (performance.deviationNote) values.push(performance.deviationNote);
  return values.join(' · ');
};

const findPreviousPerformance = (
  records: WorkoutRecord[],
  exerciseId: string
): ExercisePerformance | null => {
  for (const record of records) {
    if (record.status !== 'completed') continue;
    const performance = record.performances.find((item) =>
      item.exerciseId === exerciseId &&
      (item.load !== null || Boolean(item.actualTarget?.trim()) || Boolean(item.deviationNote?.trim()))
    );
    if (performance) return performance;
  }
  return null;
};

export function WorkoutSessionPage({ repository, now = () => new Date() }: WorkoutSessionPageProps) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<WorkoutDraft | null>(null);
  const [records, setRecords] = useState<WorkoutRecord[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const savingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    let active = true;
    void (async () => {
      try {
        const [activeDraft, workoutRecords] = await Promise.all([
          repository.getActiveDraft(),
          repository.getRecords()
        ]);
        if (!active) return;
        const boundedIndex = activeDraft
          ? new SessionMachine(activeDraft.currentStepIndex, activeDraft.snapshot.steps.length).currentIndex
          : 0;
        setDraft(activeDraft);
        setRecords(workoutRecords);
        setCurrentIndex(boundedIndex);

        if (activeDraft && activeDraft.snapshot.steps.length > 0 && boundedIndex !== activeDraft.currentStepIndex) {
          savingRef.current = true;
          setSaving(true);
          try {
            await repository.updateDraftIndex(activeDraft.id, boundedIndex, now().toISOString());
          } catch {
            if (active) setError('训练进度修正失败，请重试。');
          } finally {
            savingRef.current = false;
            if (active) setSaving(false);
          }
        }
        if (active) setLoading(false);
      } catch {
        if (!active) return;
        setError('训练数据读取失败。');
        setLoading(false);
      }
    })();
    return () => {
      active = false;
      mountedRef.current = false;
    };
  }, [repository]);

  const persistIndex = useCallback(async (nextIndex: number) => {
    if (!draft || savingRef.current) return false;
    savingRef.current = true;
    if (mountedRef.current) setSaving(true);
    try {
      await repository.updateDraftIndex(draft.id, nextIndex, now().toISOString());
      if (mountedRef.current) {
        setCurrentIndex(nextIndex);
        setSaving(false);
      }
      savingRef.current = false;
      return true;
    } catch {
      savingRef.current = false;
      if (mountedRef.current) {
        setError('训练进度保存失败，请重试。');
        setSaving(false);
      }
      return false;
    }
  }, [draft, now, repository]);

  const machine = useMemo(
    () => new SessionMachine(currentIndex, draft?.snapshot.steps.length ?? 0),
    [currentIndex, draft?.snapshot.steps.length]
  );
  const safeIndex = machine.currentIndex;
  const step = draft?.snapshot.steps[safeIndex] ?? null;
  const previousPerformance = step ? findPreviousPerformance(records, step.exerciseId) : null;

  const movePrevious = async () => {
    if (!draft || savingRef.current) return;
    const result = machine.previous();
    if (result === 'moved') await persistIndex(machine.currentIndex);
  };

  const moveNext = async () => {
    if (!draft || savingRef.current) return;
    const result = machine.next();
    if (result === 'complete') {
      navigate('/workout/complete');
      return;
    }
    await persistIndex(machine.currentIndex);
  };

  const exit = async () => {
    if (!draft || savingRef.current) return;
    if (await persistIndex(safeIndex)) navigate('/');
  };

  const clearInvalidDraft = async () => {
    if (!draft || clearing) return;
    setClearing(true);
    setError(null);
    try {
      const backup = await createBackup(repository, now().toISOString());
      await repository.replaceAll({ ...backup, drafts: [] });
      navigate('/');
    } catch {
      setError('异常草稿清理失败，其他数据未被主动清除，请重试。');
      setClearing(false);
    }
  };

  if (loading) return <main className="full-screen-page page-status" aria-live="polite">正在读取训练进度…</main>;

  if (draft && draft.snapshot.steps.length === 0) {
    return (
      <main className="full-screen-page page-status">
        <h1>训练草稿需要处理</h1>
        <p>这个训练草稿没有可用动作。清除草稿不会删除训练记录或设置。</p>
        {error && <p role="alert">{error}</p>}
        {!confirmingClear ? (
          <button className="secondary-button" type="button" onClick={() => setConfirmingClear(true)}>清除异常草稿</button>
        ) : (
          <div className="undo-confirmation">
            <p>确认清除这个异常草稿？</p>
            <div>
              <button className="text-button" type="button" onClick={() => setConfirmingClear(false)} disabled={clearing}>取消</button>
              <button className="secondary-button" type="button" onClick={() => void clearInvalidDraft()} disabled={clearing}>
                {clearing ? '正在清除…' : '确认清除'}
              </button>
            </div>
          </div>
        )}
      </main>
    );
  }

  if (!draft || !step) {
    return (
      <main className="full-screen-page page-status">
        <h1>{error ? '无法读取训练' : '没有进行中的训练'}</h1>
        {error && <p role="alert">{error}</p>}
        <button className="secondary-button" type="button" onClick={() => navigate('/')}>返回今日</button>
      </main>
    );
  }

  const isFinal = safeIndex === draft.snapshot.steps.length - 1;

  return (
    <main className="workout-session-page">
      <header className="session-topbar">
        <div>
          <h2 className="eyebrow">{draft.snapshot.title}</h2>
          <p className="session-progress-copy">动作 {safeIndex + 1} / {draft.snapshot.steps.length}</p>
        </div>
        <button className="text-button" type="button" onClick={() => void exit()} disabled={saving}>退出训练</button>
      </header>

      <progress className="session-progress" aria-label="训练进度" value={safeIndex + 1} max={draft.snapshot.steps.length} />

      <article className="session-focus">
        <img src={step.imagePath} alt={`${step.exerciseName}动作示意图`} />
        <h1>{step.exerciseName}</h1>
        <p className="session-prescription">{step.prescription.sets} 组 × {step.prescription.target}</p>

        <section className="session-guidance" aria-labelledby="session-cues-heading">
          <h2 id="session-cues-heading">动作要点</h2>
          <ul>
            {step.cues.slice(0, 3).map((cue) => <li key={cue}>{cue}</li>)}
          </ul>
        </section>

        <details className="session-mistakes">
          <summary>常见错误</summary>
          <ul>
            {step.commonMistakes.map((mistake) => <li key={mistake}>{mistake}</li>)}
          </ul>
        </details>

        {previousPerformance && (
          <section className="previous-performance" aria-label="上次明确记录">
            <p className="eyebrow">上次明确记录</p>
            <p>{performanceSummary(previousPerformance)}</p>
          </section>
        )}
      </article>

      {error && <p className="inline-error" role="alert">{error}</p>}
      <p className="safety-copy">{SAFETY_COPY}</p>

      <nav className="session-actions" aria-label="训练动作导航">
        <button className="secondary-button" type="button" onClick={() => void movePrevious()} disabled={saving || safeIndex === 0}>上一项</button>
        <button className="primary-button" type="button" onClick={() => void moveNext()} disabled={saving}>
          {saving ? '正在保存…' : isFinal ? '填写完成记录' : '下一项'}
        </button>
      </nav>
    </main>
  );
}
