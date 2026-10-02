/**
 * 계약 테스트 — mock 서버의 실제 요청·응답이 openapi.yaml과 맞는지 확인한다.
 * 계약(문서)과 mock(화면 개발 기준)이 어긋나면 실패한다. 백엔드가 붙으면 같은 시나리오를 실제 서버에 돌릴 수 있다.
 *
 * - mock 서버를 별도 포트(4999)로 띄워 다른 개발 서버와 겹치지 않게 한다.
 * - 요청 본문은 requestBody 스키마로, 응답 본문은 해당 상태 코드의 응답 스키마로 검사한다.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const PORT = 4999;
const BASE = `http://localhost:${PORT}`;
const root = fileURLToPath(new URL('..', import.meta.url));

type Json = Record<string, any>;
const doc = parse(readFileSync(`${root}openapi.yaml`, 'utf8')) as Json;

const ajv = new Ajv2020({ strict: false, allErrors: true, validateSchema: false });
addFormats(ajv);
ajv.addFormat('binary', true);
ajv.addFormat('password', true);
ajv.addSchema(doc, 'openapi.json');

const pointer = (...parts: string[]) => parts.map((p) => encodeURIComponent(p.replace(/~/g, '~0').replace(/\//g, '~1'))).join('/');
const deref = (node: Json): Json => (node?.$ref ? deref(node.$ref.slice(2).split('/').reduce((o: Json, k: string) => o[k.replace(/~1/g, '/')], doc)) : node);

/** 실제 경로(/api/admin/posts/3)를 계약 경로(/api/admin/posts/{id})로 */
const matchPath = (method: string, actual: string) => {
  const found = Object.keys(doc.paths).find((template) => {
    const re = new RegExp(`^${template.replace(/\{[^}]+\}/g, '[^/]+')}$`);
    return re.test(actual) && doc.paths[template][method];
  });
  if (!found) throw new Error(`계약에 없는 요청: ${method.toUpperCase()} ${actual}`);
  // 같은 모양이 여럿이면(/posts/{id}/preview vs /posts/{id}/{action}) 고정 글자가 많은 쪽
  const candidates = Object.keys(doc.paths).filter(
    (t) => new RegExp(`^${t.replace(/\{[^}]+\}/g, '[^/]+')}$`).test(actual) && doc.paths[t][method]
  );
  return candidates.sort((a, b) => b.replace(/\{[^}]+\}/g, '').length - a.replace(/\{[^}]+\}/g, '').length)[0] ?? found;
};

const validate = (schemaPointer: string, data: unknown, label: string) => {
  const check = ajv.compile({ $ref: `openapi.json#/${schemaPointer}` });
  if (!check(data)) {
    throw new Error(`${label} 계약 불일치:\n${ajv.errorsText(check.errors, { separator: '\n' })}\n${JSON.stringify(data).slice(0, 400)}`);
  }
};

let token = '';
const call = async (method: string, path: string, body?: unknown, opts: { auth?: string | null; expect?: number } = {}) => {
  const m = method.toLowerCase();
  const template = matchPath(m, path.split('?')[0]!);
  const op = doc.paths[template][m] as Json;
  const headers: Record<string, string> = { Accept: 'application/json' };
  const auth = opts.auth === undefined ? token : opts.auth;
  if (auth) headers.Authorization = `Bearer ${auth}`;
  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
    validate(pointer('paths', template, m, 'requestBody', 'content', 'application/json', 'schema'), body, `요청 ${method} ${template}`);
  }
  const res = await fetch(`${BASE}${path}`, { method, headers, body: payload });
  const status = String(res.status);
  if (opts.expect) expect(res.status, `${method} ${path}`).toBe(opts.expect);
  const response = op.responses[status];
  if (!response) throw new Error(`계약에 없는 응답 상태: ${method} ${template} → ${status}`);
  const text = await res.text();
  const data = text ? JSON.parse(text) : undefined;
  const resolved = deref(response);
  if (resolved.content?.['application/json']) {
    // 응답 스키마 위치: $ref면 components/responses 쪽을 가리킨다
    const base = response.$ref ? response.$ref.slice(2) : pointer('paths', template, m, 'responses', status);
    validate(`${base}/content/application~1json/schema`, data, `응답 ${method} ${template} ${status}`);
  }
  return { status: res.status, data };
};

let server: ChildProcess;
beforeAll(async () => {
  server = spawn(process.execPath, ['src/mock/server.ts'], { cwd: root, env: { ...process.env, MOCK_PORT: String(PORT) } });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('mock 서버가 뜨지 않았습니다')), 10000);
    server.stdout?.on('data', (chunk) => {
      if (String(chunk).includes('[mock-api]')) {
        clearTimeout(timer);
        resolve();
      }
    });
    server.stderr?.on('data', (chunk) => reject(new Error(String(chunk))));
  });
}, 15000);
afterAll(() => {
  server?.kill();
});

const login = async (username: string, password: string) => {
  const { data } = await call('POST', '/api/admin/auth/login', { username, password }, { auth: null, expect: 200 });
  return data.token as string;
};

describe('계약 검사기 자체', () => {
  it('계약과 다른 데이터는 실패로 잡는다 (검사기가 실제로 동작하는지)', () => {
    expect(() => validate(pointer('components', 'schemas', 'AdminUser'), { id: '1', username: 'a' }, '음성 시험')).toThrow(/계약 불일치/);
    expect(() => validate(pointer('components', 'schemas', 'PostStatus'), 'deleted', '음성 시험')).toThrow(/계약 불일치/);
    expect(() => matchPath('get', '/api/admin/unknown')).toThrow(/계약에 없는 요청/);
  });
});

describe('계약 테스트 — 공개 API', () => {
  it('게시판·목록·상세·페이지·메뉴·기관 정보', async () => {
    await call('GET', '/api/public/boards', undefined, { auth: null, expect: 200 });
    const list = await call('GET', '/api/public/boards/notices/posts?page=1', undefined, { auth: null, expect: 200 });
    const first = list.data.items.find((p: Json) => p.number > 0);
    await call('GET', `/api/public/boards/notices/posts/${first.id}`, undefined, { auth: null, expect: 200 });
    await call('GET', '/api/public/boards/nope/posts', undefined, { auth: null, expect: 404 });
    await call('GET', '/api/public/pages?path=about/location', undefined, { auth: null, expect: 200 });
    await call('GET', '/api/public/pages?path=business', undefined, { auth: null, expect: 200 });
    await call('GET', '/api/public/pages?path=business/archive', undefined, { auth: null, expect: 404 });
    await call('GET', '/api/public/menu', undefined, { auth: null, expect: 200 });
    await call('GET', '/api/public/site', undefined, { auth: null, expect: 200 });
  });
});

describe('계약 테스트 — 관리자 API', () => {
  it('로그인 실패·성공·현재 사용자', async () => {
    await call('POST', '/api/admin/auth/login', { username: 'admin', password: 'wrong' }, { auth: null, expect: 401 });
    token = await login('admin', 'admin1234!');
    await call('GET', '/api/admin/auth/me', undefined, { expect: 200 });
    await call('GET', '/api/admin/auth/me', undefined, { auth: 'mock-1-999', expect: 401 });
  });

  it('게시판', async () => {
    await call('GET', '/api/admin/boards', undefined, { expect: 200 });
    await call('GET', '/api/admin/boards/notices', undefined, { expect: 200 });
    await call('POST', '/api/admin/boards', { key: 'press', name: '보도자료', listSize: 10, categories: [] }, { expect: 201 });
    await call('POST', '/api/admin/boards', { key: 'press', name: '중복', listSize: 10, categories: [] }, { expect: 409 });
    await call('PUT', '/api/admin/boards/press', { name: '보도자료실', listSize: 15, categories: ['보도'] }, { expect: 200 });
  });

  it('게시글 — 작성·저장·충돌·게시 전 검사·게시·미리보기·상태', async () => {
    await call('GET', '/api/admin/posts/recent', undefined, { expect: 200 });
    await call('GET', '/api/admin/posts?board=notices&page=1', undefined, { expect: 200 });
    const content = { title: '계약 시험', pinned: false, bodyHtml: '', attachments: [] };
    const created = await call('POST', '/api/admin/posts', { boardKey: 'notices', ...content }, { expect: 201 });
    const id = created.data.id;
    await call('GET', `/api/admin/posts/${id}`, undefined, { expect: 200 });
    await call('POST', `/api/admin/posts/${id}/publish`, { version: 1 }, { expect: 400 }); // 본문 없음
    const badHtml = '<p onclick="x()" style="color:red">본문</p><script>alert(1)</script><img src="https://example.com/a.png">';
    const saved = await call('PUT', `/api/admin/posts/${id}`, { ...content, bodyHtml: badHtml, version: 1 }, { expect: 200 });
    // 서버가 정리해 저장한다
    expect(saved.data.bodyHtml).toBe('<p>본문</p><img src="https://example.com/a.png">');
    const blocked = await call('POST', `/api/admin/posts/${id}/publish`, { version: saved.data.version }, { expect: 400 });
    expect(blocked.data.issues.length).toBeGreaterThan(0);
    await call('PUT', `/api/admin/posts/${id}`, { ...content, version: 1 }, { expect: 409 });
    const fixed = await call(
      'PUT',
      `/api/admin/posts/${id}`,
      { ...content, bodyHtml: '<div class="krds-section"><h2>개요</h2><p>본문</p></div>', version: saved.data.version },
      { expect: 200 }
    );
    const published = await call('POST', `/api/admin/posts/${id}/publish`, { version: fixed.data.version }, { expect: 200 });
    await call('GET', `/api/admin/posts/${id}/preview`, undefined, { expect: 200 });
    const trashed = await call('POST', `/api/admin/posts/${id}/trash`, { version: published.data.version }, { expect: 200 });
    await call('POST', `/api/admin/posts/${id}/restore`, { version: trashed.data.version }, { expect: 200 });
  });

  it('파일 업로드', async () => {
    const form = new FormData();
    form.append('file', new Blob(['%PDF-1.4'], { type: 'application/pdf' }), '안내문.pdf');
    await call('POST', '/api/admin/files', form, { expect: 201 });
    const bad = new FormData();
    bad.append('file', new Blob(['MZ']), 'setup.exe');
    await call('POST', '/api/admin/files', bad, { expect: 400 });
  });

  it('고정 페이지 — 저장·보호 페이지 거부·미리보기', async () => {
    const list = await call('GET', '/api/admin/pages', undefined, { expect: 200 });
    const location = list.data.find((p: Json) => p.path === 'about/location');
    const page = await call('GET', `/api/admin/pages/${location.id}`, undefined, { expect: 200 });
    const input = {
      title: page.data.title,
      bodyHtml: page.data.bodyHtml,
      attachments: [],
      fields: { ...page.data.fields, phone: '000-0000-9999' },
      version: page.data.version,
    };
    const saved = await call('PUT', `/api/admin/pages/${location.id}`, input, { expect: 200 });
    await call('POST', `/api/admin/pages/${location.id}/trash`, { version: saved.data.version }, { expect: 409 });
    await call('GET', `/api/admin/pages/${location.id}/preview`, undefined, { expect: 200 });
  });

  it('메뉴·사이트 설정', async () => {
    const menu = await call('GET', '/api/admin/menu', undefined, { expect: 200 });
    await call('PUT', '/api/admin/menu', { groups: menu.data.groups, version: menu.data.version }, { expect: 200 });
    await call('PUT', '/api/admin/menu', { groups: menu.data.groups, version: menu.data.version }, { expect: 409 });
    const settings = await call('GET', '/api/admin/settings', undefined, { expect: 200 });
    const { version, updatedAt: _u, updatedBy: _b, ...rest } = settings.data;
    await call('PUT', '/api/admin/settings', { ...rest, sns: [{ kind: 'blog', url: 'https://blog.example.com' }], version }, { expect: 200 });
    await call('PUT', '/api/admin/settings', { ...rest, phone: '대표번호', version: version + 1 }, { expect: 400 });
  });

  it('계정 — 발급·수정·마지막 관리자 거부·초기화·담당자 권한 거부', async () => {
    await call('GET', '/api/admin/users', undefined, { expect: 200 });
    const issued = await call('POST', '/api/admin/users', { username: 'contract', name: '계약시험', role: 'editor' }, { expect: 201 });
    const id = issued.data.account.id;
    const updated = await call('PUT', `/api/admin/users/${id}`, { name: '계약시험2', role: 'editor', active: true, version: 1 }, { expect: 200 });
    await call('PUT', '/api/admin/users/1', { name: '김관리', role: 'editor', active: true, version: 1 }, { expect: 409 });
    await call('POST', `/api/admin/users/${id}/reset-password`, { version: updated.data.version }, { expect: 200 });
    await call('GET', `/api/admin/users/${id}`, undefined, { expect: 200 });

    const editor = await login('editor', 'editor1234!');
    await call('GET', '/api/admin/users', undefined, { auth: editor, expect: 403 });
    await call('GET', '/api/admin/menu', undefined, { auth: editor, expect: 403 });
  });

  it('임시 비밀번호 — 변경 전 403, 변경 후 새 세션', async () => {
    const issued = await call('POST', '/api/admin/users', { username: 'temporary', name: '임시', role: 'editor' }, { expect: 201 });
    const temp = issued.data.temporaryPassword as string;
    const tempToken = await login('temporary', temp);
    await call('GET', '/api/admin/boards', undefined, { auth: tempToken, expect: 403 });
    await call('POST', '/api/admin/account/password', { currentPassword: temp, newPassword: 'short' }, { auth: tempToken, expect: 400 });
    const changed = await call(
      'POST',
      '/api/admin/account/password',
      { currentPassword: temp, newPassword: 'Contract-2026!' },
      { auth: tempToken, expect: 200 }
    );
    await call('GET', '/api/admin/boards', undefined, { auth: changed.data.token, expect: 200 });
  });

  it('변경 기록 — 조회·필터, 임시 비밀번호는 기록에 없다', async () => {
    const all = await call('GET', '/api/admin/audit?size=100', undefined, { expect: 200 });
    expect(all.data.total).toBeGreaterThan(10);
    await call('GET', '/api/admin/audit?category=account&result=success', undefined, { expect: 200 });
    const issued = await call('POST', '/api/admin/users', { username: 'auditcheck', name: '기록확인', role: 'editor' }, { expect: 201 });
    const after = await call('GET', '/api/admin/audit?size=100', undefined, { expect: 200 });
    expect(JSON.stringify(after.data)).not.toContain(issued.data.temporaryPassword);
  });

  it('로그아웃', async () => {
    await call('POST', '/api/admin/auth/logout', undefined, { expect: 204 });
  });
});
