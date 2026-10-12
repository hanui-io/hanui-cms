import type { AdminRole } from '@hanui-cms/api';

/**
 * 관리자 왼쪽 메뉴 — 그누보드 관리자 분류(게시판관리·내용관리·메뉴설정·환경설정·회원관리)를 v1 1차 범위로 맞췄다.
 * roles가 있으면 해당 역할에만 보인다 (권한: sitemap-and-permissions.md §3). 서버도 같은 권한을 검사해야 한다.
 */
export interface AdminMenuItem {
  label: string;
  path?: string;
  roles?: AdminRole[];
  children?: AdminMenuItem[];
}

export const adminMenu: AdminMenuItem[] = [
  { label: '대시보드', path: '/' },
  {
    label: '게시판관리',
    children: [
      { label: '게시판 목록', path: '/boards' },
      { label: '게시판 추가', path: '/boards/new', roles: ['admin'] },
    ],
  },
  {
    label: '게시글관리',
    children: [
      { label: '게시글 목록', path: '/posts' },
      { label: '글 작성', path: '/posts/new' },
    ],
  },
  {
    label: '내용관리',
    children: [
      { label: '페이지 목록', path: '/pages' },
      { label: '페이지 추가', path: '/pages/new', roles: ['admin'] },
      { label: '파일 올리기', path: '/pages/import', roles: ['admin'] },
    ],
  },
  { label: '휴지통', path: '/trash' },
  { label: '메뉴설정', path: '/menus', roles: ['admin'] },
  {
    label: '환경설정',
    children: [
      { label: '사이트 설정', path: '/settings', roles: ['admin'] },
      { label: '본문 CSS', path: '/site-css', roles: ['admin'] },
    ],
  },
  { label: '계정관리', path: '/users', roles: ['admin'] },
  { label: '변경 기록', path: '/audit', roles: ['admin'] },
];

/** 역할에 맞게 메뉴를 거른다 (하위가 모두 빠진 분류도 뺀다) */
export const filterMenu = (items: AdminMenuItem[], role: AdminRole | undefined): AdminMenuItem[] =>
  items
    .filter((item) => !item.roles || (role && item.roles.includes(role)))
    .map((item) => (item.children ? { ...item, children: filterMenu(item.children, role) } : item))
    .filter((item) => !item.children || item.children.length > 0);
