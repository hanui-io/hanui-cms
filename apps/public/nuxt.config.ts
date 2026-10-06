// 공개 홈페이지 — Nuxt SSR. 구성 근거: docs/project-notes/decisions.md (2026-09-30 · Vue CMS 구성·배포 방식)
import { fileURLToPath } from 'node:url';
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
  // 테마 자원은 관리자 화면(다른 주소)도 읽는다 — 고유 본문 블록 CSS를 미리보기에 쓰고 가져오기에서 남길 클래스를 알아낸다
  routeRules: { '/themes/**': { headers: { 'access-control-allow-origin': '*' } } },
  runtimeConfig: {
    public: {
      // 서버·브라우저 모두에서 쓰는 API 주소. 운영에서는 NUXT_PUBLIC_API_BASE로 바꾼다
      apiBase: 'http://localhost:4010',
      siteUrl: 'http://localhost:3300',
      // 사이트 테마 — krds(기본 공통 틀) 또는 기관 테마(2000n). 운영에서는 NUXT_PUBLIC_THEME로 바꾼다
      theme: 'krds',
    },
  },
  vite: {
    // 워크스페이스 링크 패키지가 Vue를 따로 들고 오지 않도록 한 벌만 쓴다
    resolve: { dedupe: ['vue', 'vue-router'] },
    // 개발 중 link:로 연결한 컴포넌트 라이브러리(저장소 밖)의 파일을 dev 서버가 제공하도록 허용
    server: { fs: { allow: [fileURLToPath(new URL('../../../hanui/packages/vue', import.meta.url))] } },
  },
});
