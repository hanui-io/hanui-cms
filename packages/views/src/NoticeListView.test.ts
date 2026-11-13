import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import NoticeListView from './NoticeListView.vue';
import type { PageResult, PublicPostSummary } from '@hanui-cms/api';

const post = (over: Partial<PublicPostSummary> = {}): PublicPostSummary => ({
  id: 1,
  number: 1,
  title: '가을 문화한마당',
  publishedAt: '2026-10-01T01:00:00.000Z',
  hasAttachment: false,
  ...over,
});

const result = (items: PublicPostSummary[]): PageResult<PublicPostSummary> => ({
  items,
  page: 1,
  size: 10,
  total: items.length,
  totalPages: 1,
});

const common = {
  title: '사진으로 보는 소식',
  searchAction: '/board/photos',
  detailHref: (id: number) => `/board/photos/${id}`,
  pageHref: (p: number) => `/board/photos?page=${p}`,
};

describe('NoticeListView 목록 형태', () => {
  it('기본(listType 없음)은 표로 보인다', () => {
    const w = mount(NoticeListView, { props: { ...common, result: result([post()]) } });
    expect(w.find('table').exists()).toBe(true);
    expect(w.find('.krds-structured-list').exists()).toBe(false);
  });

  it('gallery면 표 대신 카드 목록으로 보인다', () => {
    const w = mount(NoticeListView, {
      props: { ...common, listType: 'gallery', result: result([post()]) },
    });
    expect(w.find('table').exists()).toBe(false);
    expect(w.find('ul.krds-structured-list').exists()).toBe(true);
    expect(w.findAll('li.structured-item')).toHaveLength(1);
  });

  it('검색·건수·쪽수는 두 형태가 같다', () => {
    const props = { ...common, result: result([post(), post({ id: 2, number: 2 })]) };
    const table = mount(NoticeListView, { props });
    const gallery = mount(NoticeListView, { props: { ...props, listType: 'gallery' as const } });
    for (const w of [table, gallery]) {
      expect(w.find('form[role=search]').exists()).toBe(true);
      expect(w.find('.cms-board-total').text()).toContain('2');
    }
  });
});

describe('NoticeListView 갤러리 카드', () => {
  it('썸네일은 첨부 첫 이미지를 쓰고, 장식이므로 대체텍스트를 비운다', () => {
    const w = mount(NoticeListView, {
      props: {
        ...common,
        listType: 'gallery',
        result: result([post({ thumbUrl: '/files/g1-img' })]),
      },
    });
    const img = w.find('.hanui-card-thumb img');
    expect(img.attributes('src')).toBe('/files/g1-img');
    expect(img.attributes('alt')).toBe('');
  });

  it('썸네일이 없는 글도 같은 자리를 둔다 (카드 높이가 들쭉날쭉해지지 않게)', () => {
    const w = mount(NoticeListView, {
      props: { ...common, listType: 'gallery', result: result([post()]) },
    });
    expect(w.find('.hanui-card-thumb').exists()).toBe(true);
    expect(w.find('.hanui-card-thumb img').exists()).toBe(false);
  });

  it('카드 하나에 링크 하나만 두고, 그 링크가 상세로 간다', () => {
    const w = mount(NoticeListView, {
      props: { ...common, listType: 'gallery', result: result([post({ id: 31 })]) },
    });
    const card = w.find('li.structured-item');
    expect(card.findAll('a')).toHaveLength(1);
    expect(card.find('a').attributes('href')).toBe('/board/photos/31');
  });

  it('상단고정 글은 "공지" 뱃지를, 아니면 분류를 보인다', () => {
    const w = mount(NoticeListView, {
      props: {
        ...common,
        listType: 'gallery',
        categories: ['행사'],
        result: result([
          post({ id: 5, number: 0, pinned: true, category: '행사' }),
          post({ id: 6, number: 2, category: '행사' }),
        ]),
      },
    });
    expect(w.findAll('.card-top').map((b) => b.text())).toEqual(['공지', '행사']);
  });

  it('첨부가 있으면 태그로 알린다', () => {
    const w = mount(NoticeListView, {
      props: {
        ...common,
        listType: 'gallery',
        result: result([post({ hasAttachment: true }), post({ id: 2, number: 2 })]),
      },
    });
    expect(w.findAll('.card-btm .tag').map((t) => t.text())).toEqual(['첨부파일 있음']);
  });

  it('상단고정 글이 두 번 나와도 카드 key가 겹치지 않는다', () => {
    // 상단고정 글은 첫 페이지 맨 위(number 0)와 원래 자리에 모두 나오므로 상세 주소가 같다
    const w = mount(NoticeListView, {
      props: {
        ...common,
        listType: 'gallery',
        result: result([
          post({ id: 12, number: 0, pinned: true }),
          post({ id: 12, number: 3, pinned: true }),
        ]),
      },
    });
    expect(w.findAll('li.structured-item')).toHaveLength(2);
    expect(w.findAll('li.structured-item a').map((a) => a.attributes('href'))).toEqual([
      '/board/photos/12',
      '/board/photos/12',
    ]);
  });

  it('조건에 맞는 글이 없으면 표와 같은 문구를 보인다', () => {
    const w = mount(NoticeListView, {
      props: { ...common, listType: 'gallery', query: '없는말', result: result([]) },
    });
    expect(w.text()).toContain('"없는말" 검색 결과가 없습니다.');
    expect(w.find('ul.krds-structured-list').exists()).toBe(false);
  });
});
