/**
 * 실제 백엔드 계약 검사 — apps/backend가 구현한 동작을 openapi.yaml로 검사한다.
 * 백엔드를 띄운 뒤에만 돈다: CONTRACT_BACKEND_URL=http://localhost:4020 pnpm --filter @hanui-cms/api test backend-contract
 * (환경 변수가 없으면 건너뛴다 — 평소 테스트는 mock 계약 테스트 contract.test.ts)
 * 구현한 동작이 늘면 IMPLEMENTED와 시나리오를 함께 늘린다. 모든 동작이 들어오면 contract.test.ts를 이 서버에도 돌린다(쿠키+CSRF 방식).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const BASE = process.env.CONTRACT_BACKEND_URL;
const root = fileURLToPath(new URL('..', import.meta.url));
const doc = parse(readFileSync(`${root}openapi.yaml`, 'utf8')) as Record<string, any>;

const ajv = new Ajv2020({ strict: true, strictTypes: false, strictRequired: false, strictTuples: false, allErrors: true, validateSchema: false });
ajv.addVocabulary(['example', 'discriminator', 'externalDocs', 'xml', 'openapi', 'info', 'servers', 'tags', 'paths', 'components', 'security']);
addFormats(ajv);
ajv.addFormat('binary', true);
ajv.addFormat('password', true);
ajv.addSchema(doc, 'openapi.json');

const validate = (pointer: string, data: unknown) => {
  const check = ajv.compile({ $ref: `openapi.json#/${pointer}` });
  if (!check(data)) throw new Error(`계약 불일치 ${pointer}:\n${ajv.errorsText(check.errors, { separator: '\n' })}\n${JSON.stringify(data).slice(0, 300)}`);
};
const errorBody = (data: unknown) => validate('components/schemas/ErrorBody', data);

/** 백엔드가 구현한 계약 동작 */
const IMPLEMENTED = [
  'GET /api/public/site',
  'GET /api/admin/auth/csrf',
  'POST /api/admin/auth/login',
  'POST /api/admin/auth/logout',
  'GET /api/admin/auth/me',
  'GET /api/admin/content-policy',
  'POST /api/admin/account/password',
  'GET /api/admin/users',
  'POST /api/admin/users',
  'GET /api/admin/users/{id}',
  'PUT /api/admin/users/{id}',
  'POST /api/admin/users/{id}/reset-password',
  'GET /api/admin/audit',
  'GET /api/public/boards',
  'GET /api/admin/boards',
  'POST /api/admin/boards',
  'GET /api/admin/boards/{board}',
  'PUT /api/admin/boards/{board}',
  'GET /api/admin/posts',
  'POST /api/admin/posts',
  'GET /api/admin/posts/recent',
  'GET /api/admin/posts/{id}',
  'PUT /api/admin/posts/{id}',
  'POST /api/admin/posts/{id}/{action}',
  'GET /api/admin/posts/{id}/preview',
  'GET /api/public/boards/{board}/posts',
  'GET /api/public/boards/{board}/posts/{id}',
  'POST /api/admin/files',
  'GET /api/admin/files',
  'PUT /api/admin/files/{fileId}',
  'GET /api/admin/site-images',
  'POST /api/admin/files/import',
  'GET /api/admin/pages',
  'POST /api/admin/pages',
  'GET /api/admin/pages/{id}',
  'PUT /api/admin/pages/{id}',
  'POST /api/admin/pages/{id}/{action}',
  'GET /api/admin/pages/{id}/preview',
  'GET /api/public/pages',
  'GET /api/admin/menu',
  'PUT /api/admin/menu',
  'GET /api/public/menu',
  'GET /api/admin/settings',
  'PUT /api/admin/settings',
  'GET /api/admin/site-css',
  'PUT /api/admin/site-css',
  'POST /api/admin/site-css/restore',
  'GET /api/public/site-css',
  'DELETE /api/admin/audit',
];

/** 브라우저처럼 쿠키를 들고 다니고, 쓰기 요청에는 XSRF-TOKEN 쿠키 값을 X-XSRF-TOKEN 헤더로 보낸다 */
const client = () => {
  const jar = new Map<string, string>();
  const keep = (res: Response) => {
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(';');
      const [name, value] = [pair!.slice(0, pair!.indexOf('=')).trim(), pair!.slice(pair!.indexOf('=') + 1).trim()];
      if (!value || attrs.some((a) => /max-age=0/i.test(a))) jar.delete(name);
      else jar.set(name, value);
    }
  };
  const send = async (method: string, path: string, body?: unknown) => {
    if (method !== 'GET' && !jar.has('XSRF-TOKEN')) keep(await fetch(`${BASE}/api/admin/auth/csrf`, { headers: { Cookie: cookie() } }));
    const headers: Record<string, string> = { Cookie: cookie(), Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET' && jar.has('XSRF-TOKEN')) headers['X-XSRF-TOKEN'] = decodeURIComponent(jar.get('XSRF-TOKEN')!);
    const res = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    keep(res);
    const text = await res.text();
    return { status: res.status, headers: res.headers, data: text ? JSON.parse(text) : undefined };
  };
  const cookie = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  return { send, jar };
};
const schema = (name: string) => `components/schemas/${name}`;

describe.skipIf(!BASE)('실제 백엔드 계약 검사', () => {
  it(`구현한 동작: ${IMPLEMENTED.join(', ')}`, () => {
    for (const op of IMPLEMENTED) {
      const [method, path] = op.split(' ');
      expect(doc.paths[path!]?.[method!.toLowerCase()], op).toBeTruthy();
    }
  });

  it('GET /api/public/site — PublicSite 모양, 빈 선택 칸은 없음', async () => {
    const res = await fetch(`${BASE}/api/public/site`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    const data = await res.json();
    validate('components/schemas/PublicSite', data);
    for (const value of Object.values(data)) expect(value).not.toBeNull();
  });

  it('로그인·내 정보·로그아웃 — 세션 쿠키(HttpOnly)·CSRF 쿠키(HttpOnly 아님), 응답 모양', async () => {
    const c = client();
    const csrf = await fetch(`${BASE}/api/admin/auth/csrf`);
    expect(csrf.status).toBe(204);
    const csrfCookie = csrf.headers.getSetCookie().find((l) => l.startsWith('XSRF-TOKEN='));
    expect(csrfCookie).toBeTruthy();
    expect(csrfCookie).not.toMatch(/HttpOnly/i);

    const wrong = await c.send('POST', '/api/admin/auth/login', { username: 'admin', password: 'wrong' });
    expect(wrong.status).toBe(401);
    errorBody(wrong.data);
    const login = await c.send('POST', '/api/admin/auth/login', { username: 'admin', password: 'admin1234!' });
    expect(login.status).toBe(200);
    validate(schema('LoginResponse'), login.data);
    expect(login.data.token).toBeUndefined();
    const sessionCookie = login.headers.getSetCookie().find((l) => l.startsWith('HANUI_SESSION='));
    expect(sessionCookie).toMatch(/HttpOnly/i);
    expect(sessionCookie).toMatch(/SameSite=Lax/i);

    const me = await c.send('GET', '/api/admin/auth/me');
    validate(schema('AdminUser'), me.data);
    // 같은 계정으로 다시 로그인하면 앞 세션은 끊기고(동시 로그인 끊기), 새 세션에는 직전 접속이 보인다 (계약 1.1.0)
    const other = client();
    const again = await other.send('POST', '/api/admin/auth/login', { username: 'admin', password: 'admin1234!' });
    validate(schema('LoginResponse'), again.data);
    expect(again.data.user.previousLogin?.at).toBeTruthy();
    const kicked = await c.send('GET', '/api/admin/auth/me');
    expect(kicked.status).toBe(401);
    expect(kicked.data.message).toContain('다른 곳에서');
    await c.send('POST', '/api/admin/auth/login', { username: 'admin', password: 'admin1234!' });
    validate(schema('ContentPolicy'), (await c.send('GET', '/api/admin/content-policy')).data);
    expect((await c.send('POST', '/api/admin/auth/logout')).status).toBe(204);
    expect((await c.send('GET', '/api/admin/auth/me')).status).toBe(401);
  });

  it('계정 관리 — 목록·발급·조회·수정·초기화·임시 비밀번호 변경, 오류 코드', async () => {
    const admin = client();
    await admin.send('POST', '/api/admin/auth/login', { username: 'admin', password: 'admin1234!' });
    const list = await admin.send('GET', '/api/admin/users');
    expect(list.status).toBe(200);
    for (const a of list.data) validate(schema('AdminAccount'), a);

    const username = `c${Date.now().toString(36)}`.slice(0, 20);
    const created = await admin.send('POST', '/api/admin/users', { username, name: '계약 검사', role: 'editor' });
    expect(created.status).toBe(201);
    validate(schema('AccountIssueResult'), created.data);
    const id = created.data.account.id;
    const got = await admin.send('GET', `/api/admin/users/${id}`);
    validate(schema('AdminAccount'), got.data);
    const updated = await admin.send('PUT', `/api/admin/users/${id}`, { name: '계약 검사2', role: 'editor', active: true, version: got.data.version });
    validate(schema('AdminAccount'), updated.data);
    const stale = await admin.send('PUT', `/api/admin/users/${id}`, { name: 'x', role: 'editor', active: true, version: got.data.version });
    expect(stale.status).toBe(409);
    expect(stale.data.code).toBe('version-conflict');
    const reset = await admin.send('POST', `/api/admin/users/${id}/reset-password`, { version: updated.data.version });
    validate(schema('AccountIssueResult'), reset.data);

    const staff = client();
    await staff.send('POST', '/api/admin/auth/login', { username, password: reset.data.temporaryPassword });
    const blocked = await staff.send('GET', '/api/admin/users');
    expect(blocked.status).toBe(403);
    expect(blocked.data.code).toBe('password-change-required');
    const changed = await staff.send('POST', '/api/admin/account/password', { currentPassword: reset.data.temporaryPassword, newPassword: 'Contract12!' });
    expect(changed.status).toBe(200);
    validate(schema('LoginResponse'), changed.data);
    expect((await staff.send('GET', '/api/admin/content-policy')).status).toBe(200);
    const forbidden = await staff.send('GET', '/api/admin/users');
    expect(forbidden.status).toBe(403);
    errorBody(forbidden.data);
  });

  it('변경 기록 — AuditPage 모양, 로그인·계정 기록, 조회 전용(405), 편집 담당자는 403', async () => {
    const admin = client();
    await admin.send('POST', '/api/admin/auth/login', { username: 'admin', password: 'admin1234!' });
    const page = await admin.send('GET', '/api/admin/audit?category=auth&size=5');
    expect(page.status).toBe(200);
    validate(schema('AuditPage'), page.data);
    expect(page.data.items[0].action).toBe('login');
    for (const e of page.data.items) expect('actor' in e).toBe(true);
    const all = await admin.send('GET', '/api/admin/audit?size=100');
    validate(schema('AuditPage'), all.data);
    expect(JSON.stringify(all.data)).not.toMatch(/admin1234!|temporaryPassword/);
    const del = await admin.send('DELETE', '/api/admin/audit');
    expect(del.status).toBe(405);
    errorBody(del.data);
    expect((await admin.send('GET', '/api/admin/audit/1')).status).toBe(405);
    const editor = client();
    await editor.send('POST', '/api/admin/auth/login', { username: 'editor', password: 'editor1234!' });
    const denied = await editor.send('GET', '/api/admin/audit');
    expect(denied.status).toBe(403);
    errorBody(denied.data);
    const recorded = await admin.send('GET', '/api/admin/audit?category=denied&actor=editor&size=1');
    expect(recorded.data.items[0]).toMatchObject({ action: 'access.denied', result: 'denied', target: { type: 'request', label: 'GET /api/admin/audit' } });
  });

  it('게시판 — 공개 목록·관리자 목록·추가·조회·수정, 중복 409, 없는 게시판 404, 담당자 403', async () => {
    const pub = await fetch(`${BASE}/api/public/boards`);
    expect(pub.status).toBe(200);
    for (const b of await pub.json()) validate(schema('PublicBoard'), b);
    const admin = client();
    await admin.send('POST', '/api/admin/auth/login', { username: 'admin', password: 'admin1234!' });
    const list = await admin.send('GET', '/api/admin/boards');
    for (const b of list.data) validate(schema('AdminBoard'), b);
    const key = `c${Date.now().toString(36)}`;
    const created = await admin.send('POST', '/api/admin/boards', { key, name: '계약 검사', listSize: 10, categories: ['가'] });
    expect(created.status).toBe(201);
    validate(schema('AdminBoard'), created.data);
    validate(schema('AdminBoard'), (await admin.send('GET', `/api/admin/boards/${key}`)).data);
    const updated = await admin.send('PUT', `/api/admin/boards/${key}`, { name: '계약 검사2', listSize: 15, categories: [] });
    expect(updated.status).toBe(200);
    validate(schema('AdminBoard'), updated.data);
    const dup = await admin.send('POST', '/api/admin/boards', { key, name: '중복', listSize: 10, categories: [] });
    expect(dup.status).toBe(409);
    expect(dup.data.code).toBe('duplicate');
    errorBody(dup.data);
    const bad = await admin.send('POST', '/api/admin/boards', { key: 'X', name: '', listSize: 7, categories: [] });
    expect(bad.status).toBe(400);
    errorBody(bad.data);
    expect(Object.keys(bad.data.fieldErrors).sort()).toEqual(['key', 'listSize', 'name']);
    expect((await admin.send('PUT', '/api/admin/boards/zzzz', { name: 'x', listSize: 10, categories: [] })).status).toBe(404);
    const editor = client();
    await editor.send('POST', '/api/admin/auth/login', { username: 'editor', password: 'editor1234!' });
    expect((await editor.send('GET', '/api/admin/boards')).status).toBe(200);
    const denied = await editor.send('PUT', `/api/admin/boards/${key}`, { name: 'x', listSize: 10, categories: [] });
    expect(denied.status).toBe(403);
    errorBody(denied.data);
  });

  it('게시글 — 작성·저장·게시(검사 오류 issues)·공개 목록·상세·미리보기·상태 규칙·버전 충돌', async () => {
    const admin = client();
    await admin.send('POST', '/api/admin/auth/login', { username: 'admin', password: 'admin1234!' });
    const created = await admin.send('POST', '/api/admin/posts', { boardKey: 'notices', title: '계약 검사 글', pinned: false, bodyHtml: '<h2>제목</h2><p onclick="x()">본문</p>', attachments: [] });
    expect(created.status).toBe(201);
    validate(schema('AdminPost'), created.data);
    expect(created.data.bodyHtml).toBe('<h2>제목</h2><p>본문</p>');
    const id = created.data.id;
    const blocked = await admin.send('POST', `/api/admin/posts/${id}/publish`, { version: created.data.version });
    expect(blocked.status).toBe(400);
    errorBody(blocked.data);
    expect(blocked.data.issues.map((i: any) => i.rule)).toContain('heading-top');
    const saved = await admin.send('PUT', `/api/admin/posts/${id}`, { title: '계약 검사 글', pinned: true, bodyHtml: '<h3>제목</h3><p>본문</p>', attachments: [], version: created.data.version });
    expect(saved.status).toBe(200);
    validate(schema('AdminPost'), saved.data);
    const stale = await admin.send('PUT', `/api/admin/posts/${id}`, { title: 'x', pinned: false, bodyHtml: '', attachments: [], version: created.data.version });
    expect(stale.status).toBe(409);
    expect(stale.data.code).toBe('version-conflict');
    const published = await admin.send('POST', `/api/admin/posts/${id}/publish`, { version: saved.data.version });
    expect(published.status).toBe(200);
    validate(schema('AdminPost'), published.data);
    const pub = await fetch(`${BASE}/api/public/boards/notices/posts`);
    const page = await pub.json();
    validate(schema('PublicPostPage'), page);
    expect(page.items[0]).toMatchObject({ id, number: 0, pinned: true });
    const detail = await fetch(`${BASE}/api/public/boards/notices/posts/${id}`);
    validate(schema('PublicPostDetail'), await detail.json());
    validate(schema('PublicPostDetail'), (await admin.send('GET', `/api/admin/posts/${id}/preview`)).data);
    validate(schema('AdminPostPage'), (await admin.send('GET', '/api/admin/posts?board=notices')).data);
    for (const r of (await admin.send('GET', '/api/admin/posts/recent')).data) validate(schema('AdminRecentPost'), r);
    const restoreDenied = await admin.send('POST', `/api/admin/posts/${id}/restore`, { version: published.data.version });
    expect(restoreDenied.status).toBe(409);
    expect(restoreDenied.data.code).toBe('invalid-state');
    const trashed = await admin.send('POST', `/api/admin/posts/${id}/trash`, { version: published.data.version });
    validate(schema('AdminPost'), trashed.data);
    expect((await fetch(`${BASE}/api/public/boards/notices/posts/${id}`)).status).toBe(404);
  });

  it('파일 — 올리기·정보·첨부한 글 게시 뒤 공개 내려받기·이미지 바꾸기·사이트 이미지·가져오기 거부', async () => {
    const admin = client();
    await admin.send('POST', '/api/admin/auth/login', { username: 'admin', password: 'admin1234!' });
    const csrf = () => decodeURIComponent(admin.jar.get('XSRF-TOKEN') ?? '');
    const cookie = () => [...admin.jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
    const form = (name: string, data: Buffer) => {
      const f = new FormData();
      f.append('file', new Blob([new Uint8Array(data)]), name);
      return f;
    };
    await admin.send('GET', '/api/admin/auth/csrf'); // 로그인하면 토큰이 새로 바뀐다 — multipart는 직접 보내므로 먼저 받는다
    const up = await fetch(`${BASE}/api/admin/files`, { method: 'POST', headers: { Cookie: cookie(), 'X-XSRF-TOKEN': csrf() }, body: form('계약.png', PNG) });
    expect(up.status).toBe(201);
    const file = await up.json();
    validate(schema('Attachment'), file);
    const bad = await fetch(`${BASE}/api/admin/files`, { method: 'POST', headers: { Cookie: cookie(), 'X-XSRF-TOKEN': csrf() }, body: form('a.exe', PNG) });
    expect(bad.status).toBe(400);
    errorBody(await bad.json());
    for (const a of (await admin.send('GET', `/api/admin/files?ids=${file.id},nope`)).data) validate(schema('Attachment'), a);
    expect((await fetch(`${BASE}${file.url}`)).status).toBe(404); // 아직 아무 글도 쓰지 않음
    const post = await admin.send('POST', '/api/admin/posts', { boardKey: 'notices', title: '파일 계약', pinned: false, bodyHtml: `<p><img src="${file.url}" alt="계약 이미지"></p>`, attachments: [{ id: file.id }] });
    expect(post.status).toBe(201);
    expect((await admin.send('POST', `/api/admin/posts/${post.data.id}/publish`, { version: post.data.version })).status).toBe(200);
    const open = await fetch(`${BASE}${file.url}`);
    expect(open.status).toBe(200);
    expect(open.headers.get('x-content-type-options')).toBe('nosniff');
    expect(open.headers.get('content-type')).toBe('image/png');
    const images = await admin.send('GET', '/api/admin/site-images');
    for (const i of images.data) validate(schema('SiteImage'), i);
    const replaced = await fetch(`${BASE}/api/admin/files/${file.id}`, { method: 'PUT', headers: { Cookie: cookie(), 'X-XSRF-TOKEN': csrf() }, body: form('새.png', PNG) });
    expect(replaced.status).toBe(200);
    validate(schema('Attachment'), await replaced.json());
    const imported = await admin.send('POST', '/api/admin/files/import', { url: 'https://127.0.0.1/a.png' });
    expect(imported.status).toBe(400);
    errorBody(imported.data);
  });

  it('고정 페이지 — 목록·추가·저장·게시·공개·미리보기·보호 페이지·중복', async () => {
    const admin = client();
    await admin.send('POST', '/api/admin/auth/login', { username: 'admin', password: 'admin1234!' });
    const list = await admin.send('GET', '/api/admin/pages');
    for (const p of list.data) validate(schema('AdminPageSummary'), p);
    const path = `c${Date.now().toString(36)}`;
    const created = await admin.send('POST', '/api/admin/pages', { path, title: '계약 페이지', template: 'basic' });
    expect(created.status).toBe(201);
    validate(schema('AdminPage'), created.data);
    const dup = await admin.send('POST', '/api/admin/pages', { path, title: '중복', template: 'basic' });
    expect(dup.status).toBe(409);
    expect(dup.data.code).toBe('duplicate');
    const saved = await admin.send('PUT', `/api/admin/pages/${created.data.id}`, { title: '계약 페이지', bodyHtml: '<h3>안내</h3><p>내용</p>', attachments: [], fields: {}, version: created.data.version });
    validate(schema('AdminPage'), saved.data);
    validate(schema('PublicPage'), (await admin.send('GET', `/api/admin/pages/${created.data.id}/preview`)).data);
    const published = await admin.send('POST', `/api/admin/pages/${created.data.id}/publish`, { version: saved.data.version });
    validate(schema('AdminPage'), published.data);
    const pub = await fetch(`${BASE}/api/public/pages?path=${path}`);
    expect(pub.status).toBe(200);
    validate(schema('PublicPage'), await pub.json());
    const protectedPage = list.data.find((p: any) => p.protected);
    const denied = await admin.send('POST', `/api/admin/pages/${protectedPage.id}/trash`, { version: protectedPage.version });
    expect(denied.status).toBe(409);
    expect(denied.data.code).toBe('protected-page');
    expect((await fetch(`${BASE}/api/public/pages?path=no/such`)).status).toBe(404);
  });

  it('메뉴 — 설정·저장(같은 내용 다시 저장)·버전 충돌·공개 메뉴·담당자 403', async () => {
    const admin = client();
    await admin.send('POST', '/api/admin/auth/login', { username: 'admin', password: 'admin1234!' });
    const menu = await admin.send('GET', '/api/admin/menu');
    expect(menu.status).toBe(200);
    validate(schema('AdminMenu'), menu.data);
    const saved = await admin.send('PUT', '/api/admin/menu', { groups: menu.data.groups, version: menu.data.version });
    expect(saved.status).toBe(200);
    validate(schema('AdminMenu'), saved.data);
    const stale = await admin.send('PUT', '/api/admin/menu', { groups: menu.data.groups, version: menu.data.version });
    expect(stale.status).toBe(409);
    expect(stale.data.code).toBe('version-conflict');
    const pub = await fetch(`${BASE}/api/public/menu`);
    expect(pub.status).toBe(200);
    for (const n of await pub.json()) validate(schema('PublicMenuNode'), n);
    const editor = client();
    await editor.send('POST', '/api/admin/auth/login', { username: 'editor', password: 'editor1234!' });
    expect((await editor.send('GET', '/api/admin/menu')).status).toBe(403);
  });

  it('사이트 설정 — 조회·같은 내용 다시 저장·버전 충돌·입력 오류·담당자 403', async () => {
    const admin = client();
    await admin.send('POST', '/api/admin/auth/login', { username: 'admin', password: 'admin1234!' });
    const current = await admin.send('GET', '/api/admin/settings');
    expect(current.status).toBe(200);
    validate(schema('AdminSiteSettings'), current.data);
    const { updatedAt: _u, updatedBy: _b, ...input } = current.data;
    const body = { ...input, logo: current.data.logo ? { id: current.data.logo.id } : null };
    const saved = await admin.send('PUT', '/api/admin/settings', body);
    expect(saved.status).toBe(200);
    validate(schema('AdminSiteSettings'), saved.data);
    const stale = await admin.send('PUT', '/api/admin/settings', body);
    expect(stale.status).toBe(409);
    expect(stale.data.code).toBe('version-conflict');
    const bad = await admin.send('PUT', '/api/admin/settings', { ...body, version: saved.data.version, name: '' });
    expect(bad.status).toBe(400);
    errorBody(bad.data);
    const editor = client();
    await editor.send('POST', '/api/admin/auth/login', { username: 'editor', password: 'editor1234!' });
    expect((await editor.send('GET', '/api/admin/settings')).status).toBe(403);
  });

  it('본문 CSS — 상태·올리기·공개 CSS·되돌리기·비우기·버전 충돌', async () => {
    const admin = client();
    await admin.send('POST', '/api/admin/auth/login', { username: 'admin', password: 'admin1234!' });
    const state = await admin.send('GET', '/api/admin/site-css');
    validate(schema('AdminSiteCss'), state.data);
    const saved = await admin.send('PUT', '/api/admin/site-css', { sources: [{ name: 'contract.css', css: '.contents p { color: #123456 }' }], remBase: 16, wrapper: '.contents', assets: {}, version: state.data.version });
    expect(saved.status).toBe(200);
    validate(schema('AdminSiteCss'), saved.data);
    const css = await fetch(`${BASE}${saved.data.url}`);
    expect(css.headers.get('content-type')).toContain('text/css');
    expect(await css.text()).toContain('.cms-post-body');
    const stale = await admin.send('PUT', '/api/admin/site-css', { sources: [], remBase: 16, wrapper: '', assets: {}, version: state.data.version });
    expect(stale.status).toBe(409);
    const restored = await admin.send('POST', '/api/admin/site-css/restore', { target: state.data.version, version: saved.data.version });
    expect(restored.status).toBe(200);
    validate(schema('AdminSiteCss'), restored.data);
    const missing = await admin.send('POST', '/api/admin/site-css/restore', { target: 99999, version: restored.data.version });
    expect(missing.status).toBe(404);
    errorBody(missing.data);
    const cleared = await admin.send('PUT', '/api/admin/site-css', { sources: [], remBase: 16, wrapper: '', assets: {}, version: restored.data.version });
    validate(schema('AdminSiteCss'), cleared.data);
  });

  it('로그인 잠김 — 429 login-locked + Retry-After', async () => {
    const c = client();
    const nobody = `n${Date.now().toString(36)}`;
    for (let i = 0; i < 5; i++) expect((await c.send('POST', '/api/admin/auth/login', { username: nobody, password: 'x' })).status).toBe(401);
    const locked = await c.send('POST', '/api/admin/auth/login', { username: nobody, password: 'x' });
    expect(locked.status).toBe(429);
    expect(locked.data.code).toBe('login-locked');
    expect(Number(locked.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('오류는 모두 ErrorBody — 없는 경로 404, 로그인 필요 401, CSRF 없음 403 csrf-invalid', async () => {
    const notFound = await fetch(`${BASE}/api/public/no-such-path`);
    expect(notFound.status).toBe(404);
    errorBody(await notFound.json());

    const unauthorized = await fetch(`${BASE}/api/admin/auth/me`);
    expect(unauthorized.status).toBe(401);
    errorBody(await unauthorized.json());

    const csrf = await fetch(`${BASE}/api/admin/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    expect(csrf.status).toBe(403);
    const body = await csrf.json();
    errorBody(body);
    expect(body.code).toBe('csrf-invalid');
  });
});
