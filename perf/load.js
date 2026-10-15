// 부하 시험 (k6) — 공개 방문자와 콘텐츠 담당자가 함께 쓰는 상황.
// 준비: node perf/seed.mjs (시험 게시판 perf·게시글·담당자 perf01…)
// 실행: k6 run -e PERF_BASE=http://localhost:8080 -e PERF_EDITOR_PASSWORD=... perf/load.js
//   PERF_PUBLIC_VUS(기본 100): 동시 방문자 수, PERF_HOLD(기본 4m): 최대 인원 유지 시간, PERF_ADMIN_VUS(기본 10, 최대 seed의 PERF_EDITORS)
//   PERF_THINK(기본 1): 방문자가 다음 화면으로 가기 전 쉬는 시간 배수(0이면 쉬지 않음 — 한계 찾기용)
// 결과 기준(thresholds)은 docs/performance.md의 목표와 같다.
import http from 'k6/http';
import { check, group, sleep } from 'k6';
import exec from 'k6/execution';
import { Rate } from 'k6/metrics';

const BASE = __ENV.PERF_BASE || 'http://localhost:8080';
const EDITOR_PASSWORD = __ENV.PERF_EDITOR_PASSWORD;
const PUBLIC_VUS = Number(__ENV.PERF_PUBLIC_VUS || 100);
const ADMIN_VUS = Number(__ENV.PERF_ADMIN_VUS || 10);
const HOLD = __ENV.PERF_HOLD || '4m';
const THINK = Number(__ENV.PERF_THINK ?? 1);
const BOARD = 'perf';

const failures = new Rate('failed_checks');

export const options = {
  scenarios: {
    visitors: {
      executor: 'ramping-vus',
      exec: 'visitor',
      startVUs: 0,
      stages: [
        { duration: '1m', target: PUBLIC_VUS },
        { duration: HOLD, target: PUBLIC_VUS },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '10s',
    },
    editors: {
      executor: 'constant-vus',
      exec: 'editor',
      vus: ADMIN_VUS,
      duration: `${60 + parseDuration(HOLD) + 30}s`,
      startTime: '0s',
    },
  },
  thresholds: {
    'http_req_duration{kind:public}': ['p(95)<1000'],
    'http_req_duration{kind:admin-read}': ['p(95)<2000'],
    'http_req_duration{kind:admin-write}': ['p(95)<3000'],
    http_req_failed: ['rate<0.01'],
    failed_checks: ['rate<0.01'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  // 담당자는 로그인 세션(쿠키)을 계속 쓴다 — k6는 기본으로 반복마다 쿠키를 지운다
  noCookiesReset: true,
};

function parseDuration(text) {
  const m = String(text).match(/^(\d+)(s|m)$/);
  return m ? Number(m[1]) * (m[2] === 'm' ? 60 : 1) : 240;
}

const think = (min, max) => THINK && sleep(THINK * (min + Math.random() * (max - min)));

/** 공개 게시글 번호 목록 (처음 몇 쪽에서 모아 둔다) */
export function setup() {
  const ids = [];
  for (let page = 1; page <= 30; page++) {
    const res = http.get(`${BASE}/api/public/boards/${BOARD}/posts?page=${page * 7}&size=50`);
    for (const p of res.json('items') || []) ids.push(p.id);
  }
  const total = http.get(`${BASE}/api/public/boards/${BOARD}/posts?size=1`).json('totalPages');
  if (!ids.length) throw new Error('시험 게시글이 없습니다. node perf/seed.mjs를 먼저 실행하세요.');
  // 처음 방문자가 받는 화면 파일(JS·CSS) — 홈 HTML에서 찾는다
  const home = http.get(`${BASE}/`).body || '';
  const assets = [...new Set([...home.matchAll(/(?:href|src)="(\/_nuxt\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]))].slice(0, 12);
  return { ids, listPages: Math.max(1, Math.floor((total || 10) / 10)), assets };
}

const page = (name, url) => {
  const res = http.get(url, { tags: { kind: 'public', name } });
  failures.add(!check(res, { [`${name} 200`]: (r) => r.status === 200 }));
  return res;
};

/** 공개 방문자 — 홈 → 게시판 목록(아무 쪽) → 글 → 이용 안내 페이지, 처음 한 번은 화면 파일도 받는다 */
export function visitor(data) {
  if (exec.vu.iterationInScenario === 0) {
    for (const a of data.assets) http.get(`${BASE}${a}`, { tags: { kind: 'asset', name: 'asset' } });
  }
  group('방문자', () => {
    page('홈', `${BASE}/`);
    think(1, 3);
    const p = 1 + Math.floor(Math.random() ** 2 * data.listPages); // 앞쪽 목록을 더 많이 본다
    page('게시판 목록', `${BASE}/board/${BOARD}?page=${p}`);
    think(1, 3);
    const id = data.ids[Math.floor(Math.random() * data.ids.length)];
    page('글 보기', `${BASE}/board/${BOARD}/${id}`);
    think(1, 3);
    if (Math.random() < 0.3) {
      page('페이지', `${BASE}/perf/guide`);
      think(1, 3);
    }
  });
}

// ---- 콘텐츠 담당자 — 계정마다 한 명(같은 계정으로 다시 로그인하면 앞 세션이 끊긴다)
let me = null;

const xsrf = () => {
  const c = http.cookieJar().cookiesForURL(BASE)['XSRF-TOKEN'];
  return c && c.length ? decodeURIComponent(c[0]) : '';
};
const api = (method, path, body, kind, name) => {
  const params = { headers: { Accept: 'application/json' }, tags: { kind, name } };
  if (body !== undefined) params.headers['Content-Type'] = 'application/json';
  if (method !== 'GET') params.headers['X-XSRF-TOKEN'] = xsrf();
  return http.request(method, `${BASE}${path}`, body === undefined ? null : JSON.stringify(body), params);
};

const signIn = () => {
  const n = (exec.scenario.iterationInTest % ADMIN_VUS) + 1;
  const username = `perf${String(n).padStart(2, '0')}`;
  api('GET', '/api/admin/auth/csrf', undefined, 'admin-login', 'csrf');
  const res = api('POST', '/api/admin/auth/login', { username, password: EDITOR_PASSWORD }, 'admin-login', '로그인');
  if (!check(res, { '로그인 200': (r) => r.status === 200 })) {
    failures.add(true);
    exec.test.abort(`${username} 로그인 실패 ${res.status} — perf/seed.mjs의 PERF_EDITOR_PASSWORD와 같은지 확인`);
  }
  api('GET', '/api/admin/auth/csrf', undefined, 'admin-login', 'csrf');
  const list = api('GET', `/api/admin/posts?board=${BOARD}&q=${encodeURIComponent(`편집용 ${username}`)}`, undefined, 'admin-read', '내 글 찾기');
  const mine = (list.json('items') || [])[0];
  if (!mine) exec.test.abort(`${username}의 편집용 글이 없습니다 — perf/seed.mjs를 다시 실행하세요`);
  me = { username, postId: mine.id };
};

export function editor() {
  if (!me) signIn();
  group('담당자', () => {
    const recent = api('GET', '/api/admin/posts/recent', undefined, 'admin-read', '대시보드 최근 글');
    failures.add(!check(recent, { '최근 글 200': (r) => r.status === 200 }));
    const p = 1 + Math.floor(Math.random() * 20);
    const list = api('GET', `/api/admin/posts?board=${BOARD}&page=${p}`, undefined, 'admin-read', '게시글 목록');
    failures.add(!check(list, { '목록 200': (r) => r.status === 200 }));
    think(1, 2);
    const post = api('GET', `/api/admin/posts/${me.postId}`, undefined, 'admin-read', '글 열기');
    failures.add(!check(post, { '글 열기 200': (r) => r.status === 200 }));
    think(2, 4);
    const draft = post.json();
    const saved = api(
      'PUT',
      `/api/admin/posts/${me.postId}`,
      {
        category: draft.category,
        title: `부하 시험 편집용 ${me.username}`,
        pinned: false,
        bodyHtml: `${draft.bodyHtml.replace(/<p>저장 \d+<\/p>$/, '')}<p>저장 ${exec.vu.iterationInScenario}</p>`,
        attachments: [],
        version: draft.version,
      },
      'admin-write',
      '초안 저장'
    );
    failures.add(!check(saved, { '저장 200': (r) => r.status === 200 }));
    think(2, 4);
  });
}
