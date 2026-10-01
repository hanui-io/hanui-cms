import { describe, it, expect } from 'vitest';
import { findTrail, matchesPath, toBreadcrumb, toMainMenu, toMobileMenu, toSideNav } from './menu';
import type { MenuNode } from './types';

const menu: MenuNode[] = [
  {
    label: '기관안내',
    children: [
      { label: '기관 소개', path: '/about/overview' },
      { label: '오시는 길', path: '/about/location' },
    ],
  },
  {
    label: '알림마당',
    children: [
      { label: '공지사항', path: '/board/notices' },
      {
        label: '자료',
        children: [{ label: '자료실', path: '/board/resources' }],
      },
    ],
  },
  { label: '사이트맵', path: '/sitemap' },
];

describe('matchesPath', () => {
  it('같은 경로와 하위 경로(상세)를 일치로 본다', () => {
    expect(matchesPath('/board/notices', '/board/notices')).toBe(true);
    expect(matchesPath('/board/notices', '/board/notices/12')).toBe(true);
    expect(matchesPath('/board/notices', '/board/noticesX')).toBe(false);
  });
  it('홈(/)은 홈에서만, 외부 URL은 일치하지 않는다', () => {
    expect(matchesPath('/', '/')).toBe(true);
    expect(matchesPath('/', '/about')).toBe(false);
    expect(matchesPath('https://www.gov.kr', '/')).toBe(false);
  });
});

describe('findTrail', () => {
  it('같은 깊이에서는 더 구체적인 경로를 고른다 (상위 페이지와 하위 페이지가 나란히 있을 때)', () => {
    const flat = [{ label: '사업안내', children: [{ label: '사업 목록', path: '/business' }, { label: '창업 지원', path: '/business/startup' }] }];
    expect(findTrail(flat, '/business/startup').map((n) => n.label)).toEqual(['사업안내', '창업 지원']);
    expect(findTrail(flat, '/business').map((n) => n.label)).toEqual(['사업안내', '사업 목록']);
    expect(findTrail(flat, '/business/education').map((n) => n.label)).toEqual(['사업안내', '사업 목록']);
  });
  it('상세 경로에서도 목록 메뉴까지의 경로를 찾는다', () => {
    expect(findTrail(menu, '/board/notices/12').map((n) => n.label)).toEqual(['알림마당', '공지사항']);
  });
  it('3depth까지 가장 깊게 일치하는 경로를 찾는다', () => {
    expect(findTrail(menu, '/board/resources').map((n) => n.label)).toEqual(['알림마당', '자료', '자료실']);
  });
  it('메뉴에 없으면 빈 배열', () => {
    expect(findTrail(menu, '/nowhere')).toEqual([]);
  });
});

describe('toMainMenu', () => {
  it('2depth가 모두 링크면 single-list, 하위가 있으면 children, 하위 없는 1depth는 링크', () => {
    const items = toMainMenu(menu, '/board/notices');
    expect(items[0]?.list?.items?.map((i) => i.label)).toEqual(['기관 소개', '오시는 길']);
    expect(items[1].children?.map((c) => c.label)).toEqual(['공지사항', '자료']);
    expect(items[2]).toEqual({ label: '사이트맵', href: '/sitemap', selected: false });
  });
  it('현재 구역 1depth는 selected, 현재 페이지 링크는 active', () => {
    const items = toMainMenu(menu, '/about/location');
    expect(items[0]?.selected).toBe(true);
    expect(items[0]?.list?.items?.find((i) => i.label === '오시는 길')?.active).toBe(true);
    expect(items[1]?.selected).toBe(false);
  });
});

describe('toMobileMenu', () => {
  it('하위 없는 1depth는 자기 자신을 하위 링크로 둔다 (모바일 1depth는 탭)', () => {
    const items = toMobileMenu(menu, '/');
    expect(items[2]).toEqual({
      label: '사이트맵',
      children: [{ label: '사이트맵', href: '/sitemap', external: undefined, selected: false, children: undefined }],
    });
  });
  it('현재 페이지 노드만 selected', () => {
    const items = toMobileMenu(menu, '/board/resources');
    expect(items[1].children?.[1].children?.[0].selected).toBe(true);
    expect(items[1].children?.[0].selected).toBe(false);
  });
});

describe('toSideNav', () => {
  it('현재 경로가 속한 1depth 구역을 제목과 함께 돌려준다', () => {
    const nav = toSideNav(menu, '/board/notices/3');
    expect(nav?.title).toBe('알림마당');
    expect(nav?.items.map((i) => i.label)).toEqual(['공지사항', '자료']);
    expect(nav?.items[0].selected).toBe(true);
  });
  it('구역이 없거나 하위가 없으면 null', () => {
    expect(toSideNav(menu, '/')).toBeNull();
    expect(toSideNav(menu, '/sitemap')).toBeNull();
  });
});

describe('toBreadcrumb', () => {
  it('홈 → 메뉴 경로, 마지막은 링크 없음', () => {
    expect(toBreadcrumb(menu, '/board/notices')).toEqual([
      { label: '홈', href: '/' },
      { label: '알림마당', href: undefined },
      { label: '공지사항' },
    ]);
  });
  it('상세 화면은 제목을 마지막에 붙이고 목록은 링크로 남긴다', () => {
    const items = toBreadcrumb(menu, '/board/notices/3', '2026 사업 안내');
    expect(items.map((i) => i.label)).toEqual(['홈', '알림마당', '공지사항', '2026 사업 안내']);
    expect(items[2].href).toBe('/board/notices');
    expect(items[3].href).toBeUndefined();
  });

  it('메뉴에 없는 게시판은 extra 배열로 [게시판, 글 제목]을 붙인다', () => {
    const items = toBreadcrumb(menu, '/board/press/5', [
      { label: '보도자료', href: '/board/press' },
      { label: '정책 설명' },
    ]);
    expect(items).toEqual([
      { label: '홈', href: '/' },
      { label: '보도자료', href: '/board/press' },
      { label: '정책 설명' },
    ]);
  });
});
