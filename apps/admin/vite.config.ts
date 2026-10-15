import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import { hanuiVueAlias, hanuiVueAllow } from '../../scripts/hanui-vue-local.mjs';

// 관리자 CMS — Vite SPA. 구성 근거: docs/project-notes/decisions.md (2026-09-30 · Vue CMS 구성·배포 방식)
// ADMIN_API_PROXY(예: http://localhost:4020)를 주면 /api·/files를 그 서버로 넘긴다 — 실제 백엔드에 붙여 볼 때 VITE_API_BASE=''(같은 주소)와 함께
// 제품 버전 — 저장소 루트 package.json 하나가 기준(백엔드 pom과 같은지는 packages/api/src/version.test.ts가 확인)
const productVersion = (JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string }).version;
const apiProxy = process.env.ADMIN_API_PROXY;
const proxyTarget = apiProxy ?? 'http://localhost:4010';
export default defineConfig({
  // 운영은 공개 사이트와 같은 도메인의 /admin/ 아래 (계약: 관리자·공개·API는 같은 사이트). ADMIN_BASE=/admin/ 으로 빌드
  base: process.env.ADMIN_BASE ?? '/',
  plugins: [vue()],
  define: { __HANUI_VERSION__: JSON.stringify(productVersion) },
  // 공개 사이트의 정적 자원(테마 이미지 등)을 관리자 미리보기도 같은 주소로 쓴다
  publicDir: fileURLToPath(new URL('../public/public', import.meta.url)),
  // HANUI_VUE_LOCAL=1 이면 @hanui/vue를 옆 저장소 빌드 결과로 (scripts/hanui-vue-local.mts)
  resolve: { dedupe: ['vue', 'vue-router'], alias: hanuiVueAlias },
  server: {
    // 본문 이미지(/files/*)·본문 CSS(/api/public/site-css)는 상대 주소 — 개발 중에는 mock으로 넘긴다(운영은 리버스 프록시)
    proxy: apiProxy ? { '/files': proxyTarget, '/api': proxyTarget } : { '/files': proxyTarget, '/api/public': proxyTarget },
    fs: { allow: ['../..', ...hanuiVueAllow] },
  },
  test: { environment: 'jsdom', globals: true },
});
