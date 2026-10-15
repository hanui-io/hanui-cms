import { nextTick, watch } from 'vue';
import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import type { AdminRole } from '@hanui-cms/api';
import { useAuth } from '../composables/useAuth';
import { useFlash } from '../composables/useFlash';

declare module 'vue-router' {
  interface RouteMeta {
    /** 문서 제목 */
    title?: string;
    /** 로그인 없이 접근 (로그인 화면) */
    public?: boolean;
    /** 이 역할만 접근 */
    roles?: AdminRole[];
  }
}

export const routes: RouteRecordRaw[] = [
  { path: '/login', component: () => import('../pages/LoginPage.vue'), meta: { title: '로그인', public: true } },
  { path: '/', component: () => import('../pages/DashboardPage.vue'), meta: { title: '대시보드' } },
  { path: '/boards', component: () => import('../pages/boards/BoardListPage.vue'), meta: { title: '게시판 목록' } },
  {
    path: '/boards/new',
    component: () => import('../pages/boards/BoardFormPage.vue'),
    meta: { title: '게시판 추가', roles: ['admin'] },
  },
  {
    path: '/boards/:boardKey/edit',
    component: () => import('../pages/boards/BoardFormPage.vue'),
    meta: { title: '게시판 수정', roles: ['admin'] },
    props: true,
  },
  { path: '/posts', component: () => import('../pages/posts/PostListPage.vue'), meta: { title: '게시글 목록' } },
  { path: '/posts/new', component: () => import('../pages/posts/PostEditPage.vue'), meta: { title: '글 작성' } },
  {
    path: '/posts/:postId/edit',
    component: () => import('../pages/posts/PostEditPage.vue'),
    meta: { title: '글 수정' },
    props: true,
  },
  {
    path: '/posts/:postId/preview',
    component: () => import('../pages/posts/PostPreviewPage.vue'),
    meta: { title: '미리보기' },
    props: true,
  },
  { path: '/trash', component: () => import('../pages/TrashPage.vue'), meta: { title: '휴지통' } },
  { path: '/pages', component: () => import('../pages/content/PageListPage.vue'), meta: { title: '페이지 목록' } },
  { path: '/pages/new', component: () => import('../pages/content/PageCreatePage.vue'), meta: { title: '페이지 추가', roles: ['admin'] } },
  { path: '/pages/import', component: () => import('../pages/content/PageImportPage.vue'), meta: { title: '파일 올리기', roles: ['admin'] } },
  {
    path: '/pages/:pageId/edit',
    component: () => import('../pages/content/PageEditPage.vue'),
    meta: { title: '페이지 편집' },
    props: true,
  },
  {
    path: '/pages/:pageId/preview',
    component: () => import('../pages/content/PagePreviewPage.vue'),
    meta: { title: '페이지 미리보기' },
    props: true,
  },
  { path: '/menus', component: () => import('../pages/MenuSettingsPage.vue'), meta: { title: '메뉴 설정', roles: ['admin'] } },
  { path: '/settings', component: () => import('../pages/SettingsPage.vue'), meta: { title: '사이트 설정', roles: ['admin'] } },
  { path: '/site-css', component: () => import('../pages/SiteCssPage.vue'), meta: { title: '본문 CSS', roles: ['admin'] } },
  { path: '/users', component: () => import('../pages/users/UserListPage.vue'), meta: { title: '계정 목록', roles: ['admin'] } },
  { path: '/audit', component: () => import('../pages/AuditPage.vue'), meta: { title: '변경 기록', roles: ['admin'] } },
  { path: '/account', component: () => import('../pages/AccountPage.vue'), meta: { title: '내 계정' } },
  { path: '/users/new', component: () => import('../pages/users/UserFormPage.vue'), meta: { title: '계정 발급', roles: ['admin'] } },
  {
    path: '/users/:userId',
    component: () => import('../pages/users/UserFormPage.vue'),
    meta: { title: '계정 편집', roles: ['admin'] },
    props: true,
  },
  { path: '/forbidden', component: () => import('../pages/ForbiddenPage.vue'), meta: { title: '권한 없음' } },
  { path: '/:pathMatch(.*)*', component: () => import('../pages/NotFoundPage.vue'), meta: { title: '페이지를 찾을 수 없음' } },
];

export const createAdminRouter = (history = createWebHistory(import.meta.env.BASE_URL)) => {
  const router = createRouter({ history, routes });

  // 앱을 처음 열 때 한 번 서버의 현재 사용자로 맞춘다 (다른 관리자가 역할을 바꿨을 수 있다)
  let refreshedOnce = false;
  router.beforeEach(async (to) => {
    const auth = useAuth();
    if (!refreshedOnce && auth.isLoggedIn.value && !to.meta.public) {
      refreshedOnce = true;
      await auth.refreshUser();
    }
    if (to.meta.public) return auth.isLoggedIn.value && to.path === '/login' ? '/' : true;
    if (!auth.isLoggedIn.value) return { path: '/login', query: to.fullPath !== '/' ? { redirect: to.fullPath } : {} };
    // 임시 비밀번호로 로그인했으면 비밀번호를 바꿀 때까지 내 계정 화면에만 둔다 (서버도 다른 API를 거부)
    if (auth.mustChangePassword.value && to.path !== '/account') return { path: '/account' };
    if (!auth.hasRole(to.meta.roles)) return { path: '/forbidden', query: { from: to.fullPath } };
    return true;
  });

  // 세션이 끝나면(만료·사용 중지·비밀번호 변경) 로그인 화면으로 보낸다. 이유는 로그인 화면에 보인다(logoutReason)
  // 직접 로그아웃은 레이아웃이 처리하므로, 이유(logoutReason)가 있는 경우만 여기서 옮긴다
  watch(useAuth().isLoggedIn, (loggedIn) => {
    const current = router.currentRoute.value;
    if (!loggedIn && useAuth().logoutReason.value && !current.meta.public) {
      router.push({ path: '/login', query: current.fullPath !== '/' ? { redirect: current.fullPath } : {} });
    }
  });

  // 보고 있는 중에 역할이 낮아지면(관리자 → 담당자, 403 뒤 refreshUser로 반영) 권한 없음 화면으로 옮긴다 (독립 재검토 Low)
  watch(
    () => {
      const current = router.currentRoute.value;
      const auth = useAuth();
      return !current.meta.public && auth.isLoggedIn.value && !auth.hasRole(current.meta.roles);
    },
    (lost) => {
      const current = router.currentRoute.value;
      if (lost) void router.replace({ path: '/forbidden', query: { from: current.fullPath } });
    },
  );

  router.afterEach((to, from, failure) => {
    document.title = `${to.meta.title ?? '관리자'} | 관리자`;
    useFlash().onNavigate();
    // 화면이 바뀌면 초점을 새 화면 제목(h1)으로 옮긴다 — 메뉴 링크가 다시 그려지며 초점을 잃고(BODY), 이동도 알 수 없던 문제(WCAG 2.4.3·4.1.3).
    // 같은 화면 컴포넌트가 그대로인 이동(새 글 첫 저장 뒤 주소 변경, 목록의 검색·페이지)과 첫 진입에는 옮기지 않는다.
    if (failure || !from.matched.length || to.path === from.path) return;
    if (to.matched.at(-1)?.components?.default === from.matched.at(-1)?.components?.default) return;
    void nextTick(() => {
      const heading = document.querySelector<HTMLElement>('main h1');
      if (!heading) return;
      if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
      heading.focus();
    });
  });

  return router;
};
