import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PlanPage } from '../src/features/plan/PlanPage';
import { ExerciseDetailPage } from '../src/features/plan/ExerciseDetailPage';

afterEach(cleanup);

describe('PlanPage', () => {
  it('shows self-contained main and auxiliary templates without a common warmup card', () => {
    render(
      <MemoryRouter>
        <PlanPage />
      </MemoryRouter>
    );

    for (const title of ['计划 3：腿 + 核心 + 胸肩手臂', '计划 2：胸 + 背 + 肩', '计划 4：背部强化 + 后链补足', '计划 1：肩部稳定 + 手臂基础', '恢复训练', '游泳', '慢跑']) {
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    }
    expect(screen.queryByRole('heading', { name: '通用热身' })).not.toBeInTheDocument();
    expect(screen.getByText('每套计划都包含自己的准备动作和正式训练动作。')).toBeInTheDocument();
    expect(screen.getAllByText('毛毛虫爬')).toHaveLength(1);
    for (const wednesdayAction of ['门框胸肌拉伸', '背阔肌拉伸', '胸椎旋转']) {
      expect(screen.getByText(wednesdayAction)).toBeInTheDocument();
    }
  });
});

describe('ExerciseDetailPage', () => {
  it('shows plan 3 incline press with its approved image', () => {
    render(
      <MemoryRouter initialEntries={['/plan/exercises/incline-machine-chest-press?templateId=plan-3&stepId=plan-3-incline-machine-chest-press']}>
        <Routes>
          <Route path="/plan/exercises/:exerciseId" element={<ExerciseDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole('img', { name: '上斜器械推胸动作示意图' }))
      .toHaveAttribute('src', '/exercises/incline-machine-chest-press.webp');
  });

  it('shows plan 2 triceps pushdown with its approved image', () => {
    render(
      <MemoryRouter initialEntries={['/plan/exercises/cable-triceps-pushdown?templateId=plan-2&stepId=plan-2-cable-triceps-pushdown']}>
        <Routes>
          <Route path="/plan/exercises/:exerciseId" element={<ExerciseDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole('img', { name: '绳索下压动作示意图' }))
      .toHaveAttribute('src', '/exercises/cable-triceps-pushdown.webp');
  });

  it('shows the approved image, prescription, cues, and collapsed mistakes', () => {
    render(
      <MemoryRouter>
        <ExerciseDetailPage
          exerciseId="foam-roll-legs"
          templateId="plan-3"
          stepId="plan-3-foam-roll-legs"
        />
      </MemoryRouter>
    );

    expect(screen.getByRole('img', { name: '泡沫轴腿部放松动作示意图' })).toHaveAttribute('src', '/exercises/foam-roll-legs.webp');
    expect(screen.getByText('1 组 × 3–5 分钟')).toBeInTheDocument();
    expect(screen.getByText('缓慢滚动腿部肌群')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: '常见错误' })).not.toHaveAttribute('open');
  });

  it('uses the exact step context when one exercise has different prescriptions', () => {
    render(
      <MemoryRouter initialEntries={['/plan/exercises/prone-alternating-superman?templateId=plan-2&stepId=plan-2-prone-alternating-superman']}>
        <Routes>
          <Route path="/plan/exercises/:exerciseId" element={<ExerciseDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: '俯卧交替抬手抬腿' })).toBeInTheDocument();
    expect(screen.getByText('2 组 × 每侧 12 次')).toBeInTheDocument();
    expect(screen.queryByText('3 组 × 每侧 12 次')).not.toBeInTheDocument();
  });

  it('shows the complete upright-row safety boundary in the action detail', () => {
    render(
      <MemoryRouter initialEntries={['/plan/exercises/cable-upright-row?templateId=plan-1&stepId=plan-1-cable-upright-row']}>
        <Routes>
          <Route path="/plan/exercises/:exerciseId" element={<ExerciseDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('使用轻重量，肘部不高于肩。')).toBeVisible();
    expect(screen.getByText('全程保持无痛，不用耸肩或借力。')).toBeVisible();
    expect(screen.getByText('出现刺痛、卡顿或不适加重时立即停止，并寻求专业评估。')).toBeVisible();
  });

  it('carries template and step context in every exercise link', () => {
    render(
      <MemoryRouter>
        <PlanPage />
      </MemoryRouter>
    );

    const links = screen.getAllByRole('link', { name: '俯卧交替抬手抬腿' });
    expect(links[0]).toHaveAttribute(
      'href',
      '/plan/exercises/prone-alternating-superman?templateId=plan-2&stepId=plan-2-prone-alternating-superman'
    );
    expect(links[1]).toHaveAttribute(
      'href',
      '/plan/exercises/prone-alternating-superman?templateId=plan-1&stepId=plan-1-prone-alternating-superman'
    );
  });

});
