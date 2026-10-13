import { describe, expect, it } from 'vitest';
import { parseHTML } from 'linkedom';
import { checkContent, elementAtPath, hasBlockingIssues } from './content-check';
import { checkFile, checkSignature, fileKindOf } from './file-policy';
import { cleanStyle, describeReport, hasChanges, sanitizeHtml } from './html-policy';

const parse = (html: string) => parseHTML(html).document as unknown as Document;
const body = (html: string) => parse(`<!doctype html><html><body>${html}</body></html>`).body;
const rules = (html: string) => checkContent(body(html)).map((issue) => issue.rule);
const IMG = '/files/up-1';

describe('sanitizeHtml — 허용 목록 정리', () => {
  it('KRDS 클래스·aria·data·role은 남긴다', () => {
    const html = '<div class="krds-info-list" role="list" data-x="1"><p aria-label="안내" class="txt">본문</p></div>';
    const { html: out, report } = sanitizeHtml(html, parse);
    expect(out).toBe(html);
    expect(hasChanges(report)).toBe(false);
  });

  it('script·style·iframe·form은 내용째, style·on* 속성은 지운다', () => {
    const { html, report } = sanitizeHtml(
      '<p style="color:red" onclick="x()">글</p><script>alert(1)</script><style>p{}</style><iframe src="https://x"></iframe><form><input></form>',
      parse
    );
    expect(html).toBe('<p>글</p>');
    expect(report.droppedElements).toEqual({ script: 1, style: 1, iframe: 1, form: 1 });
    expect(report.removedAttributes).toEqual({ style: 1, 'on* (이벤트)': 1 });
  });

  it('javascript:·data: 주소는 지우고 사이트 경로·https는 남긴다', () => {
    const { html, report } = sanitizeHtml(
      '<a href="javascript:alert(1)">a</a><a href=" java\tscript:x">b</a><a href="/board/notices">c</a><img src="data:image/png;base64,AA" alt="">',
      parse
    );
    expect(html).toBe('<a>a</a><a>b</a><a href="/board/notices">c</a><img alt="">');
    expect(report.unsafeUrls).toBe(3);
  });

  it('목록에 없는 태그는 벗기고 내용은 남긴다, 새 창 링크엔 rel을 붙인다', () => {
    const { html, report } = sanitizeHtml('<center><font color="red">강조</font></center><a href="https://www.gov.kr" target="_blank">정부24(새 창)</a>', parse);
    expect(html.startsWith('강조<a ')).toBe(true);
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('href="https://www.gov.kr"');
    expect(report.unwrappedElements).toEqual({ center: 1, font: 1 });
    expect(describeReport(report)[0]).toContain('center 1개');
  });

  it('주석은 지우고, tabindex는 0·-1만 남긴다', () => {
    const { html } = sanitizeHtml('<!-- 메모 --><div tabindex="5">a</div><div tabindex="-1">b</div>', parse);
    expect(html).toBe('<div>a</div><div tabindex="-1">b</div>');
  });
});

describe('sanitizeHtml — 독립 검토(보안) 회귀', () => {
  it('속성값의 &를 다시 이스케이프해 브라우저가 한 번 더 디코딩해도 값이 바뀌지 않는다', () => {
    const { html } = sanitizeHtml('<a href="/search?a=1&amp;amp;b">검색</a>', parse);
    expect(html).toBe('<a href="/search?a=1&amp;amp;b">검색</a>');
    // 정리 결과를 다시 파싱해 얻는 값 = 정리기가 검사한 값
    expect(parse(`<body>${html}</body>`).querySelector('a')?.getAttribute('href')).toBe('/search?a=1&amp;b');
  });

  it('엔티티로 한 겹 더 감싼 스킴도 다시 파싱하면 글자 그대로 남아 실행 주소가 되지 않는다', () => {
    const { html } = sanitizeHtml('<a href="&amp;#106;avascript:void(0)">x</a>', parse);
    const href = parse(`<body>${html}</body>`).querySelector('a')?.getAttribute('href') ?? '';
    expect(href.toLowerCase().startsWith('javascript:')).toBe(false);
  });

  it('정리 결과는 멱등이다 (다시 정리해도 같다)', () => {
    const inputs = [
      '<div class="krds-section"><p title="a &quot;b&quot; &lt;c&gt;">가&amp;나 &lt;태그&gt;&nbsp;끝</p></div>',
      '<a href="/a?x=1&amp;y=2" target="_BLANK">새 창</a><img src="/files/x" alt="">',
      '<table><tr><th>구분</th></tr></table>',
    ];
    for (const input of inputs) {
      const once = sanitizeHtml(input, parse).html;
      expect(sanitizeHtml(once, parse).html).toBe(once);
    }
  });

  it('예약 id·__로 시작·형식 위반 id는 지우고 일반 id는 남긴다', () => {
    const { html, report } = sanitizeHtml(
      '<div id="__NUXT_DATA__">a</div><div id="teleports">b</div><div id="gnb-x">c</div><div id="1abc">d</div><div id="intro">e</div>',
      parse
    );
    expect(html).toBe('<div>a</div><div>b</div><div>c</div><div>d</div><div id="intro">e</div>');
    expect(report.removedAttributes['id (예약·형식 위반)']).toBe(4);
  });

  it('Nuxt·편집기 내부용 data 속성과 형식이 이상한 속성 이름은 지운다', () => {
    const { html } = sanitizeHtml('<div data-island-slot="x" data-nuxt-data="y" data-prehydrate-id="z" data-ce-added="wrap" data-info="ok">a</div>', parse);
    expect(html).toBe('<div data-info="ok">a</div>');
  });

  it('target은 대소문자와 상관없이 rel을 붙이고, _self는 지운다', () => {
    const upper = sanitizeHtml('<a href="/a" target="_BLANK">a</a>', parse).html;
    expect(upper).toContain('rel="noopener noreferrer"');
    const named = sanitizeHtml('<a href="/a" target="win">a</a>', parse).html;
    expect(named).toContain('rel="noopener noreferrer"');
    expect(sanitizeHtml('<a href="/a" target="_self">a</a>', parse).html).toBe('<a href="/a">a</a>');
  });
});

describe('sanitizeHtml — 인라인 style (기관 설정)', () => {
  const limited = (html: string) => sanitizeHtml(html, parse, { style: 'limited' });

  it('설정을 넘기지 않거나 strict면 style을 모두 지운다', () => {
    expect(sanitizeHtml('<p style="text-align: center">가</p>', parse).html).toBe('<p>가</p>');
    expect(sanitizeHtml('<p style="text-align: center">가</p>', parse, { style: 'strict' }).html).toBe('<p>가</p>');
  });

  it('limited: 표 너비·정렬·여백·테두리·색은 남긴다 (기존 관공서 HTML)', () => {
    const { html, report } = limited(
      '<table><colgroup><col style="width:78%"><col style="width:22%"></colgroup><tbody><tr><td style="text-align:center; padding: 8px 12px; border-bottom:1px solid #ddd; color:rgb(30, 33, 36); background-color:#f4f5f6">가</td></tr></tbody></table>'
    );
    expect(html).toBe(
      '<table><colgroup><col style="width: 78%"><col style="width: 22%"></colgroup><tbody><tr><td style="text-align: center; padding: 8px 12px; border-bottom: 1px solid #ddd; color: rgb(30, 33, 36); background-color: #f4f5f6">가</td></tr></tbody></table>'
    );
    expect(hasChanges(report)).toBe(false);
  });

  it('limited: 화면 덮기·외부 주소·숨기기·음수 여백은 지우고 보고한다', () => {
    const { html, report } = limited(
      '<div style="position:fixed; top:0; z-index:9999; background:url(https://x.example/a.png); width:100%; display:none; margin-top:-500px; opacity:0">가</div>'
    );
    expect(html).toBe('<div style="width: 100%">가</div>');
    expect(report.removedStyles).toEqual({ position: 1, top: 1, 'z-index': 1, background: 1, display: 1, 'margin-top': 1, opacity: 1 });
    expect(describeReport(report).join(' ')).toContain('style 안에서 지움');
  });

  it('limited: 값 안의 위험한 함수·따옴표·역슬래시·주석은 선언째 지운다', () => {
    expect(cleanStyle('color: expression(alert(1))').style).toBe('');
    expect(cleanStyle('width: calc(100% - 2rem); color: e\\78pression(1)').style).toBe('width: calc(100% - 2rem)');
    expect(cleanStyle("font-size: 16px; color: red /* x */").style).toBe('font-size: 16px');
    expect(cleanStyle('border-color: "red"').style).toBe('');
    expect(cleanStyle('font-size: 0').style).toBe('');
    expect(cleanStyle('color: red !important').style).toBe('color: red');
  });

  it('limited: 남는 선언이 없으면 style 속성을 지우고, 결과는 멱등이다', () => {
    expect(limited('<p style="position:absolute">가</p>').html).toBe('<p>가</p>');
    const once = limited('<p style="TEXT-ALIGN:Center;;margin:0 auto">가</p>').html;
    expect(once).toBe('<p style="text-align: Center; margin: 0 auto">가</p>');
    expect(limited(once).html).toBe(once);
  });
});

describe('checkContent — 게시 전 본문 검사 (HTML)', () => {
  it('문제없는 SI 구조는 결과가 없다', () => {
    const html =
      `<div class="krds-section"><h3>행사 개요</h3><p>자세한 내용은 <a href="https://www.gov.kr" target="_blank" title="새 창">정부24</a></p>` +
      `<img src="${IMG}" alt="본관 안내도"><img src="${IMG}" alt="">` +
      `<div class="krds-table-wrap"><table class="tbl"><caption>일정</caption><tr><th scope="col">구분</th><th scope="col">일시</th></tr><tr><td>개막</td><td>10월 15일</td></tr></table></div>` +
      `<h4>세부</h4><h3>문의</h3></div>`;
    expect(checkContent(body(html))).toEqual([]);
  });

  it('alt 속성 없음·파일 이름·일반어·외부 이미지', () => {
    expect(rules(`<img src="${IMG}">`)).toEqual(['image-alt-missing']);
    expect(rules(`<img src="${IMG}" alt="poster.PNG">`)).toEqual(['image-alt-filename']);
    expect(rules(`<img src="${IMG}" alt="사진">`)).toEqual(['image-alt-generic']);
    expect(rules('<img src="https://cdn.example.com/a.png" alt="지도">')).toEqual(['image-external']);
  });

  it('표: th 없음·빈 th는 오류, caption 없음은 경고, role=presentation은 제외', () => {
    expect(rules('<table><tr><td>a</td></tr></table>')).toEqual(['table-no-header', 'table-no-caption']);
    expect(rules('<table><caption>c</caption><tr><th></th></tr></table>')).toEqual(['table-empty-header']);
    expect(rules('<table role="presentation"><tr><td>a</td></tr></table>')).toEqual([]);
  });

  it('제목: 본문은 h3부터(h2는 사이드 메뉴 제목) — 본문 h1·h2, 단계 건너뜀, 빈 제목', () => {
    expect(rules('<h3>개요</h3><h4>세부</h4><h3>다음</h3>')).toEqual([]);
    expect(rules('<h1>큰 제목</h1>')).toEqual(['heading-h1']);
    expect(rules('<h2>개요</h2>')).toEqual(['heading-top']);
    expect(rules('<h3>개요</h3><h5>세부</h5>')).toEqual(['heading-skip']);
    expect(rules('<h4>세부</h4>')).toEqual(['heading-skip']);
    expect(rules('<h3></h3>')).toEqual(['heading-empty']);
  });

  it('링크: 이름 없음·일반어 오류, 주소 문구·새 창 안내 없음 경고', () => {
    expect(rules(`<a href="/a"><img src="${IMG}" alt=""></a>`)).toEqual(['link-empty']);
    expect(rules('<a href="/a">여기</a>')).toEqual(['link-text-generic']);
    expect(rules('<a href="https://www.gov.kr">https://www.gov.kr</a>')).toEqual(['link-text-url']);
    expect(rules('<a href="https://www.gov.kr" target="_blank">정부24</a>')).toEqual(['link-new-window']);
    expect(rules(`<a href="/a"><img src="${IMG}" alt="공지사항 바로가기"></a>`)).toEqual([]);
  });

  it('id: 중복·레이아웃 예약 이름, 참조 대상 없음', () => {
    expect(rules('<p id="a">1</p><p id="a">2</p>')).toEqual(['id-duplicate']);
    expect(rules('<div id="main-content">x</div>')).toEqual(['id-reserved']);
    expect(rules('<div id="gnb-main-menu-1">x</div>')).toEqual(['id-reserved']);
    expect(rules('<div aria-labelledby="nope">x</div>')).toEqual(['aria-ref-missing']);
  });

  it('경고만 있으면 게시를 막지 않는다', () => {
    expect(hasBlockingIssues(checkContent(body('<a href="https://www.gov.kr">https://www.gov.kr</a>')))).toBe(false);
  });

  it('path로 문제 요소를 다시 찾을 수 있다', () => {
    const root = body(`<div><p>a</p><section><img src="${IMG}"></section></div>`);
    const [issue] = checkContent(root);
    expect(issue?.path).toEqual([0, 1, 0]);
    expect(elementAtPath(root, issue!.path)?.tagName.toLowerCase()).toBe('img');
    expect(issue?.snippet).toBe(`<img src="${IMG}">`);
  });
});

describe('checkContent — 인라인 글자색 대비', () => {
  const check = (html: string) => checkContent(parse(`<!doctype html><html><body>${html}</body></html>`).body).filter((i) => i.rule === 'color-contrast');

  it('색을 바꾸지 않은 글자는 검사하지 않는다', () => {
    expect(check('<p>기본 글자</p><p class="txt-red">KRDS 클래스</p>')).toEqual([]);
  });
  it('흰 배경에 연한 회색(3:1 미만)은 error, 3~4.5:1은 warning, 4.5:1 이상은 통과', () => {
    expect(check('<p style="color: #cccccc">흐림</p>')[0]?.severity).toBe('error');
    expect(check('<p style="color: #888888">중간</p>')[0]?.severity).toBe('warning');
    expect(check('<p style="color: #595959">진함</p>')).toEqual([]);
  });
  it('조상의 배경색과 견준다 (표 칸 배경 + 글자색)', () => {
    const issues = check('<table><tbody><tr><td style="background-color: #003764"><span style="color: rgb(20, 40, 80)">어두움</span></td></tr></tbody></table>');
    expect(issues).toHaveLength(1);
    expect(issues[0]!.snippet).toContain('<span');
    expect(check('<div style="background-color:#003764"><p style="color:#ffffff">흰 글자</p></div>')).toEqual([]);
  });
  it('알 수 없는 색(var·반투명)은 검사하지 않는다', () => {
    expect(check('<p style="color: var(--x)">가</p><p style="color: rgba(0,0,0,0.3)">나</p>')).toEqual([]);
  });
});

describe('file-policy — 업로드 파일 규칙', () => {
  it('GIF도 이미지로 받고, 내용이 GIF가 아니면 거부한다', () => {
    expect(checkFile('img-year26Color-01.gif', 1024, ['image'])).toBeNull();
    expect(checkSignature('a.gif', new TextEncoder().encode('GIF89a......'))).toBeNull();
    expect(checkSignature('a.gif', new TextEncoder().encode('<html>'))).toContain('GIF 형식이 아닙니다');
  });
  it('허용 형식·용량만 통과한다', () => {
    expect(checkFile('안내문.pdf', 1024)).toBeNull();
    expect(checkFile('사진.JPG', 1024, ['image'])).toBeNull();
    expect(checkFile('setup.exe', 1024)).toMatch('형식');
    expect(checkFile('큰파일.pdf', 21 * 1024 * 1024)).toMatch('20MB');
    expect(checkFile('빈파일.pdf', 0)).toMatch('빈 파일');
  });
  it('확장자로 종류를 나눈다', () => {
    expect(fileKindOf('a.webp')).toBe('image');
    expect(fileKindOf('a.pdf.exe')).toBeNull();
  });
});

describe('예약 id — 정리기와 같은 규칙', async () => {
  const policy = await import('./html-policy');
  const check = await import('./content-check');
  it('목록과 접두어가 html-policy와 같다 (대소문자 무시)', () => {
    expect(check.RESERVED_IDS).toEqual(policy.RESERVED_ID_LIST);
    expect(check.RESERVED_ID_PREFIXES.source).toBe(policy.RESERVED_ID_PREFIX.source);
    expect(check.RESERVED_ID_PREFIXES.flags).toBe(policy.RESERVED_ID_PREFIX.flags);
  });
});
