// 사용 설명서 화면 캡처 — 설치한 HANUI CMS를 돌며 설명서에 넣을 화면을 찍는다(images/*.png). 화면이 바뀌면 다시 돌린다.
// 준비: 예시 구성(HANUI_SAMPLE_CONTENT=true)으로 새로 설치하고 첫 관리자 비밀번호를 MANUAL_START_PASSWORD로 둔다(install.sh에서 입력).
// 실행: MANUAL_BASE=http://localhost:8080 MANUAL_START_PASSWORD=... MANUAL_PASSWORD=... node docs/manual/capture.mjs
//   첫 로그인 비밀번호 변경 화면도 찍으므로, 이미 바꿨으면 MANUAL_START_PASSWORD를 비우고 MANUAL_PASSWORD만 준다.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.MANUAL_BASE ?? 'http://localhost:8080';
const START = process.env.MANUAL_START_PASSWORD ?? '';
const PASSWORD = process.env.MANUAL_PASSWORD;
if (!PASSWORD) {
  console.error('MANUAL_PASSWORD를 주세요.');
  process.exit(1);
}
const out = new URL('./images/', import.meta.url);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ko-KR', deviceScaleFactor: 2 });
const page = await context.newPage();
const shots = [];
const settle = async () => {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(400);
};
/** 화면 찍기 — full이면 페이지 전체, locator면 그 영역만 */
const shot = async (name, opts = {}) => {
  await settle();
  const path = new URL(`${name}.png`, out);
  if (opts.locator) await opts.locator.screenshot({ path: path.pathname });
  else await page.screenshot({ path: path.pathname, fullPage: !!opts.full });
  shots.push(name);
  console.log('찍음', name);
};
const go = async (path) => {
  await page.goto(`${BASE}${path}`);
  await settle();
};
/** 로그인한 화면에서 API 호출(쿠키·CSRF는 브라우저 것) */
const api = (method, path, body) =>
  page.evaluate(
    async ({ method, path, body }) => {
      const xsrf = decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) ?? [])[1] ?? '');
      const res = await fetch(path, { method, headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': xsrf }, body: body ? JSON.stringify(body) : undefined });
      return { status: res.status, data: await res.json().catch(() => null) };
    },
    { method, path, body }
  );

// ---- 1. 로그인 · 첫 비밀번호 변경
await go('/admin/login');
await shot('login');
const login = async (pw) => {
  await go('/admin/login');
  await page.getByRole('textbox', { name: '아이디', exact: true }).fill('admin');
  await page.getByRole('textbox', { name: '비밀번호', exact: true }).fill(pw);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'));
  await settle();
};
if (START) {
  await login(START);
  await shot('first-password');
  await page.getByRole('textbox', { name: '현재(임시) 비밀번호' }).fill(START);
  await page.getByRole('textbox', { name: '새 비밀번호', exact: true }).fill(PASSWORD);
  await page.getByRole('textbox', { name: '새 비밀번호 확인' }).fill(PASSWORD);
  await page.getByRole('button', { name: '비밀번호 변경' }).click();
  await page.waitForURL((u) => u.pathname === '/admin/');
} else await login(PASSWORD);
await page.request.get(`${BASE}/api/admin/auth/csrf`);
await go('/admin/');

// ---- 예시 글 (설명서 화면용 — 실제 기관 공지처럼)
const body = (lead) =>
  `<h3>안내 개요</h3><p>${lead}</p><h4>주요 내용</h4><ul><li><p>신청 기간: 2026년 11월 1일(월) ~ 11월 30일(화)</p></li><li><p>신청 방법: 누리집 신청서 작성 또는 방문 접수</p></li></ul><table><caption>일정 안내</caption><tbody><tr><th>구분</th><th>일정</th></tr><tr><td>접수</td><td>11월 1일 ~ 11월 30일</td></tr><tr><td>발표</td><td>12월 15일</td></tr></tbody></table><p>문의: 민원지원과 02-000-0000</p>`;
const existing = (await api('GET', '/api/admin/posts?board=notices')).data?.items ?? [];
if (!existing.some((p) => p.title.includes('주민 교육'))) {
  const posts = [
    ['2026년 하반기 주민 교육 프로그램 참여자 모집', 'HANUI는 지역 주민의 역량을 높이기 위해 하반기 교육 프로그램 참여자를 모집합니다.', true, '일반'],
    ['누리집 개편 안내', '더 쉽고 편리한 이용을 위해 누리집을 새로 단장했습니다.', false, '일반'],
    ['11월 정기 시설 점검에 따른 휴관 안내', '안전한 시설 이용을 위해 정기 점검을 실시합니다.', false, '일반'],
    ['2026년 청년 인턴 채용 공고', '지역 산업을 이끌 청년 인턴을 채용합니다.', false, '채용'],
    ['사무용품 구매 입찰 공고', '사무용품 구매를 위한 입찰을 다음과 같이 공고합니다.', false, '입찰'],
  ];
  for (const [title, lead, pinned, category] of posts.reverse()) {
    const c = await api('POST', '/api/admin/posts', { boardKey: 'notices', category, title, pinned, bodyHtml: body(lead), attachments: [] });
    if (c.status === 201) await api('POST', `/api/admin/posts/${c.data.id}/publish`, { version: c.data.version });
  }
  // 게시 전 검사 화면용 초안 — 대체텍스트 없는 이미지·제목 단계 건너뜀
  await api('POST', '/api/admin/posts', {
    boardKey: 'notices',
    category: '일반',
    title: '행사 사진 안내(작성 중)',
    pinned: false,
    bodyHtml: '<h2>행사 사진</h2><p><img src="https://example.com/photo.jpg"></p><p>자세한 내용은 <a href="/board/notices">여기</a>를 누르세요.</p>',
    attachments: [],
  });
}
const all = (await api('GET', '/api/admin/posts?board=notices')).data.items;
const published = all.find((p) => p.title.includes('주민 교육'));
const draft = all.find((p) => p.title.includes('작성 중'));

// ---- 2. 대시보드 · 게시판
await go('/admin/');
await shot('dashboard');
await go('/admin/boards');
await shot('boards');
await go('/admin/boards/notices/edit');
await shot('board-form');

// ---- 3. 게시글
await go('/admin/posts');
await shot('posts');
await go('/admin/posts/new');
await shot('post-new', { full: true });
await go(`/admin/posts/${published.id}/edit`);
await shot('post-edit', { full: true });
await page.getByRole('tab', { name: 'HTML 소스', exact: true }).click();
await shot('post-html-source', { full: true });
await page.getByRole('tab', { name: '텍스트 수정', exact: true }).click();
await shot('post-text-edit', { full: true });
await go(`/admin/posts/${draft.id}/edit`);
await page.getByRole('button', { name: '검사하기' }).click();
await settle();
await shot('post-check', { locator: page.getByRole('region').filter({ has: page.getByRole('heading', { name: '게시 전 검사' }) }) });
await shot('post-attachments', { locator: page.getByRole('heading', { name: '첨부파일', exact: true }).locator('xpath=../..') });
await go(`/admin/posts/${published.id}/preview`);
await shot('post-preview');
await go('/admin/trash');
await shot('trash');

// ---- 4. 페이지 · 파일 올리기
await go('/admin/pages');
await shot('pages');
const pages = (await api('GET', '/api/admin/pages')).data;
await go(`/admin/pages/${pages.find((p) => p.path === 'about/location').id}/edit`);
await shot('page-location', { full: true });
await go('/admin/pages/new');
await shot('page-new');
await go('/admin/pages/import');
await shot('page-import');

// ---- 5. 메뉴 · 사이트 설정 · 본문 CSS
await go('/admin/menus');
await shot('menus', { full: true });
await go('/admin/settings');
await shot('settings', { full: true });
await go('/admin/site-css');
await shot('site-css');

// ---- 6. 계정 · 변경 기록 · 내 계정
await go('/admin/users');
await shot('users');
await go('/admin/users/new');
await shot('user-new');
await go('/admin/audit');
await shot('audit');
await go('/admin/account');
await shot('account');

// ---- 7. 공개 홈페이지
await go('/');
await shot('public-home');
await go('/board/notices');
await shot('public-board');
await go(`/board/notices/${published.id}`);
await shot('public-post', { full: true });

await browser.close();
console.log(`화면 ${shots.length}개: ${shots.join(', ')}`);
