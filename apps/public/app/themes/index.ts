/**
 * 사이트 테마 목록 — decisions.md 2026-10-06 · 사이트 테마 (세 단계)
 *  ① krds        KRDS 공통 틀 그대로 (기본)
 *  ② krds-brand  KRDS 틀 그대로 + 기관 로고·푸터 링크만 — 공공 고객 권장 (본문 CSS는 테마와 상관없이 관리자 > 환경설정 > 본문 CSS 한 곳)
 *                 (이 CMS의 강점은 KRDS + 웹접근성 — 헤더·주메뉴·사이드 메뉴·푸터 구조와 색은 KRDS를 지킨다)
 *  ③ custom      기관 디자인 틀(layouts/theme-<이름>.vue) — KRDS 미준수, KRDS 대상이 아닌 고객·기존 디자인 이전용
 * 납품 설정 NUXT_PUBLIC_THEME=<이름>으로 고른다.
 */
import type { HomeQuickLink, HomeVisual } from '@hanui-cms/views';

/**
 * 첫 화면 구성 — 납품 때 개발자가 정한다("페이지 디자인·배치는 개발자, 담당자는 내용만"). decisions.md 2026-10-13
 * 최근 글은 게시판에서 자동으로. 관리자가 비주얼·배너·팝업을 바꾸는 기능은 2차(팝업레이어).
 */
export interface HomeConfig {
  /** 메인 비주얼 한 장 (자동 슬라이드 없음) */
  visual?: HomeVisual;
  /** 주요 서비스 바로가기 */
  quickLinks?: HomeQuickLink[];
  /** 최근 글을 보여 줄 게시판 주소(key) — 없는 게시판은 건너뛴다 */
  recentBoards: string[];
  /** 게시판마다 최근 글 수 (기본 5) */
  recentSize?: number;
  /** 고객센터 안내(사이트 설정의 대표전화·팩스) */
  showContact?: boolean;
}

/** 기본 첫 화면 — 최근 공지 + 고객센터 안내 */
export const DEFAULT_HOME: HomeConfig = { recentBoards: ['notices'], showContact: true };

export interface BrandTheme {
  /** 사이트 설정에 로고가 없을 때 쓰는 로고 */
  logoSrc?: string;
  /** 푸터 바로가기·정책 링크 (없으면 납품 구성 기본값) */
  footerLinks?: { label: string; href: string }[];
  policies?: { label: string; href: string; point?: boolean }[];
}

export interface ThemeConfig {
  label: string;
  kind: 'krds' | 'krds-brand' | 'custom';
  brand?: BrandTheme;
  /** 첫 화면 구성 (없으면 DEFAULT_HOME) */
  home?: HomeConfig;
}

const BASE_2000N = '/themes/2000n';

export const THEMES: Record<string, ThemeConfig> = {
  krds: { label: 'KRDS 기본', kind: 'krds' },
  '2000n': {
    label: '이천시동행누리센터 (KRDS + 기관 로고·푸터 링크)',
    kind: 'krds-brand',
    brand: {
      logoSrc: `${BASE_2000N}/images/comm/logo.png`,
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
    home: {
      visual: {
        imageSrc: `${BASE_2000N}/images/main/slide-top.jpg`,
        imageAlt: '이천시 교통약자이동지원센터의 새 이름 이천시동행누리센터. 항상 사랑과 행복을 싣고 언제나 여러분의 날개가 되어드리겠습니다!',
      },
      quickLinks: [
        { label: '이용안내', href: '/guide/usage', description: '접수 안내, 이용 요금, 차량 운행 안내' },
        { label: '인터넷예약 이용안내', href: '/guide/online-booking', description: '인터넷으로 예약하는 방법' },
        { label: '고객앱 이용안내', href: '/guide/app', description: '앱 설치와 이용 방법' },
        { label: '찾아오시는 길', href: '/center/location', description: '센터 위치와 교통편' },
      ],
      recentBoards: ['notices', 'press'],
      showContact: true,
    },
  },
  '2000n-custom': { label: '이천시동행누리센터 (완전 기관 테마, KRDS 미준수)', kind: 'custom' },
};

export const themeOf = (name: string): ThemeConfig & { name: string } => {
  const theme = THEMES[name] ?? THEMES.krds!;
  return { ...theme, name: THEMES[name] ? name : 'krds' };
};
