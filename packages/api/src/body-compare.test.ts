import { describe, expect, it } from 'vitest';
import { normalizeBodyForCompare, sameBodyHtml } from './body-compare';

describe('sameBodyHtml — 화면이 같으면 같은 본문', () => {
  it('코드 정리의 줄 나눔·들여쓰기는 같은 본문', () => {
    expect(sameBodyHtml('<div class="a"><h2>제목</h2><p>본문</p></div>', '<div class="a">\n  <h2>제목</h2>\n  <p>본문</p>\n</div>')).toBe(true);
  });
  it('문단 안 연속 공백·앞 공백은 화면에서 접히므로 같은 본문', () => {
    expect(sameBodyHtml('<p> 앞  뒤</p>', '<p>앞 뒤</p>')).toBe(true);
  });
  it('글줄 요소 사이 공백이 생기거나 없어지면 다른 본문 (저장해야 한다)', () => {
    expect(sameBodyHtml('<p><strong>A</strong><em>B</em></p>', '<p><strong>A</strong> <em>B</em></p>')).toBe(false);
  });
  it('&nbsp;와 pre 안 공백은 그대로 비교', () => {
    expect(sameBodyHtml('<p>a&nbsp;&nbsp;b</p>', '<p>a b</p>')).toBe(false);
    expect(sameBodyHtml('<pre>a\n  b</pre>', '<pre>a b</pre>')).toBe(false);
    expect(normalizeBodyForCompare('<div>\n<pre>a\n  b</pre>\n</div>')).toBe('<div><pre>a\n  b</pre></div>');
  });
});
