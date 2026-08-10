import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '../src/app/routes';
import { createWorkoutRepository } from '../src/data/workoutRepository';
import { legacyVersionOneFixture, seedVersionOneDatabase } from './helpers/legacy-v1-database';

const databaseNames: string[] = [];

afterEach(async () => {
  cleanup();
  await Promise.all(databaseNames.splice(0).map((name) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.addEventListener('success', () => resolve());
    request.addEventListener('error', () => reject(request.error));
  })));
});

describe('v1 to v2 legacy draft recovery', () => {
  it('shows the upgraded draft in Today and resumes its saved index with the old image path', async () => {
    const name = `migration-flow-${crypto.randomUUID()}`;
    databaseNames.push(name);
    const fixture = legacyVersionOneFixture();
    await seedVersionOneDatabase(name, fixture);
    const repository = await createWorkoutRepository(name);
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <AppRoutes repository={repository} now={() => new Date('2026-08-07T09:00:00.000Z')} />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: '腿 + 核心' })).toBeVisible();
    expect(screen.getByText('泡沫轴放松目标区域')).toBeVisible();
    expect(screen.getByText('徒手深蹲')).toBeVisible();
    await user.click(screen.getByRole('button', { name: '继续训练' }));

    expect(await screen.findByRole('heading', { name: '徒手深蹲' })).toBeVisible();
    expect(screen.getByText('动作 2 / 2')).toBeVisible();
    expect(screen.getByRole('img', { name: '徒手深蹲动作示意图' }))
      .toHaveAttribute('src', '/exercises/bodyweight-squat.webp');
  });
});
