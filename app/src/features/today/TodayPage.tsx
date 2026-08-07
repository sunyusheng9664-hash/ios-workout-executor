import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { composeWorkout } from '../../domain/composeWorkout';
import { resolveNextWorkout } from '../../domain/resolveNextWorkout';
import { workoutPlanV5 } from '../../domain/workoutPlanV5';
import type { WorkoutDraft, WorkoutRecord, WorkoutRepository } from '../../domain/types';

interface TodayPageProps {
  repository: WorkoutRepository;
  now?: () => Date;
}

const startOfLocalWeek = (date: Date): Date => {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = start.getDay();
  start.setDate(start.getDate() - (day === 0 ? 6 : day - 1));
  return start;
};

export function TodayPage({ repository, now = () => new Date() }: TodayPageProps) {
  const navigate = useNavigate();
  const [records, setRecords] = useState<WorkoutRecord[] | null>(null);
  const [draft, setDraft] = useState<WorkoutDraft | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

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
    () => records === null ? null : resolveNextWorkout(workoutPlanV5, records, draft),
    [draft, records]
  );
  const preview = useMemo(
    () => resolution ? composeWorkout(resolution.template, workoutPlanV5) : null,
    [resolution]
  );
  const lastWorkout = records?.find((record) => record.status === 'completed') ?? null;
  const weekStart = startOfLocalWeek(now());
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const weeklyMainCount = records?.filter((record) => {
    const completed = new Date(record.completedAt);
    return record.status === 'completed' && record.snapshot.category === 'main' && completed >= weekStart && completed < weekEnd;
  }).length ?? 0;

  const begin = async (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!resolution || !preview || starting) return;
    event.preventDefault();
    setStarting(true);
    setError(null);
    try {
      if (resolution.mode === 'start') await repository.startDraft(preview, now().toISOString());
      navigate('/workout');
    } catch {
      setError('无法开始训练，请重试。');
      setStarting(false);
    }
  };

  if (records === null && !error) return <section className="page-status" aria-live="polite">正在读取今日训练…</section>;

  if (!resolution || !preview) {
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
        <h2>{resolution.template.title}</h2>
        <p className="muted-copy">按既定顺序继续，不需要临时挑动作。</p>
      </section>

      <section className="compact-card" aria-label="上次训练">
        <div>
          <p className="eyebrow">上次训练</p>
          <p className="card-value">{lastWorkout?.snapshot.title ?? '还没有完成记录'}</p>
        </div>
        {lastWorkout && <time dateTime={lastWorkout.completedAt}>{new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' }).format(new Date(lastWorkout.completedAt))}</time>}
      </section>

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
            <li key={step.stepId} className={index < workoutPlanV5.warmup.length ? 'warmup-row' : undefined}>
              <span className="step-number">{index + 1}</span>
              <div>
                <strong>{step.exerciseName}</strong>
                <span>{step.prescription.sets} 组 × {step.prescription.target}</span>
              </div>
              {index === 0 && <small>热身开始</small>}
            </li>
          ))}
        </ol>
      </section>

      {error && <p className="inline-error" role="alert">{error}</p>}
      <Link className="primary-button primary-action" to="/workout" onClick={begin} aria-disabled={starting}>
        {starting ? '正在准备…' : resolution.mode === 'resume' ? '继续训练' : '开始本次训练'}
      </Link>
      <p className="weekly-count">本周主训练 <strong>{weeklyMainCount}/4</strong></p>
    </div>
  );
}
