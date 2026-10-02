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
  { path: '/users', component: () => import('../pages/PendingPage.vue'), meta: { title: '계정관리', roles: ['admin'] } },
  { path: '/forbidden', component: () => import('../pages/ForbiddenPage.vue'), meta: { title: '권한 없음' } },
  { path: '/:pathMatch(.*)*', component: () => import('../pages/NotFoundPage.vue'), meta: { title: '페이지를 찾을 수 없음' } },
];

export const createAdminRouter = (history = createWebHistory()) => {
  const router = createRouter({ history, routes });

  router.beforeEach((to) => {
    const auth = useAuth();
    if (to.meta.public) return auth.isLoggedIn.value && to.path === '/login' ? '/' : true;
    if (!auth.isLoggedIn.value) return { path: '/login', query: to.fullPath !== '/' ? { redirect: to.fullPath } : {} };
    if (!auth.hasRole(to.meta.roles)) return { path: '/forbidden', query: { from: to.fullPath } };
    return true;
  });

  router.afterEach((to) => {
    document.title = `${to.meta.title ?? '관리자'} | 관리자`;
    useFlash().onNavigate();
  });

  return router;
};
