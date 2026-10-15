/**
 * mock ↔ 실제 백엔드 대조 시험 — 같은 요청(특히 비정상 입력)을 두 서버에 보내 상태 코드·오류 코드·오류 칸이 같은지 본다.
 * 화면은 mock으로 만들고 운영은 백엔드로 돌기 때문에, 둘이 다르게 답하면 화면이 운영에서 다르게 동작한다(GS 결함).
 * 백엔드를 띄운 뒤에만 돈다: pnpm contract:parity — 로그인은 역할마다 한 번(백엔드 IP 로그인 제한 10분 60번) (CONTRACT_BACKEND_URL, 기본 http://localhost:4020 — 개발용 계정 admin·editor 필요)
 * mock은 이 시험이 4997 포트에 새로 띄운다(파일 저장 없음).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const BACKEND = process.env.CONTRACT_BACKEND_URL;
const MOCK_PORT = 4997;
const MOCK = `http://localhost:${MOCK_PORT}`;
const root = fileURLToPath(new URL('..', import.meta.url));

type Res = { status: number; data: any };
interface Side {
  name: 'mock' | 'backend';
  send: (method: string, path: string, body?: unknown, raw?: string) => Promise<Res>;
}

/** 관찰 결과에서 비교할 것: 상태 코드, 오류 code, 오류 칸 이름(정렬) */
const shape = (r: Res) => {
  const d = r.data && typeof r.data === 'object' && !Array.isArray(r.data) ? r.data : {};
  return {
    status: r.status,
    ...(r.status >= 400 && d.code ? { code: d.code } : {}),
    ...(r.status >= 400 && d.fieldErrors ? { fields: Object.keys(d.fieldErrors).sort().join(',') } : {}),
  };
};

const parse = async (res: Response): Promise<Res> => {
  const text = await res.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = text.slice(0, 80);
  }
  return { status: res.status, data };
};

/** mock: 로그인 응답 token을 Bearer로 */
const mockSide = async (user: string, password: string): Promise<Side> => {
  const login = await fetch(`${MOCK}/api/admin/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: user, password }) });
  const { token } = (await login.json()) as { token: string };
  return {
    name: 'mock',
    send: async (method, path, body, raw) => {
      const headers: Record<string, string> = { Accept: 'application/json', Authorization: `Bearer ${token}` };
      if (body !== undefined || raw !== undefined) headers['Content-Type'] = 'application/json';
      return parse(await fetch(`${MOCK}${path}`, { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) }));
    },
  };
};

/** 백엔드: 세션 쿠키 + XSRF-TOKEN 쿠키를 X-XSRF-TOKEN 헤더로 */
const backendSide = async (user: string, password: string): Promise<Side> => {
  const jar = new Map<string, string>();
  const keep = (res: Response) => {
    for (const line of res.headers.getSetCookie()) {
      const pair = line.split(';')[0]!;
      const i = pair.indexOf('=');
      const value = pair.slice(i + 1).trim();
      if (value) jar.set(pair.slice(0, i).trim(), value);
      else jar.delete(pair.slice(0, i).trim());
    }
  };
  const cookie = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  const send: Side['send'] = async (method, path, body, raw) => {
    if (method !== 'GET' && !jar.has('XSRF-TOKEN')) keep(await fetch(`${BACKEND}/api/admin/auth/csrf`, { headers: { Cookie: cookie() } }));
    const headers: Record<string, string> = { Accept: 'application/json', Cookie: cookie() };
    if (body !== undefined || raw !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET') headers['X-XSRF-TOKEN'] = decodeURIComponent(jar.get('XSRF-TOKEN') ?? '');
    const res = await fetch(`${BACKEND}${path}`, { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
    keep(res);
    return parse(res);
  };
  const login = await send('POST', '/api/admin/auth/login', { username: user, password });
  if (login.status !== 200) throw new Error(`백엔드 ${user} 로그인 실패 ${login.status} — 개발용 계정(hanui.dev-accounts=true)으로 띄웠는지 확인`);
  await send('GET', '/api/admin/auth/csrf'); // 로그인하면 토큰이 바뀐다
  return { name: 'backend', send };
};

type Observe = (label: string, res: Res) => void;
type Scenario = (admin: Side, editor: Side, see: Observe) => Promise<void>;

const uniq = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** 시나리오 — 두 서버에 같은 순서로 돈다. 만든 대상의 id·version은 각 서버 응답에서 받아 쓴다 */
const scenarios: Record<string, Scenario> = {
  async 게시판(admin, editor, see) {
    const key = uniq().slice(0, 20);
    see('잘못된 칸 모두', await admin.send('POST', '/api/admin/boards', { key: 'X', name: '', listSize: 7, categories: [] }));
    see('칸 빠짐', await admin.send('POST', '/api/admin/boards', {}));
    see('목록 수 글자', await admin.send('POST', '/api/admin/boards', { key, name: '가', listSize: '10', categories: [] }));
    see('분류 배열 아님', await admin.send('POST', '/api/admin/boards', { key, name: '가', listSize: 10, categories: 'a' }));
    see('분류 숫자 섞임', await admin.send('POST', '/api/admin/boards', { key, name: '가', listSize: 10, categories: [1] }));
    see('분류 겹침', await admin.send('POST', '/api/admin/boards', { key, name: '가', listSize: 10, categories: ['a', 'a'] }));
    see('본문 배열', await admin.send('POST', '/api/admin/boards', [1]));
    see('추가', await admin.send('POST', '/api/admin/boards', { key, name: '대조', listSize: 10, categories: [] }));
    see('중복', await admin.send('POST', '/api/admin/boards', { key, name: '대조', listSize: 10, categories: [] }));
    see('중복+잘못된 이름', await admin.send('POST', '/api/admin/boards', { key, name: '', listSize: 10, categories: [] }));
    see('없는 게시판 조회', await admin.send('GET', '/api/admin/boards/zzzz-none'));
    see('이상한 주소 조회', await admin.send('GET', '/api/admin/boards/A%20B'));
    see('없는 게시판 수정', await admin.send('PUT', '/api/admin/boards/zzzz-none', { name: 'x', listSize: 10, categories: [] }));
    see('수정 잘못된 값', await admin.send('PUT', `/api/admin/boards/${key}`, { name: '', listSize: 99, categories: [] }));
    see('담당자 추가', await editor.send('POST', '/api/admin/boards', { key: `${key}e`, name: 'x', listSize: 10, categories: [] }));
    see('담당자 잘못된 값으로 수정', await editor.send('PUT', `/api/admin/boards/${key}`, { name: '' }));
  },

  async 게시글(admin, editor, see) {
    see('게시판 빠짐', await admin.send('POST', '/api/admin/posts', { title: '가', pinned: false, bodyHtml: '', attachments: [] }));
    see('없는 게시판', await admin.send('POST', '/api/admin/posts', { boardKey: 'zzzz-none', title: '가', pinned: false, bodyHtml: '', attachments: [] }));
    see('제목 201자', await admin.send('POST', '/api/admin/posts', { boardKey: 'notices', title: '가'.repeat(201), pinned: false, bodyHtml: '', attachments: [] }));
    see('제목 빈칸', await admin.send('POST', '/api/admin/posts', { boardKey: 'notices', title: '  ', pinned: false, bodyHtml: '', attachments: [] }));
    see('본문 숫자', await admin.send('POST', '/api/admin/posts', { boardKey: 'notices', title: '가', pinned: false, bodyHtml: 5, attachments: [] }));
    see('고정 글자', await admin.send('POST', '/api/admin/posts', { boardKey: 'notices', title: '가', pinned: 'yes', bodyHtml: '', attachments: [] }));
    see('첨부 배열 아님', await admin.send('POST', '/api/admin/posts', { boardKey: 'notices', title: '가', pinned: false, bodyHtml: '', attachments: 'x' }));
    see('없는 첨부', await admin.send('POST', '/api/admin/posts', { boardKey: 'notices', title: '가', pinned: false, bodyHtml: '', attachments: [{ id: 'up-none' }] }));
    see('없는 분류', await admin.send('POST', '/api/admin/posts', { boardKey: 'notices', category: '없는분류', title: '가', pinned: false, bodyHtml: '', attachments: [] }));
    const created = await admin.send('POST', '/api/admin/posts', { boardKey: 'notices', title: '대조 글', pinned: false, bodyHtml: '<p>본문</p>', attachments: [] });
    see('작성', created);
    const { id, version } = created.data ?? {};
    see('저장 version 빠짐', await admin.send('PUT', `/api/admin/posts/${id}`, { title: '가', pinned: false, bodyHtml: '', attachments: [] }));
    see('저장 version 글자', await admin.send('PUT', `/api/admin/posts/${id}`, { title: '가', pinned: false, bodyHtml: '', attachments: [], version: 'x' }));
    see('저장 version 옛값', await admin.send('PUT', `/api/admin/posts/${id}`, { title: '가', pinned: false, bodyHtml: '', attachments: [], version: version - 1 }));
    see('저장 옛 version+잘못된 제목', await admin.send('PUT', `/api/admin/posts/${id}`, { title: '', pinned: false, bodyHtml: '', attachments: [], version: version - 1 }));
    see('저장 잘못된 제목', await admin.send('PUT', `/api/admin/posts/${id}`, { title: '', pinned: false, bodyHtml: '', attachments: [], version }));
    see('없는 글 저장', await admin.send('PUT', '/api/admin/posts/99999999', { title: '가', pinned: false, bodyHtml: '', attachments: [], version: 1 }));
    see('글 번호 글자', await admin.send('GET', '/api/admin/posts/abc'));
    see('없는 글', await admin.send('GET', '/api/admin/posts/99999999'));
    see('없는 동작', await admin.send('POST', `/api/admin/posts/${id}/explode`, { version }));
    see('동작 version 빠짐', await admin.send('POST', `/api/admin/posts/${id}/publish`, {}));
    see('초안을 되살리기', await admin.send('POST', `/api/admin/posts/${id}/restore`, { version }));
    see('초안을 내리기', await admin.send('POST', `/api/admin/posts/${id}/unpublish`, { version }));
    see('목록 상태 이상', await admin.send('GET', '/api/admin/posts?status=bogus'));
    see('목록 페이지 0', await admin.send('GET', '/api/admin/posts?page=0'));
    see('목록 페이지 글자', await admin.send('GET', '/api/admin/posts?page=x'));
    see('목록 크기 51', await admin.send('GET', '/api/admin/posts?size=51'));
    see('목록 검색어 101자', await admin.send('GET', `/api/admin/posts?q=${'가'.repeat(101)}`));
    see('목록 없는 게시판', await admin.send('GET', '/api/admin/posts?board=zzzz-none'));
    see('담당자 휴지통', await editor.send('POST', `/api/admin/posts/${id}/trash`, { version }));
    see('공개 없는 게시판', await admin.send('GET', '/api/public/boards/zzzz-none/posts'));
    see('공개 초안 글', await admin.send('GET', `/api/public/boards/notices/posts/${id}`));
    see('공개 페이지 0', await admin.send('GET', '/api/public/boards/notices/posts?page=0'));
    see('공개 분류 없는 값', await admin.send('GET', '/api/public/boards/notices/posts?category=없는분류'));
  },

  async 페이지(admin, _e, see) {
    const path = uniq();
    see('주소 이상', await admin.send('POST', '/api/admin/pages', { path: '../x', title: '가', template: 'basic' }));
    see('템플릿 없음', await admin.send('POST', '/api/admin/pages', { path, title: '가', template: 'nope' }));
    see('칸 빠짐', await admin.send('POST', '/api/admin/pages', {}));
    const created = await admin.send('POST', '/api/admin/pages', { path, title: '대조 페이지', template: 'basic' });
    see('추가', created);
    see('중복', await admin.send('POST', '/api/admin/pages', { path, title: '가', template: 'basic' }));
    const { id, version } = created.data ?? {};
    see('저장 version 빠짐', await admin.send('PUT', `/api/admin/pages/${id}`, { title: '가', bodyHtml: '', attachments: [], fields: {} }));
    see('저장 필드 객체 겹침', await admin.send('PUT', `/api/admin/pages/${id}`, { title: '가', bodyHtml: '', attachments: [], fields: { a: { b: 1 } }, version }));
    see('저장 필드 배열', await admin.send('PUT', `/api/admin/pages/${id}`, { title: '가', bodyHtml: '', attachments: [], fields: [], version }));
    see('저장 제목 빈칸', await admin.send('PUT', `/api/admin/pages/${id}`, { title: '', bodyHtml: '', attachments: [], fields: {}, version }));
    see('없는 페이지', await admin.send('GET', '/api/admin/pages/99999999'));
    see('목록 상태 이상', await admin.send('GET', '/api/admin/pages?status=bogus'));
    see('초안 되살리기', await admin.send('POST', `/api/admin/pages/${id}/restore`, { version }));
    see('공개 주소 빠짐', await admin.send('GET', '/api/public/pages'));
    see('공개 초안', await admin.send('GET', `/api/public/pages?path=${path}`));
  },

  async 메뉴(admin, editor, see) {
    const menu = await admin.send('GET', '/api/admin/menu');
    see('조회', menu);
    const { groups, version } = menu.data ?? {};
    see('version 빠짐', await admin.send('PUT', '/api/admin/menu', { groups }));
    see('분류 배열 아님', await admin.send('PUT', '/api/admin/menu', { groups: 'x', version }));
    see('분류 8개', await admin.send('PUT', '/api/admin/menu', { groups: Array.from({ length: 8 }, (_, i) => ({ id: `g${i}`, label: `분류${i}`, items: [] })), version }));
    see('분류 이름 빈칸', await admin.send('PUT', '/api/admin/menu', { groups: [{ id: 'g1', label: '', items: [] }], version }));
    see('옛 version', await admin.send('PUT', '/api/admin/menu', { groups, version: version - 1 }));
    see('담당자 저장', await editor.send('PUT', '/api/admin/menu', { groups, version }));
    // id 형식이 이상하거나 겹치면 서버가 새로 붙인다 — 붙인 결과의 모양(그대로·g-/i-로 새로)을 비교
    // 같은 대상을 두 번 걸면 거부되므로 지금 메뉴의 서로 다른 대상 4개를 쓴다
    const t = (groups ?? []).flatMap((g: any) => g.items.map((i: any) => i.target)).slice(0, 4);
    const odd = [
      { id: 'bad id!', label: '대조1', items: [{ id: 'dup', label: '항목1', target: t[0] }, { id: 'dup', label: '항목2', target: t[1] }, { label: '항목3', target: t[2] }] },
      { id: 'bad id!', label: '대조2', items: [] },
      { id: 'keep-me', label: '대조3', items: [{ id: 'keep-item', label: '항목4', target: t[3] }] },
    ];
    const saved = await admin.send('PUT', '/api/admin/menu', { groups: odd, version });
    const idShape = (id: string, sent: string | undefined) => (id === sent ? '그대로' : /^[gi]-[0-9a-f]{8}$/.test(id) ? `${id[0]}-새로` : `이상:${id}`);
    see(
      `id 정리 ${JSON.stringify(
        (saved.data?.groups ?? []).map((g: any, gi: number) => [idShape(g.id, odd[gi]?.id), ...g.items.map((it: any, ii: number) => idShape(it.id, odd[gi]?.items[ii]?.id))])
      )}`,
      saved
    );
    // 되돌려 둔다 (다음 실행·개발 화면에 영향 없게)
    if (saved.status === 200) await admin.send('PUT', '/api/admin/menu', { groups, version: saved.data.version });
  },

  async 설정(admin, editor, see) {
    const current = await admin.send('GET', '/api/admin/settings');
    see('조회', current);
    const { updatedAt: _u, updatedBy: _b, ...input } = current.data ?? {};
    const body = { ...input, logo: input.logo ? { id: input.logo.id } : null };
    const { version: _v, ...noVersion } = body;
    see('version 빠짐', await admin.send('PUT', '/api/admin/settings', noVersion));
    see('이름 빈칸', await admin.send('PUT', '/api/admin/settings', { ...body, name: '' }));
    see('이름 숫자', await admin.send('PUT', '/api/admin/settings', { ...body, name: 5 }));
    see('없는 로고', await admin.send('PUT', '/api/admin/settings', { ...body, logo: { id: 'up-none' } }));
    see('비밀번호 기간 이상', await admin.send('PUT', '/api/admin/settings', { ...body, passwordMaxAgeDays: -1 }));
    see('옛 version+이름 빈칸', await admin.send('PUT', '/api/admin/settings', { ...body, version: body.version - 1, name: '' }));
    see('담당자 조회', await editor.send('GET', '/api/admin/settings'));
  },

  async 본문CSS(admin, _e, see) {
    const state = await admin.send('GET', '/api/admin/site-css');
    const version = state.data?.version;
    see('version 빠짐', await admin.send('PUT', '/api/admin/site-css', { sources: [], remBase: 16, wrapper: '', assets: {} }));
    see('sources 배열 아님', await admin.send('PUT', '/api/admin/site-css', { sources: 'x', remBase: 16, wrapper: '', assets: {}, version }));
    see('remBase 0', await admin.send('PUT', '/api/admin/site-css', { sources: [], remBase: 0, wrapper: '', assets: {}, version }));
    see('wrapper 이상', await admin.send('PUT', '/api/admin/site-css', { sources: [], remBase: 16, wrapper: '}{', assets: {}, version }));
    see('되돌리기 target 빠짐', await admin.send('POST', '/api/admin/site-css/restore', { version }));
    see('되돌리기 없는 target', await admin.send('POST', '/api/admin/site-css/restore', { target: 99999, version }));
  },

  async 계정(admin, editor, see) {
    see('아이디 이상', await admin.send('POST', '/api/admin/users', { username: 'A!', name: '가', role: 'editor' }));
    see('역할 이상', await admin.send('POST', '/api/admin/users', { username: uniq().slice(0, 15), name: '가', role: 'boss' }));
    see('칸 빠짐', await admin.send('POST', '/api/admin/users', {}));
    see('중복 아이디', await admin.send('POST', '/api/admin/users', { username: 'editor', name: '가', role: 'editor' }));
    see('없는 계정', await admin.send('GET', '/api/admin/users/99999999'));
    see('계정 번호 글자', await admin.send('GET', '/api/admin/users/abc'));
    const list = await admin.send('GET', '/api/admin/users');
    const ed = (list.data ?? []).find((u: any) => u.username === 'editor');
    see('수정 version 빠짐', await admin.send('PUT', `/api/admin/users/${ed?.id}`, { name: ed?.name, role: 'editor', active: true }));
    see('수정 이름 빈칸', await admin.send('PUT', `/api/admin/users/${ed?.id}`, { name: '', role: 'editor', active: true, version: ed?.version }));
    see('초기화 version 빠짐', await admin.send('POST', `/api/admin/users/${ed?.id}/reset-password`, {}));
    see('담당자 목록', await editor.send('GET', '/api/admin/users'));
    see('비밀번호 변경 현재 틀림', await editor.send('POST', '/api/admin/account/password', { currentPassword: 'wrong-pass1!', newPassword: 'Another12!' }));
    see('비밀번호 변경 규칙 위반', await editor.send('POST', '/api/admin/account/password', { currentPassword: 'editor1234!', newPassword: 'short' }));
  },

  async 파일과기록(admin, editor, see) {
    see('파일 정보 ids 빠짐', await admin.send('GET', '/api/admin/files'));
    see('가져오기 주소 이상', await admin.send('POST', '/api/admin/files/import', { url: 'not a url' }));
    see('가져오기 ftp', await admin.send('POST', '/api/admin/files/import', { url: 'ftp://example.com/a.png' }));
    see('가져오기 빈 본문', await admin.send('POST', '/api/admin/files/import', {}));
    see('기록 분류 이상', await admin.send('GET', '/api/admin/audit?category=bogus'));
    see('기록 페이지 0', await admin.send('GET', '/api/admin/audit?page=0'));
    see('기록 크기 101', await admin.send('GET', '/api/admin/audit?size=101'));
    see('기록 날짜 이상', await admin.send('GET', '/api/admin/audit?from=yesterday'));
    see('기록 삭제', await admin.send('DELETE', '/api/admin/audit'));
    see('담당자 기록', await editor.send('GET', '/api/admin/audit'));
    see('없는 경로', await admin.send('GET', '/api/admin/no-such'));
  },

  async 로그인(admin, _e, see) {
    // 실패한 로그인이 세션을 바꿀 수 있어 맨 마지막에. 잠김 횟수에 걸리지 않게 모양이 틀린 요청만
    see('본문 없음', await admin.send('POST', '/api/admin/auth/login', undefined, ''));
    see('깨진 JSON', await admin.send('POST', '/api/admin/auth/login', undefined, '{"username":'));
    see('칸 빠짐', await admin.send('POST', '/api/admin/auth/login', {}));
    // 실행마다 다른 숫자 — 실패 횟수가 백엔드 DB에 쌓여 잠기지 않게
    see('숫자 아이디', await admin.send('POST', '/api/admin/auth/login', { username: Date.now(), password: 2 }));
  },
};

let mock: ChildProcess;
const results: Record<string, Record<string, { mock?: object; backend?: object }>> = {};

const run = async (side: 'mock' | 'backend') => {
  const make = side === 'mock' ? mockSide : backendSide;
  // 역할마다 한 번만 로그인 — 백엔드는 IP 하나에서 10분 동안 로그인 60번까지(그 뒤 429)
  const admin = await make('admin', 'admin1234!');
  const editor = await make('editor', 'editor1234!');
  for (const [name, scenario] of Object.entries(scenarios)) {
    results[name] ??= {};
    await scenario(admin, editor, (label, res) => {
      (results[name]![label] ??= {})[side] = shape(res);
    });
  }
};

describe.skipIf(!BACKEND)('mock ↔ 백엔드 대조', () => {
  beforeAll(async () => {
    mock = spawn(process.execPath, ['src/mock/server.ts'], { cwd: root, env: { ...process.env, MOCK_PORT: String(MOCK_PORT), MOCK_DATA_DIR: '' } });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('mock 서버가 뜨지 않았습니다')), 10000);
      mock.stdout?.on('data', (c) => String(c).includes('[mock-api]') && (clearTimeout(timer), resolve()));
    });
    await run('mock');
    await run('backend');
  }, 120000);
  afterAll(() => mock?.kill());

  it('같은 요청에 같은 상태 코드·오류 코드·오류 칸', () => {
    const diffs: string[] = [];
    for (const [name, labels] of Object.entries(results)) {
      for (const [label, r] of Object.entries(labels)) {
        if (JSON.stringify(r.mock) !== JSON.stringify(r.backend)) diffs.push(`${name} / ${label}: mock ${JSON.stringify(r.mock)} ↔ 백엔드 ${JSON.stringify(r.backend)}`);
      }
    }
    const total = Object.values(results).reduce((n, l) => n + Object.keys(l).length, 0);
    console.info(`[대조] 요청 ${total}개, 다름 ${diffs.length}개`);
    if (process.env.PARITY_DUMP) writeFileSync(process.env.PARITY_DUMP, JSON.stringify(results, null, 1));
    expect(diffs, diffs.join('\n')).toEqual([]);
  });
});
