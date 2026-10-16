<script setup lang="ts">
/**
 * 관리자 공통 레이아웃 — 그누보드 관리자 배치(상단 바 + 왼쪽 분류 메뉴 + 본문)를 KRDS 컴포넌트로 구성
 * SkipLink · Header(기관명 관리자 / 홈페이지 보기 · 사용자 · 로그아웃) · SideNavigation(관리 메뉴) · main
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Button, Header, SideNavigation, SkipLink } from '@hanui/vue';
import type { SideNavNode } from '@hanui/vue';
import { useSite } from '../composables/useSite';
import { ROLE_LABEL, useAuth } from '../composables/useAuth';
import { adminMenu, filterMenu, type AdminMenuItem } from '../composables/adminMenu';
import { useFlash } from '../composables/useFlash';
import SessionTimeoutDialog from '../components/SessionTimeoutDialog.vue';
import { PRODUCT_VERSION, PUBLIC_SITE, adminHref, routerPathOf } from '../config';
// 사이트 설정에 로고가 없으면 샘플 로고(가상 기관 한울진흥원) — KRDS 로고(정부 상징)는 기본으로 쓰지 않는다
import sampleLogo from '@hanui-cms/site-config/sample-logo.svg?url';

const site = useSite();
const route = useRoute();
const router = useRouter();
const auth = useAuth();
const flash = useFlash();

const isCurrent = (path?: string) =>
  !!path && (path === '/' ? route.path === '/' : route.path === path || route.path.startsWith(`${path}/`));

const toNav = (items: AdminMenuItem[]): SideNavNode[] =>
  items.map((item) => ({
    label: item.label,
    href: item.path ? adminHref(item.path) : undefined,
    // 하위 경로(/boards/press/edit)는 가장 가까운 메뉴(/boards)를 현재 위치로 본다
    selected: isCurrent(item.path) && !items.some((o) => o !== item && o.path && o.path.length > (item.path?.length ?? 0) && isCurrent(o.path)),
    children: item.children ? toNav(item.children) : undefined,
  }));

const navItems = computed(() => toNav(filterMenu(adminMenu, auth.user.value?.role)));

// KRDS 컴포넌트(SideNavigation·Button href 등)는 일반 링크를 렌더한다. 내부 경로는 새로고침 없이 라우터로 이동시킨다.
const onNavClick = (event: MouseEvent) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = (event.target as HTMLElement).closest('a');
  const href = link?.getAttribute('href');
  const path = href ? routerPathOf(href) : null;
  if (!link || !path || link.target === '_blank') return;
  event.preventDefault();
  router.push(path);
};

const logout = () => {
  auth.logout();
  router.push('/login');
};

// 처리 결과 안내는 헤더 바로 아래에 붙여 둔다 — 화면 아래쪽 버튼(게시·저장)을 눌러도 안내가 보이게.
// 헤더·안내 높이를 CSS 변수로 넘겨 위치와 scroll-padding(초점 받은 요소가 가려지지 않게, WCAG 2.4.11)에 쓴다.
const flashArea = ref<HTMLElement | null>(null);
let resizeObserver: ResizeObserver | null = null;
onMounted(() => {
  const header = document.getElementById('krds-header');
  const update = () => {
    const root = document.documentElement.style;
    const headerH = header?.getBoundingClientRect().height ?? 0;
    root.setProperty('--admin-header-h', `${headerH}px`);
    root.setProperty('--admin-sticky-h', `${headerH + (flashArea.value?.getBoundingClientRect().height ?? 0)}px`);
  };
  update();
  if (typeof ResizeObserver === 'undefined') return;
  resizeObserver = new ResizeObserver(update);
  if (header) resizeObserver.observe(header);
  if (flashArea.value) resizeObserver.observe(flashArea.value);
});
onBeforeUnmount(() => resizeObserver?.disconnect());

// 닫으면 버튼이 사라지므로 초점을 본문으로 옮긴다
const closeFlash = () => {
  flash.clear();
  document.getElementById('main-content')?.focus();
};

</script>

<template>
  <div id="wrap" class="admin">
    <SkipLink />
    <Header
      :logo-href="adminHref('/')"
      :logo-text="`${site.name} 관리자`"
      :logo-src="site.logoSrc ?? sampleLogo"
      :scroll-behavior="false"
      @click="onNavClick"
    >
      <template #actions>
        <div class="admin-topbar">
          <a :href="PUBLIC_SITE" class="krds-btn small text" target="_blank" rel="noopener noreferrer">
            홈페이지 보기<span class="sr-only">(새 창)</span> <i class="svg-icon ico-go" aria-hidden="true"></i>
          </a>
          <a v-if="auth.user.value" :href="adminHref('/account')" class="admin-user" :aria-current="route.path === '/account' ? 'page' : undefined">
            <strong>{{ auth.user.value.name }}</strong>
            <span>({{ ROLE_LABEL[auth.user.value.role] }})</span>
            <span class="sr-only"> 내 계정</span>
          </a>
          <Button size="small" variant="tertiary" @click="logout">로그아웃</Button>
        </div>
      </template>
    </Header>

    <div id="container" class="admin-container">
      <aside class="admin-side" @click="onNavClick">
        <div class="admin-side-inner">
          <SideNavigation :key="route.path" title="관리 메뉴" :items="navItems" />
          <p class="admin-version">HANUI CMS {{ PRODUCT_VERSION }}</p>
        </div>
      </aside>
      <main id="main-content" class="admin-main" tabindex="-1" @click="onNavClick">
        <!-- 상태 영역은 항상 두고 내용만 바꾼다 (새로 생긴 live region은 읽히지 않을 수 있다) -->
        <!-- 헤더 아래에 붙는 안내 영역. 닫기 버튼은 낭독 영역(role=status) 밖에 둔다 -->
        <div ref="flashArea" class="admin-flash-area" :class="{ 'is-shown': flash.message.value }">
          <div role="status" class="admin-flash-status">
            <p v-if="flash.message.value" class="admin-flash">{{ flash.message.value }}</p>
          </div>
          <Button v-if="flash.message.value" size="small" variant="text" class="admin-flash-close" @click="closeFlash">
            닫기<span class="sr-only"> (처리 결과 안내)</span>
          </Button>
        </div>
        <!-- 비밀번호 변경 주기 안내 (사이트 설정 — 안내만일 때) -->
        <p v-if="auth.user.value?.passwordChangeRecommended && route.path !== '/account'" class="admin-alert admin-password-notice">
          비밀번호를 바꾼 지 오래되었습니다. 안전을 위해 <a :href="adminHref('/account')">내 계정</a>에서 비밀번호를 바꿔 주세요.
        </p>
        <RouterView />
      </main>
    </div>
    <!-- 로그인 만료 2분 전 안내·연장 (KWCAG 2.2.1) -->
    <SessionTimeoutDialog />
  </div>
</template>
