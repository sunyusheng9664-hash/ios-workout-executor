import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { composeWorkout } from '../../domain/composeWorkout';
import { resolveNextWorkout } from '../../domain/resolveNextWorkout';
import { workoutPlanV6 } from '../../domain/workoutPlanV6';
import type { WorkoutDraft, WorkoutRecord, WorkoutRepository } from '../../domain/types';
import { pwaController as defaultPwaController, type PwaController } from '../../pwa/registerServiceWorker';

interface TodayPageProps {
  repository: WorkoutRepository;
  now?: () => Date;
  pwaController?: PwaController;
}

const startOfLocalWeek = (date: Date): Date => {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = start.getDay();
  start.setDate(start.getDate() - (day === 0 ? 6 : day - 1));
  return start;
};

export function TodayPage({ repository, now = () => new Date(), pwaController = defaultPwaController }: TodayPageProps) {
  const navigate = useNavigate();
  const pwaState = useSyncExternalStore(
    pwaController.subscribe,
    pwaController.getSnapshot,
    pwaController.getSnapshot
  );
  const [records, setRecords] = useState<WorkoutRecord[] | null>(null);
  const [draft, setDraft] = useState<WorkoutDraft | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [confirmingUndo, setConfirmingUndo] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [selectorOpen, setSelectorOpen] = useState(false);
  const undoingRef = useRef(false);

  const load = useCallback(() => {
    let active = true;
    setError(null);
    Promise.all([repository.getRecords(), repository.getActiveDraft()])
      .then(([nextRecords, nextDraft]) => {
        if (!active) return;
        setRecords(nextRecords);
        setDraft(nextDraft);
      })
      .catch(() => {
        if (active) setError('训练数据读取失败。');
      });
    return () => { active = false; };
  }, [repository]);

  useEffect(load, [load, loadAttempt]);

  const resolution = useMemo(
    () => records === null ? null : resolveNextWorkout(workoutPlanV6, records, draft),
    [draft, records]
  );
  const effectiveTemplate = useMemo(() => {
    if (!resolution) return null;
    if (resolution.mode === 'resume') return resolution.template;
    return workoutPlanV6.mainSequence.find((template) => template.id === selectedTemplateId) ?? resolution.template;
  }, [resolution, selectedTemplateId]);
  const preview = useMemo(
    () => {
      if (!resolution || !effectiveTemplate) return null;
      if (resolution.mode === 'resume') return resolution.draft?.snapshot ?? null;
      return composeWorkout(effectiveTemplate, workoutPlanV6);
    },
    [effectiveTemplate, resolution]
  );
  const lastWorkout = records?.find((record) => record.status === 'completed') ?? null;
  const latestRecord = records?.[0] ?? null;
  const currentDate = now();
  const canUndoLatest = latestRecord?.status === 'completed' &&
    new Date(latestRecord.completedAt).getFullYear() === currentDate.getFullYear() &&
    new Date(latestRecord.completedAt).getMonth() === currentDate.getMonth() &&
    new Date(latestRecord.completedAt).getDate() === currentDate.getDate();
  const weekStart = startOfLocalWeek(now());
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const weeklyMainCount = records?.filter((record) => {
    const completed = new Date(record.completedAt);
    return record.status === 'completed' && record.snapshot.category === 'main' && completed >= weekStart && completed < weekEnd;
  }).length ?? 0;

  const begin = async () => {
    if (!resolution || !preview || !effectiveTemplate || starting) return;
    if (resolution.mode === 'start' && pwaController.getSnapshot().updatePending) return;
    setStarting(true);
    setError(null);
    try {
      if (resolution.mode === 'start') await repository.startDraft(composeWorkout(effectiveTemplate, workoutPlanV6), now().toISOString());
      navigate('/workout');
    } catch {
      setError('无法开始训练，请重试。');
      setStarting(false);
    }
  };

  const updateBlocksNewWorkout = resolution?.mode === 'start' && pwaState.updatePending;

  const undoLatest = async () => {
    if (!canUndoLatest || undoingRef.current) return;
    undoingRef.current = true;
    setUndoing(true);
    setError(null);
    try {
      await repository.undoLatestCompletion(now().toISOString());
      setConfirmingUndo(false);
      setLoadAttempt((value) => value + 1);
    } catch {
      setError('无法撤销这次完成记录，请重试。');
    } finally {
      undoingRef.current = false;
      setUndoing(false);
    }
  };

  if (records === null && !error) return <section className="page-status" aria-live="polite">正在读取今日训练…</section>;

  if (!resolution || !effectiveTemplate || !preview) {
    return (
      <section className="page-status">
        <p role="alert">{error ?? '暂时无法显示今日训练。'}</p>
        <button type="button" className="secondary-button" onClick={() => setLoadAttempt((value) => value + 1)}>重新加载</button>
      </section>
    );
  }

  return (
    <div className="page-stack today-page">
      <section className="hero-card" aria-label="下次训练">
        <p className="eyebrow">下次训练</p>
        <h2>{effectiveTemplate.title}</h2>
        <p className="muted-copy">
          {selectedTemplateId && resolution.mode === 'start'
            ? <><strong>已手动选择</strong>，可随时改回建议计划。</>
            : '按既定顺序继续，不需要临时挑动作。'}
        </p>
      </section>

      <section className="compact-card" aria-label="上次训练">
        <div>
          <p className="eyebrow">上次训练</p>
          <p className="card-value">{lastWorkout?.snapshot.title ?? '还没有完成记录'}</p>
        </div>
        {lastWorkout && <time dateTime={lastWorkout.completedAt}>{new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' }).format(new Date(lastWorkout.completedAt))}</time>}
      </section>

      {canUndoLatest && (
        <section className="undo-completion" aria-label="撤销完成记录">
          {!confirmingUndo ? (
            <button className="text-button" type="button" onClick={() => setConfirmingUndo(true)}>撤销刚才完成</button>
          ) : (
            <div className="undo-confirmation">
              <p>确认撤销这次完成记录？</p>
              <div>
                <button className="text-button" type="button" onClick={() => setConfirmingUndo(false)} disabled={undoing}>取消</button>
                <button className="secondary-button" type="button" onClick={() => void undoLatest()} disabled={undoing}>{undoing ? '正在撤销…' : '确认撤销'}</button>
              </div>
            </div>
          )}
        </section>
      )}

      {resolution.mode === 'start' && (
        <section className="template-selector" aria-label="本次主训练选择">
          <button
            className="secondary-button"
            type="button"
            aria-expanded={selectorOpen}
            aria-controls="main-workout-template-options"
            onClick={() => setSelectorOpen((open) => !open)}
          >
            切换本次计划
          </button>
          {selectorOpen && (
            <div className="template-selector-options" id="main-workout-template-options">
              <button
                className="template-option"
                type="button"
                aria-pressed={selectedTemplateId === null}
                onClick={() => {
                  setSelectedTemplateId(null);
                  setSelectorOpen(false);
                }}
              >
                使用建议计划
              </button>
              {workoutPlanV6.mainSequence.map((template) => (
                <button
                  className="template-option"
                  type="button"
                  key={template.id}
                  aria-pressed={selectedTemplateId === template.id}
                  onClick={() => {
                    setSelectedTemplateId(template.id);
                    setSelectorOpen(false);
                  }}
                >
                  {template.title}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="surface-card" aria-label="本次训练内容">
        <div className="section-heading">
          <div>
            <p className="eyebrow">顺序预览</p>
            <h3>本次训练内容</h3>
          </div>
          <span>{preview.steps.length} 个动作</span>
        </div>
        <ol className="exercise-list preview-list">
          {preview.steps.map((step, index) => (
            <li key={step.stepId}>
              <span className="step-number">{index + 1}</span>
              <div>
                <strong>{step.exerciseName}</strong>
                <span>{step.prescription.sets} 组 × {step.prescription.target}</span>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {error && <p className="inline-error" role="alert">{error}</p>}
      <button
        className="primary-button primary-action"
        type="button"
        onClick={() => void begin()}
        disabled={starting || updateBlocksNewWorkout}
      >
        {starting
          ? '正在准备…'
          : updateBlocksNewWorkout
            ? '等待安全更新…'
            : resolution.mode === 'resume' ? '继续训练' : '开始本次训练'}
      </button>
      <p className="weekly-count">本周主训练 <strong>{weeklyMainCount}/4</strong></p>
    </div>
  );
}
