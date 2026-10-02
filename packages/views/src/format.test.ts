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
      '<p>a</p><div class="krds-table-wrap"><table class="tbl col data"><tr><td>x</td></tr></table></div>'
    );
  });

  it('제목 셀에 scope를 붙이고 편집기 너비 지정은 뺀다', () => {
    const html =
      '<table style="min-width: 50px"><colgroup><col style="min-width: 25px"></colgroup><tbody>' +
      '<tr><th colspan="1" rowspan="1"><p>구분</p></th><th colspan="1" rowspan="1"><p>일시</p></th></tr>' +
      '<tr><th colspan="1" rowspan="1"><p>개막</p></th><td colspan="1" rowspan="1"><p>10월 15일</p></td></tr>' +
      '</tbody></table>';
    expect(toKrdsBody(html)).toBe(
      '<div class="krds-table-wrap"><table class="tbl col data"><tbody>' +
        '<tr><th scope="col" colspan="1" rowspan="1"><p>구분</p></th><th scope="col" colspan="1" rowspan="1"><p>일시</p></th></tr>' +
        '<tr><th scope="row" colspan="1" rowspan="1"><p>개막</p></th><td colspan="1" rowspan="1"><p>10월 15일</p></td></tr>' +
        '</tbody></table></div>'
    );
  });

  it('앞뒤 빈 문단은 빼고 가운데 빈 문단은 둔다', () => {
    expect(toKrdsBody('<p></p><p>a</p><p></p><p>b</p><p></p><p><br></p>')).toBe('<p>a</p><p></p><p>b</p>');
  });

  it('class가 있는 표(SI 구조)는 그대로 두고, scope가 이미 있으면 바꾸지 않는다', () => {
    const si = '<div class="krds-table-wrap"><table class="tbl row"><tr><th scope="row">구분</th><td>a</td></tr></table></div>';
    expect(toKrdsBody(si)).toBe(si);
    expect(toKrdsBody('<table><tr><th scope="row">구분</th><td>a</td></tr></table>')).toBe(
      '<div class="krds-table-wrap"><table class="tbl col data"><tr><th scope="row">구분</th><td>a</td></tr></table></div>'
    );
  });
});
