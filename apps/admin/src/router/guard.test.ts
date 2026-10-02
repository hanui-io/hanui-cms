import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createMemoryHistory } from 'vue-router';
import { createAdminRouter } from './index';
import { __resetAuth, adminApi, useAuth } from '../composables/useAuth';

const loginAs = async (role: 'admin' | 'editor') => {
  vi.spyOn(adminApi, 'login').mockResolvedValue({
    token: 'mock-1',
    user: { id: 1, username: role, name: '테스트', role },
  });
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
    vi.spyOn(adminApi, 'login').mockResolvedValue({
      token: 'mock-3-1',
      user: { id: 3, username: 'kimstaff', name: '김직원', role: 'editor', mustChangePassword: true },
    });
    await useAuth().login('kimstaff', 'temp');
    const router = createAdminRouter(createMemoryHistory());
    for (const path of ['/', '/posts', '/boards']) {
      await router.push(path);
      expect(router.currentRoute.value.path).toBe('/account');
    }
    useAuth().replaceSession({ token: 'mock-3-2', user: { id: 3, username: 'kimstaff', name: '김직원', role: 'editor' } });
    await router.push('/posts');
    expect(router.currentRoute.value.path).toBe('/posts');
  });
});
