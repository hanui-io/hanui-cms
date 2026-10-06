import { describe, expect, it } from 'vitest';
import type { AdminPageSummary } from '@hanui-cms/api';
import { groupPages, NO_MENU_LABEL } from './pageGroups';

let id = 0;
const page = (path: string, title: string, group: [string, number] | null, status: AdminPageSummary['status'] = 'published'): AdminPageSummary => ({
  id: ++id,
  path,
  title,
  template: 'basic',
  protected: false,
  status,
  hasUnpublishedChanges: false,
  version: 1,
  updatedAt: '2026-10-06T00:00:00Z',
  updatedBy: '김관리',
  menuGroup: group ? { id: group[0], label: group[0], order: group[1] } : null,
});

const pages = [
  page('about/overview', '기관 소개', ['기관안내', 0]),
  page('business', '사업 목록', ['사업안내', 1]),
  page('business/startup', '창업 지원 사업', ['사업안내', 1]),
  page('policy/privacy', '개인정보처리방침', null),
  page('color', '서울색', ['서울색', 2], 'draft'),
];

describe('페이지 목록 묶기', () => {
  it('메뉴 순서대로 묶고 메뉴에 없는 페이지는 마지막, 하위는 상위 바로 아래', () => {
    const groups = groupPages(pages);
    expect(groups.map((g) => g.label)).toEqual(['기관안내', '사업안내', '서울색', NO_MENU_LABEL]);
    expect(groups[1]!.rows.map((r) => [r.page.title, r.depth, r.parentTitle])).toEqual([
      ['사업 목록', 0, ''],
      ['창업 지원 사업', 1, '사업 목록'],
    ]);
  });

  it('제목·주소 검색과 상태로 거르고, 남는 페이지가 없는 묶음은 뺀다', () => {
    expect(groupPages(pages, { q: '창업', status: '' }).map((g) => [g.label, g.rows.length])).toEqual([['사업안내', 1]]);
    expect(groupPages(pages, { q: '/policy', status: '' })[0]!.label).toBe(NO_MENU_LABEL);
    expect(groupPages(pages, { q: '', status: 'draft' }).map((g) => g.label)).toEqual(['서울색']);
  });
});
