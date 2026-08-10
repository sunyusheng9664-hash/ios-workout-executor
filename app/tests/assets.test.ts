import { access, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { workoutPlanV6 } from '../src/domain/workoutPlanV6';

const publicDirectory = join(process.cwd(), 'public');

describe('workout exercise assets', () => {
  it('keeps every unique v6 exercise WebP readable and non-empty', async () => {
    const imagePaths = [...new Set(workoutPlanV6.exercises.map(({ imagePath }) => imagePath))];

    expect(imagePaths).toHaveLength(28);
    expect(workoutPlanV6.exercises.find(({ id }) => id === 'cable-triceps-pushdown')?.imagePath)
      .toBe('/exercises/cable-triceps-pushdown.webp');
    expect(workoutPlanV6.exercises.find(({ id }) => id === 'incline-machine-chest-press')?.imagePath)
      .toBe('/exercises/incline-machine-chest-press.webp');
    expect(workoutPlanV6.exercises.find(({ id }) => id === 'foam-roll-back-shoulder')?.imagePath)
      .toBe('/exercises/foam-roll-back-shoulder.webp');

    const missingPaths: string[] = [];
    const emptyPaths: string[] = [];

    await Promise.all(
      imagePaths.map(async (imagePath) => {
        const assetPath = join(publicDirectory, imagePath);

        try {
          await access(assetPath, constants.R_OK);
          if ((await stat(assetPath)).size === 0) emptyPaths.push(imagePath);
        } catch {
          missingPaths.push(imagePath);
        }
      })
    );

    expect(missingPaths.sort(), `missing exercise assets:\n${missingPaths.sort().join('\n')}`).toEqual([]);
    expect(emptyPaths.sort(), `empty exercise assets:\n${emptyPaths.sort().join('\n')}`).toEqual([]);
  });

  it('provides both application icons at the manifest paths', async () => {
    const iconPaths = ['/icons/app-icon-192.png', '/icons/app-icon-512.png'];

    await Promise.all(
      iconPaths.map(async (iconPath) => {
        const assetPath = join(publicDirectory, iconPath);
        await access(assetPath, constants.R_OK);
        expect((await stat(assetPath)).size, `${iconPath} is empty`).toBeGreaterThan(0);
      })
    );
  });
});
