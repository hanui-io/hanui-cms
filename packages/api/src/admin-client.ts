import { ApiError } from './client';
import type { Attachment, PageResult, PublicPage, PublicPostDetail } from './types';
import type { PageCreateInput } from './page-templates';
import type { ContentIssue } from './content-check';
import type {
  AuditEvent,
  AuditQuery,
  AdminAccount,
  AccountCreateInput,
  AccountIssueResult,
  AccountUpdateInput,
  PasswordChangeInput,
  AdminSiteSettings,
  SiteSettingsInput,
  AdminSiteCss,
  SiteCssInput,
  SiteImage,
  AdminMenu,
  AdminMenuSaveInput,
  AdminPage,
  AdminPageSummary,
  PageSaveInput,
  PostStatus,
  AdminPost,
  AdminPostQuery,
  AdminPostSummary,
  PostCreateInput,
  PostSaveInput,
  AdminBoard,
  AdminBoardInput,
  AdminRecentPost,
  AdminUser,
  LoginRequest,
  LoginResponse,
  ValidationErrorBody,
  ContentPolicy,
} from './admin-types';

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** 입력 검증 실패(400·409) — 필드별 메시지를 함께 가진다 */
export class ApiValidationError extends ApiError {
  constructor(
    status: number,
    message: string,
    public readonly fieldErrors: Record<string, string> = {},
    /** 게시 전 본문 검사 결과 */
    public readonly issues: ContentIssue[] = [],
    /** 기계용 구분값 (예: password-change-required) */
    public readonly code?: string
  ) {
    super(status, message);
    this.name = 'ApiValidationError';
  }
}

/**
 * 관리자 API 클라이언트.
 * getToken: 요청마다 인증 토큰을 읽는다 (mock 전용 Bearer). 401이면 onUnauthorized를 부른다.
 */
export const createAdminApi = (
  baseUrl: string,
  options: {
    getToken?: () => string | null;
    onUnauthorized?: (message: string) => void;
    /** 서버가 응답했을 때(401 제외) — 세션 유지 시간이 다시 시작된다. 화면의 로그인 만료 안내 시계를 맞춘다 */
    onActivity?: () => void;
    /** 403 — 역할 변경·임시 비밀번호 상태 등. code로 구분 */
    onForbidden?: (code?: string) => void;
    /** CSRF 토큰 읽기 (기본: 브라우저 쿠키 XSRF-TOKEN) */
    getCsrfToken?: () => string | null;
    fetchImpl?: FetchLike;
  } = {}
) => {
  // 전역 fetch는 호출할 때 찾는다 (테스트가 바꿔 끼운 fetch도 쓰도록)
  const fetchImpl: FetchLike = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const base = baseUrl.replace(/\/$/, '');

  // ---- CSRF (API 계약 1.0 · 인증): 상태를 바꾸는 요청은 쿠키 XSRF-TOKEN 값을 X-XSRF-TOKEN 헤더로 보낸다.
  // 쿠키가 없으면 GET /api/admin/auth/csrf로 먼저 받는다. 403 code csrf-invalid면 토큰을 새로 받아 한 번만 다시 보낸다.
  const readCookie = () =>
    typeof document === 'undefined' ? null : (document.cookie.split('; ').find((c) => c.startsWith('XSRF-TOKEN='))?.slice('XSRF-TOKEN='.length) ?? null);
  const csrfToken = () => (options.getCsrfToken ?? readCookie)();
  let csrfFetched = false;
  const fetchCsrf = async () => {
    csrfFetched = true;
    await fetchImpl(`${base}/api/admin/auth/csrf`, { method: 'GET', credentials: 'include' }).catch(() => undefined);
  };

  /** 로그인·로그아웃·비밀번호 변경 뒤에는 서버가 CSRF 토큰을 새로 만든다 — 다음 쓰기 요청 전에 다시 받게 한다 */
  const rotated = () => {
    csrfFetched = false;
  };

  const request = async <T>(method: string, path: string, body?: unknown, retried = false): Promise<T> => {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const token = options.getToken?.();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (method !== 'GET') {
      // 처음 쓰기 요청 전·로그인 등으로 토큰이 바뀐 뒤에는 한 번 새로 받는다(직접 토큰을 넘긴 경우는 그대로 쓴다)
      if (!csrfFetched && !(options.getCsrfToken && csrfToken())) await fetchCsrf();
      const csrf = csrfToken();
      if (csrf) headers['X-XSRF-TOKEN'] = decodeURIComponent(csrf);
    }
    const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
    // FormData는 브라우저가 multipart 경계값을 넣도록 Content-Type을 비워 둔다
    if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
    const res = await fetchImpl(`${base}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
      // mock: 로그인 때 파일 열람용 쿠키를 받는다. 실제 백엔드는 세션 쿠키로 인증한다(G04)
      credentials: 'include',
    });
    if (res.status !== 401) options.onActivity?.();
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as Partial<ValidationErrorBody>;
      const message = data.message ?? `요청 실패 (${res.status})`;
      // 로그인 요청의 401은 "아이디·비밀번호 불일치"라 세션 만료로 처리하지 않는다
      if (res.status === 401 && path !== '/api/admin/auth/login') options.onUnauthorized?.(message);
      if (res.status === 400 || res.status === 409) {
        throw new ApiValidationError(res.status, message, data.fieldErrors, data.issues, data.code);
      }
      if (res.status === 403 && data.code === 'csrf-invalid' && !retried) {
        await fetchCsrf();
        return request<T>(method, path, body, true);
      }
      // 403은 권한 문제 — 역할이 바뀌었을 수 있으니 알린다(화면이 현재 사용자를 다시 받는다)
      if (res.status === 403) options.onForbidden?.(data.code);
      throw new ApiValidationError(res.status, message, data.fieldErrors, data.issues, data.code);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  };

  return {
    login: (input: LoginRequest) => request<LoginResponse>('POST', '/api/admin/auth/login', input).finally(rotated),
    logout: () => request<void>('POST', '/api/admin/auth/logout').finally(rotated),
    me: () => request<AdminUser>('GET', '/api/admin/auth/me'),
    listBoards: () => request<AdminBoard[]>('GET', '/api/admin/boards'),
    getBoard: (key: string) => request<AdminBoard>('GET', `/api/admin/boards/${encodeURIComponent(key)}`),
    createBoard: (input: AdminBoardInput) => request<AdminBoard>('POST', '/api/admin/boards', input),
    updateBoard: (key: string, input: Omit<AdminBoardInput, 'key'>) =>
      request<AdminBoard>('PUT', `/api/admin/boards/${encodeURIComponent(key)}`, input),
    recentPosts: () => request<AdminRecentPost[]>('GET', '/api/admin/posts/recent'),

    listPosts(query: AdminPostQuery = {}) {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== '') params.set(k, String(v));
      });
      const qs = params.toString();
      return request<PageResult<AdminPostSummary>>('GET', `/api/admin/posts${qs ? `?${qs}` : ''}`);
    },
    getPost: (id: number) => request<AdminPost>('GET', `/api/admin/posts/${id}`),
    createPost: (input: PostCreateInput) => request<AdminPost>('POST', '/api/admin/posts', input),
    /** 편집본 저장 (공개본은 바뀌지 않는다). 버전이 다르면 409 */
    savePost: (id: number, input: PostSaveInput) => request<AdminPost>('PUT', `/api/admin/posts/${id}`, input),
    /** 편집본을 검증해 공개본으로 교체 */
    publishPost: (id: number, version: number) =>
      request<AdminPost>('POST', `/api/admin/posts/${id}/publish`, { version }),
    unpublishPost: (id: number, version: number) =>
      request<AdminPost>('POST', `/api/admin/posts/${id}/unpublish`, { version }),
    trashPost: (id: number, version: number) => request<AdminPost>('POST', `/api/admin/posts/${id}/trash`, { version }),
    /** 휴지통에서 복원 — 초안으로 돌아가며 자동 재게시하지 않는다 */
    restorePost: (id: number, version: number) =>
      request<AdminPost>('POST', `/api/admin/posts/${id}/restore`, { version }),
    /** 파일 정보 (원래 이름·형식) — 없는 id는 빠진다 */
    getFiles: (ids: string[]) => request<Attachment[]>('GET', `/api/admin/files?ids=${ids.map(encodeURIComponent).join(',')}`),
    /** 외부 이미지 가져오기 — 서버가 허용 도메인에서 내려받아 업로드 파일로 저장한다 */
    importImage: (url: string) => request<Attachment>('POST', '/api/admin/files/import', { url }),
    /** 파일 업로드 (첨부·본문 이미지). 게시 전에는 로그인한 사용자만 열 수 있다 */
    uploadFile(file: File) {
      const form = new FormData();
      form.append('file', file);
      return request<Attachment>('POST', '/api/admin/files', form);
    },
    /** 편집본 미리보기 — 공개 상세와 같은 모양 (로그인한 편집 권한자만) */
    previewPost: (id: number) => request<PublicPostDetail>('GET', `/api/admin/posts/${id}/preview`),

    // ---- 고정 페이지 (페이지 수가 적어 목록은 한 번에 받는다)
    listPages: (query: { status?: PostStatus } = {}) =>
      request<AdminPageSummary[]>('GET', `/api/admin/pages${query.status ? `?status=${query.status}` : ''}`),
    getPage: (id: number) => request<AdminPage>('GET', `/api/admin/pages/${id}`),
    /** 페이지 추가 (기관 관리자) — 빈 초안으로 만든다 */
    createPage: (input: PageCreateInput) => request<AdminPage>('POST', '/api/admin/pages', input),
    savePage: (id: number, input: PageSaveInput) => request<AdminPage>('PUT', `/api/admin/pages/${id}`, input),
    publishPage: (id: number, version: number) => request<AdminPage>('POST', `/api/admin/pages/${id}/publish`, { version }),
    /** 보호 페이지는 409 */
    unpublishPage: (id: number, version: number) =>
      request<AdminPage>('POST', `/api/admin/pages/${id}/unpublish`, { version }),
    /** 보호 페이지는 409 */
    trashPage: (id: number, version: number) => request<AdminPage>('POST', `/api/admin/pages/${id}/trash`, { version }),
    restorePage: (id: number, version: number) => request<AdminPage>('POST', `/api/admin/pages/${id}/restore`, { version }),
    previewPage: (id: number) => request<PublicPage>('GET', `/api/admin/pages/${id}/preview`),

    // ---- 메뉴 설정 (기관 관리자)
    getMenu: () => request<AdminMenu>('GET', '/api/admin/menu'),
    saveMenu: (input: AdminMenuSaveInput) => request<AdminMenu>('PUT', '/api/admin/menu', input),

    // ---- 내 계정 (모든 역할)
    /** 비밀번호 변경 — 다른 세션은 끊고 이 세션의 새 토큰을 돌려준다 */
    changePassword: (input: PasswordChangeInput) => request<LoginResponse>('POST', '/api/admin/account/password', input).finally(rotated),

    // ---- 계정 관리 (기관 관리자)
    listAccounts: () => request<AdminAccount[]>('GET', '/api/admin/users'),
    getAccount: (id: number) => request<AdminAccount>('GET', `/api/admin/users/${id}`),
    createAccount: (input: AccountCreateInput) => request<AccountIssueResult>('POST', '/api/admin/users', input),
    /** 마지막 활성 기관 관리자 강등·비활성화, 본인 비활성화는 409 */
    updateAccount: (id: number, input: AccountUpdateInput) => request<AdminAccount>('PUT', `/api/admin/users/${id}`, input),
    /** 비밀번호 초기화 — 기존 세션을 끊고 임시 비밀번호를 한 번만 돌려준다 */
    resetPassword: (id: number, version: number) =>
      request<AccountIssueResult>('POST', `/api/admin/users/${id}/reset-password`, { version }),

    // ---- 변경 기록 (기관 관리자, 조회만)
    listAudit(query: AuditQuery = {}) {
      const params = new URLSearchParams();
      Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== '') params.set(k, String(v));
      });
      const qs = params.toString();
      return request<PageResult<AuditEvent>>('GET', `/api/admin/audit${qs ? `?${qs}` : ''}`);
    },

    // ---- 본문 정리 규칙 (모든 역할 — 편집 화면 미리 정리용)
    contentPolicy: () => request<ContentPolicy>('GET', '/api/admin/content-policy'),

    // ---- 사이트 설정 (기관 관리자)
    getSettings: () => request<AdminSiteSettings>('GET', '/api/admin/settings'),
    saveSettings: (input: SiteSettingsInput & { version: number }) =>
      request<AdminSiteSettings>('PUT', '/api/admin/settings', input),
    /** 사이트에서 쓰는 이미지와 쓰는 곳 (기관 관리자) */
    listSiteImages: () => request<SiteImage[]>('GET', '/api/admin/site-images'),
    /** 이미지 내용 바꾸기 — 주소(id)는 그대로라 쓰는 모든 페이지·CSS에 바로 반영 (기관 관리자) */
    replaceFile(id: string, file: File) {
      const form = new FormData();
      form.append('file', file);
      return request<Attachment>('PUT', `/api/admin/files/${encodeURIComponent(id)}`, form);
    },
    getSiteCss: () => request<AdminSiteCss>('GET', '/api/admin/site-css'),
    /** 원본 CSS를 올려 본문 CSS 교체 (서버가 본문 범위로 바꿈). 버전이 다르면 409 */
    saveSiteCss: (input: SiteCssInput & { version: number }) => request<AdminSiteCss>('PUT', '/api/admin/site-css', input),
    /** 이전 버전으로 되돌리기 (되돌린 것도 새 버전으로 남는다) */
    restoreSiteCss: (target: number, version: number) =>
      request<AdminSiteCss>('POST', '/api/admin/site-css/restore', { target, version }),
  };
};

export type AdminApi = ReturnType<typeof createAdminApi>;
