import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../src/app/App';

describe('App', () => {
  it('renders the personal workout executor shell', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: '训练执行器' })).toBeInTheDocument();
  });
});
