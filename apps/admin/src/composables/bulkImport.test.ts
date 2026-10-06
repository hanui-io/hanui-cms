import { describe, expect, it } from 'vitest';
import { parseHtmlFile } from './htmlFile';
import { suggestPath, suggestTitle, toBulkRow, validateBulkRows } from './bulkImport';

const doc = (title: string, contents: string) =>
  `<!doctype html><html><head><title>${title}</title></head><body><header>메뉴</header><main><nav class="lnb">왼쪽</nav><h2>센터소개</h2><div class="contents">${contents}</div></main><footer>푸터</footer></body></html>`;

describe('HTML 일괄 가져오기', () => {
  it('제목은 <title>의 사이트 이름 앞부분, 주소는 앞 경로 + 파일 이름', () => {
    const parsed = parseHtmlFile(doc('센터소개 : 이천시동행누리센터', '<p>안녕하십니까</p>'));
    expect(suggestTitle(parsed, 's101.html')).toBe('센터소개');
    expect(suggestTitle(parseHtmlFile(doc('예약 :이천시동행누리센터', '<p>가</p>')), 's301.html')).toBe('예약');
    expect(suggestTitle(parseHtmlFile(doc('찾아오시는 길 - 이천', '<p>가</p>')), 'x.html')).toBe('찾아오시는 길');
    expect(suggestPath('s101.html')).toBe('s101');
    expect(suggestPath('S101_View.html', '/center/')).toBe('center/s101-view');
  });

  it('입력 요소가 많은 화면(게시판·예약·회원)과 본문 영역을 못 찾은 파일은 기본으로 빼고 이유를 남긴다', () => {
    const form = toBulkRow('s301.html', 's301.html', parseHtmlFile(doc('예약', '<form><input><input><select></select></form>')));
    expect(form.include).toBe(false);
    expect(form.notes[0]).toContain('입력 요소 4개');
    const noRegion = toBulkRow('x.html', 'x.html', parseHtmlFile('<html><body><div class="wrap"><p>가</p></div></body></html>'));
    expect(noRegion.include).toBe(false);
    const ok = toBulkRow('s101.html', 's101.html', parseHtmlFile(doc('센터소개 : 이천', '<p>가</p>')));
    expect(ok).toMatchObject({ include: true, title: '센터소개', path: 's101', notes: [] });
  });

  it('주소 형식·기존 페이지·표 안 중복을 행마다 알리고, 뺀 행은 검사하지 않는다', () => {
    const p = parseHtmlFile(doc('가 : 사이트', '<p>가</p>'));
    const rows = [
      { ...toBulkRow('a.html', 'a.html', p), path: 'center/intro' },
      { ...toBulkRow('b.html', 'b.html', p), path: 'center/intro' },
      { ...toBulkRow('c.html', 'c.html', p), path: 'about/overview' },
      { ...toBulkRow('d.html', 'd.html', p), path: 'board/x' },
      { ...toBulkRow('e.html', 'e.html', p), path: 'board/x', include: false },
    ];
    const errors = validateBulkRows(rows, new Set(['about/overview']));
    expect(Object.keys(errors).map(Number)).toEqual([1, 2, 3]);
    expect(errors[1]).toContain('1번째 파일과 주소가 같습니다');
    expect(errors[2]).toContain('이미 있는');
  });
});
