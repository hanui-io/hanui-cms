<script setup lang="ts">
/**
 * 공개 사이트 공통 레이아웃 (F01) — KRDS 페이지 구조
 * KRDS + 기관 브랜드 테마(②, themes/index.ts)면 구조·색은 그대로 두고 로고·푸터 링크만 입힌다. 본문 CSS는 관리자 > 환경설정 > 본문 CSS(app.vue가 불러옴).
 * #wrap > SkipLink · Masthead · Header(MainMenu · MobileMenu) · #container([SideNavigation] · Breadcrumb · [InPageNavigation] · main) · Footer
 * KRDS 배치(krds.go.kr 하위 페이지): 사이드 메뉴는 주메뉴 바로 밑부터, 현재 위치는 본문 열 맨 위(제목 위),
 * 이 페이지의 구성(본문 내 탐색)은 오른쪽 열. 배치는 assets/layout.css.
 * 메뉴·현재 위치·사이드 메뉴는 모두 site-config의 메뉴 트리 하나에서 만든다.
 * 이 페이지의 구성은 본문(main)의 구역 제목(h3 — BODY_HEADING_TOP, KRDS sec-tit)에서 만든다 — 본문이 레이아웃보다 늦게 정해지므로 브라우저에서 화면을 그린 뒤 읽는다.
 *
 * 메뉴에 없는 단계(새로 만든 게시판, 글 제목)는 라우트 미들웨어(board.global)가 렌더링 전에 정한다.
 * 레이아웃이 페이지 데이터보다 먼저 서버 렌더링되므로, 페이지에서 정하면 현재 위치에 제목이 빠져
 * 서버·브라우저 HTML이 어긋난다(하이드레이션 불일치).
 */
import {
  Breadcrumb,
  Footer,
  Header,
  InPageNavigation,
  type InPageNavItem,
  MainMenu,
  Masthead,
  MobileMenu,
  SideNavigation,
  SkipLink,
} from '@hanui/vue';
import { BODY_HEADING_TOP } from '@hanui-cms/api';
import { toBreadcrumb, toMainMenu, toMobileMenu, toSideNav } from '@hanui-cms/site-config';
import { SAMPLE_LOGO } from '~/themes';

const site = useSite();
const route = useRoute();
const breadcrumbExtra = useBreadcrumbExtra();
const mobileOpen = ref(false);

const mainMenu = computed(() => toMainMenu(site.menu, route.path));
const mobileMenu = computed(() => toMobileMenu(site.menu, route.path));
const sideNav = computed(() => toSideNav(site.menu, route.path));
const breadcrumb = computed(() => toBreadcrumb(site.menu, route.path, breadcrumbExtra.value));
const isHome = computed(() => route.path === '/');

// ---- 이 페이지의 구성 — 본문 구역 제목(h3)이 둘 이상일 때만 (하나면 탐색할 구역이 없다)
const mainRef = ref<HTMLElement | null>(null);
const inPageTitle = ref('');
const inPageItems = ref<InPageNavItem[]>([]);
const readSections = () => {
  const main = mainRef.value;
  // 예전 본문(h3 기준 전에 올린 h2부터 본문)이면 h2가 구역 제목
  const level = main?.querySelector('.cms-post-body h2:not([class])') ? 2 : BODY_HEADING_TOP;
  const headings = main
    ? [...main.querySelectorAll<HTMLElement>(`h${level}`)].filter(
        (el) => el.textContent?.trim() && !el.closest('.sr-only, [hidden], nav, aside')
      )
    : [];
  if (isHome.value || headings.length < 2) {
    inPageItems.value = [];
    return;
  }
  inPageTitle.value = main?.querySelector('h1')?.textContent?.trim() ?? '';
  inPageItems.value = headings.map((el, i) => {
    if (!el.id) el.id = `cms-section-${i + 1}`;
    return { label: el.textContent!.trim(), href: `#${el.id}` };
  });
};
onMounted(readSections);
const offPageFinish = useNuxtApp().hook('page:finish', () => nextTick(readSections));
onBeforeUnmount(offPageFinish);
const hasInPage = computed(() => inPageItems.value.length > 0);

// ---- 기관 브랜드 (②) — 로고·푸터 링크만 (구조·색은 KRDS)
const brand = useTheme().brand;
// 사이트 설정 로고 → 테마 로고 → 샘플 로고(가상 기관, 설치 후 바꾼다)
// 공식 전자정부 누리집 띠 — 설치 설정(HANUI_GOV_MASTHEAD). 정부·공공기관이 아니면 끈다(사실과 다른 표시 방지)
const govMasthead = useRuntimeConfig().public.govMasthead !== false;
const logoSrc = computed(() => site.logoSrc ?? brand?.logoSrc ?? SAMPLE_LOGO);
</script>

<template>
  <div id="wrap">
    <SkipLink />
    <Masthead v-if="govMasthead" />
    <Header logo-href="/" :logo-text="site.name" :logo-src="logoSrc">
      <template #actions>
        <button
          type="button"
          class="btn-navi all"
          aria-controls="mobile-nav"
          :aria-expanded="mobileOpen ? 'true' : 'false'"
          @click="mobileOpen = true"
        >
          전체메뉴
        </button>
      </template>
      <template #menu>
        <MainMenu :key="route.path" :items="mainMenu" />
      </template>
      <template #mobile>
        <MobileMenu :key="route.path" v-model:open="mobileOpen" :items="mobileMenu" />
      </template>
    </Header>

    <div id="container">
      <div :class="['inner', 'cms-layout', { 'has-side': sideNav, 'krds-in-page-navigation-type': hasInPage }]">
        <aside v-if="sideNav" class="cms-layout-side">
          <SideNavigation :key="route.path" :title="sideNav.title" :items="sideNav.items" />
        </aside>
        <Breadcrumb v-if="!isHome" id="breadcrumb" class="cms-layout-breadcrumb" :items="breadcrumb" />
        <div v-if="hasInPage" class="cms-layout-in-page">
          <InPageNavigation :key="route.path" :title="inPageTitle" :items="inPageItems" />
        </div>
        <main id="main-content" ref="mainRef" class="cms-layout-main">
          <slot />
        </main>
      </div>
    </div>

    <Footer
      :logo-text="site.name"
      :logo-src="logoSrc"
      :address="site.address"
      :contacts="site.contacts"
      :links="brand?.footerLinks ?? site.footerLinks"
      :sns="site.sns"
      :policies="brand?.policies ?? site.policies"
      :copyright="site.copyright"
      :identifier="site.identifier"
      :identifier-logo-text="site.name"
      :identifier-logo-src="logoSrc"
    />
  </div>
</template>
