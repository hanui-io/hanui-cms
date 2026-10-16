// 부하 시험용 데이터 넣기 — 설치한 HANUI CMS(Docker 등)에 API로 넣는다(본문 정리·게시 전 검사를 실제로 거친다).
// 사용: PERF_BASE=http://localhost:8080 PERF_ADMIN_PASSWORD=... PERF_EDITOR_PASSWORD=... node perf/seed.mjs
//   PERF_POSTS(기본 3000): 시험 게시판(perf)에 둘 게시글 수 — 이미 있는 만큼은 건너뛴다
//   PERF_EDITORS(기본 10): 관리자 부하용 담당자 계정 수(perf01…) — 같은 계정으로 다시 로그인하면 앞 세션이 끊기므로 사용자마다 계정 하나
// 로그인은 관리자 1번 + 새 담당자마다 2번(임시 비밀번호 → 변경). 백엔드 IP 로그인 제한(10분 60번) 안에서 돈다.
const BASE = process.env.PERF_BASE ?? 'http://localhost:8080';
const ADMIN = process.env.PERF_ADMIN ?? 'admin';
const ADMIN_PASSWORD = process.env.PERF_ADMIN_PASSWORD;
const EDITOR_PASSWORD = process.env.PERF_EDITOR_PASSWORD;
const POSTS = Number(process.env.PERF_POSTS ?? 3000);
const EDITORS = Number(process.env.PERF_EDITORS ?? 10);
const BOARD = 'perf';
const PAGE_PATH = 'perf/guide';
if (!ADMIN_PASSWORD || !EDITOR_PASSWORD) {
  console.error('PERF_ADMIN_PASSWORD·PERF_EDITOR_PASSWORD를 주세요 (담당자 비밀번호는 규칙: 영문·숫자·특수문자 중 3종류 8자 이상).');
  process.exit(1);
}

/** 세션 쿠키 + CSRF(X-XSRF-TOKEN) 클라이언트 */
const session = () => {
  const jar = new Map();
  const keep = (res) => {
    for (const line of res.headers.getSetCookie()) {
      const pair = line.split(';')[0];
      const i = pair.indexOf('=');
      const value = pair.slice(i + 1).trim();
      if (value) jar.set(pair.slice(0, i).trim(), value);
      else jar.delete(pair.slice(0, i).trim());
    }
  };
  const cookie = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  const send = async (method, path, body) => {
    if (method !== 'GET' && !jar.has('XSRF-TOKEN')) keep(await fetch(`${BASE}/api/admin/auth/csrf`, { headers: { Cookie: cookie() } }));
    const headers = { Accept: 'application/json', Cookie: cookie() };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET') headers['X-XSRF-TOKEN'] = decodeURIComponent(jar.get('XSRF-TOKEN') ?? '');
    const res = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    keep(res);
    const text = await res.text();
    const data = text ? JSON.parse(text) : undefined;
    return { status: res.status, data };
  };
  const login = async (username, password) => {
    const r = await send('POST', '/api/admin/auth/login', { username, password });
    if (r.status !== 200) throw new Error(`${username} 로그인 실패 ${r.status} ${r.data?.message ?? ''}`);
    await send('GET', '/api/admin/auth/csrf'); // 로그인하면 토큰이 바뀐다
    return r.data;
  };
  return { send, login };
};

const must = (r, what) => {
  if (r.status >= 300) throw new Error(`${what} 실패 ${r.status} ${JSON.stringify(r.data).slice(0, 300)}`);
  return r.data;
};

/** 기관 공지 같은 본문 (약 2KB) — 제목 단계·목록·표 머리글을 지켜 게시 전 검사를 통과한다 */
const bodyHtml = (n) => `
<h3>${n}번 안내 개요</h3>
<p>한울진흥원은 지역 주민의 편의를 위해 ${n}번째 안내 사항을 다음과 같이 알려 드립니다. 자세한 내용은 아래를 확인하시고, 문의 사항은 담당 부서로 연락해 주시기 바랍니다.</p>
<p>이 안내는 부하 시험을 위해 만든 예시 글입니다. 실제 기관 공지와 비슷한 길이와 구성으로 작성했습니다. 문단은 여러 줄로 이루어져 있으며 목록과 표를 포함합니다.</p>
<h4>주요 내용</h4>
<ul><li>신청 기간: 2026년 11월 1일부터 11월 30일까지</li><li>신청 방법: 누리집 또는 방문 접수</li><li>제출 서류: 신청서 1부, 신분증 사본 1부</li></ul>
<table><caption>${n}번 안내 일정</caption><thead><tr><th scope="col">구분</th><th scope="col">일정</th><th scope="col">비고</th></tr></thead>
<tbody><tr><td>접수</td><td>11월 1일 ~ 11월 30일</td><td>평일 09:00 ~ 18:00</td></tr><tr><td>심사</td><td>12월 1일 ~ 12월 10일</td><td>서류 심사</td></tr><tr><td>발표</td><td>12월 15일</td><td>누리집 게시</td></tr></tbody></table>
<p>문의: 민원지원과 (02-000-0000)</p>`;

/** 동시에 n개씩 */
const pool = async (count, size, task) => {
  let next = 0;
  let done = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < count) {
        const i = next++;
        await task(i);
        if (++done % 200 === 0) console.log(`  ${done}/${count}`);
      }
    })
  );
};

const admin = session();
await admin.login(ADMIN, ADMIN_PASSWORD);
console.log(`[seed] ${BASE} — 관리자 로그인`);

// 1) 시험 게시판
const boards = must(await admin.send('GET', '/api/admin/boards'), '게시판 목록');
if (!boards.some((b) => b.key === BOARD)) {
  must(await admin.send('POST', '/api/admin/boards', { key: BOARD, name: '보도자료', listSize: 10, categories: ['보도', '해명'] }), '게시판 추가');
  console.log('[seed] 게시판 perf(보도자료) 추가');
}

// 2) 시험 페이지(게시)
const pages = must(await admin.send('GET', '/api/admin/pages'), '페이지 목록');
let page = pages.find((p) => p.path === PAGE_PATH);
if (!page) page = must(await admin.send('POST', '/api/admin/pages', { path: PAGE_PATH, title: '이용 안내', template: 'basic' }), '페이지 추가');
if (page.status !== 'published') {
  const full = must(await admin.send('GET', `/api/admin/pages/${page.id}`), '페이지 조회');
  const saved = must(await admin.send('PUT', `/api/admin/pages/${page.id}`, { title: '이용 안내', bodyHtml: bodyHtml(0), attachments: [], fields: {}, version: full.version }), '페이지 저장');
  must(await admin.send('POST', `/api/admin/pages/${page.id}/publish`, { version: saved.version }), '페이지 게시');
  console.log(`[seed] 페이지 /${PAGE_PATH} 게시`);
}

// 3) 메뉴 (공개 화면이 요청마다 읽는다)
const menu = must(await admin.send('GET', '/api/admin/menu'), '메뉴');
if (!menu.groups.some((g) => g.items.some((i) => i.target.kind === 'board' && i.target.key === BOARD))) {
  const groups = [
    ...menu.groups,
    { id: 'perf-news', label: '보도·공지', visible: true, items: [
      // 설치마다 공지 게시판 주소가 다를 수 있어(notice·notices) 있는 것만 건다
      ...['notice', 'notices']
        .filter((key) => boards.some((b) => b.key === key))
        .slice(0, 1)
        .map((key) => ({ id: 'perf-notice', label: '공지사항', visible: true, target: { kind: 'board', key } })),
      { id: 'perf-press', label: '보도자료', visible: true, target: { kind: 'board', key: BOARD } },
    ] },
    { id: 'perf-about', label: '기관안내', visible: true, items: [{ id: 'perf-guide', label: '이용 안내', visible: true, target: { kind: 'page', path: PAGE_PATH } }] },
  ]
    .filter((g, i, all) => all.findIndex((o) => o.id === g.id) === i)
    // 이미 메뉴에 걸린 게시판·페이지는 다시 걸지 않는다(같은 대상 두 번은 거부됨)
    .map((g) => (menu.groups.some((m) => m.id === g.id) ? g : { ...g, items: g.items.filter((it) => !menu.groups.some((m) => m.items.some((o) => JSON.stringify(o.target) === JSON.stringify(it.target)))) }));
  must(await admin.send('PUT', '/api/admin/menu', { groups, version: menu.version }), '메뉴 저장');
  console.log('[seed] 메뉴에 알림마당·기관안내 추가');
}

// 4) 게시글 — 게시본으로 PERF_POSTS개
const existing = (await (await fetch(`${BASE}/api/public/boards/${BOARD}/posts?size=1`)).json()).total ?? 0;
const toMake = Math.max(0, POSTS - existing);
console.log(`[seed] 게시글: 이미 ${existing}건, ${toMake}건 추가`);
const started = Date.now();
await pool(toMake, 8, async (i) => {
  const n = existing + i + 1;
  const created = must(
    await admin.send('POST', '/api/admin/posts', { boardKey: BOARD, category: n % 5 === 0 ? '해명' : '보도', title: `[보도] 부하 시험 예시 글 ${n}`, pinned: n <= 3, bodyHtml: bodyHtml(n), attachments: [] }),
    `글 ${n} 작성`
  );
  must(await admin.send('POST', `/api/admin/posts/${created.id}/publish`, { version: created.version }), `글 ${n} 게시`);
});
if (toMake) console.log(`[seed] 게시글 ${toMake}건 ${((Date.now() - started) / 1000).toFixed(0)}초`);

// 5) 담당자 계정 perf01… + 각자 편집할 초안 글
const users = must(await admin.send('GET', '/api/admin/users'), '계정 목록');
for (let i = 1; i <= EDITORS; i++) {
  const username = `perf${String(i).padStart(2, '0')}`;
  if (users.some((u) => u.username === username)) continue;
  const issued = must(await admin.send('POST', '/api/admin/users', { username, name: `부하${i}`, role: 'editor' }), `${username} 발급`);
  const editor = session();
  await editor.login(username, issued.temporaryPassword);
  must(await editor.send('POST', '/api/admin/account/password', { currentPassword: issued.temporaryPassword, newPassword: EDITOR_PASSWORD }), `${username} 비밀번호 변경`);
  await editor.send('GET', '/api/admin/auth/csrf');
  must(await editor.send('POST', '/api/admin/posts', { boardKey: BOARD, category: '보도', title: `부하 시험 편집용 ${username}`, pinned: false, bodyHtml: bodyHtml(i), attachments: [] }), `${username} 편집용 글`);
  console.log(`[seed] 담당자 ${username} 준비`);
}
console.log('[seed] 완료');
