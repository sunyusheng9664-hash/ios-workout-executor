import { Link, useParams, useSearchParams } from 'react-router-dom';
import { workoutPlanV5 } from '../../domain/workoutPlanV5';
import type { WorkoutStep } from '../../domain/types';

interface ExerciseDetailPageProps {
  exerciseId?: string;
  templateId?: string;
  stepId?: string;
}

const templateSteps = (templateId: string | undefined): WorkoutStep[] => {
  if (templateId === 'common-warmup') return workoutPlanV5.warmup;
  const template = [...workoutPlanV5.mainSequence, ...workoutPlanV5.auxiliary]
    .find((item) => item.id === templateId);
  return template?.steps ?? [];
};

export function ExerciseDetailPage({ exerciseId, templateId, stepId }: ExerciseDetailPageProps) {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const id = exerciseId ?? params.exerciseId;
  const contextTemplateId = templateId ?? searchParams.get('templateId') ?? undefined;
  const contextStepId = stepId ?? searchParams.get('stepId') ?? undefined;
  const exercise = workoutPlanV5.exercises.find((item) => item.id === id);
  const step = templateSteps(contextTemplateId).find((item) => item.id === contextStepId);
  const sourceExercise = workoutPlanV5.exercises.find((item) => item.id === step?.exerciseId);
  const isDirectStep = sourceExercise?.id === exercise?.id;
  const isNamedAlternative = sourceExercise?.alternativeExerciseId === exercise?.id;

  if (!exercise || !step || (!isDirectStep && !isNamedAlternative)) {
    return (
      <main className="full-screen-page">
        <h1>找不到这个动作</h1>
        <Link className="secondary-button" to="/plan">返回计划</Link>
      </main>
    );
  }

  const alternative = exercise.alternativeExerciseId
    ? workoutPlanV5.exercises.find((item) => item.id === exercise.alternativeExerciseId)
    : null;

  return (
    <main className="exercise-detail">
      <Link className="back-link" to="/plan">返回计划</Link>
      <header>
        <p className="eyebrow">动作详情</p>
        <h1>{exercise.name}</h1>
        <p className="prescription">{step.prescription.sets} 组 × {step.prescription.target}</p>
        {isNamedAlternative && sourceExercise && <p className="context-note">沿用{sourceExercise.name}的本组处方</p>}
      </header>
      <img src={exercise.imagePath} alt={`${exercise.name}动作示意图`} />
      <section className="surface-card">
        <h2>动作提示</h2>
        <ul className="cue-list">
          {exercise.cues.slice(0, 3).map((cue) => <li key={cue}>{cue}</li>)}
        </ul>
      </section>
      <details className="surface-card mistakes-details" aria-label="常见错误">
        <summary>常见错误</summary>
        <ul className="cue-list">
          {exercise.commonMistakes.map((mistake) => <li key={mistake}>{mistake}</li>)}
        </ul>
      </details>
      {alternative && contextTemplateId && contextStepId && (
        <section className="surface-card alternative-card">
          <p className="eyebrow">可替代动作</p>
          <Link to={`/plan/exercises/${alternative.id}?templateId=${encodeURIComponent(contextTemplateId)}&stepId=${encodeURIComponent(contextStepId)}`}>
            {alternative.name}
          </Link>
        </section>
      )}
    </main>
  );
}
