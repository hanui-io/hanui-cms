/**
 * 개발·시연용 시작 메뉴 — mock 서버와 실제 백엔드(개발 설정 hanui.dev-accounts=true)가 같은 메뉴로 시작한다.
 * 실제 백엔드는 fixtures/dev-menu.json(fixtures.test.ts가 이 파일로 만든다)을 읽는다. 운영 설치는 기관별 구성으로 따로 넣는다.
 */
import type { AdminMenuGroup } from '../admin-types.ts';

export const menuSeed: AdminMenuGroup[] = [
  {
    id: 'g-about',
    label: '기관안내',
    visible: true,
    items: [
      { id: 'i-overview', label: '기관 소개', visible: true, target: { kind: 'page', path: 'about/overview' } },
      { id: 'i-location', label: '오시는 길', visible: true, target: { kind: 'page', path: 'about/location' } },
    ],
  },
  {
    id: 'g-business',
    label: '사업안내',
    visible: true,
    items: [{ id: 'i-business', label: '사업 목록', visible: true, target: { kind: 'page', path: 'business' } }],
  },
  {
    id: 'g-news',
    label: '알림마당',
    visible: true,
    items: [
      { id: 'i-notices', label: '공지사항', visible: true, target: { kind: 'board', key: 'notices' } },
      { id: 'i-resources', label: '자료실', visible: true, target: { kind: 'board', key: 'resources' } },
    ],
  },
];
