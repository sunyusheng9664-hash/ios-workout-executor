import { useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './AppShell';
import { TodayPage } from '../features/today/TodayPage';
import { PlanPage } from '../features/plan/PlanPage';
import { ExerciseDetailPage } from '../features/plan/ExerciseDetailPage';
import { HistoryPage } from '../features/history/HistoryPage';
import type { WorkoutRepository } from '../domain/types';

function WorkoutRoute({ repository }: { repository: WorkoutRepository }) {
  const [title, setTitle] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    repository.getActiveDraft().then((draft) => {
      if (active) setTitle(draft?.snapshot.title ?? null);
    }).catch(() => {
      if (active) setError(true);
    });
    return () => { active = false; };
  }, [repository]);

  return (
    <main className="full-screen-page">
      <p className="eyebrow">训练进行中</p>
      <h1>{title ?? (error ? '无法读取训练' : '正在准备训练')}</h1>
      {error && <p role="alert">读取失败。返回今日页后可以重试。</p>}
      <a className="secondary-button" href="/">返回今日</a>
    </main>
  );
}

export function AppRoutes({ repository }: { repository: WorkoutRepository }) {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<TodayPage repository={repository} />} />
        <Route path="/plan" element={<PlanPage />} />
        <Route path="/history" element={<HistoryPage repository={repository} />} />
      </Route>
      <Route path="/workout" element={<WorkoutRoute repository={repository} />} />
      <Route path="/plan/exercises/:exerciseId" element={<ExerciseDetailPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
