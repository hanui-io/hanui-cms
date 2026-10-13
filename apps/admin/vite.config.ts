import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';

// 관리자 CMS — Vite SPA. 구성 근거: docs/project-notes/decisions.md (2026-09-30 · Vue CMS 구성·배포 방식)
export default defineConfig({
  plugins: [vue()],
  // 공개 사이트의 정적 자원(테마 이미지 등)을 관리자 미리보기도 같은 주소로 쓴다
  publicDir: fileURLToPath(new URL('../public/public', import.meta.url)),
  resolve: { dedupe: ['vue', 'vue-router'] },
  server: {
    // 개발 중 link:로 연결한 컴포넌트 라이브러리(저장소 밖)의 파일 제공 허용
    // 본문 이미지(/files/*)·본문 CSS(/api/public/site-css)는 상대 주소 — 개발 중에는 mock으로 넘긴다(운영은 리버스 프록시)
    proxy: { '/files': 'http://localhost:4010', '/api/public': 'http://localhost:4010' },
    fs: { allow: ['../..', fileURLToPath(new URL('../../../hanui/packages/vue', import.meta.url))] },
  },
  test: { environment: 'jsdom', globals: true },
});
