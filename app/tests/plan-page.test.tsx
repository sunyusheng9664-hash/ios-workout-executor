import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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
        <ExerciseDetailPage exerciseId="bodyweight-squat" />
      </MemoryRouter>
    );

    expect(screen.getByRole('img', { name: '徒手深蹲动作示意图' })).toHaveAttribute('src', '/exercises/bodyweight-squat.webp');
    expect(screen.getByText('4 组 × 10–12 次')).toBeInTheDocument();
    expect(screen.getByText('膝盖朝脚尖方向')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: '常见错误' })).not.toHaveAttribute('open');
  });

  it('names the alternative for cable reverse fly', () => {
    render(
      <MemoryRouter>
        <ExerciseDetailPage exerciseId="cable-reverse-fly" />
      </MemoryRouter>
    );

    expect(screen.getByText('哑铃俯身反向飞鸟')).toBeInTheDocument();
  });
});
