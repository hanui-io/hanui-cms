/**
 * 정답 예제(fixtures/*.json) — 본문 정리·게시 전 검사·본문 CSS 변환의 "입력 → 결과" 모음 (API 계약 1.0 · decisions.md 2026-10-13).
 * 실제 백엔드의 Node 도우미(같은 TS 코드)와 Java 쪽 연결이 이 결과와 같은지 확인하는 기준이다.
 * 서버와 같은 파서(linkedom)로 계산한다. 규칙을 바꾸면: UPDATE_FIXTURES=1 pnpm --filter @hanui-cms/api test 로 다시 만들고, 바뀐 결과를 검토해 같은 커밋에 넣는다.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseHTML } from 'linkedom';
import { relativeFileUrls, sanitizeHtml, type StyleMode } from './html-policy';
import { checkContent } from './content-check';
import { convertSiteCss } from './site-css';
import { normalizeBoardInput, validateBoardInput } from './board-validation';
import { checkFile, checkSignature, type FileKind } from './file-policy';
import { PAGE_TEMPLATES, normalizePagePath, validatePage, validatePageCreate, type PageTemplate } from './page-templates';
import { pageSeed } from './mock/page-seed';
import { menuSeed } from './mock/menu-seed';
import { validateMenu } from './menu-validation';
import { validateSettings } from './settings-validation';
import type { SiteSettingsInput } from './admin-types';

const DIR = fileURLToPath(new URL('../fixtures/', import.meta.url));
const UPDATE = process.env.UPDATE_FIXTURES === '1';
const parse = (html: string) => parseHTML(html).document as unknown as Document;
const body = (html: string) => parse(`<!doctype html><html><body>${html}</body></html>`).body;
const isUploadedSrc = (src: string) => /^\/files\/[\w-]+$/.test(src);

// ---- 본문 정리 (html-policy)
const SANITIZE: { name: string; style: StyleMode; input: string }[] = [
  { name: 'KRDS 클래스·aria·data·role 유지', style: 'strict', input: '<div class="krds-info-list" role="list" data-x="1"><p aria-label="안내" class="txt">본문</p></div>' },
  { name: '위험 요소는 내용째, 이벤트 속성 제거', style: 'strict', input: '<p onclick="x()">글</p><script>alert(1)</script><style>p{}</style><iframe src="https://x"></iframe><form><input></form><svg><circle/></svg>' },
  { name: '목록 밖 태그는 벗기고 내용 유지', style: 'strict', input: '<center><font color="red">가운데</font></center><marquee>흐름</marquee>' },
  { name: 'javascript:·data: 주소 제거', style: 'strict', input: '<a href="javascript:alert(1)">a</a><a href="data:text/html,x">b</a><img src="data:image/png;base64,AAAA" alt="c">' },
  { name: '새 창 링크 rel 보강', style: 'strict', input: '<a href="https://www.epeople.go.kr" target="_blank">국민신문고</a>' },
  { name: '예약 id·형식 밖 id 제거', style: 'strict', input: '<h3 id="main-content">a</h3><h3 id="GNB-1">b</h3><h3 id="__x">c</h3><h3 id="1abc">d</h3><h3 id="ok-id">e</h3>' },
  { name: '예약 data 속성 제거', style: 'strict', input: '<p data-v-123="" data-nuxt="x" data-ok="1">글</p>' },
  { name: 'strict는 style 모두 제거', style: 'strict', input: '<p style="text-align:center;color:#333">가운데</p>' },
  { name: 'limited는 허용 속성만', style: 'limited', input: '<p style="text-align:center; position:fixed; z-index:99; color:#333; background:url(https://t/a.png); margin:-10px">가운데</p>' },
  { name: 'limited 숨기기·따옴표 값 제거', style: 'limited', input: '<p style="display:none">a</p><p style="font-family:\'x\'; width:50%">b</p>' },
  { name: '속성값 이스케이프', style: 'strict', input: '<a href="/a?x=1&amp;y=2" title="&quot;따옴표&quot; &lt;태그&gt;">링크</a>' },
  { name: '표 구조·scope 유지', style: 'strict', input: '<table><caption>요금</caption><thead><tr><th scope="col">구분</th></tr></thead><tbody><tr><td>1,000원</td></tr></tbody></table>' },
  { name: '이미지 상대 주소 유지', style: 'strict', input: '<p><img src="/files/up-1" alt="센터 전경"></p>' },
  { name: '빈 문단·공백', style: 'strict', input: '<p></p><p>&nbsp;</p><p>  글  </p>' },
  { name: '표 tr은 tbody로 감쌈(파서 차이 없애기)', style: 'strict', input: '<table><caption>c</caption><tr><th scope="col">a</th></tr><tr><td><img src="/files/x" alt="b"></td></tr></table>' },
];

// ---- 우리 파일 전체 주소 → 상대 주소 (정리 뒤 relativeFileUrls, 있는 id만)
const EXISTING_FILES = new Set(['up-1', 'up-2']);
const FILE_URLS: { name: string; input: string }[] = [
  { name: '있는 파일의 전체 주소는 상대 주소로 (img·a)', input: '<p><img src="http://localhost:4010/files/up-1" alt="a"><a href="https://cms.example.go.kr/files/up-2">첨부</a></p>' },
  { name: '없는 id·다른 경로는 그대로', input: '<p><img src="https://other.example/files/zzz" alt="b"><a href="https://cms.example.go.kr/files/up-1/x">c</a></p>' },
];

// ---- 게시 전 검사 (content-check) — 규칙마다 하나 이상
const CHECK: { name: string; html: string }[] = [
  { name: '대체텍스트 없음·파일 이름·일반 단어·너무 김', html: `<img src="/files/a"><img src="/files/b" alt="photo.png"><img src="/files/c" alt="이미지"><img src="/files/d" alt="${'가'.repeat(160)}">` },
  { name: '외부 이미지', html: '<img src="https://other.example/a.png" alt="외부">' },
  { name: '표 제목 셀·caption 없음·빈 제목 셀', html: '<table><tr><td>a</td></tr></table><table><caption>c</caption><tr><th></th></tr></table>' },
  { name: '본문 제목 단계 (h1·h2·건너뜀·빈 제목)', html: '<h1>a</h1><h2>b</h2><h3>c</h3><h5>d</h5><h4></h4>' },
  { name: '링크 빈 글자·일반 문구·주소 글자·새 창 안내', html: '<a href="/a"></a><a href="/b">여기</a><a href="https://x.go.kr">https://x.go.kr</a><a href="https://y.go.kr" target="_blank">국민신문고</a>' },
  { name: 'id 중복·예약·aria 참조 없음', html: '<p id="a">1</p><p id="a">2</p><p id="wrap">3</p><p aria-describedby="none">4</p>' },
  { name: '글자색 대비', html: '<p style="color:#bbbbbb">흐린 글자</p><p style="color:#333333">진한 글자</p>' },
  { name: '문제 없음', html: '<h3>안내</h3><p>본문입니다.</p><p><img src="/files/x" alt="센터 전경"></p>' },
];

// ---- 본문 CSS 변환 (site-css)
const ASSETS: Record<string, string> = { 'bg.png': '/files/up-bg' };
const CSS: { name: string; remBase: number; textBase?: number; wrapper: string; sources: { name: string; css: string }[] }[] = [
  { name: '본문 범위로 가두기', remBase: 16, wrapper: '', sources: [{ name: 'a.css', css: '.tit { color: red } h2, p { margin: 0 } :is(.a, .b) .c { x: y }' }] },
  { name: '감싸개·html·body는 본문 상자 자체로', remBase: 16, wrapper: '.contents', sources: [{ name: 'a.css', css: 'html { color: #000 } body > .contents .tit { a: b } .contents { c: d } .contents_wide { e: f }' }] },
  { name: '형제 선택자·중첩·& 버림', remBase: 16, wrapper: '.contents', sources: [{ name: 'a.css', css: '.contents ~ footer { a: b } .cms-post-body + header { a: b } .a { color: red; .b { x: y } } .ok { a: b }' }] },
  { name: 'rem → px, 글자 크기 키우기', remBase: 15, textBase: 17, wrapper: '', sources: [{ name: 'a.css', css: '.a { font-size: 1.2rem; margin: .5rem 15px; line-height: 30px }' }] },
  { name: '이미지 짝·외부 주소·data 이미지', remBase: 16, wrapper: '', sources: [{ name: 'a.css', css: '.a { background: url(../images/bg.png) no-repeat } .b { background: url(missing.gif) } .c { background: url(https://t.example/p.gif) } .d { background: url(data:image/png;base64,AAAA) } .e { background: image-set("x.png" 1x) }' }] },
  { name: '@규칙 허용 목록', remBase: 16, wrapper: '', sources: [{ name: 'a.css', css: '@import url(x.css); @font-face { font-family: X } @layer x { .a { b: c } } @media (max-width: 767px) { .m { a: b } } @keyframes k { from { top: 1rem } }' }] },
  { name: '스크립트 실행 속성·읽을 수 없는 값', remBase: 16, wrapper: '', sources: [{ name: 'a.css', css: '.a { width: expression(alert(1)) } .b { behavior: url(x.htc) } .c { background: u\\72l(x) } .ok { color: blue }' }] },
  { name: '여러 파일 이름순', remBase: 16, wrapper: '', sources: [{ name: '10-fix.css', css: '.cms-post-body .org { gap: 1px }' }, { name: '2-contents.css', css: '.org .item { a: b }' }] },
];

const compute = () => ({
  'html-policy': SANITIZE.map((c) => ({ ...c, output: sanitizeHtml(c.input, parse, { style: c.style }).html })),
  'file-urls': FILE_URLS.map((c) => ({
    ...c,
    existing: [...EXISTING_FILES],
    output: relativeFileUrls(sanitizeHtml(c.input, parse).html, (id) => EXISTING_FILES.has(id)),
  })),
  'content-check': CHECK.map((c) => ({
    ...c,
    issues: checkContent(body(c.html), { isUploadedSrc }).map(({ rule, severity, path }) => ({ rule, severity, path })),
  })),
  'board-validation': BOARD.map((c) => {
    const input = normalizeBoardInput(c.body);
    return { ...c, input, createErrors: validateBoardInput(input), updateErrors: validateBoardInput(input, { checkKey: false }) };
  }),
  'file-policy': [
    ...FILE_CHECK.map((c) => ({ type: 'check', ...c, result: checkFile(c.file, c.size, c.kinds) })),
    ...SIGNATURE.map((c) => ({ type: 'signature', ...c, result: checkSignature(c.file, new Uint8Array(Buffer.from(c.head, 'hex'))) })),
  ],
  'page-validation': {
    templates: PAGE_TEMPLATES,
    save: PAGE_SAVE.map((c) => ({
      ...c,
      draftErrors: validatePage(c, c.template, 'draft'),
      publishErrors: validatePage(c, c.template, 'publish'),
    })),
    create: PAGE_CREATE.map((c) => ({
      ...c,
      normalizedPath: normalizePagePath(c.path),
      errors: validatePageCreate(c as never),
    })),
  } as never,
  'dev-pages': pageSeed as never,
  'dev-menu': menuSeed as never,
  'settings-validation': SETTINGS.map((c) => {
    const input = { ...SETTINGS_BASE, ...c.input } as SiteSettingsInput;
    return { name: c.name, input, errors: validateSettings(input) };
  }) as never,
  'menu-validation': MENU.map((c) => ({ ...c, errors: validateMenu(c.groups) })) as never,
  'site-css': CSS.map((c) => {
    const r = convertSiteCss(c.sources, { remBase: c.remBase, textBase: c.textBase, wrapper: c.wrapper, assetUrl: (n) => ASSETS[n] ?? null });
    return { ...c, assets: ASSETS, output: { css: r.css, rules: r.rules, rem: r.rem, images: r.images, missingImages: r.missingImages, removed: r.removed, classes: r.classes } };
  }),
});

// ---- 게시판 입력 (board-validation) — 요청 본문 → 정리된 입력·추가 오류·수정 오류 (실제 백엔드 BoardPolicy와 비교)
const BOARD: { name: string; body: Record<string, unknown> }[] = [
  { name: '정상', body: { key: 'notices', name: '공지사항', listSize: 10, categories: ['일반', '채용'] } },
  { name: '공백 정리·빈 분류 제외', body: { key: '  press  ', name: '  보도자료 ', listSize: 15, categories: [' 보도 ', '', '  ', '해명'] } },
  { name: '빈 값', body: { key: '', name: '', listSize: 0, categories: [] } },
  { name: '주소 대문자', body: { key: 'Press', name: '가', listSize: 20, categories: [] } },
  { name: '주소 숫자 시작', body: { key: '1news', name: '가', listSize: 30, categories: [] } },
  { name: '주소 한 글자', body: { key: 'a', name: '가', listSize: 10, categories: [] } },
  { name: '주소 31자', body: { key: 'a'.repeat(31), name: '가', listSize: 10, categories: [] } },
  { name: '주소 하이픈·숫자', body: { key: 'news-2026', name: '가', listSize: 10, categories: [] } },
  { name: '이름 31자', body: { key: 'ok', name: '가'.repeat(31), listSize: 10, categories: [] } },
  { name: '이름 30자', body: { key: 'ok', name: '가'.repeat(30), listSize: 10, categories: [] } },
  { name: '목록 수 밖', body: { key: 'ok', name: '가', listSize: 25, categories: [] } },
  { name: '분류 21자', body: { key: 'ok', name: '가', listSize: 10, categories: ['가'.repeat(21)] } },
  { name: '분류 중복(공백 정리 뒤)', body: { key: 'ok', name: '가', listSize: 10, categories: ['일반', ' 일반 '] } },
  { name: '분류 51개', body: { key: 'ok', name: '가', listSize: 10, categories: Array.from({ length: 51 }, (_, i) => `분류${i}`) } },
  { name: '목록 형태 갤러리', body: { key: 'gallery', name: '갤러리', listSize: 15, listType: 'gallery', categories: [] } },
  { name: '목록 형태 없음(기본 list)', body: { key: 'ok', name: '가', listSize: 10, categories: [] } },
  { name: '목록 형태 밖', body: { key: 'ok', name: '가', listSize: 10, listType: 'card', categories: [] } },
  { name: '목록 형태 빈 글자', body: { key: 'ok', name: '가', listSize: 10, listType: '', categories: [] } },
];

// ---- 업로드 파일 (file-policy) — 이름·크기·허용 종류 → 안내 문구, 이름·머리 바이트 → 안내 문구 (실제 백엔드 FilePolicy와 비교)
const MB = 1024 * 1024;
const FILE_CHECK: { name: string; file: string; size: number; kinds?: FileKind[] }[] = [
  { name: '이미지', file: '사진.PNG', size: 1000 },
  { name: '문서', file: '신청서.hwp', size: 1000 },
  { name: 'HWPX·DOCX·XLSX·PDF·JPEG·WEBP·GIF', file: 'a.hwpx', size: 1 },
  { name: 'docx', file: 'a.docx', size: 1 },
  { name: 'jpeg', file: 'a.jpeg', size: 1 },
  { name: '허용 안 함(exe)', file: 'virus.exe', size: 1000 },
  { name: '확장자 없음', file: 'README', size: 1000 },
  { name: '점으로 시작', file: '.png', size: 1000 },
  { name: '빈 파일', file: 'a.pdf', size: 0 },
  { name: '20MB 딱', file: 'a.pdf', size: 20 * MB },
  { name: '20MB 넘음', file: 'a.pdf', size: 20 * MB + 1 },
  { name: '이미지만 허용인데 문서', file: 'a.pdf', size: 10, kinds: ['image'] },
  { name: '이중 확장자', file: 'a.pdf.exe', size: 10 },
  { name: 'svg는 안 됨', file: 'a.svg', size: 10 },
];
const hex = (s: string) => Array.from(Buffer.from(s, 'latin1')).map((b) => b.toString(16).padStart(2, '0')).join('');
const SIGNATURE: { name: string; file: string; head: string }[] = [
  { name: 'PNG', file: 'a.png', head: '89504e470d0a1a0a0000000d49484452' },
  { name: 'PNG 아님', file: 'a.png', head: hex('<html><script>x') },
  { name: 'JPG', file: 'a.jpg', head: 'ffd8ffe000104a464946000101000001' },
  { name: 'JPEG 확장자', file: 'a.jpeg', head: 'ffd8ffe1000000000000000000000000' },
  { name: 'WEBP', file: 'a.webp', head: hex('RIFF\x00\x00\x00\x00WEBPVP8 ') },
  { name: 'GIF89a', file: 'a.gif', head: hex('GIF89a\x01\x00\x01\x00\x00\x00\x00\x00\x00\x00') },
  { name: 'GIF 아님', file: 'a.gif', head: hex('GIF90a0000000000') },
  { name: 'PDF', file: 'a.pdf', head: hex('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n1 0') },
  { name: 'HWP(OLE)', file: 'a.hwp', head: 'd0cf11e0a1b11ae10000000000000000' },
  { name: 'ZIP 계열(hwpx)', file: 'a.hwpx', head: '504b0304140000000800000000000000' },
  { name: 'docx인데 PDF 내용', file: 'a.docx', head: hex('%PDF-1.7 0000000') },
  { name: '실행 파일을 pdf로', file: 'a.pdf', head: '4d5a9000030000000400000000000000' },
  { name: '모르는 확장자', file: 'a.exe', head: '4d5a9000030000000400000000000000' },
  { name: '짧은 파일', file: 'a.png', head: '8950' },
];

// ---- 페이지 (page-templates) — 템플릿 정의, 저장·게시 검증, 추가 검증·주소 정리 (실제 백엔드 PagePolicy와 비교)
const PAGE_SAVE: { name: string; template: PageTemplate; title: string; bodyHtml: string; fields: Record<string, string> }[] = [
  { name: '일반 정상', template: 'basic', title: '기관 소개', bodyHtml: '<p>본문</p>', fields: {} },
  { name: '일반 빈 본문', template: 'basic', title: '기관 소개', bodyHtml: '<p>&nbsp;</p>', fields: {} },
  { name: '일반 빈 제목·긴 제목', template: 'basic', title: '  ', bodyHtml: '', fields: {} },
  { name: '제목 201자', template: 'basic', title: '가'.repeat(201), bodyHtml: '<p>a</p>', fields: {} },
  { name: '오시는 길 정상', template: 'location', title: '오시는 길', bodyHtml: '', fields: { address: '가상시 1', phone: '000-0000-0000', mapUrl: 'https://map.example.com/a' } },
  { name: '오시는 길 주소 없음', template: 'location', title: '오시는 길', bodyHtml: '', fields: { address: '  ' } },
  { name: '오시는 길 형식 오류', template: 'location', title: '오시는 길', bodyHtml: '', fields: { address: '가', phone: '02)123', mapUrl: 'javascript:alert(1)' } },
  { name: '전화 짧음', template: 'location', title: '오시는 길', bodyHtml: '', fields: { address: '가', phone: '123456' } },
  { name: '지도 주소에 전각 공백', template: 'location', title: '오시는 길', bodyHtml: '', fields: { address: '가', mapUrl: 'https://map.example.com/a\u3000b' } },
  { name: '지도 주소에 줄바꿈 없는 공백', template: 'location', title: '오시는 길', bodyHtml: '', fields: { address: '가', mapUrl: 'https://map.example.com/a\u00a0b' } },
  { name: '주소 501자', template: 'location', title: '오시는 길', bodyHtml: '', fields: { address: '가'.repeat(501) } },
  { name: '사업 목록 빈 본문', template: 'business-index', title: '사업', bodyHtml: '', fields: {} },
  { name: '이미지만 본문', template: 'basic', title: '포스터', bodyHtml: '<p><img src="/files/x" alt="포스터"></p>', fields: {} },
];
const PAGE_CREATE: { name: string; path: string; title: string; template: string }[] = [
  { name: '정상', path: 'about/history', title: '연혁', template: 'basic' },
  { name: '정리(공백·슬래시·대문자)', path: '  /About/History/ ', title: ' 연혁 ', template: 'basic' },
  { name: '빈 값', path: '', title: '', template: '' },
  { name: '4단계', path: 'a/b/c/d', title: '가', template: 'basic' },
  { name: '하이픈으로 끝', path: 'about-', title: '가', template: 'basic' },
  { name: '한글 주소', path: '소개', title: '가', template: 'basic' },
  { name: '예약 첫 단계', path: 'board/notice', title: '가', template: 'basic' },
  { name: '예약 api', path: 'API', title: '가', template: 'basic' },
  { name: '101자', path: 'a'.repeat(101), title: '가', template: 'basic' },
  { name: '오시는 길은 새로 못 만듦', path: 'map', title: '가', template: 'location' },
  { name: '제목 201자', path: 'ok', title: '가'.repeat(201), template: 'basic' },
];

// ---- 메뉴 (menu-validation) — 분류·항목 이름·분류 수 (실제 백엔드 MenuPolicy와 비교)
const grp = (label: string, items: string[] = ['항목']) => ({ id: 'g', label, visible: true, items: items.map((l) => ({ id: 'i', label: l, visible: true, target: { kind: 'board' as const, key: 'notices' } })) });
const MENU: { name: string; groups: ReturnType<typeof grp>[] }[] = [
  { name: '정상', groups: [grp('기관안내', ['기관 소개', '오시는 길'])] },
  { name: '빈 분류·항목 이름', groups: [grp('  ', ['', ' 소개 '])] },
  { name: '21자', groups: [grp('가'.repeat(21), ['나'.repeat(21)])] },
  { name: '20자', groups: [grp('가'.repeat(20), ['나'.repeat(20)])] },
  { name: '분류 8개', groups: Array.from({ length: 8 }, (_, i) => grp(`분류${i}`)) },
  { name: '분류 7개', groups: Array.from({ length: 7 }, (_, i) => grp(`분류${i}`)) },
  { name: '빈 메뉴', groups: [] },
  { name: '항목 없는 분류', groups: [grp('빈 분류', [])] },
];

// ---- 사이트 설정 (settings-validation) — 정리된 입력 → 오류 (실제 백엔드 SettingsPolicy와 비교). 정리(앞뒤 공백·도메인 소문자)는 서버 몫
const SETTINGS_BASE: SiteSettingsInput = {
  name: 'HANUI', logo: null, address: '가상시 1', phone: '000-0000-0000', hours: '평일 09시~18시', fax: '', copyright: '© HANUI',
  identifier: '', sns: [], contentStyle: 'limited', imageImportDomains: ['seoul.go.kr'], passwordMaxAgeDays: 90, passwordExpiryAction: 'notice',
};
const SETTINGS: { name: string; input: Partial<SiteSettingsInput> & Record<string, unknown> }[] = [
  { name: '정상', input: {} },
  { name: '필수 빈 값', input: { name: '', address: ' ', phone: '', copyright: '' } },
  { name: '길이 초과', input: { name: '가'.repeat(41), address: '가'.repeat(101), hours: '가'.repeat(41), copyright: '가'.repeat(101), identifier: '가'.repeat(81) } },
  { name: '길이 딱', input: { name: '가'.repeat(40), address: '가'.repeat(100), hours: '가'.repeat(40), copyright: '가'.repeat(100), identifier: '가'.repeat(80) } },
  { name: '전화·팩스 형식', input: { phone: '02)123-4567', fax: 'abc' } },
  { name: '팩스 빈 값은 됨', input: { fax: '' } },
  { name: '본문 style 정책 모름', input: { contentStyle: 'loose' as never } },
  { name: '도메인 11개', input: { imageImportDomains: Array.from({ length: 11 }, (_, i) => `a${i}.go.kr`) } },
  { name: '도메인 형식(주소)', input: { imageImportDomains: ['https://seoul.go.kr/a'] } },
  { name: '도메인 IPv4·빈 값', input: { imageImportDomains: ['10.0.0.1', ''] } },
  { name: 'SNS 6개', input: { sns: Array.from({ length: 6 }, () => ({ kind: 'blog' as const, url: 'https://blog.example.com' })) } },
  { name: 'SNS 종류·주소', input: { sns: [{ kind: 'tiktok' as never, url: 'https://a.com' }, { kind: 'youtube', url: 'http://youtube.com/x' }] } },
  { name: 'SNS 주소 2049자', input: { sns: [{ kind: 'blog', url: 'https://a.com/' + 'x'.repeat(2035) }] } },
  { name: '비밀번호 주기 범위', input: { passwordMaxAgeDays: 366, passwordExpiryAction: 'lock' as never } },
  { name: '비밀번호 주기 소수', input: { passwordMaxAgeDays: 1.5 } },
  { name: '비밀번호 0일(없음)', input: { passwordMaxAgeDays: 0, passwordExpiryAction: 'force' } },
];

describe('정답 예제 (fixtures)', () => {
  const now = compute();
  it('정리는 멱등 — 정리 결과를 다시 정리해도 같다', () => {
    for (const c of now['html-policy']) expect(sanitizeHtml(c.output, parse, { style: c.style }).html, c.name).toBe(c.output);
  });
  it('표 안 이미지의 검사 위치(path)가 tbody를 지난다 — 브라우저 미리보기와 같은 트리', () => {
    const table = now['html-policy'].find((c) => c.name.startsWith('표 tr'))!;
    expect(table.output).toContain('<tbody><tr>');
    const issues = checkContent(body(table.output.replace(' alt="b"', '')), { isUploadedSrc });
    expect(issues.find((i) => i.rule === 'image-alt-missing')?.path).toEqual(expect.arrayContaining([expect.any(Number)]));
  });
  for (const [name, cases] of Object.entries(now)) {
    it(`${name}.json — 지금 TS 규칙의 결과와 같다`, () => {
      const file = `${DIR}${name}.json`;
      const text = `${JSON.stringify({ about: '입력 → 결과 정답 예제. packages/api/src/fixtures.test.ts가 만든다(UPDATE_FIXTURES=1). 직접 고치지 않는다.', cases }, null, 2)}\n`;
      if (UPDATE) {
        mkdirSync(DIR, { recursive: true });
        writeFileSync(file, text);
      }
      expect(readFileSync(file, 'utf8'), `${name}.json이 규칙과 다릅니다 — UPDATE_FIXTURES=1로 다시 만들고 바뀐 결과를 검토하세요`).toBe(text);
    });
  }
});
