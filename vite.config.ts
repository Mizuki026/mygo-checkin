import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { VitePWA } from 'vite-plugin-pwa';
import { staticPageEntries } from './scripts/static-pages.ts';

export default defineConfig({
  plugins: [
    vue(),
    staticPageEntries(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg'],
      manifest: {
        name: '合拍 · MyGO!!!!! 乐队练习记录',
        short_name: '合拍',
        description: '记录每一次排练与个人练习',
        lang: 'zh-CN',
        theme_color: '#f2f8fe',
        background_color: '#f2f8fe',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'],
        navigateFallbackDenylist: [/^\/api/],
        runtimeCaching: [],
      },
    }),
  ],
  server: {
    host: '127.0.0.1',
    port: Number(process.env.WEB_PORT || 5173),
    strictPort: true,
    proxy: { '/api': `http://127.0.0.1:${process.env.SERVER_PORT || 4010}` },
  },
  build: { target: 'es2022' },
});
