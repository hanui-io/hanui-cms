import type { PageTemplate } from './page-templates';

/**
 * 공개 API 계약 (방문자용). 게시본(공개 리비전)만 돌려준다 — 초안·게시 중단·휴지통은 포함하지 않는다.
 * 기준: docs/project-notes/notice-wireframes.md (P05·P06), first-delivery.md (콘텐츠 상태 규칙)
 * 백엔드(전자정부 v5) 구현 시 이 계약을 OpenAPI로 옮겨 고정한다.
 */

/** 게시판 주소 (관리자가 만든 게시판의 key, 예: notices) */
export type BoardKey = string;

/**
 * 목록 형태 — `list`는 제목 줄 목록, `gallery`는 썸네일 카드 목록.
 * 갤러리 썸네일은 글에 붙은 첫 이미지 첨부를 쓰고, 없으면 빈 자리를 둔다.
 * 카드 전체가 제목을 이름으로 갖는 하나의 링크이므로 썸네일은 장식이다(파일에 대체텍스트 칸을 두지 않는다).
 */
export type BoardListType = 'list' | 'gallery';

/** 공개 게시판 정보 — 존재 확인·제목·목록 수·목록 형태·분류 */
export interface PublicBoard {
  key: BoardKey;
  name: string;
  listSize: number;
  listType: BoardListType;
  /** 분류 (없으면 빈 배열) */
  categories: string[];
}

export interface Attachment {
  id: string;
  /** 원본 파일명 (예: 사업안내.pdf) */
  name: string;
  /** 바이트 */
  size: number;
  mimeType: string;
  /** 다운로드 주소 */
  url: string;
}

/** 목록 행 (P05) */
export interface PublicPostSummary {
  id: number;
  /** 화면 번호 (최신 글이 큰 번호) */
  number: number;
  title: string;
  /** 공개용 게시일 (ISO 8601). 관리자 수정일이 아니다 */
  publishedAt: string;
  hasAttachment: boolean;
  /**
   * 갤러리 목록 썸네일 주소 — 글에 붙은 첫 이미지 첨부(`/files/{id}`).
   * 이미지 첨부가 없으면 이 칸이 없다(백엔드 record가 NON_ABSENT라 null을 보내지 않는다 — mock도 같게 맞췄다).
   * 목록 카드 전체가 제목을 이름으로 갖는 하나의 링크이므로 이 이미지는 장식(`alt=""`)이다.
   * 일반 목록(listType='list')은 쓰지 않는다.
   */
  thumbUrl?: string;
  /** 분류 (분류를 쓰는 게시판만) */
  category?: string;
  /** 상단고정 글. 첫 페이지 맨 위에 따로 오며 number는 0 */
  pinned?: boolean;
}

/** 상세 (P06) */
export interface PublicPostDetail {
  id: number;
  title: string;
  publishedAt: string;
  /** 제한된 편집기(F08) 결과 HTML. 서버에서 허용 태그만 남긴 값이어야 한다 */
  bodyHtml: string;
  attachments: Attachment[];
  category?: string;
}

/** 고정 페이지 (P02~P04·P08). 게시본만 */
export interface PublicPage {
  /** 사이트 안 주소 (앞 / 없이, 예: about/overview) */
  path: string;
  title: string;
  template: PageTemplate;
  bodyHtml: string;
  /** 템플릿 칸 값 (예: 오시는 길의 address·phone·mapUrl) */
  fields: Record<string, string>;
  attachments: Attachment[];
  /** 공개본 마지막 게시 시각 */
  updatedAt: string;
  /** 게시 중인 바로 아래 페이지 (사업 목록 등) */
  children: { path: string; title: string }[];
}

/** 공개 메뉴 — 숨김 항목·게시 중이 아닌 대상·빈 분류를 뺀 결과 (site-config MenuNode와 같은 모양) */
export interface PublicMenuNode {
  label: string;
  path?: string;
  children?: PublicMenuNode[];
}

/** 공개 기관 정보 (사이트 설정 M09 결과) — site-config SiteConfig의 해당 필드와 같은 모양 */
export interface PublicSite {
  name: string;
  logoSrc?: string;
  address: string;
  contacts: { title: string; note?: string }[];
  copyright: string;
  identifier?: string;
  sns: { label: string; href: string; icon: 'instagram' | 'youtube' | 'sns-x' | 'facebook' | 'blog' }[];
  /** 사이트 본문 CSS 주소 (관리자가 올린 CSS, 버전 포함). 없으면 빠진다 */
  siteCssUrl?: string;
}

export interface PageResult<T> {
  items: T[];
  /** 1부터 */
  page: number;
  size: number;
  total: number;
  totalPages: number;
}

export interface PostListQuery {
  /** 제목 검색어 */
  q?: string;
  /** 분류 */
  category?: string;
  page?: number;
  size?: number;
}
