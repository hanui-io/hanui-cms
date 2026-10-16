/**
 * 사이트 테마 목록 — decisions.md 2026-10-06 · 사이트 테마 (세 단계)
 *  ① krds        KRDS 공통 틀 그대로 (기본)
 *  ② krds-brand  KRDS 틀 그대로 + 기관 로고·푸터 링크만 — 공공 고객 권장 (본문 CSS는 테마와 상관없이 관리자 > 환경설정 > 본문 CSS 한 곳)
 *                 (이 CMS의 강점은 KRDS + 웹접근성 — 헤더·주메뉴·사이드 메뉴·푸터 구조와 색은 KRDS를 지킨다)
 *  ③ custom      기관 디자인 틀(layouts/theme-<이름>.vue) — KRDS 미준수, KRDS 대상이 아닌 고객·기존 디자인 이전용
 * 납품 설정 NUXT_PUBLIC_THEME=<이름>으로 고른다. ③은 기관 원본 디자인이라 공개 배포판에 넣지 않고 납품 저장소에서만 더한다.
 */
import type { HomeQuickLink, HomeVisual } from '@hanui-cms/views';
import sampleLogo from '@hanui-cms/site-config/sample-logo.svg?url';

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

/**
 * 기본 로고 — HANUI 로고(처음 설치 값의 샘플 기관명도 HANUI). 사이트 설정에 로고가 없고 테마에도 로고가 없을 때 쓴다(그누보드의 기본 로고처럼).
 * 설치 후 관리자 > 환경설정 > 사이트 설정에서 기관 로고를 올리면 바뀐다. KRDS 로고(정부 상징)는 기본으로 쓰지 않는다.
 */
export const SAMPLE_LOGO = sampleLogo;

export const THEMES: Record<string, ThemeConfig> = {
  krds: { label: 'KRDS 기본', kind: 'krds' },
  /** ② 예시 — 샘플 기관 HANUI. 납품 때 이 항목을 복사해 기관 로고·푸터 링크·첫 화면 바로가기를 넣는다 */
  sample: {
    label: '샘플 기관 — HANUI (KRDS + 기관 로고·푸터 링크)',
    kind: 'krds-brand',
    brand: {
      logoSrc: SAMPLE_LOGO,
      footerLinks: [
        { label: '오시는 길', href: '/about/location' },
        { label: '사이트맵', href: '/sitemap' },
      ],
      policies: [
        { label: '개인정보처리방침', href: '/policy/privacy', point: true },
        { label: '저작권 정책', href: '/policy/copyright' },
      ],
    },
    home: {
      quickLinks: [
        { label: '기관 소개', href: '/about/overview', description: '설립 목적과 주요 기능' },
        { label: '사업 안내', href: '/business', description: '진행 중인 사업 목록' },
        { label: '자료실', href: '/board/resources', description: '서식과 안내 자료' },
        { label: '오시는 길', href: '/about/location', description: '위치와 교통편' },
      ],
      recentBoards: ['notices', 'resources'],
      showContact: true,
    },
  },
};

export const themeOf = (name: string): ThemeConfig & { name: string } => {
  const theme = THEMES[name] ?? THEMES.krds!;
  return { ...theme, name: THEMES[name] ? name : 'krds' };
};
