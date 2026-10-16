import { themeOf } from '~/themes';

/**
 * 사이트 테마 — 납품 설정(NUXT_PUBLIC_THEME)으로 고른다. 기본은 KRDS 공통 틀(layouts/default.vue).
 * KRDS + 기관 브랜드(②)는 default 레이아웃이 브랜드 설정을 입히고, 완전 기관 테마(③)는 layouts/theme-<이름>.vue를 쓴다.
 */
export const useTheme = () => themeOf(String(useRuntimeConfig().public.theme || 'krds'));

export const useThemeLayout = () => {
  const theme = useTheme();
  // ③ 레이아웃(layouts/theme-<이름>.vue)은 납품 저장소에만 있어 이름을 미리 알 수 없다
  return theme.kind === 'custom' ? (`theme-${theme.name}` as 'default') : ('default' as const);
};
