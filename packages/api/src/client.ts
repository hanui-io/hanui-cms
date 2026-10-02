import type { BoardKey, PageResult, PostListQuery, PublicBoard, PublicPostDetail, PublicPostSummary, PublicPage, PublicMenuNode, PublicSite } from './types';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** 공개 API 클라이언트. baseUrl은 mock(http://localhost:4010) 또는 백엔드 주소 */
export const createPublicApi = (baseUrl: string, fetchImpl: FetchLike = fetch) => {
  const request = async <T>(path: string): Promise<T> => {
    const res = await fetchImpl(`${baseUrl.replace(/\/$/, '')}${path}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new ApiError(res.status, `요청 실패 (${res.status}): ${path}`);
    return (await res.json()) as T;
  };

  return {
    listBoards() {
      return request<PublicBoard[]>('/api/public/boards');
    },
    listPosts(board: BoardKey, query: PostListQuery = {}) {
      const params = new URLSearchParams();
      if (query.q) params.set('q', query.q);
      if (query.category) params.set('category', query.category);
      if (query.page) params.set('page', String(query.page));
      if (query.size) params.set('size', String(query.size));
      const qs = params.toString();
      return request<PageResult<PublicPostSummary>>(
        `/api/public/boards/${encodeURIComponent(board)}/posts${qs ? `?${qs}` : ''}`
      );
    },
    getPost(board: BoardKey, id: number) {
      return request<PublicPostDetail>(`/api/public/boards/${encodeURIComponent(board)}/posts/${id}`);
    },
    /** 기관 정보 (사이트 설정 M09 결과) */
    getSite() {
      return request<PublicSite>('/api/public/site');
    },
    /** 공개 메뉴 (메뉴설정 M10 결과) */
    getMenu() {
      return request<PublicMenuNode[]>('/api/public/menu');
    },
    /** 고정 페이지 (path: 앞 / 없이, 예: about/overview). 게시 중이 아니면 404 */
    getPage(path: string) {
      return request<PublicPage>(`/api/public/pages?path=${encodeURIComponent(path)}`);
    },
  };
};

export type PublicApi = ReturnType<typeof createPublicApi>;
