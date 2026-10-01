import { describe, it, expect, vi } from 'vitest';
import { ApiError, createPublicApi } from './client';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('createPublicApi', () => {
  it('목록: 게시판·검색어·페이지를 쿼리로 보낸다', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ items: [], page: 2, size: 10, total: 0, totalPages: 1 }));
    const api = createPublicApi('http://api.test/', fetchImpl);
    await api.listPosts('notices', { q: '사업 안내', page: 2, size: 10 });
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://api.test/api/public/boards/notices/posts?q=%EC%82%AC%EC%97%85+%EC%95%88%EB%82%B4&page=2&size=10',
      expect.objectContaining({ headers: { Accept: 'application/json' } })
    );
  });

  it('목록: 조건이 없으면 쿼리를 붙이지 않고, 분류는 category로 보낸다', async () => {
    // 응답 본문은 한 번만 읽을 수 있으므로 호출마다 새 응답을 만든다
    const fetchImpl = vi.fn().mockImplementation(async () => jsonResponse({ items: [] }));
    await createPublicApi('http://api.test', fetchImpl).listPosts('resources');
    await createPublicApi('http://api.test', fetchImpl).listPosts('notices', { category: '채용' });
    expect(fetchImpl.mock.calls[1][0]).toBe('http://api.test/api/public/boards/notices/posts?category=%EC%B1%84%EC%9A%A9');
    expect(fetchImpl.mock.calls[0][0]).toBe('http://api.test/api/public/boards/resources/posts');
  });

  it('상세: id 경로로 요청하고 JSON을 돌려준다', async () => {
    const post = { id: 3, title: '안내', publishedAt: '2026-09-21T01:00:00Z', bodyHtml: '<p>x</p>', attachments: [] };
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(post));
    const result = await createPublicApi('http://api.test', fetchImpl).getPost('notices', 3);
    expect(fetchImpl.mock.calls[0][0]).toBe('http://api.test/api/public/boards/notices/posts/3');
    expect(result).toEqual(post);
  });

  it('실패 응답은 상태 코드를 가진 ApiError로 던진다', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ message: 'x' }, 404));
    const error = await createPublicApi('http://api.test', fetchImpl)
      .getPost('notices', 999)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(404);
  });
});
