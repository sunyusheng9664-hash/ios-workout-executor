import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { ExercisePerformance, WorkoutDraft, WorkoutRepository } from '../../domain/types';

interface CompletionPageProps {
  repository: WorkoutRepository;
  now?: () => Date;
}

interface PerformanceFields {
  load: string;
  actualTarget: string;
  deviationNote: string;
}

const emptyFields = (): PerformanceFields => ({ load: '', actualTarget: '', deviationNote: '' });

const feedbackFor = (category: WorkoutDraft['snapshot']['category'], mainCount: number): string => {
  if (category === 'main') return `累计完成 ${mainCount} 次主训练`;
  if (category === 'recovery') return '已记录 1 次恢复训练';
  return '已记录 1 次有氧训练';
};

const fallbackFeedbackFor = (category: WorkoutDraft['snapshot']['category']): string => {
  if (category === 'main') return '本次主训练已记录';
  if (category === 'recovery') return '本次恢复训练已记录';
  return '本次有氧训练已记录';
};

export function CompletionPage({ repository, now = () => new Date() }: CompletionPageProps) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<WorkoutDraft | null>(null);
  const [fields, setFields] = useState<PerformanceFields[]>([]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    let active = true;
    repository.getActiveDraft()
      .then((activeDraft) => {
        if (!active) return;
        setDraft(activeDraft);
        setFields(activeDraft?.snapshot.steps.map(emptyFields) ?? []);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError('训练数据读取失败。');
        setLoading(false);
      });
    return () => { active = false; };
  }, [repository]);

  const updateField = (index: number, key: keyof PerformanceFields, value: string) => {
    setFields((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item));
  };

  const confirm = async () => {
    if (!draft || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);

    const performances: ExercisePerformance[] = [];
    for (const [index, step] of draft.snapshot.steps.entries()) {
      const item = fields[index] ?? emptyFields();
      const loadText = item.load.trim();
      const actualTarget = item.actualTarget.trim();
      const deviationNote = item.deviationNote.trim();
      if (!loadText && !actualTarget && !deviationNote) continue;
      const load = loadText ? Number(loadText) : null;
      if (load !== null && (!Number.isFinite(load) || load < 0)) {
        setError('负重需要填写大于或等于 0 的数字。');
        setSaving(false);
        savingRef.current = false;
        return;
      }
      performances.push({
        exerciseId: step.exerciseId,
        orderIndex: index,
        load,
        loadUnit: load === null ? null : 'kg',
        actualTarget: actualTarget || null,
        deviationNote: deviationNote || null
      });
    }

    let completedCategory = draft.snapshot.category;
    try {
      const committedRecord = await repository.completeDraft(draft.id, performances, note.trim() || null, now().toISOString());
      completedCategory = committedRecord.snapshot.category;
    } catch {
      setError('完成记录保存失败，请重试。');
      setSaving(false);
      savingRef.current = false;
      return;
    }

    let nextFeedback = fallbackFeedbackFor(completedCategory);
    try {
      const records = await repository.getRecords();
      const mainCount = records.filter(
        (record) => record.status === 'completed' && record.snapshot.category === 'main'
      ).length;
      nextFeedback = feedbackFor(completedCategory, mainCount);
    } catch {
      // The completion transaction already committed. The returned record proves the fallback feedback.
    }
    setFeedback(nextFeedback);
  };

  if (loading) return <main className="full-screen-page page-status" aria-live="polite">正在准备完成记录…</main>;

  if (feedback) {
    return (
      <main className="completion-page completion-result">
        <p className="eyebrow">本次训练已保存</p>
        <h1>训练完成</h1>
        <p className="completion-feedback" aria-live="polite">{feedback}</p>
        <Link className="primary-button" to="/">返回今日</Link>
      </main>
    );
  }

  if (!draft) {
    return (
      <main className="full-screen-page page-status">
        <h1>{error ? '无法读取完成记录' : '没有待完成的训练'}</h1>
        {error && <p role="alert">{error}</p>}
        <button className="secondary-button" type="button" onClick={() => navigate('/')}>返回今日</button>
      </main>
    );
  }

  return (
    <main className="completion-page">
      <header>
        <p className="eyebrow">{draft.snapshot.title}</p>
        <h1>完成本次训练</h1>
        <p className="muted-copy">标准计划默认视为完成；只填写实际发生的负重、次数或偏差。</p>
      </header>

      <form onSubmit={(event) => { event.preventDefault(); void confirm(); }}>
        <div className="performance-list">
          {draft.snapshot.steps.map((step, index) => (
            <fieldset className="performance-row" key={step.stepId} disabled={saving}>
              <legend>{step.exerciseName}</legend>
              <label>
                <span>负重（kg）</span>
                <input
                  aria-label={`${step.exerciseName}负重（kg）`}
                  type="number"
                  min="0"
                  step="any"
                  inputMode="decimal"
                  value={fields[index]?.load ?? ''}
                  onChange={(event) => updateField(index, 'load', event.target.value)}
                />
              </label>
              <label>
                <span>实际次数或时长</span>
                <input
                  aria-label={`${step.exerciseName}实际次数或时长`}
                  type="text"
                  value={fields[index]?.actualTarget ?? ''}
                  onChange={(event) => updateField(index, 'actualTarget', event.target.value)}
                />
              </label>
              <label className="performance-deviation">
                <span>偏差</span>
                <input
                  aria-label={`${step.exerciseName}偏差`}
                  type="text"
                  value={fields[index]?.deviationNote ?? ''}
                  onChange={(event) => updateField(index, 'deviationNote', event.target.value)}
                />
              </label>
            </fieldset>
          ))}
        </div>

        <label className="completion-note">
          <span>训练备注（可选）</span>
          <textarea value={note} onChange={(event) => setNote(event.target.value)} disabled={saving} />
        </label>

        {error && <p className="inline-error" role="alert">{error}</p>}
        <div className="completion-actions">
          <Link className="secondary-button" to="/workout" aria-disabled={saving}>返回训练</Link>
          <button className="primary-button" type="submit" disabled={saving}>{saving ? '正在保存…' : '确认完成'}</button>
        </div>
      </form>
    </main>
  );
}
