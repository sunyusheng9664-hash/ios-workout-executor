import { afterEach, describe, expect, it } from 'vitest';
import { assetUrl } from '../src/domain/assetUrl';

afterEach(() => {
  delete (import.meta.env as Record<string, unknown>).BASE_URL;
});

describe('assetUrl', () => {
  it('根路径部署时保持原路径', async () => {
    (import.meta.env as Record<string, unknown>).BASE_URL = '/';

    expect(assetUrl('/exercises/bodyweight-squat.webp')).toBe('/exercises/bodyweight-squat.webp');
  });

  it('子路径部署时拼接部署基路径', async () => {
    (import.meta.env as Record<string, unknown>).BASE_URL = '/workout/';

    expect(assetUrl('/exercises/bodyweight-squat.webp')).toBe('/workout/exercises/bodyweight-squat.webp');
  });

  it('非根路径（相对路径/外部链接）原样返回', async () => {
    (import.meta.env as Record<string, unknown>).BASE_URL = '/workout/';

    expect(assetUrl('icons/app-icon-192.png')).toBe('icons/app-icon-192.png');
    expect(assetUrl('https://example.com/a.webp')).toBe('https://example.com/a.webp');
  });
});
