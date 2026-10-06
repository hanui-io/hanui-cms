/**
 * 사이트 테마 — 납품 설정(NUXT_PUBLIC_THEME)으로 고른다. 기본은 KRDS 공통 틀(layouts/default.vue).
 * 기관 테마는 layouts/theme-<이름>.vue + app/themes/<이름>.ts + public/themes/<이름>/ (decisions.md 2026-10-06 · 사이트 테마)
 */
const THEMES = ['krds', '2000n'] as const;
export type ThemeName = (typeof THEMES)[number];

export const useThemeLayout = () => {
  const theme = String(useRuntimeConfig().public.theme || 'krds') as ThemeName;
  return THEMES.includes(theme) && theme !== 'krds' ? (`theme-${theme}` as const) : ('default' as const);
};
