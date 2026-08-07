import { access, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { workoutPlanV5 } from '../src/domain/workoutPlanV5';

const publicDirectory = join(process.cwd(), 'public');

describe('workout exercise assets', () => {
  it('provides one non-empty WebP for every unique exercise path', async () => {
    const imagePaths = workoutPlanV5.exercises.map((exercise) => exercise.imagePath);
    const uniquePaths = [...new Set(imagePaths)];

    expect(uniquePaths).toHaveLength(23);
    expect(uniquePaths.every((imagePath) => imagePath.endsWith('.webp'))).toBe(true);

    const missingPaths: string[] = [];
    const emptyPaths: string[] = [];

    await Promise.all(
      uniquePaths.map(async (imagePath) => {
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
