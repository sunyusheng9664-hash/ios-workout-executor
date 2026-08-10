import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { composeWorkout } from '../../domain/composeWorkout';
import { workoutPlanV6 } from '../../domain/workoutPlanV6';
import type { WorkoutRepository, WorkoutStep, WorkoutTemplate } from '../../domain/types';

const exerciseById = new Map(workoutPlanV6.exercises.map((exercise) => [exercise.id, exercise]));

function StepList({ steps, templateId }: { steps: WorkoutStep[]; templateId: string }) {
  return (
    <ol className="exercise-list">
      {steps.map((step, index) => {
        const exercise = exerciseById.get(step.exerciseId);
        if (!exercise) return null;
        return (
          <li key={step.id}>
            <span className="step-number">{index + 1}</span>
            <div>
              <Link to={`/plan/exercises/${exercise.id}?templateId=${encodeURIComponent(templateId)}&stepId=${encodeURIComponent(step.id)}`}>
                {exercise.name}
              </Link>
              <span>{step.prescription.sets} 组 × {step.prescription.target}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

interface TemplateSectionProps {
  template: WorkoutTemplate;
  auxiliaryStart?: {
    disabled: boolean;
    label: string;
    onStart: () => void;
  };
}

function TemplateSection({ template, auxiliaryStart }: TemplateSectionProps) {
  return (
    <section className="surface-card plan-section">
      <p className="eyebrow">{template.category === 'main' ? '主训练' : template.category === 'recovery' ? '恢复' : '有氧'}</p>
      <h2>{template.title}</h2>
      <StepList steps={template.steps} templateId={template.id} />
      {auxiliaryStart && (
        <button
          className="secondary-button plan-start-button"
          type="button"
          disabled={auxiliaryStart.disabled}
          onClick={auxiliaryStart.onStart}
        >
          {auxiliaryStart.label}
        </button>
      )}
    </section>
  );
}

interface PlanPageProps {
  repository?: WorkoutRepository;
  now?: () => Date;
}

export function PlanPage({ repository, now = () => new Date() }: PlanPageProps) {
  const navigate = useNavigate();
  const [hasActiveDraft, setHasActiveDraft] = useState<boolean | null>(repository ? null : false);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!repository) return;
    let active = true;
    repository.getActiveDraft()
      .then((draft) => {
        if (active) setHasActiveDraft(Boolean(draft));
      })
      .catch(() => {
        if (active) setError('无法确认当前训练状态，请重试。');
      });
    return () => { active = false; };
  }, [repository]);

  const startAuxiliary = async (template: WorkoutTemplate) => {
    if (!repository || hasActiveDraft !== false || startingId) return;
    setStartingId(template.id);
    setError(null);
    try {
      const existing = await repository.getActiveDraft();
      if (existing) {
        setHasActiveDraft(true);
        return;
      }
      await repository.startDraft(composeWorkout(template, workoutPlanV6), now().toISOString());
      navigate('/workout');
    } catch {
      const existing = await repository.getActiveDraft().catch(() => null);
      if (existing) setHasActiveDraft(true);
      else setError('无法开始这次训练，请重试。');
    } finally {
      setStartingId(null);
    }
  };

  return (
    <div className="page-stack plan-page">
      <header className="page-title">
        <p className="eyebrow">训练安排</p>
        <h2>训练计划</h2>
        <p>每套计划都包含自己的准备动作和正式训练动作。</p>
      </header>

      {workoutPlanV6.mainSequence.map((template) => <TemplateSection key={template.id} template={template} />)}

      <div className="section-divider">
        <span>辅助安排</span>
      </div>
      {hasActiveDraft && <p className="inline-error">已有训练进行中，请先继续或完成当前训练。</p>}
      {error && <p className="inline-error" role="alert">{error}</p>}
      {workoutPlanV6.auxiliary.map((template) => (
        <TemplateSection
          key={template.id}
          template={template}
          auxiliaryStart={repository ? {
            disabled: hasActiveDraft !== false || startingId !== null,
            label: startingId === template.id ? '正在准备…' : `开始${template.title}`,
            onStart: () => void startAuxiliary(template)
          } : undefined}
        />
      ))}
    </div>
  );
}
