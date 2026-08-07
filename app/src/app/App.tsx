import { useEffect, useState } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { createWorkoutRepository } from '../data/workoutRepository';
import type { WorkoutRepository } from '../domain/types';
import { AppRoutes } from './routes';
import { ErrorBoundary } from './ErrorBoundary';

export function App() {
  const [repository, setRepository] = useState<WorkoutRepository | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    createWorkoutRepository()
      .then((nextRepository) => {
        if (active) setRepository(nextRepository);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => { active = false; };
  }, []);

  if (!repository) {
    return (
      <main className="app-loading">
        <h1>训练执行器</h1>
        <p role={failed ? 'alert' : 'status'}>{failed ? '本地数据无法打开，请重新加载。' : '正在打开本地训练数据…'}</p>
        {failed && <button className="secondary-button" type="button" onClick={() => window.location.reload()}>重新加载</button>}
      </main>
    );
  }

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AppRoutes repository={repository} />
      </BrowserRouter>
    </ErrorBoundary>
  );
}
