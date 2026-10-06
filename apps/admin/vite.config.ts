import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';

// 관리자 CMS — Vite SPA. 구성 근거: docs/project-notes/decisions.md (2026-09-30 · Vue CMS 구성·배포 방식)
export default defineConfig({
  plugins: [vue()],
  // 공개 사이트의 정적 자원(사이트 본문 CSS가 쓰는 /site/ 이미지)을 관리자 미리보기도 같은 주소로 쓴다
  publicDir: fileURLToPath(new URL('../public/public', import.meta.url)),
  resolve: { dedupe: ['vue', 'vue-router'] },
  server: {
    // 개발 중 link:로 연결한 컴포넌트 라이브러리(저장소 밖)의 파일 제공 허용
    fs: { allow: ['../..', fileURLToPath(new URL('../../../hanui/packages/vue', import.meta.url))] },
  },
  test: { environment: 'jsdom', globals: true },
});
