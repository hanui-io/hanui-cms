/** 메뉴 트리 — 공개 사이트 메뉴의 단일 원본. PC 주메뉴·모바일 메뉴·사이드 메뉴·현재 위치를 모두 여기서 만든다 */
export interface MenuNode {
  label: string;
  /** 내부 경로 (/board/notices) 또는 외부 URL */
  path?: string;
  /** 새 창 외부 링크 */
  external?: boolean;
  children?: MenuNode[];
}

export interface SiteContact {
  title: string;
  note?: string;
}

export interface SiteLink {
  label: string;
  href: string;
  external?: boolean;
}

export interface SitePolicy {
  label: string;
  href: string;
  /** 개인정보처리방침 강조 */
  point?: boolean;
}

export interface SiteSns {
  label: string;
  href: string;
  icon: 'instagram' | 'youtube' | 'sns-x' | 'facebook' | 'blog';
}

/** 기관 정보 (F10 기본 설정). 관리자 M09·M10에서 편집할 대상 */
export interface SiteConfig {
  /** 기관명 — 로고 대체 텍스트, 문서 제목 */
  name: string;
  /** 기관 로고 이미지. 없으면 KRDS 기본 로고 */
  logoSrc?: string;
  address: string;
  contacts: SiteContact[];
  footerLinks: SiteLink[];
  sns: SiteSns[];
  policies: SitePolicy[];
  copyright: string;
  /** 운영기관 식별자 문구 ("이 누리집은 ○○부 누리집입니다.") */
  identifier?: string;
  menu: MenuNode[];
}
