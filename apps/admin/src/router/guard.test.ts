import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createMemoryHistory } from 'vue-router';
import { createAdminRouter } from './index';
import { __resetAuth, adminApi, useAuth } from '../composables/useAuth';

const loginAs = async (role: 'admin' | 'editor') => {
  const user = { id: 1, username: role, name: '테스트', role };
  vi.spyOn(adminApi, 'login').mockResolvedValue({ token: 'mock-1-1', user });
  // 앱 시작 때 서버의 현재 사용자로 맞추는 요청 — 테스트에서는 같은 사용자를 돌려준다
  vi.spyOn(adminApi, 'me').mockResolvedValue(user);
  await useAuth().login(role, 'pw');
};

describe('관리자 라우터 접근 제어', () => {
  beforeEach(() => {
    __resetAuth();
    vi.restoreAllMocks();
  });

  it('로그인하지 않으면 로그인 화면으로 보내고 원래 주소를 redirect로 남긴다', async () => {
    const router = createAdminRouter(createMemoryHistory());
    await router.push('/boards');
    expect(router.currentRoute.value.path).toBe('/login');
    expect(router.currentRoute.value.query.redirect).toBe('/boards');
  });

  it('로그인하면 일반 메뉴에 들어갈 수 있고, 로그인 화면으로 가면 대시보드로 보낸다', async () => {
    await loginAs('editor');
    const router = createAdminRouter(createMemoryHistory());
    await router.push('/boards');
    expect(router.currentRoute.value.path).toBe('/boards');
    await router.push('/login');
    expect(router.currentRoute.value.path).toBe('/');
  });

  it('담당자는 관리자 전용 메뉴(게시판 추가·환경설정·계정관리)에 들어갈 수 없다', async () => {
    await loginAs('editor');
    const router = createAdminRouter(createMemoryHistory());
    for (const path of ['/boards/new', '/boards/notices/edit', '/settings', '/users', '/menus', '/audit']) {
      await router.push(path);
      expect(router.currentRoute.value.path).toBe('/forbidden');
    }
  });

  it('관리자는 관리자 전용 메뉴에 들어갈 수 있다', async () => {
    await loginAs('admin');
    const router = createAdminRouter(createMemoryHistory());
    await router.push('/boards/notices/edit');
    expect(router.currentRoute.value.path).toBe('/boards/notices/edit');
    expect(router.currentRoute.value.params.boardKey).toBe('notices');
  });

  it('임시 비밀번호로 로그인하면 비밀번호를 바꿀 때까지 내 계정 화면에만 둔다', async () => {
    const tempUser = { id: 3, username: 'kimstaff', name: '김직원', role: 'editor' as const, mustChangePassword: true };
    vi.spyOn(adminApi, 'login').mockResolvedValue({ token: 'mock-3-1', user: tempUser });
    vi.spyOn(adminApi, 'me').mockResolvedValue(tempUser);
    await useAuth().login('kimstaff', 'temp');
    const router = createAdminRouter(createMemoryHistory());
    for (const path of ['/', '/posts', '/boards']) {
      await router.push(path);
      expect(router.currentRoute.value.path).toBe('/account');
    }
    const changed = { id: 3, username: 'kimstaff', name: '김직원', role: 'editor' as const };
    vi.spyOn(adminApi, 'me').mockResolvedValue(changed);
    useAuth().replaceSession({ token: 'mock-3-2', user: changed });
    await router.push('/posts');
    expect(router.currentRoute.value.path).toBe('/posts');
  });

  it('앱을 열 때 서버의 현재 역할로 맞춘다 (다른 관리자가 강등한 경우 관리자 화면을 막는다)', async () => {
    await loginAs('admin');
    vi.spyOn(adminApi, 'me').mockResolvedValue({ id: 1, username: 'admin', name: '테스트', role: 'editor' });
    const router = createAdminRouter(createMemoryHistory());
    await router.push('/settings');
    expect(router.currentRoute.value.path).toBe('/forbidden');
    expect(useAuth().user.value?.role).toBe('editor');
  });

  it('보고 있는 중에 강등되면(403 뒤 사용자 정보 갱신) 권한 없음 화면으로 옮긴다', async () => {
    await loginAs('admin');
    const router = createAdminRouter(createMemoryHistory());
    await router.push('/settings');
    expect(router.currentRoute.value.path).toBe('/settings');
    vi.spyOn(adminApi, 'me').mockResolvedValue({ id: 1, username: 'admin', name: '테스트', role: 'editor' });
    await useAuth().refreshUser();
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/forbidden'));
    expect(router.currentRoute.value.query.from).toBe('/settings');
  });

  it('API가 401(세션 만료)을 돌려주면 로그인 화면으로 보내고 이유와 원래 주소를 남긴다', async () => {
    await loginAs('editor');
    const router = createAdminRouter(createMemoryHistory());
    await router.push('/posts');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ message: '로그인 시간이 만료되었습니다.' }), { status: 401, headers: { 'Content-Type': 'application/json' } })));
    try {
      await expect(adminApi.listBoards()).rejects.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/login'));
    expect(router.currentRoute.value.query.redirect).toBe('/posts');
    expect(useAuth().logoutReason.value).toBe('로그인 시간이 만료되었습니다.');
  });
});
