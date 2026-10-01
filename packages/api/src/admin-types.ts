/**
 * 관리자 API 계약. 권한 기준: docs/project-notes/sitemap-and-permissions.md §3
 * 백엔드(전자정부 v5) 구현 시 OpenAPI로 옮겨 고정한다. 인증 방식(세션 쿠키 등)은 백엔드에서 확정한다.
 */

/** 관리자(기관 관리자) · 담당자(콘텐츠 담당자) */
export type AdminRole = 'admin' | 'editor';

export interface AdminUser {
  id: number;
  username: string;
  name: string;
  role: AdminRole;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  user: AdminUser;
  /** mock 전용 토큰. 실제 백엔드는 HttpOnly 세션 쿠키 등으로 대체한다 */
  token: string;
}

/** 게시판 설정 (그누보드 게시판관리 대응, v1 1차 범위) */
export interface AdminBoard {
  /** 게시판 주소 — 영문 소문자·숫자·하이픈 (예: notices → /board/notices) */
  key: string;
  name: string;
  /** 목록 한 페이지 글 수 */
  listSize: number;
  /** 분류 (없으면 빈 배열) */
  categories: string[];
  postCount: number;
  createdAt: string;
}

export interface AdminBoardInput {
  key: string;
  name: string;
  listSize: number;
  categories: string[];
}

/** 대시보드 최근 글 */
export interface AdminRecentPost {
  id: number;
  boardKey: string;
  boardName: string;
  title: string;
  status: 'draft' | 'published' | 'unpublished';
  updatedAt: string;
}

/** 입력 검증 오류 — 필드별 메시지 */
export interface ValidationErrorBody {
  message: string;
  fieldErrors?: Record<string, string>;
}
