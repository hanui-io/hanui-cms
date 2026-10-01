import type { SiteConfig } from './types';

/**
 * 개발·시연용 가상 기관 설정. 실제 기관명·주소가 아니다.
 * 메뉴는 docs/project-notes/sitemap-and-permissions.md의 공개 화면(P01~P10)을 따른다.
 */
export const sampleSite: SiteConfig = {
  name: '한울진흥원(가상)',
  address: '(00000) 가상시 예시로 123 한울진흥원',
  contacts: [
    { title: '대표전화 000-0000-0000', note: '(평일 09시~18시)' },
    { title: '팩스 000-0000-0001' },
  ],
  footerLinks: [
    { label: '오시는 길', href: '/about/location' },
    { label: '사이트맵', href: '/sitemap' },
  ],
  sns: [],
  policies: [
    { label: '개인정보처리방침', href: '/policy/privacy', point: true },
    { label: '저작권 정책', href: '/policy/copyright' },
  ],
  copyright: '© 한울진흥원(가상). All rights reserved.',
  menu: [
    {
      label: '기관안내',
      children: [
        { label: '기관 소개', path: '/about/overview' },
        { label: '오시는 길', path: '/about/location' },
      ],
    },
    {
      label: '사업안내',
      children: [{ label: '사업 목록', path: '/business' }],
    },
    {
      label: '알림마당',
      children: [
        { label: '공지사항', path: '/board/notices' },
        { label: '자료실', path: '/board/resources' },
      ],
    },
  ],
};
