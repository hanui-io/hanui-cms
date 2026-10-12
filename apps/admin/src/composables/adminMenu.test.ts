import { describe, it, expect } from 'vitest';
import { adminMenu, filterMenu } from './adminMenu';

const labels = (items: ReturnType<typeof filterMenu>): string[] =>
  items.flatMap((i) => [i.label, ...(i.children ? labels(i.children).map((l) => `  ${l}`) : [])]);

describe('filterMenu', () => {
  it('담당자에게는 관리자 전용 메뉴를 숨긴다', () => {
    expect(labels(filterMenu(adminMenu, 'editor'))).toEqual([
      '대시보드',
      '게시판관리',
      '  게시판 목록',
      '게시글관리',
      '  게시글 목록',
      '  글 작성',
      '내용관리',
      '  페이지 목록',
      '휴지통',
    ]);
  });
  it('관리자에게는 모든 메뉴를 보인다', () => {
    const result = labels(filterMenu(adminMenu, 'admin'));
    expect(result).toContain('  게시판 추가');
    expect(result).toContain('  페이지 추가');
    expect(result).toContain('  파일 올리기');
    expect(result).toContain('계정관리');
    expect(result).toContain('  본문 CSS');
  });
  it('하위가 모두 숨겨진 분류는 뺀다', () => {
    expect(filterMenu([{ label: '분류', children: [{ label: 'x', roles: ['admin'] }] }], 'editor')).toEqual([]);
  });
});
