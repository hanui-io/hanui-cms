/**
 * 사이트 테마 목록 — decisions.md 2026-10-06 · 사이트 테마 (세 단계)
 *  ① krds        KRDS 공통 틀 그대로 (기본)
 *  ② krds-brand  KRDS 틀 + 기관 브랜드(로고·대표색·서브 비주얼·사이드 위젯·고유 본문 블록 CSS) — 공공 고객 권장
 *  ③ custom      기관 디자인 틀(layouts/theme-<이름>.vue) — KRDS 미준수, KRDS 대상이 아닌 고객·기존 디자인 이전용
 * 납품 설정 NUXT_PUBLIC_THEME=<이름>으로 고른다.
 */
export interface BrandTheme {
  /** 사이트 설정에 로고가 없을 때 쓰는 로고 */
  logoSrc?: string;
  /**
   * 대표색 — KRDS primary 팔레트를 바꾼다(구조는 그대로). 흰 바탕 글자(60)는 4.5:1, 흰 글자 버튼 바탕(50)도 4.5:1 이상이어야 한다.
   * 키는 KRDS 팔레트 단계(5·10·20·50·60·70·80).
   */
  primary?: Partial<Record<5 | 10 | 20 | 30 | 40 | 50 | 60 | 70 | 80 | 90, string>>;
  /** 하위 페이지 위 서브 비주얼(슬로건 띠) */
  subVisual?: { title: string; text: string[]; image?: string };
  /** 왼쪽 메뉴 아래 고객센터 안내 (대표전화·팩스는 사이트 설정에서) */
  sideWidget?: { title: string; groups: { title: string; items: string[] }[] };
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
    label: '이천시동행누리센터 (KRDS + 기관 브랜드)',
    kind: 'krds-brand',
    brand: {
      logoSrc: `${BASE_2000N}/images/comm/logo.png`,
      // 원본 대표색 #0072bc 기준 — 흰 바탕 대비: 50 5.2:1, 60 7.0:1
      primary: { 5: '#eaf4fb', 10: '#d3e8f6', 20: '#a7d1ed', 50: '#0072bc', 60: '#005e9c', 70: '#004a7a', 80: '#003559' },
      subVisual: {
        title: '함께하는 우리 하나되는 세상',
        text: ['항상 사랑과 행복을 싣고', '언제나 여러분의 날개가 되어드리겠습니다!'],
        image: `${BASE_2000N}/images/comm/bg-car.gif`,
      },
      sideWidget: {
        title: '고객센터 안내',
        groups: [
          { title: '운영시간', items: ['차량운행시간 07:00 ~ 22:00', '상담시간 09:00 ~ 18:00'] },
          { title: '이용요금', items: ['기본요금 1,200원/10km', '추가요금 100원/5km', '왕복운행 대기요금 1,000원/1시간 (최대 2시간)', '고속도로·유료주차장 이용료 별도'] },
        ],
      },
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
