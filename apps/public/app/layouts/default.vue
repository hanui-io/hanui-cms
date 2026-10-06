<script setup lang="ts">
/**
 * 공개 사이트 공통 레이아웃 (F01) — KRDS 페이지 구조
 * KRDS + 기관 브랜드 테마(②, themes/index.ts)면 구조는 그대로 두고 로고·대표색(KRDS primary 팔레트)·서브 비주얼·
 * 사이드 고객센터 안내·고유 본문 블록 CSS만 입힌다.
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

// ---- 기관 브랜드 (②)
const brand = useTheme().brand;
useHead({
  style: brand?.primary
    ? // :root:root — 불러오는 순서와 상관없이 KRDS 기본 팔레트보다 우선
      [{ innerHTML: `:root:root{${Object.entries(brand.primary).map(([k, v]) => `--krds-color-light-primary-${k}:${v}`).join(';')}}`, tagPriority: 'low' }]
    : [],
  link: (brand?.contentCss ?? []).map((href) => ({ rel: 'stylesheet', href, tagPriority: 'low' as const })),
});
const logoSrc = computed(() => site.logoSrc ?? brand?.logoSrc);
// 대표전화·팩스는 사이트 설정에서 (푸터 연락처와 같은 값)
const contact = (prefix: string) => site.contacts.find((c) => c.title.startsWith(prefix))?.title.slice(prefix.length).trim() ?? '';

// 페이지를 옮기면 모바일 메뉴를 닫는다
watch(
  () => route.fullPath,
  () => (mobileOpen.value = false)
);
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
        <div
          v-if="brand?.subVisual && !isHome"
          class="cms-subvisual"
          :style="brand.subVisual.image ? { backgroundImage: `url(${brand.subVisual.image})` } : undefined"
        >
          <p class="cms-subvisual-title">{{ brand.subVisual.title }}</p>
          <p class="cms-subvisual-text">
            <template v-for="(line, i) in brand.subVisual.text" :key="i">{{ line }}<br v-if="i < brand.subVisual.text.length - 1" /></template>
          </p>
        </div>
        <Breadcrumb v-if="!isHome" id="breadcrumb" :items="breadcrumb" />
        <div :class="['cms-layout', { 'has-side': sideNav }]">
          <aside v-if="sideNav" class="cms-layout-side">
            <SideNavigation :key="route.path" :title="sideNav.title" :items="sideNav.items" />
            <section v-if="brand?.sideWidget" class="cms-side-widget" aria-labelledby="cms-side-widget-title">
              <h2 id="cms-side-widget-title" class="cms-side-widget-title">{{ brand.sideWidget.title }}</h2>
              <p v-if="contact('대표전화')" class="cms-side-widget-tel"><span class="sr-only">대표전화 </span>{{ contact('대표전화') }}</p>
              <p v-if="contact('팩스')" class="cms-side-widget-fax">팩스 {{ contact('팩스') }}</p>
              <dl class="cms-side-widget-list">
                <template v-for="group in brand.sideWidget.groups" :key="group.title">
                  <dt>{{ group.title }}</dt>
                  <dd v-for="item in group.items" :key="item">{{ item }}</dd>
                </template>
              </dl>
            </section>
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
