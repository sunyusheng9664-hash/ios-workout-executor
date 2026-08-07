import { Link } from 'react-router-dom';
import { workoutPlanV5 } from '../../domain/workoutPlanV5';
import type { WorkoutStep, WorkoutTemplate } from '../../domain/types';

const exerciseById = new Map(workoutPlanV5.exercises.map((exercise) => [exercise.id, exercise]));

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

function TemplateSection({ template }: { template: WorkoutTemplate }) {
  return (
    <section className="surface-card plan-section">
      <p className="eyebrow">{template.category === 'main' ? '主训练' : template.category === 'recovery' ? '恢复' : '有氧'}</p>
      <h2>{template.title}</h2>
      <StepList steps={template.steps} templateId={template.id} />
    </section>
  );
}

export function PlanPage() {
  return (
    <div className="page-stack plan-page">
      <header className="page-title">
        <p className="eyebrow">只读计划</p>
        <h2>训练计划</h2>
        <p>热身只列一次；每次主训练按今日页给出的顺序执行。</p>
      </header>

      <section className="surface-card plan-section">
        <p className="eyebrow">每次主训练之前</p>
        <h2>通用热身</h2>
        <StepList steps={workoutPlanV5.warmup} templateId="common-warmup" />
      </section>

      {workoutPlanV5.mainSequence.map((template) => <TemplateSection key={template.id} template={template} />)}

      <div className="section-divider">
        <span>辅助安排</span>
      </div>
      {workoutPlanV5.auxiliary.map((template) => <TemplateSection key={template.id} template={template} />)}
    </div>
  );
}
