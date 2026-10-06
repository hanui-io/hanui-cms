<script setup lang="ts">
/**
 * 공개 사이트 공통 레이아웃 (F01) — KRDS 페이지 구조
 * KRDS + 기관 브랜드 테마(②, themes/index.ts)면 구조·색은 그대로 두고 로고·푸터 링크·고유 본문 블록 CSS만 입힌다.
 * #wrap > SkipLink · Masthead · Header(MainMenu · MobileMenu) · #container(Breadcrumb · [SideNavigation] · main) · Footer
 * 메뉴·현재 위치·사이드 메뉴는 모두 site-config의 메뉴 트리 하나에서 만든다.
 *
 * 메뉴에 없는 단계(새로 만든 게시판, 글 제목)는 라우트 미들웨어(board.global)가 렌더링 전에 정한다.
 * 레이아웃이 페이지 데이터보다 먼저 서버 렌더링되므로, 페이지에서 정하면 현재 위치에 제목이 빠져
 * 서버·브라우저 HTML이 어긋난다(하이드레이션 불일치).
 */
import {
  Breadcrumb,
  Footer,
  Header,
  MainMenu,
  Masthead,
  MobileMenu,
  SideNavigation,
  SkipLink,
} from '@hanui/vue';
import { toBreadcrumb, toMainMenu, toMobileMenu, toSideNav } from '@hanui-cms/site-config';

const site = useSite();
const route = useRoute();
const breadcrumbExtra = useBreadcrumbExtra();
const mobileOpen = ref(false);

const mainMenu = computed(() => toMainMenu(site.menu, route.path));
const mobileMenu = computed(() => toMobileMenu(site.menu, route.path));
const sideNav = computed(() => toSideNav(site.menu, route.path));
const breadcrumb = computed(() => toBreadcrumb(site.menu, route.path, breadcrumbExtra.value));
const isHome = computed(() => route.path === '/');

// ---- 기관 브랜드 (②) — 로고·푸터 링크·고유 본문 블록 CSS만 (구조·색은 KRDS)
const brand = useTheme().brand;
useHead({ link: (brand?.contentCss ?? []).map((href) => ({ rel: 'stylesheet', href, tagPriority: 'low' as const })) });
const logoSrc = computed(() => site.logoSrc ?? brand?.logoSrc);
</script>

<template>
  <div id="wrap">
    <SkipLink />
    <Masthead />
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
      <div class="inner">
        <Breadcrumb v-if="!isHome" id="breadcrumb" :items="breadcrumb" />
        <div :class="['cms-layout', { 'has-side': sideNav }]">
          <aside v-if="sideNav" class="cms-layout-side">
            <SideNavigation :key="route.path" :title="sideNav.title" :items="sideNav.items" />
          </aside>
          <main id="main-content" class="cms-layout-main">
            <slot />
          </main>
        </div>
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
