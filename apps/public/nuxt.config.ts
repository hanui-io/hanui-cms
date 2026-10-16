// 공개 홈페이지 — Nuxt SSR. 구성 근거: docs/project-notes/decisions.md (2026-09-30 · Vue CMS 구성·배포 방식)
import { hanuiVueAlias, hanuiVueAllow } from '../../scripts/hanui-vue-local.mjs';
export default defineNuxtConfig({
  compatibilityDate: '2026-09-30',
  devtools: { enabled: false },
  ssr: true,
  css: ['@hanui/vue/styles.css', '@hanui-cms/views/views.css', '~/assets/layout.css', '@hanui-cms/site-config/site.css'],
  app: {
    head: {
      htmlAttrs: { lang: 'ko' },
      meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }],
    },
  },
  // 파일(/files/*)·본문 CSS(/api/public/site-css) 주소는 사이트 기준 상대 주소다(API 계약 1.0). 개발 중에는 mock으로 넘기고,
  // 운영에서는 리버스 프록시가 /api·/files를 Nuxt보다 먼저 백엔드로 보낸다(같은 도메인) — 그러면 이 규칙은 쓰이지 않는다.
  // 리버스 프록시 없이 Nuxt가 받게 둘 때만 NUXT_API_PROXY(백엔드 주소)를 반드시 지정한다(기본값 localhost:4010은 개발용).
  routeRules: {
    '/files/**': { proxy: `${process.env.NUXT_API_PROXY ?? 'http://localhost:4010'}/files/**` },
    '/api/**': { proxy: `${process.env.NUXT_API_PROXY ?? 'http://localhost:4010'}/api/**` },
  },
  runtimeConfig: {
    // 서버 렌더링이 쓰는 내부 API 주소 (NUXT_API_BASE_SERVER, 비우면 public.apiBase) — 운영 Docker: http://backend:4020
    apiBaseServer: '',
    public: {
      // 서버·브라우저 모두에서 쓰는 API 주소. 운영에서는 NUXT_PUBLIC_API_BASE로 바꾼다
      apiBase: 'http://localhost:4010',
      siteUrl: 'http://localhost:3300',
      // 사이트 테마 — krds(기본 공통 틀) · sample(가상 기관 예시) 또는 납품 기관 테마. 운영에서는 NUXT_PUBLIC_THEME로 바꾼다
      theme: 'krds',
      // 맨 위 "이 누리집은 대한민국 공식 전자정부 누리집입니다" 띠(KRDS Masthead) — 정부·공공기관 누리집만 켠다. NUXT_PUBLIC_GOV_MASTHEAD=false로 끈다
      govMasthead: true,
    },
  },
  vite: {
    // 워크스페이스·옆 저장소 패키지가 Vue를 따로 들고 오지 않도록 한 벌만 쓴다
    // HANUI_VUE_LOCAL=1 이면 @hanui/vue를 옆 저장소 빌드 결과로 (scripts/hanui-vue-local.mts)
    resolve: { dedupe: ['vue', 'vue-router'], alias: hanuiVueAlias },
    server: { fs: { allow: hanuiVueAllow } },
  },
});
