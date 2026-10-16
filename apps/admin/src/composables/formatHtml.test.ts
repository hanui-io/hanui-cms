import { describe, expect, it } from 'vitest';
import { formatHtml } from './formatHtml';

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const fmt = (html: string) => formatHtml(html, parse);

describe('formatHtml — HTML 코드 정리', () => {
  it('블록은 줄을 나눠 들여쓰고, 글줄 안 요소는 같은 줄에 둔다', () => {
    const html =
      '<div class="krds-section"><h2 class="sec-tit">설립 목적</h2><p>HANUI는 <strong>가상</strong> 기관이며 <a href="/a">안내</a>를 봅니다.</p><ul class="list"><li>산업</li><li>교육</li></ul><img src="/files/x" alt="전경"></div>';
    expect(fmt(html)).toBe(
      [
        '<div class="krds-section">',
        '  <h2 class="sec-tit">설립 목적</h2>',
        '  <p>HANUI는 <strong>가상</strong> 기관이며 <a href="/a">안내</a>를 봅니다.</p>',
        '  <ul class="list">',
        '    <li>산업</li>',
        '    <li>교육</li>',
        '  </ul>',
        '  <img src="/files/x" alt="전경">',
        '</div>',
      ].join('\n')
    );
  });

  it('글줄 요소 안의 pre도 공백·줄바꿈을 그대로 둔다', () => {
    const html = '<div><span>코드: <pre>a  b\n  c</pre></span></div>';
    expect(fmt(html)).toBe('<div>\n  <span>코드: <pre>a  b\n  c</pre></span>\n</div>');
  });

  it('표도 단계별로 들여쓴다', () => {
    expect(fmt('<table class="tbl"><caption>일정</caption><tbody><tr><th scope="row">구분</th><td>내용</td></tr></tbody></table>')).toBe(
      [
        '<table class="tbl">',
        '  <caption>일정</caption>',
        '  <tbody>',
        '    <tr>',
        '      <th scope="row">구분</th>',
        '      <td>내용</td>',
        '    </tr>',
        '  </tbody>',
        '</table>',
      ].join('\n')
    );
  });

  it('정리해도 화면 내용(글자·구조)은 같다', () => {
    const html = '<div><p>가 <b>나</b></p><p>다&amp;라 &lt;태그&gt;</p></div>';
    const before = parse(html).body;
    const after = parse(fmt(html)).body;
    // 요소마다 글자가 같고 요소 수·종류도 같다 (블록 사이 줄바꿈은 화면에 나타나지 않는다)
    const texts = (root: Element) =>
      Array.from(root.querySelectorAll('*')).map((el) =>
        // 블록 요소를 품은 요소는 태그만, 나머지는 글자까지 비교
        el.querySelector('p, div, ul, ol, table, section') ? el.tagName : `${el.tagName}:${el.textContent?.replace(/\s+/g, ' ').trim()}`
      );
    expect(texts(after)).toEqual(texts(before));
  });

  it('이미 정리된 HTML은 다시 정리해도 같다', () => {
    const once = fmt('<section><h2>제목</h2><p>본문</p></section>');
    expect(fmt(once)).toBe(once);
  });

  it('pre는 그대로 둔다, 빈 alt는 남긴다', () => {
    expect(fmt('<pre>  a\n  b</pre><img src="/x" alt="">')).toBe('<pre>  a\n  b</pre>\n<img src="/x" alt="">');
  });

  it('앞뒤 빈 문단은 빼고 가운데 빈 문단은 둔다', () => {
    expect(fmt('<p></p><h2>제목</h2><p></p><p>본문</p><p><br></p>')).toBe('<h2>제목</h2>\n<p></p>\n<p>본문</p>');
  });

  it('줄바꿈 없는 공백(&nbsp;)과 간격용 문단은 그대로 둔다 (독립 검토 Medium 1)', () => {
    expect(fmt('<p>a&nbsp;&nbsp;&nbsp;b</p>')).toBe('<p>a&nbsp;&nbsp;&nbsp;b</p>');
    expect(fmt('<h2>제목</h2><p>&nbsp;</p><p>본문</p>')).toBe('<h2>제목</h2>\n<p>&nbsp;</p>\n<p>본문</p>');
  });

  it('글줄 요소 안의 pre도 공백을 그대로 둔다', () => {
    expect(fmt('<p><span><pre>a\n  b</pre></span></p>')).toContain('<pre>a\n  b</pre>');
  });

  it('SI 형태(KRDS 클래스·중첩 표·글줄 요소 섞임)도 다시 정리하면 같다', () => {
    const si =
      '<div class="krds-section"><h2 class="sec-tit">안내</h2><div class="krds-table-wrap"><table class="tbl row"><caption>일정</caption><tbody><tr><th scope="row">개막</th><td><strong>10월</strong> 15일 <a href="/a">상세</a></td></tr></tbody></table></div><ul class="list"><li><span class="txt">하나</span></li></ul></div>';
    const once = fmt(si);
    expect(fmt(once)).toBe(once);
  });
});
