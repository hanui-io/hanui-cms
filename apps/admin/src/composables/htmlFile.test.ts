import { describe, expect, it } from 'vitest';
import { htmlFileName, parseHtmlFile, toHtmlFile, uploadWarnings } from './htmlFile';

const meta = { kind: 'page' as const, id: 9, version: 3 };

describe('본문 HTML 파일 내려받기·올리기', () => {
  it('내려받은 파일을 그대로 올리면 같은 본문과 표시(글·번호·버전)를 읽는다', () => {
    const text = toHtmlFile('<h2>서울색</h2><p>설명</p>', meta, new Date('2026-10-06T00:00:00Z'));
    expect(text.split('\n')[0]).toContain('hanui-cms page:9 version:3');
    const parsed = parseHtmlFile(text);
    expect(parsed.meta).toEqual(meta);
    expect(parsed.html).toBe('<h2>서울색</h2>\n<p>설명</p>');
    expect(uploadWarnings(parsed, meta, false)).toEqual([]);
  });

  it('파일 이름 — 페이지는 주소, 글은 번호', () => {
    expect(htmlFileName(meta, 'about/history')).toBe('about-history.html');
    expect(htmlFileName({ kind: 'post', id: 4, version: 1 })).toBe('post-4.html');
  });

  it('본문 영역을 찾지 못한 전체 문서는 body 전체를 쓰고 경고하며, head의 CSS가 있었는지 알린다', () => {
    const parsed = parseHtmlFile('<!doctype html><html><head><link rel="stylesheet" href="a.css"><style>p{}</style></head><body><div class="site-intro"><p>가</p></div></body></html>');
    expect(parsed).toMatchObject({ fullDocument: true, hadHeadStyles: true, meta: null, region: 'body' });
    expect(parsed.html).toBe('<div class="site-intro">\n  <p>가</p>\n</div>');
    expect(uploadWarnings(parsed, meta, false)[0]).toContain('<body> 전체');
  });

  it('퍼블리셔 HTML: data-cms-body 영역만 가져오고 헤더·메뉴·푸터·주석(<?php ?>)·스크립트는 뺀다, 제목 표시는 따로 읽는다', () => {
    const html = `<!doctype html><html><head><title>센터소개</title></head><body>
      <header id="header"><nav>주메뉴</nav></header>
      <?php include("./layout/header.php"); ?>
      <main><nav class="lnb">왼쪽 메뉴</nav>
        <h2 data-cms-title>센터소개</h2>
        <div class="contents" data-cms-body><p class="txt_introduce">안녕하십니까</p><script>x()</script><!-- 메모 --></div>
      </main><footer>푸터</footer></body></html>`;
    const parsed = parseHtmlFile(html);
    expect(parsed).toMatchObject({ region: '[data-cms-body]', title: '센터소개' });
    expect(parsed.html).toBe('<p class="txt_introduce">안녕하십니까</p>');
    expect(uploadWarnings(parsed, meta, false)).toEqual([]);
  });

  it('표시가 없으면 흔한 이름 순서(#contents → .contents → … → main)로 찾는다', () => {
    const parsed = parseHtmlFile('<html><body><main><nav>메뉴</nav><article><div class="contents"><p>본문</p></div></article></main></body></html>');
    expect(parsed.region).toBe('.contents');
    expect(parsed.html).toBe('<p>본문</p>');
  });

  it('그사이 다른 사람이 저장했거나, 다른 페이지 파일이거나, 저장하지 않은 변경이 있으면 알린다', () => {
    const old = parseHtmlFile(toHtmlFile('<p>가</p>', { ...meta, version: 2 }));
    expect(uploadWarnings(old, meta, false)[0]).toContain('버전 2 → 3');
    const other = parseHtmlFile(toHtmlFile('<p>가</p>', { ...meta, id: 1 }));
    expect(uploadWarnings(other, meta, false)[0]).toContain('다른 페이지(1번)');
    expect(uploadWarnings(parseHtmlFile('<p>직접 만든 파일</p>'), meta, true)).toEqual([
      '화면에 저장하지 않은 변경이 있습니다. 올리면 지금 본문이 파일 내용으로 바뀝니다.',
    ]);
  });
});
