export const API_BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:4010';
export const PUBLIC_SITE = import.meta.env.VITE_PUBLIC_SITE ?? 'http://localhost:3300';
/** 공개 사이트 테마 (KRDS + 기관 브랜드 ②) — 고유 본문 블록 CSS를 미리보기에도 불러온다. 공개 사이트의 NUXT_PUBLIC_THEME과 같게 */
export const SITE_THEME = import.meta.env.VITE_SITE_THEME ?? '';
