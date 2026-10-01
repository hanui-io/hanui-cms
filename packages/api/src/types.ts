/**
 * 공개 API 계약 (방문자용). 게시본(공개 리비전)만 돌려준다 — 초안·게시 중단·휴지통은 포함하지 않는다.
 * 기준: docs/project-notes/notice-wireframes.md (P05·P06), first-delivery.md (콘텐츠 상태 규칙)
 * 백엔드(전자정부 v5) 구현 시 이 계약을 OpenAPI로 옮겨 고정한다.
 */

export type BoardKey = 'notices' | 'resources';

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
}

/** 상세 (P06) */
export interface PublicPostDetail {
  id: number;
  title: string;
  publishedAt: string;
  /** 제한된 편집기(F08) 결과 HTML. 서버에서 허용 태그만 남긴 값이어야 한다 */
  bodyHtml: string;
  attachments: Attachment[];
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
  page?: number;
  size?: number;
}
