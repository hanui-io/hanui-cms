import { describe, it, expect, vi } from 'vitest';
import { ApiError } from './client';
import { ApiValidationError, createAdminApi } from './admin-client';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('createAdminApi', () => {
  it('토큰이 있으면 Authorization 헤더를 붙이고, 본문은 JSON으로 보낸다', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ key: 'press' }, 201));
    const api = createAdminApi('http://api.test', { getToken: () => 'mock-1', getCsrfToken: () => 'csrf%201', fetchImpl });
    await api.createBoard({ key: 'press', name: '보도자료', listSize: 10, categories: [] });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('http://api.test/api/admin/boards');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer mock-1');
    expect(init.headers['X-XSRF-TOKEN']).toBe('csrf 1');
    expect(JSON.parse(init.body)).toMatchObject({ key: 'press' });
  });

  it('CSRF 토큰이 없으면 먼저 받고, csrf-invalid(403)면 새로 받아 한 번만 다시 보낸다', async () => {
    let token: string | null = null;
    const fetchImpl = vi.fn(async (url: string, _init?: RequestInit) => {
      if (url.endsWith('/api/admin/auth/csrf')) {
        token = token ? 'second' : 'first';
        return new Response(null, { status: 204 });
      }
      return token === 'first' ? json({ message: '보안 토큰이 맞지 않습니다.', code: 'csrf-invalid' }, 403) : json({ ok: true });
    });
    const onForbidden = vi.fn();
    const api = createAdminApi('http://api.test', { getCsrfToken: () => token, fetchImpl, onForbidden });
    await api.logout();
    expect(fetchImpl.mock.calls.map(([u]) => (u as string).replace('http://api.test', ''))).toEqual([
      '/api/admin/auth/csrf',
      '/api/admin/auth/logout',
      '/api/admin/auth/csrf',
      '/api/admin/auth/logout',
    ]);
    expect(onForbidden).not.toHaveBeenCalled();
    // 로그아웃 뒤(토큰이 바뀜) 다음 쓰기 요청 전에 다시 받는다
    fetchImpl.mockClear();
    token = null;
    await api.logout();
    expect(fetchImpl.mock.calls[0]![0]).toBe('http://api.test/api/admin/auth/csrf');
    // GET에는 토큰을 붙이지 않는다
    await api.me();
    expect((fetchImpl.mock.calls.at(-1)![1]!.headers as Record<string, string>)['X-XSRF-TOKEN']).toBeUndefined();
  });

  it('401이면 onUnauthorized를 부르고 ApiError를 던진다', async () => {
    const onUnauthorized = vi.fn();
    const fetchImpl = vi.fn().mockResolvedValue(json({ message: '로그인이 필요합니다.' }, 401));
    const api = createAdminApi('http://api.test', { onUnauthorized, fetchImpl });
    const error = await api.me().catch((e: unknown) => e);
    expect(onUnauthorized).toHaveBeenCalled();
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe('로그인이 필요합니다.');
  });

  it('400·409는 필드 오류를 가진 ApiValidationError로 던진다', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(json({ message: '이미 사용 중', fieldErrors: { key: '이미 사용 중인 게시판 주소입니다.' } }, 409));
    const error = await createAdminApi('http://api.test', { fetchImpl })
      .createBoard({ key: 'notices', name: 'x', listSize: 10, categories: [] })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiValidationError);
    expect((error as ApiValidationError).fieldErrors.key).toContain('이미 사용 중');
  });
});
