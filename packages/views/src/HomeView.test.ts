import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import HomeView from './HomeView.vue';

const post = (id: number, title: string) => ({ id, number: id, title, publishedAt: '2026-10-01T01:00:00.000Z', hasAttachment: false });

describe('HomeView', () => {
  it('기관명은 숨김 h1, 영역마다 h2 제목 — 비주얼 대체텍스트·바로가기·최근 글·고객센터', () => {
    const w = mount(HomeView, {
      props: {
        siteName: '한울진흥원',
        visual: { imageSrc: '/v.jpg', imageAlt: '이미지 안의 글자' },
        quickLinks: [
          { label: '기관 소개', href: '/about/overview', description: '설립 목적' },
          { label: '국민신문고', href: 'https://www.epeople.go.kr', external: true },
        ],
        boards: [
          { key: 'notices', name: '공지사항', items: [post(1, '첫 글')] },
          { key: 'press', name: '보도자료', items: [] },
        ],
        contacts: [{ title: '대표전화 000-0000-0000', note: '(평일)' }, { title: '팩스 000-0000-0001' }],
      },
    });
    expect(w.find('h1.sr-only').text()).toBe('한울진흥원');
    expect(w.findAll('h2').map((h) => h.text())).toEqual(['주요 서비스 바로가기', '공지사항', '보도자료', '고객센터 안내']);
    expect(w.find('.cms-home-visual img').attributes('alt')).toBe('이미지 안의 글자');
    const external = w.find('a[href="https://www.epeople.go.kr"]');
    expect(external.attributes('target')).toBe('_blank');
    expect(external.text()).toContain('(새 창)');
    expect(w.find('a[href="/board/notices/1"]').text()).toBe('첫 글');
    expect(w.text()).toContain('등록된 글이 없습니다.');
    expect(w.find('a[href="tel:00000000000"]').exists()).toBe(true);
    expect(w.find('a[href="tel:00000000001"]').exists()).toBe(false);
  });

  it('구성이 없으면 해당 영역을 그리지 않는다 (기본: 최근 글만)', () => {
    const w = mount(HomeView, { props: { siteName: '기관', boards: [{ key: 'notices', name: '공지사항', items: [], error: true }] } });
    expect(w.find('.cms-home-visual').exists()).toBe(false);
    expect(w.find('.cms-home-quick').exists()).toBe(false);
    expect(w.text()).toContain('공지사항을(를) 불러오지 못했습니다');
  });
});
