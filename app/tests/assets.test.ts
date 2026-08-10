import { access, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const publicDirectory = join(process.cwd(), 'public');

describe('workout exercise assets', () => {
  it('keeps the already-delivered exercise WebPs readable and non-empty', async () => {
    const imagePaths = [
      '/exercises/inchworm.webp',
      '/exercises/seated-leg-extension.webp',
      '/exercises/incline-machine-chest-press.webp',
      '/exercises/cable-triceps-pushdown.webp',
      '/exercises/prone-alternating-superman.webp',
      '/exercises/band-overhead-pass-through.webp',
      '/exercises/machine-chest-press.webp',
      '/exercises/seated-cable-row.webp',
      '/exercises/seated-barbell-shoulder-press.webp',
      '/exercises/band-face-pull.webp',
      '/exercises/barbell-curl.webp',
      '/exercises/doorway-chest-stretch.webp',
      '/exercises/lat-stretch.webp',
      '/exercises/thoracic-rotation.webp',
      '/exercises/swimming.webp',
      '/exercises/easy-run.webp'
    ];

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
