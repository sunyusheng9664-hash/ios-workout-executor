import { Link } from 'react-router-dom';
import { workoutPlanV6 } from '../../domain/workoutPlanV6';
import type { WorkoutStep, WorkoutTemplate } from '../../domain/types';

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
        <p>每套计划都包含自己的准备动作和正式训练动作。</p>
      </header>

      {workoutPlanV6.mainSequence.map((template) => <TemplateSection key={template.id} template={template} />)}

      <div className="section-divider">
        <span>辅助安排</span>
      </div>
      {workoutPlanV6.auxiliary.map((template) => <TemplateSection key={template.id} template={template} />)}
    </div>
  );
}
