import type { Attachment, BoardListType } from './types';
import type { ContentIssue } from './content-check';
import type { PageTemplate } from './page-templates';
import type { SnsKind } from './settings-validation';
import type { AuditAction, AuditCategory } from './audit-labels';

/**
 * 관리자 API 계약. 권한 기준: docs/project-notes/sitemap-and-permissions.md §3
 * 계약 문서는 openapi.yaml(1.0.0) — 인증은 HttpOnly 세션 쿠키 + CSRF(XSRF-TOKEN)로 확정. mock만 Bearer 토큰.
 */

/** 관리자(기관 관리자) · 담당자(콘텐츠 담당자) */
export type AdminRole = 'admin' | 'editor';

export interface AdminUser {
  id: number;
  username: string;
  name: string;
  role: AdminRole;
  /** 임시 비밀번호 또는 비밀번호 주기 강제 — 비밀번호를 바꿀 때까지 내 계정 화면으로 보낸다 */
  mustChangePassword?: boolean;
  /** 비밀번호 변경 주기가 지남 (안내만) */
  passwordChangeRecommended?: boolean;
  /** 직전 접속 (계약 1.1.0) */
  previousLogin?: { at: string; ip?: string };
  /** 아무 요청이 없을 때 로그인이 유지되는 시간(초) — 만료 전 안내·연장 (계약 1.2.0) */
  sessionTimeoutSeconds?: number;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  user: AdminUser;
  /** mock 전용 토큰. 실제 백엔드는 주지 않는다(HttpOnly 세션 쿠키) */
  token?: string;
}

/** 게시판 설정 (그누보드 게시판관리 대응, v1 1차 범위) */
export interface AdminBoard {
  /** 게시판 주소 — 영문 소문자·숫자·하이픈 (예: notices → /board/notices) */
  key: string;
  name: string;
  /** 목록 한 페이지 글 수 */
  listSize: number;
  /** 목록 형태 (일반 목록 / 갤러리 카드) */
  listType: BoardListType;
  /** 분류 (없으면 빈 배열) */
  categories: string[];
  postCount: number;
  createdAt: string;
}

export interface AdminBoardInput {
  key: string;
  name: string;
  listSize: number;
  /** 목록 형태 — 계약 1.3.0에서 더한 선택 칸. 보내지 않으면 서버가 'list'로 채운다 */
  listType?: BoardListType;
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
  /** 게시 전 본문 검사 결과 (게시 거부 시) */
  issues?: ContentIssue[];
  /** 기계용 구분값 (예: password-change-required) */
  code?: string;
}

// ------------------------------------------------------------------ 게시글 (M03·M04·M06)
// 콘텐츠 상태 규칙: docs/project-notes/first-delivery.md §3, sitemap-and-permissions.md §4
// 편집본(draft 필드)과 공개본(published)을 분리한다 — 수정 초안 저장만으로 공개 글이 바뀌지 않는다.

export type PostStatus = 'draft' | 'published' | 'unpublished' | 'trashed';

/** 편집 가능한 필드 (편집본) */
export interface PostContent {
  title: string;
  category?: string;
  /** 공지 상단고정 */
  pinned: boolean;
  /** 본문 HTML (원본). 서버가 허용 목록(html-policy.ts)으로 정리해 저장한다 */
  bodyHtml: string;
  /** 첨부파일 — 저장 때는 업로드 API가 돌려준 항목(id)을 보낸다. 서버는 id로 다시 찾아 쓴다 */
  attachments: Attachment[];
}

export interface AdminPost extends PostContent {
  id: number;
  boardKey: string;
  status: PostStatus;
  /** 게시 중인데 편집본이 공개본과 다를 때 */
  hasUnpublishedChanges: boolean;
  /** 낙관적 잠금 — 저장 때 그대로 보내고, 서버 버전과 다르면 409 */
  version: number;
  updatedAt: string;
  updatedBy: string;
  publishedAt?: string;
}

export type AdminPostSummary = Pick<
  AdminPost,
  'id' | 'boardKey' | 'title' | 'category' | 'pinned' | 'status' | 'hasUnpublishedChanges' | 'version' | 'updatedAt' | 'updatedBy'
>;

export interface AdminPostQuery {
  board?: string;
  /** 비우면 휴지통을 뺀 전체 */
  status?: PostStatus;
  q?: string;
  page?: number;
  size?: number;
}

export interface PostSaveInput extends PostContent {
  version: number;
}

export interface PostCreateInput extends PostContent {
  boardKey: string;
}

// ------------------------------------------------------------------ 고정 페이지 (M05)
// 상태·리비전 규칙은 게시글과 같다. 보호 페이지는 게시 중단·휴지통으로 옮길 수 없다(서버도 거부).

/** 편집 가능한 칸 (편집본) */
export interface PageContent {
  title: string;
  /** 본문 HTML (원본). 서버가 허용 목록으로 정리해 저장한다 */
  bodyHtml: string;
  attachments: Attachment[];
  /** 템플릿 칸 값 */
  fields: Record<string, string>;
}

export interface AdminPage extends PageContent {
  id: number;
  /** 사이트 안 주소 (앞 / 없이). 개발자가 정하며 바꿀 수 없다 */
  path: string;
  template: PageTemplate;
  /** 보호 페이지 — 게시 중단·휴지통 불가 */
  protected: boolean;
  status: PostStatus;
  hasUnpublishedChanges: boolean;
  version: number;
  updatedAt: string;
  updatedBy: string;
  publishedAt?: string;
}

export type AdminPageSummary = Pick<
  AdminPage,
  'id' | 'path' | 'title' | 'template' | 'protected' | 'status' | 'hasUnpublishedChanges' | 'version' | 'updatedAt' | 'updatedBy'
> & {
  /** 속한 메뉴 분류 (페이지 자신 또는 가장 가까운 상위 페이지가 연결된 분류, order는 메뉴 순서). 메뉴에 없으면 null */
  menuGroup: { id: string; label: string; order: number } | null;
};

export interface PageSaveInput extends PageContent {
  version: number;
}

// ------------------------------------------------------------------ 메뉴 설정 (M10)
// 분류(1단계)는 납품 때 구성하고, 기관 관리자는 이름·순서·표시와 분류 안 항목(기존 게시판·페이지 연결)을 관리한다.

export type MenuTarget = { kind: 'board'; key: string } | { kind: 'page'; path: string };

export interface AdminMenuItem {
  /** 화면에서 항목을 구분하는 값 (새 항목은 화면이 만든다) */
  id: string;
  label: string;
  visible: boolean;
  target: MenuTarget;
}

export interface AdminMenuGroup {
  id: string;
  label: string;
  visible: boolean;
  items: AdminMenuItem[];
}

/** 항목 대상의 현재 상태 — 서버가 계산한다 (방문자에게 숨겨지는 이유 안내) */
export interface MenuTargetInfo {
  /** "게시판: 공지사항" 같은 표시 이름 */
  label: string;
  path: string;
  /** 대상이 없어졌거나 게시 중이 아니면 방문자에게 숨겨진다 */
  available: boolean;
  /** available이 false일 때 이유 */
  reason?: string;
}

export interface AdminMenu {
  groups: AdminMenuGroup[];
  version: number;
  updatedAt: string;
  updatedBy: string;
  /** 대상 키(`board:notices`, `page:about/overview`)별 상태 — 연결할 수 있는 모든 대상 포함 */
  targets: Record<string, MenuTargetInfo>;
}

export interface AdminMenuSaveInput {
  groups: AdminMenuGroup[];
  version: number;
}

// ------------------------------------------------------------------ 사이트 설정 (M09, 기관 관리자)
// 푸터 바로가기·정책 링크는 납품 구성 값이다. 로고 대체텍스트는 기관명을 쓴다.

export interface SiteSettingsInput {
  /** 기관명 — 로고 대체텍스트·문서 제목 */
  name: string;
  /** 로고 이미지 (업로드 API 결과). 없으면 KRDS 기본 로고 */
  logo: Attachment | null;
  address: string;
  /** 대표전화 */
  phone: string;
  /** 운영시간 안내 (예: 평일 09시~18시) */
  hours: string;
  fax: string;
  copyright: string;
  /** 운영기관 식별 문구 */
  identifier: string;
  sns: { kind: SnsKind; url: string }[];
  /** 본문 인라인 style 정책 — limited: 허용 속성만 남김(기본), strict: 모두 지움 (decisions.md 2026-10-06) */
  contentStyle: 'limited' | 'strict';
  /** 외부 이미지 가져오기를 허용하는 도메인 (하위 도메인 포함, 예: seoul.go.kr) — 기존 누리집 HTML 이전용 */
  imageImportDomains: string[];
  /** 비밀번호 변경 주기(일, 0이면 없음) — 빼면 지금 값 유지 (계약 1.1.0) */
  passwordMaxAgeDays?: number;
  /** 주기가 지나면 안내(notice)·강제(force) */
  passwordExpiryAction?: 'notice' | 'force';
}

/** 본문 정리 규칙 (모든 역할이 조회) */
export interface ContentPolicy {
  style: 'limited' | 'strict';
}

export interface AdminSiteSettings extends SiteSettingsInput {
  version: number;
  updatedAt: string;
  updatedBy: string;
}

// ------------------------------------------------------------------ 사이트 본문 CSS (기관 관리자)
// 퍼블리싱 원본 CSS를 올리면 서버가 본문 범위로 바꿔(site-css.ts) 공개 사이트·관리자 미리보기에 쓴다. 빌드 없이 바로 반영.

export interface SiteCssInput {
  /** 원본 CSS 파일 — 이름순으로 합친다. 비우면 본문 CSS를 지운다 */
  sources: { name: string; css: string }[];
  /** 원본 rem 기준(px, 원본 html 글자 크기) */
  remBase: number;
  /** 바꿀 본문 글자 크기(px) — 원본 기준을 이 크기로 키운다(KRDS 본문 17). 없으면 원본 그대로 */
  textBase?: number;
  /** 원본 본문 감싸개 선택자 (예: .contents, 없으면 '') */
  wrapper: string;
  /** CSS가 쓰는 이미지 파일 이름 → 올린 파일 id */
  assets: Record<string, string>;
}

// ------------------------------------------------------------------ 사이트 이미지 (파일 올리기 — 같은 이름 이미지 교체)

export interface SiteImageUse {
  kind: 'page' | 'post' | 'site-css' | 'logo';
  id?: number;
  label: string;
}

/** 사이트에서 쓰는 이미지 파일과 쓰는 곳 — 같은 이름 이미지를 올리면 내용을 바꿔 모든 곳에 반영한다 */
export interface SiteImage extends Attachment {
  usedBy: SiteImageUse[];
}

export interface SiteCssHistoryItem {
  version: number;
  sources: string[];
  rules: number;
  updatedAt: string;
  updatedBy: string;
}

export interface AdminSiteCss {
  /** 공개 CSS 주소 (버전 포함). 본문 CSS가 없으면 빠진다 */
  url?: string;
  sources: string[];
  /** 지금 원본 CSS — 같은 이름 파일만 바꿔 올릴 때(나머지 유지) 쓴다 */
  files: { name: string; css: string }[];
  /** 지금 이미지 짝 (파일 이름 → 파일 id) */
  assets: Record<string, string>;
  remBase: number;
  /** 바꿀 본문 글자 크기(px). 없으면 원본 그대로(remBase) */
  textBase?: number;
  wrapper: string;
  rules: number;
  /** 짝을 찾지 못한 이미지 파일 이름 */
  missingImages: string[];
  /** 뺀 것 (외부 주소 이미지·@import 등) */
  removed: string[];
  /** CSS가 꾸미는 클래스 — 사이트 가져오기의 "원본 클래스 정리"가 기본으로 남긴다 */
  classes: string[];
  version: number;
  updatedAt: string;
  updatedBy: string;
  /** 이전 버전 (최근 것 먼저, 최대 10개) */
  history: SiteCssHistoryItem[];
}

// ------------------------------------------------------------------ 계정 (M11 계정 관리, M13 내 계정)
// 기존 비밀번호는 조회할 수 없다. 발급·초기화 때 한 번만 보이는 임시 비밀번호를 주고 첫 로그인 때 바꾸게 한다.

export interface AdminAccount {
  id: number;
  username: string;
  name: string;
  role: AdminRole;
  active: boolean;
  mustChangePassword: boolean;
  lastLoginAt?: string;
  createdAt: string;
  version: number;
}

export interface AccountCreateInput {
  username: string;
  name: string;
  role: AdminRole;
}

export interface AccountUpdateInput {
  name: string;
  role: AdminRole;
  active: boolean;
  version: number;
}

/** 발급·비밀번호 초기화 결과 — temporaryPassword는 이 응답에서만 볼 수 있다 */
export interface AccountIssueResult {
  account: AdminAccount;
  temporaryPassword: string;
}

export interface PasswordChangeInput {
  currentPassword: string;
  newPassword: string;
}

// ------------------------------------------------------------------ 변경 기록 (M12, 기관 관리자 조회 전용 — 수정·삭제 없음)

export interface AuditEvent {
  id: number;
  /** ISO 8601 */
  at: string;
  /** 수행자 (로그인 실패 등은 입력한 아이디만) */
  actor: { id?: number; username: string; name?: string } | null;
  action: AuditAction;
  /** 대상 (예: 게시글 #32 "행사 안내", 계정 kimstaff) */
  target?: { type: 'post' | 'page' | 'board' | 'account' | 'menu' | 'settings' | 'site-css' | 'file' | 'request'; id?: string; label: string };
  result: 'success' | 'denied' | 'failure';
  /** 바뀐 내용 요약 (비밀번호·토큰은 넣지 않는다) */
  detail?: string;
  /** 요청한 주소 (mock은 로컬 주소) */
  ip?: string;
}

export interface AuditQuery {
  category?: AuditCategory;
  /** 수행자 아이디 (일부 일치) */
  actor?: string;
  result?: AuditEvent['result'];
  /** YYYY-MM-DD (한국 시간) */
  from?: string;
  to?: string;
  page?: number;
  size?: number;
}
