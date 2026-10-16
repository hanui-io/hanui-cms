import { describe, expect, it } from 'vitest';
import { checkRows, classTags, cleanClasses, collectClasses, convertClasses, defaultRemoveClasses, groupRows, joinPath, partitionFiles, rewriteLinks, suggestPrefix, suggestTail, toBulkRow } from './bulkImport';

/** 옛 누리집 퍼블리싱 모양(예시): 왼쪽 메뉴(.sec_nav h2 + .lnb) 아래에 고객센터 상자, 본문은 .contents */
const page = (file: string, section: string, items: [string, string][], title: string, contents: string) => `<!doctype html><html><head><title>${title} : 한울진흥원</title></head><body>
  <header><nav class="gnb"><a href="s101.html">센터소개</a><a href="s201.html">이용안내</a></nav></header>
  <main><div class="sec_nav"><h2>${section}</h2><div class="wrap_lnb"><nav class="lnb"><ul>
    ${items.map(([f, t]) => `<li><a href="${f}">${t}</a></li>`).join('')}
  </ul></nav><div class="sec_customer"><h3>고객센터 안내</h3></div></div></div>
  <article><h2>${section}</h2><div id="breadcrumb"><a href="index.html">home</a><a href="${file}">${section}</a><a href="${file}">${title}</a></div>
  <div class="contents">${contents}</div></article></main><footer>푸터</footer></body></html>`;

const center: [string, string][] = [['s101.html', '센터소개'], ['s102.html', '연혁 및 조직도']];
const service: [string, string][] = [['s201.html', '고객앱이용안내'], ['s202.html', '차량보유현황']];

describe('사이트 가져오기', () => {
  it('폴더 안 파일을 HTML·이미지·CSS/JS로 나누고 layout 같은 조각 폴더는 뺀다', () => {
    const f = (path: string) => ({ file: new File([''], path.split('/').pop()!), path });
    const parts = partitionFiles(['site/s101.html', 'site/layout/header.html', 'site/images/a.gif', 'site/dist/css/comm.css', 'site/README.md'].map(f));
    expect(parts.html.map((e) => e.path)).toEqual(['site/s101.html']);
    expect(parts.images).toHaveLength(1);
    expect(parts.styles).toHaveLength(1);
  });

  it('묶음은 왼쪽 메뉴 제목(메뉴보다 앞의 제목), 순서는 메뉴 링크 순서, 제목은 메뉴 링크 글자', () => {
    const row = toBulkRow('s102.html', 's102.html', page('s102.html', '센터소개', center, '연혁 및 조직도', '<p>연혁</p>'));
    expect(row).toMatchObject({ section: '센터소개', order: 1, title: '연혁 및 조직도', tail: 's102', include: true });
    expect(row.parsed.html).toBe('<p>연혁</p>');
  });

  it('왼쪽 메뉴가 없으면 현재 위치(breadcrumb) 둘째 단계를 묶음으로', () => {
    const html = `<html><body><div id="breadcrumb"><a>home</a><a>이용안내</a><a>차량</a></div><div class="contents"><p>가</p></div></body></html>`;
    expect(toBulkRow('x.html', 'x.html', html).section).toBe('이용안내');
  });

  it('첫 화면·목록 파일, 입력 요소가 많은 화면은 기본으로 빼 둔다', () => {
    expect(toBulkRow('index.html', 'index.html', page('index.html', '홈', [], '홈', '<p>가</p>')).include).toBe(false);
    const form = toBulkRow('s301.html', 's301.html', page('s301.html', '인터넷 예약', [['s301.html', '예약'], ['s302.html', '현황']], '예약', '<form><input><input><select></select></form>'));
    expect(form.include).toBe(false);
    expect(form.notes[0]).toContain('입력 요소 4개');
  });

  it('번호가 없으면 묶음은 경로 이름순, 묶음 안은 메뉴 순서. 주소는 묶음 앞 경로 + 뒷부분', () => {
    const rows = [
      toBulkRow('s202.html', 's202.html', page('s202.html', '이용안내', service, '차량보유현황', '<p>가</p>')),
      toBulkRow('s102.html', 's102.html', page('s102.html', '센터소개', center, '연혁 및 조직도', '<p>가</p>')),
      toBulkRow('s101.html', 's101.html', page('s101.html', '센터소개', center, '센터소개', '<p>가</p>')),
    ];
    const groups = groupRows(rows);
    expect(groups.map((g) => [g.section, g.rows.map((r) => r.fileName)])).toEqual([
      ['센터소개', ['s101.html', 's102.html']],
      ['이용안내', ['s202.html']],
    ]);
    expect(joinPath('/center/', 'Intro')).toBe('center/intro');
    expect(suggestTail('S101_View.html')).toBe('s101-view');
  });

  it('같은 주소 페이지가 있으면 업데이트, 휴지통·표 안 중복·형식 오류는 알린다', () => {
    const mk = (file: string) => toBulkRow(file, file, page(file, '센터소개', center, '센터소개', '<p>가</p>'));
    const [a, b, c, d] = [mk('s101.html'), mk('s102.html'), mk('s103.html'), mk('s104.html')];
    b.tail = 's101';
    c.tail = 'old';
    d.tail = 'x_y';
    const existing = new Map([
      ['center/s101', { id: 1, status: 'published' }],
      ['center/old', { id: 2, status: 'trashed' }],
    ]);
    const checks = checkRows([a, b, c, d], () => 'center', existing);
    expect(checks.get(a)).toEqual({ path: 'center/s101', mode: 'update' });
    expect(checks.get(b)!.error).toContain('s101.html');
    expect(checks.get(c)!.error).toContain('휴지통');
    expect(checks.get(d)!.error).toBeDefined();
  });

  it('폴더 구조가 곧 주소 — center/intro.html은 묶음 앞 경로 center, 뒷부분 intro', () => {
    const mk = (path: string) => toBulkRow(path.split('/').pop()!, path, page(path.split('/').pop()!, '센터소개', center, '센터소개', '<p>가</p>'));
    const rows = [mk('site/center/intro.html'), mk('site/center/history.html')];
    expect(rows.map((r) => [r.folder, r.tail])).toEqual([['center', 'intro'], ['center', 'history']]);
    expect(suggestPrefix(rows)).toBe('center');
    expect(suggestPrefix([mk('site/center/a.html'), mk('site/service/b.html')])).toBe('');
    expect(suggestPrefix([mk('a.html')])).toBe('');
  });

  it('본문의 페이지 사이 링크(s102.html)를 새 주소로 바꾸고, 외부·앵커·다른 파일은 그대로', () => {
    const map = new Map([['s102.html', 'center/history']]);
    const { html, count } = rewriteLinks('<p><a href="./s102.html#map">연혁</a> <a href="https://a.example/s102.html">외부</a> <a href="#top">위</a> <a href="s999.html">없음</a></p>', map);
    expect(count).toBe(1);
    expect(html).toContain('href="/center/history#map"');
    expect(html).toContain('href="https://a.example/s102.html"');
    expect(html).toContain('href="s999.html"');
  });

  it('이름 앞 번호로 순서를 정하고 주소에서는 뺀다 — 01-center/02-history.html → 묶음 1번 안 2번, /center/history', () => {
    const mk = (path: string, section: string, items: [string, string][]) => toBulkRow(path.split('/').pop()!, path, page(path.split('/').pop()!, section, items, 't', '<p>가</p>'));
    const rows = [
      mk('site/09-policy/01-terms.html', '기타', []),
      mk('site/01-center/02-history.html', '센터소개', center),
      mk('site/01-center/01-intro.html', '센터소개', center),
      mk('site/02-guide/01-usage.html', '이용안내', service),
    ];
    const groups = groupRows(rows);
    expect(groups.map((g) => [g.section, suggestPrefix(g.rows), g.rows.map((r) => r.tail)])).toEqual([
      ['센터소개', 'center', ['intro', 'history']],
      ['이용안내', 'guide', ['usage']],
      ['기타', 'policy', ['terms']],
    ]);
  });

  it('원본 클래스 정리 — 고른 클래스는 지우고(KRDS 기본 모양), 숨김 클래스는 sr-only로, 고유 블록 클래스는 남긴다', () => {
    const html = '<h3 class="tit_square">연혁</h3><table class="tbl_g tbl_type1"><caption class="blind">연혁 표</caption><tr><td>가</td></tr></table><div class="graphics_organogram"><span class="top">센터장</span></div><p class="krds-txt">K</p>';
    expect(collectClasses([html]).map(([c]) => c)).toEqual(['graphics_organogram', 'tbl_g', 'tbl_type1', 'tit_square', 'top']);
    const { html: out, count } = cleanClasses(html, new Set(['tit_square', 'tbl_g', 'tbl_type1']));
    expect(out).toContain('<h3>연혁</h3>');
    expect(out).toContain('<table>');
    expect(out).toContain('<caption class="sr-only">연혁 표</caption>');
    expect(out).toContain('<div class="graphics_organogram">');
    expect(out).toContain('class="krds-txt"');
    expect(count).toBe(4);
  });

  it('원본 클래스 → KRDS 제목 — 고른 단계 제목으로 바꾸고 바꾼 클래스만 뺀다(id·다른 클래스는 남김)', () => {
    const html = '<p class="tit_sub big" id="a">신청 방법</p><p class="tit_sub">제출 서류</p><p>본문</p>';
    const { html: out, count } = convertClasses(html, new Map([['tit_sub', 'h3']]));
    expect(out).toContain('<h3 class="big" id="a">신청 방법</h3>');
    expect(out).toContain('<h3>제출 서류</h3>');
    expect(out).toContain('<p>본문</p>');
    expect(count).toBe(2);
  });

  it('원본 클래스 → 목록을 구역으로 — 항목 첫 글자는 제목, 나머지 내용은 그 아래로 (옛 퍼블리싱 lst_info)', () => {
    const html = '<ul class="lst_info"><li>\n  안드로이드폰앱이란?\n  <p class="font_basic">설명</p></li><li>설치방법<ul class="lst_sequence"><li>Step 01</li></ul></li><li><p>제목 없는 항목</p></li></ul>';
    const { html: out, count } = convertClasses(html, new Map([['lst_info', 'list-h3']]));
    const body = new DOMParser().parseFromString(out, 'text/html').body;
    expect(body.querySelector('ul.lst_info')).toBeNull();
    expect([...body.querySelectorAll('h3')].map((h) => h.textContent)).toEqual(['안드로이드폰앱이란?', '설치방법']);
    expect(body.querySelector('h3 + p.font_basic')?.textContent).toBe('설명');
    expect(body.querySelector('h3 + ul.lst_sequence li')?.textContent).toBe('Step 01');
    expect(out).toContain('<p>제목 없는 항목</p>');
    expect(count).toBe(1);
  });

  it('목록 → 구역은 ul·ol에만 — 다른 요소에 붙은 같은 클래스는 그대로 둔다', () => {
    const html = '<div class="lst_info">그대로</div>';
    expect(convertClasses(html, new Map([['lst_info', 'list-h3']]))).toEqual({ html, count: 0 });
  });

  it('기본 정리 — 제목·표에만 붙은 클래스는 본문 CSS가 꾸며도 지우고(KRDS 모양), 고유 블록 클래스는 남긴다', () => {
    const html = '<h2 class="tit_square">가</h2><table class="tbl_g"><tr><td class="tbl_g">나</td></tr></table><ul class="lst_info"><li>다</li></ul><div class="graphics_organogram">라</div><p class="tit_square">마</p>';
    const names = collectClasses([html]).map(([c]) => c);
    const keep = new Set(['tit_square', 'tbl_g', 'lst_info', 'graphics_organogram']);
    expect([...defaultRemoveClasses(names, classTags([html]), keep)].sort()).toEqual(['tbl_g']);
    const onlyHeading = '<h2 class="tit_square">가</h2>';
    expect([...defaultRemoveClasses(['tit_square'], classTags([onlyHeading]), keep)]).toEqual(['tit_square']);
  });
});
