import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// 部署子路径（如 CloudBase 静态托管的 /workout/ 子目录）。
// 默认根路径部署；部署时用 VITE_BASE_PATH=/workout/ 覆盖。
const basePath = process.env.VITE_BASE_PATH ?? '/';

export default defineConfig({
  base: basePath,
  build: {
    // 云备份 SDK 为懒加载独立 chunk，一次性成本，放宽默认 500kB 警告阈值
    chunkSizeWarningLimit: 900
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp}'],
        navigateFallback: `${basePath}index.html`
      },
      manifest: {
        name: '训练执行器',
        short_name: '训练执行器',
        lang: 'zh-CN',
        display: 'standalone',
        start_url: basePath,
        theme_color: '#173F3A',
        icons: [
          { src: 'icons/app-icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/app-icon-512.png', sizes: '512x512', type: 'image/png' }
        ]
      }
    })
  ],
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    restoreMocks: true
  }
});
