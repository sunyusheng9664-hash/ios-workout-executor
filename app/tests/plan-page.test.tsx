import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PlanPage } from '../src/features/plan/PlanPage';
import { ExerciseDetailPage } from '../src/features/plan/ExerciseDetailPage';

afterEach(cleanup);

describe('PlanPage', () => {
  it('shows one common warmup followed by all main and auxiliary templates', () => {
    render(
      <MemoryRouter>
        <PlanPage />
      </MemoryRouter>
    );

    for (const title of ['通用热身', '腿 + 核心', '胸 + 肩 + 三头', '背 + 二头 + 体态改善', '全身综合训练', '恢复训练', '游泳', '慢跑']) {
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    }
    expect(screen.getAllByText('毛毛虫爬')).toHaveLength(1);
    for (const wednesdayAction of ['门框胸肌拉伸', '背阔肌拉伸', '胸椎旋转']) {
      expect(screen.getByText(wednesdayAction)).toBeInTheDocument();
    }
  });
});

describe('ExerciseDetailPage', () => {
  it('shows the approved image, prescription, cues, and collapsed mistakes', () => {
    render(
      <MemoryRouter>
        <ExerciseDetailPage
          exerciseId="bodyweight-squat"
          templateId="legs-core"
          stepId="legs-core-bodyweight-squat"
        />
      </MemoryRouter>
    );

    expect(screen.getByRole('img', { name: '徒手深蹲动作示意图' })).toHaveAttribute('src', '/exercises/bodyweight-squat.webp');
    expect(screen.getByText('4 组 × 10–12 次')).toBeInTheDocument();
    expect(screen.getByText('膝盖朝脚尖方向')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: '常见错误' })).not.toHaveAttribute('open');
  });

  it('uses the exact step context when one exercise has different prescriptions', () => {
    render(
      <MemoryRouter initialEntries={['/plan/exercises/machine-chest-press?templateId=full-body&stepId=full-body-machine-chest-press']}>
        <Routes>
          <Route path="/plan/exercises/:exerciseId" element={<ExerciseDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: '器械推胸' })).toBeInTheDocument();
    expect(screen.getByText('3 组 × 12 次')).toBeInTheDocument();
    expect(screen.queryByText('3 组 × 8–12 次')).not.toBeInTheDocument();
  });

  it('carries template and step context in every exercise link', () => {
    render(
      <MemoryRouter>
        <PlanPage />
      </MemoryRouter>
    );

    const links = screen.getAllByRole('link', { name: '器械推胸' });
    expect(links[0]).toHaveAttribute(
      'href',
      '/plan/exercises/machine-chest-press?templateId=push&stepId=push-machine-chest-press'
    );
    expect(links[1]).toHaveAttribute(
      'href',
      '/plan/exercises/machine-chest-press?templateId=full-body&stepId=full-body-machine-chest-press'
    );
  });

  it('opens the named alternative with the source step prescription', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/plan/exercises/cable-reverse-fly?templateId=pull-posture&stepId=pull-posture-cable-reverse-fly']}>
        <Routes>
          <Route path="/plan/exercises/:exerciseId" element={<ExerciseDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    await user.click(screen.getByRole('link', { name: '哑铃俯身反向飞鸟' }));

    expect(await screen.findByRole('heading', { name: '哑铃俯身反向飞鸟' })).toBeInTheDocument();
    expect(screen.getByText('3 组 × 12–15 次')).toBeInTheDocument();
    expect(screen.getByText('沿用绳索反向飞鸟的本组处方')).toBeInTheDocument();
  });
});
