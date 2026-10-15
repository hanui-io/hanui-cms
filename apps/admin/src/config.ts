/** 제품 버전 — 화면 아래쪽·로그인 화면에 보인다 */
export const PRODUCT_VERSION = __HANUI_VERSION__;
export const API_BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:4010';
export const PUBLIC_SITE = import.meta.env.VITE_PUBLIC_SITE ?? 'http://localhost:3300';
/** 공개 사이트 경로(/board/notice) → 주소. 같은 도메인 배치(VITE_PUBLIC_SITE=/)에서도 //board 처럼 겹치지 않게 */
export const publicHref = (path: string) => `${PUBLIC_SITE.replace(/\/$/, '')}${path}`;

// 관리자 화면이 놓인 경로 (개발 '/', 운영 '/admin/' — vite base). 화면 안 링크 href에 붙여 새 탭·주소 복사도 맞게 한다.
const BASE = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');
/** 라우터 경로(/posts) → 링크 주소(/admin/posts) */
export const adminHref = (path: string) => `${BASE}${path}`;
/** 링크 주소 → 라우터 경로. 관리자 화면 밖 주소면 null */
export const routerPathOf = (href: string): string | null => {
  if (!BASE) return href.startsWith('/') ? href : null;
  if (href === BASE) return '/';
  return href.startsWith(`${BASE}/`) ? href.slice(BASE.length) : null;
};
