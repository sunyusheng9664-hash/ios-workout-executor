import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './AppShell';
import { TodayPage } from '../features/today/TodayPage';
import { PlanPage } from '../features/plan/PlanPage';
import { ExerciseDetailPage } from '../features/plan/ExerciseDetailPage';
import { HistoryPage } from '../features/history/HistoryPage';
import { WorkoutSessionPage } from '../features/session/WorkoutSessionPage';
import { CompletionPage } from '../features/session/CompletionPage';
import type { WorkoutRepository } from '../domain/types';
import { pwaController as defaultPwaController, type PwaController } from '../pwa/registerServiceWorker';

interface AppRoutesProps {
  repository: WorkoutRepository;
  now?: () => Date;
  pwaController?: PwaController;
}

export function AppRoutes({ repository, now, pwaController = defaultPwaController }: AppRoutesProps) {
  return (
    <Routes>
      <Route element={<AppShell repository={repository} pwaController={pwaController} />}>
        <Route path="/" element={<TodayPage repository={repository} now={now} pwaController={pwaController} />} />
        <Route path="/plan" element={<PlanPage repository={repository} now={now} />} />
        <Route path="/history" element={<HistoryPage repository={repository} />} />
      </Route>
      <Route path="/workout" element={<WorkoutSessionPage repository={repository} now={now} />} />
      <Route path="/workout/complete" element={<CompletionPage repository={repository} now={now} />} />
      <Route path="/plan/exercises/:exerciseId" element={<ExerciseDetailPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
