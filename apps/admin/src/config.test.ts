import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminHref, routerPathOf } from './config';

describe('관리자 링크 주소', () => {
  it('base가 /이면 라우터 경로를 그대로 링크로 쓴다', () => {
    expect(adminHref('/posts')).toBe('/posts');
    expect(routerPathOf('/posts/3/edit')).toBe('/posts/3/edit');
  });
  it('관리자 화면 밖 주소(외부·상대)는 라우터로 넘기지 않는다', () => {
    expect(routerPathOf('https://example.go.kr/')).toBeNull();
    expect(routerPathOf('#main')).toBeNull();
  });
});

describe('관리자 링크 주소 — 운영 배치(/admin/)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  it('링크에 /admin을 붙이고, 누르면 다시 떼어 라우터로 이동한다', async () => {
    vi.stubEnv('BASE_URL', '/admin/');
    vi.resetModules();
    const config = await import('./config');
    expect(config.adminHref('/posts')).toBe('/admin/posts');
    expect(config.routerPathOf('/admin/posts')).toBe('/posts');
    expect(config.routerPathOf('/admin')).toBe('/');
    // 공개 사이트 주소(같은 도메인)는 관리자 라우터가 아니다
    expect(config.routerPathOf('/notice')).toBeNull();
    expect(config.routerPathOf('/administer')).toBeNull();
    expect(config.routerPathOf('/admin/posts/new?board=notice')).toBe('/posts/new?board=notice');
  });
  it('공개 사이트가 같은 도메인(/)이면 공개 링크가 //로 겹치지 않는다', async () => {
    vi.stubEnv('VITE_PUBLIC_SITE', '/');
    vi.resetModules();
    const config = await import('./config');
    expect(config.publicHref('/board/notice')).toBe('/board/notice');
  });
});
