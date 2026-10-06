/**
 * 사이트 테마 목록 — decisions.md 2026-10-06 · 사이트 테마 (세 단계)
 *  ① krds        KRDS 공통 틀 그대로 (기본)
 *  ② krds-brand  KRDS 틀 그대로 + 기관 로고·푸터 링크·고유 본문 블록 CSS만 — 공공 고객 권장
 *                 (이 CMS의 강점은 KRDS + 웹접근성 — 헤더·주메뉴·사이드 메뉴·푸터 구조와 색은 KRDS를 지킨다)
 *  ③ custom      기관 디자인 틀(layouts/theme-<이름>.vue) — KRDS 미준수, KRDS 대상이 아닌 고객·기존 디자인 이전용
 * 납품 설정 NUXT_PUBLIC_THEME=<이름>으로 고른다.
 */
export interface BrandTheme {
  /** 사이트 설정에 로고가 없을 때 쓰는 로고 */
  logoSrc?: string;
  /** 기관 고유 본문 블록 CSS (KRDS에 대응이 없는 블록만 — 조직도 등). 관리자 미리보기도 같이 불러온다 */
  contentCss?: string[];
  /** 푸터 바로가기·정책 링크 (없으면 납품 구성 기본값) */
  footerLinks?: { label: string; href: string }[];
  policies?: { label: string; href: string; point?: boolean }[];
}

export interface ThemeConfig {
  label: string;
  kind: 'krds' | 'krds-brand' | 'custom';
  brand?: BrandTheme;
}

const BASE_2000N = '/themes/2000n';

export const THEMES: Record<string, ThemeConfig> = {
  krds: { label: 'KRDS 기본', kind: 'krds' },
  '2000n': {
    label: '이천시동행누리센터 (KRDS + 기관 로고·본문 블록)',
    kind: 'krds-brand',
    brand: {
      logoSrc: `${BASE_2000N}/images/comm/logo.png`,
      contentCss: [`${BASE_2000N}/content.css`],
      footerLinks: [
        { label: '찾아오시는 길', href: '/center/location' },
        { label: '사이트맵', href: '/sitemap' },
      ],
      policies: [
        { label: '이용약관', href: '/policy/terms' },
        { label: '개인정보처리방침', href: '/policy/privacy', point: true },
        { label: '저작권보호 및 정책', href: '/policy/copyright' },
        { label: '이메일무단수집거부', href: '/policy/no-email' },
      ],
    },
  },
  '2000n-custom': { label: '이천시동행누리센터 (완전 기관 테마, KRDS 미준수)', kind: 'custom' },
};

export const themeOf = (name: string): ThemeConfig & { name: string } => {
  const theme = THEMES[name] ?? THEMES.krds!;
  return { ...theme, name: THEMES[name] ? name : 'krds' };
};
