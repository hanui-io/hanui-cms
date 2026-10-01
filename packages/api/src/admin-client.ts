import { ApiError } from './client';
import type {
  AdminBoard,
  AdminBoardInput,
  AdminRecentPost,
  AdminUser,
  LoginRequest,
  LoginResponse,
  ValidationErrorBody,
} from './admin-types';

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** 입력 검증 실패(400·409) — 필드별 메시지를 함께 가진다 */
export class ApiValidationError extends ApiError {
  constructor(
    status: number,
    message: string,
    public readonly fieldErrors: Record<string, string> = {}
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
  options: { getToken?: () => string | null; onUnauthorized?: () => void; fetchImpl?: FetchLike } = {}
) => {
  const fetchImpl = options.fetchImpl ?? fetch;

  const request = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const token = options.getToken?.();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetchImpl(`${baseUrl.replace(/\/$/, '')}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 401) options.onUnauthorized?.();
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as Partial<ValidationErrorBody>;
      const message = data.message ?? `요청 실패 (${res.status})`;
      if (res.status === 400 || res.status === 409) {
        throw new ApiValidationError(res.status, message, data.fieldErrors);
      }
      throw new ApiError(res.status, message);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  };

  return {
    login: (input: LoginRequest) => request<LoginResponse>('POST', '/api/admin/auth/login', input),
    me: () => request<AdminUser>('GET', '/api/admin/auth/me'),
    listBoards: () => request<AdminBoard[]>('GET', '/api/admin/boards'),
    getBoard: (key: string) => request<AdminBoard>('GET', `/api/admin/boards/${encodeURIComponent(key)}`),
    createBoard: (input: AdminBoardInput) => request<AdminBoard>('POST', '/api/admin/boards', input),
    updateBoard: (key: string, input: Omit<AdminBoardInput, 'key'>) =>
      request<AdminBoard>('PUT', `/api/admin/boards/${encodeURIComponent(key)}`, input),
    recentPosts: () => request<AdminRecentPost[]>('GET', '/api/admin/posts/recent'),
  };
};

export type AdminApi = ReturnType<typeof createAdminApi>;
