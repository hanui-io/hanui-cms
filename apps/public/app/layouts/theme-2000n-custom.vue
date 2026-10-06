<script setup lang="ts">
/**
 * 2000n(이천시동행누리센터) 완전 기관 테마(③, KRDS 미준수) 레이아웃 — decisions.md 2026-10-06 · 사이트 테마
 * KRDS 준수가 필요 없는 고객·기존 디자인을 그대로 옮기는 사업용 예시. 기본 권장은 KRDS + 기관 브랜드(themes/2000n.ts).
 * 원본(2000n-main/layout/*.php, s101.html)의 마크업·클래스를 그대로 따라 원본 CSS가 맞게 걸리게 한다.
 * 내용은 CMS에서: 메뉴(메뉴설정), 기관명·주소·연락처·저작권(사이트 설정), 페이지 본문·제목(각 페이지).
 * 원본의 bootstrap·jQuery 대신 필요한 동작(주메뉴 펼침)만 Vue로 — 마우스와 키보드 초점 모두.
 * 페이지 제목 h1은 각 페이지가 그린다(접근성). 레이아웃은 현재 위치만 그리고, 테마 CSS가 제목 줄 모양을 맞춘다.
 */
import { toBreadcrumb, toSideNav, type MenuNode } from '@hanui-cms/site-config';
import { THEME_2000N as T } from '~/themes/2000n-custom';

const site = useSite();
const info = useSiteInfo();
const route = useRoute();
const breadcrumbExtra = useBreadcrumbExtra();

useHead({
  link: T.styles.map((href) => ({ rel: 'stylesheet', href: `${T.base}/${href}`, tagPriority: 'low' as const })),
  bodyAttrs: { class: 'theme-2000n' },
});

const isHome = computed(() => route.path === '/');
/** 1단계 메뉴 — 원본처럼 1단계 링크는 첫 하위 페이지로 */
const firstPath = (node: MenuNode): string => node.path ?? (node.children?.length ? firstPath(node.children[0]!) : '/');
const isIn = (node: MenuNode): boolean =>
  (!!node.path && (route.path === node.path || route.path.startsWith(`${node.path}/`))) || !!node.children?.some(isIn);
const sideNav = computed(() => toSideNav(site.menu, route.path));
const breadcrumb = computed(() => toBreadcrumb(site.menu, route.path, breadcrumbExtra.value));

// 주메뉴: 마우스를 올리거나 키보드 초점이 들어오면 모든 하위 메뉴를 펼친다 (원본 comm.js와 같은 동작)
const navOpen = ref(false);
const navRef = ref<HTMLElement | null>(null);
const onFocusOut = (event: FocusEvent) => {
  if (!navRef.value?.contains(event.relatedTarget as Node | null)) navOpen.value = false;
};
const onNavKey = (event: KeyboardEvent) => {
  if (event.key === 'Escape') {
    navOpen.value = false;
    (document.activeElement as HTMLElement | null)?.blur();
  }
};
watch(
  () => route.fullPath,
  () => (navOpen.value = false)
);

// 고객센터 상자 — 대표전화·팩스·운영시간은 사이트 설정에서
const contact = (prefix: string) => site.contacts.find((c) => c.title.startsWith(prefix))?.title.slice(prefix.length).trim() ?? '';
const tel = computed(() => contact('대표전화'));
const fax = computed(() => contact('팩스'));
const address = computed(() => info.value?.address ?? site.address);
</script>

<template>
  <div class="wrap">
    <div id="skipnavigation">
      <a href="#gnb"><span>메뉴 바로가기</span></a>
      <a :href="isHome ? '#mainContents' : '#subContents'"><span>본문 바로가기</span></a>
    </div>

    <header>
      <div class="gnb_mini">
        <div class="container_w clear_g">
          <ul class="col_left"></ul>
          <ul class="col_right">
            <li><NuxtLink to="/">홈</NuxtLink></li>
            <li><NuxtLink to="/sitemap">사이트맵</NuxtLink></li>
          </ul>
        </div>
      </div>
      <div id="gnb" class="gnb" tabindex="-1">
        <div class="container_w">
          <p class="logo"><NuxtLink to="/">{{ site.name }}</NuxtLink></p>
          <nav
            ref="navRef"
            class="navbar"
            :class="{ active: navOpen }"
            aria-label="주메뉴"
            @mouseenter="navOpen = true"
            @mouseleave="navOpen = false"
            @focusin="navOpen = true"
            @focusout="onFocusOut"
            @keydown="onNavKey"
          >
            <div class="nav_bg"></div>
            <ul class="navbar-nav nav_depth1">
              <li v-for="d1 in site.menu" :key="d1.label" :class="{ current: isIn(d1) }">
                <NuxtLink :to="firstPath(d1)" :aria-current="isIn(d1) ? 'true' : undefined"><span>{{ d1.label }}</span></NuxtLink>
                <ul v-if="d1.children?.length" class="nav_depth2">
                  <li v-for="d2 in d1.children" :key="d2.label">
                    <a v-if="d2.external" :href="d2.path" target="_blank" rel="noopener noreferrer">{{ d2.label }}<span class="blind">(새 창)</span></a>
                    <NuxtLink v-else :to="d2.path ?? firstPath(d2)" :aria-current="route.path === d2.path ? 'page' : undefined">{{ d2.label }}</NuxtLink>
                  </li>
                </ul>
              </li>
            </ul>
          </nav>
        </div>
      </div>
    </header>

    <hr />

    <!-- 첫 화면 (첫 화면 관리 전까지 CMS 기본 첫 화면을 틀 안에) -->
    <main v-if="isHome" id="mainContents" class="main_container" tabindex="-1">
      <div class="container_w t2000-home"><slot /></div>
    </main>

    <!-- 하위 페이지 -->
    <main v-else id="subContents" tabindex="-1">
      <div class="container_w">
        <div class="sec_nav">
          <h2>{{ sideNav?.title ?? breadcrumb[1]?.label ?? site.name }}</h2>
          <div class="wrap_lnb">
            <nav v-if="sideNav" class="lnb" :aria-label="`${sideNav.title} 메뉴`">
              <ul>
                <li v-for="item in sideNav.items" :key="item.label" :class="{ on: item.selected }">
                  <a v-if="item.external" :href="item.href" target="_blank" rel="noopener noreferrer">{{ item.label }}<span class="blind">(새 창)</span></a>
                  <NuxtLink v-else :to="item.href ?? '/'" :aria-current="item.selected ? 'page' : undefined">{{ item.label }}</NuxtLink>
                </li>
              </ul>
            </nav>
            <div class="sec_customer">
              <h3 class="tit_square">고객센터 안내</h3>
              <b v-if="tel" class="tel">{{ tel }}</b>
              <p v-if="fax" class="fax">Fax. {{ fax }}</p>
              <dl class="txt_manage">
                <template v-for="group in T.customer" :key="group.title">
                  <dt>{{ group.title }}</dt>
                  <dd v-for="item in group.items" :key="item">{{ item.startsWith('*') ? item : `- ${item}` }}</dd>
                </template>
              </dl>
            </div>
          </div>
        </div>

        <article class="cont_sub">
          <div class="slogan">
            <b>{{ T.slogan.title }}</b>
            <p>
              <template v-for="(line, i) in T.slogan.text" :key="i">{{ line }}<br v-if="i < T.slogan.text.length - 1" /></template>
            </p>
          </div>
          <div class="article_wrap">
            <nav class="t2000-crumb" aria-label="현재 위치">
              <ol>
                <li v-for="(item, i) in breadcrumb" :key="i">
                  <NuxtLink v-if="i === 0" to="/" class="home">홈</NuxtLink>
                  <span v-else-if="i === breadcrumb.length - 1" aria-current="page">{{ item.label }}</span>
                  <NuxtLink v-else-if="item.href" :to="item.href">{{ item.label }}</NuxtLink>
                  <span v-else>{{ item.label }}</span>
                </li>
              </ol>
            </nav>
            <div class="contents">
              <slot />
            </div>
          </div>
        </article>
      </div>
    </main>

    <hr />

    <div id="f-baner" class="sec_g f_banner">
      <div class="container_w">
        <h2 class="tit_square">관련사이트</h2>
        <ul class="fban_list">
          <li v-for="b in T.banners" :key="b.label">
            <a v-if="b.href" :href="b.href" target="_blank" rel="noopener noreferrer" :title="`${b.label} (새 창)`">
              <img :src="`${T.base}/${b.src}`" :alt="b.label" />
            </a>
            <img v-else :src="`${T.base}/${b.src}`" :alt="b.label" />
          </li>
        </ul>
      </div>
    </div>

    <footer>
      <div class="foot_menu">
        <div class="container_w">
          <ul>
            <li v-for="link in T.footerLinks" :key="link.href">
              <NuxtLink :to="link.href" :class="{ blue: 'point' in link && link.point }">{{ link.label }}</NuxtLink>
            </li>
          </ul>
        </div>
      </div>
      <div class="foot_address">
        <div class="container_w">
          <p class="foot_logo"><NuxtLink to="/">{{ site.name }}</NuxtLink></p>
          <address>
            {{ address }}<template v-if="tel"> <span>|</span> 대표전화 : {{ tel }}</template><br />
            {{ T.footerNotice }}<br />
            {{ site.copyright }}
          </address>
        </div>
      </div>
    </footer>
  </div>
</template>
