import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // 해시된 번들은 /_app/ 으로 분리해 /assets/(교체 가능한 이미지 에셋)와 캐시 정책을 나눕니다.
    assetsDir: '_app',
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
