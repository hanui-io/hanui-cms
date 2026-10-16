import { describe, it, expect } from 'vitest';
import { fileTypeLabel, formatDate, toKrdsBody } from './format';

describe('formatDate', () => {
  it('한국 시간 기준 YYYY-MM-DD (UTC 전날 밤도 한국 날짜로)', () => {
    expect(formatDate('2026-09-21T01:00:00.000Z')).toBe('2026-09-21');
    expect(formatDate('2026-09-20T16:30:00.000Z')).toBe('2026-09-21');
  });
});

describe('fileTypeLabel', () => {
  it('확장자를 대문자로, 없으면 "파일"', () => {
    expect(fileTypeLabel('안내.pdf')).toBe('PDF');
    expect(fileTypeLabel('신청서.hwpx')).toBe('HWPX');
    expect(fileTypeLabel('README')).toBe('파일');
  });
});

describe('toKrdsBody', () => {
  it('본문 표를 KRDS 표 마크업으로 감싼다', () => {
    expect(toKrdsBody('<p>a</p><table border="1"><tr><td>x</td></tr></table>')).toBe(
      '<p>a</p><div class="krds-table-wrap" role="region" tabindex="0" aria-label="표"><table class="tbl col data"><tr><td>x</td></tr></table></div>'
    );
  });

  it('제목 셀에 scope를 붙이고 편집기 너비 지정은 뺀다', () => {
    const html =
      '<table style="min-width: 50px"><colgroup><col style="min-width: 25px"></colgroup><tbody>' +
      '<tr><th colspan="1" rowspan="1"><p>구분</p></th><th colspan="1" rowspan="1"><p>일시</p></th></tr>' +
      '<tr><th colspan="1" rowspan="1"><p>개막</p></th><td colspan="1" rowspan="1"><p>10월 15일</p></td></tr>' +
      '</tbody></table>';
    expect(toKrdsBody(html)).toBe(
      '<div class="krds-table-wrap" role="region" tabindex="0" aria-label="표"><table class="tbl col data"><tbody>' +
        '<tr><th scope="col" colspan="1" rowspan="1"><p>구분</p></th><th scope="col" colspan="1" rowspan="1"><p>일시</p></th></tr>' +
        '<tr><th scope="row" colspan="1" rowspan="1"><p>개막</p></th><td colspan="1" rowspan="1"><p>10월 15일</p></td></tr>' +
        '</tbody></table></div>'
    );
  });

  it('앞뒤 빈 문단은 빼고 가운데 빈 문단은 둔다', () => {
    expect(toKrdsBody('<p></p><p>a</p><p></p><p>b</p><p></p><p><br></p>')).toBe('<p>a</p><p></p><p>b</p>');
  });

  it('class가 있는 표(SI 구조)는 표 안을 그대로 두고(래퍼에는 키보드 스크롤 속성만), scope가 이미 있으면 바꾸지 않는다', () => {
    const table = '<table class="tbl row"><tr><th scope="row">구분</th><td>a</td></tr></table>';
    expect(toKrdsBody(`<div class="krds-table-wrap">${table}</div>`)).toBe(
      `<div class="krds-table-wrap" role="region" tabindex="0" aria-label="표">${table}</div>`
    );
    expect(toKrdsBody('<table><tr><th scope="row">구분</th><td>a</td></tr></table>')).toBe(
      '<div class="krds-table-wrap" role="region" tabindex="0" aria-label="표"><table class="tbl col data"><tr><th scope="row">구분</th><td>a</td></tr></table></div>'
    );
  });

  it('표 래퍼 이름은 caption 글자(태그·따옴표 처리), 없으면 "표"', () => {
    expect(toKrdsBody('<table><caption>11월 <strong>"접수"</strong> 일정</caption><tr><td>x</td></tr></table>')).toContain(
      'aria-label="11월 &quot;접수&quot; 일정"'
    );
  });
});
