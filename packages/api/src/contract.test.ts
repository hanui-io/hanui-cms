/**
 * 계약 테스트 — mock 서버의 실제 요청·응답이 openapi.yaml과 맞는지 확인한다.
 * 계약(문서)과 mock(화면 개발 기준)이 어긋나면 실패한다. 백엔드가 붙으면 같은 시나리오를 실제 서버에 돌릴 수 있다.
 *
 * - mock 서버를 별도 포트(4999)로 띄워 다른 개발 서버와 겹치지 않게 한다.
 * - 요청 본문은 requestBody 스키마로, 응답 본문은 해당 상태 코드의 응답 스키마로 검사한다.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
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

// 엄격 모드: 스키마 키워드 오타(requird·tpye 등)를 모르는 키워드로 잡는다. OpenAPI 전용 키워드만 따로 허용
const ajv = new Ajv2020({ strict: true, strictTypes: false, strictRequired: false, strictTuples: false, allErrors: true, validateSchema: false });
ajv.addVocabulary(['example', 'discriminator', 'externalDocs', 'xml']);
// 문서 최상위 구조(스키마가 아닌 칸) — 스키마 키워드로 해석하지 않게 등록만 한다
ajv.addVocabulary(['openapi', 'info', 'servers', 'tags', 'paths', 'components', 'security']);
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

/** 호출한 (메서드 템플릿) — 끝에서 계약의 모든 동작이 한 번 이상 불렸는지 확인한다 */
const called = new Set<string>();

let token = '';
const call = async (method: string, path: string, body?: unknown, opts: { auth?: string | null; expect?: number; validateRequest?: boolean } = {}) => {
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
    // 계약 밖 값을 일부러 보낼 때(서버가 400으로 거부하는지)는 요청 검사만 건너뛴다 — 응답은 그대로 계약으로 검사
    if (opts.validateRequest !== false) validate(pointer('paths', template, m, 'requestBody', 'content', 'application/json', 'schema'), body, `요청 ${method} ${template}`);
  }
  const res = await fetch(`${BASE}${path}`, { method, headers, body: payload });
  const status = String(res.status);
  called.add(`${m.toUpperCase()} ${template}`);
  if (opts.expect) expect(res.status, `${method} ${path}`).toBe(opts.expect);
  const response = op.responses[status];
  if (!response) throw new Error(`계약에 없는 응답 상태: ${method} ${template} → ${status}`);
  const resolved = deref(response);
  const isJson = (res.headers.get('content-type') ?? '').includes('application/json');
  const expectsJson = !!resolved.content?.['application/json'];
  // 계약이 JSON을 약속했는데 다른 형식(HTML 오류 화면 등)이 오면 실패로 본다 (독립 재검토 Medium)
  if (expectsJson && !isJson) throw new Error(`${method} ${template} ${status}: JSON 응답이어야 하는데 ${res.headers.get('content-type') ?? '형식 없음'}`);
  const text = isJson ? await res.text() : '';
  const data = text ? JSON.parse(text) : undefined;
  if (!isJson) return { status: res.status, data: undefined, headers: res.headers };
  if (expectsJson) {
    // 응답 스키마 위치: $ref면 components/responses 쪽을 가리킨다
    const base = response.$ref ? response.$ref.slice(2) : pointer('paths', template, m, 'responses', status);
    validate(`${base}/content/application~1json/schema`, data, `응답 ${method} ${template} ${status}`);
  }
  return { status: res.status, data, headers: res.headers };
};

let server: ChildProcess;
let imageSource: Server;
const IMAGE_PORT = 4998;
/** PNG 머리 바이트 + 아무 내용 */
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52]);
beforeAll(async () => {
  // 외부 이미지 가져오기 시험용 원본 서버 (로컬 http — mock은 MOCK_IMPORT_ALLOW_LOCAL로 이 서버만 허용)
  imageSource = createServer((req, res) => {
    if (req.url === '/a.png') return res.writeHead(200, { 'Content-Type': 'image/png' }).end(PNG_BYTES);
    if (req.url === '/move') return res.writeHead(302, { Location: '/a.png' }).end();
    if (req.url === '/fake.png') return res.writeHead(200, { 'Content-Type': 'image/png' }).end('not an image');
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => imageSource.listen(IMAGE_PORT, '127.0.0.1', resolve));
  server = spawn(process.execPath, ['src/mock/server.ts'], {
    cwd: root,
    env: { ...process.env, MOCK_PORT: String(PORT), MOCK_IMPORT_ALLOW_LOCAL: '1' },
  });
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
  imageSource?.close();
});

/** 계약의 모든 동작 */
const allOperations = () =>
  Object.entries(doc.paths as Json).flatMap(([template, item]) =>
    ['get', 'put', 'post', 'delete'].filter((m) => (item as Json)[m]).map((m) => `${m.toUpperCase()} ${template}`)
  );

describe('계약 문서 자체', () => {
  it('모든 스키마가 엄격 모드로 컴파일된다 (키워드 오타가 있으면 실패)', () => {
    for (const name of Object.keys(doc.components.schemas)) {
      expect(() => ajv.compile({ $ref: `openapi.json#/components/schemas/${name}` }), name).not.toThrow();
    }
    // 경로·쿼리 매개변수, 요청 본문(JSON·multipart), 응답 본문에 직접 쓴 스키마도 엄격하게 컴파일한다 (독립 재검토 Low)
    let checked = 0;
    for (const [template, item] of Object.entries(doc.paths as Json)) {
      const at = (...rest: (string | number)[]) => pointer('paths', template, ...rest.map(String));
      ((item as Json).parameters ?? []).forEach((param: Json, i: number) => {
        if (param.schema) expect(() => ajv.compile({ $ref: `openapi.json#/${at('parameters', i, 'schema')}` }), `${template} 매개변수`).not.toThrow();
      });
      for (const m of ['get', 'put', 'post', 'delete']) {
        const op = (item as Json)[m] as Json | undefined;
        if (!op) continue;
        (op.parameters ?? []).forEach((param: Json, i: number) => {
          if (!param.schema) return;
          checked++;
          expect(() => ajv.compile({ $ref: `openapi.json#/${at(m, 'parameters', i, 'schema')}` }), `${m} ${template} 매개변수 ${param.name}`).not.toThrow();
        });
        for (const type of Object.keys(op.requestBody?.content ?? {})) {
          checked++;
          expect(() => ajv.compile({ $ref: `openapi.json#/${at(m, 'requestBody', 'content', type, 'schema')}` }), `${m} ${template} 요청 ${type}`).not.toThrow();
        }
        for (const [status, response] of Object.entries((op.responses ?? {}) as Json)) {
          for (const type of Object.keys((response as Json).content ?? {})) {
            checked++;
            expect(() => ajv.compile({ $ref: `openapi.json#/${at(m, 'responses', status, 'content', type, 'schema')}` }), `${m} ${template} ${status}`).not.toThrow();
          }
        }
      }
    }
    for (const [name, param] of Object.entries((doc.components.parameters ?? {}) as Json)) {
      if ((param as Json).schema) expect(() => ajv.compile({ $ref: `openapi.json#/components/parameters/${name}/schema` }), name).not.toThrow();
    }
    expect(checked).toBeGreaterThan(20);
    // 오타 감지 확인: 엄격 모드는 모르는 키워드를 거부한다
    expect(() => ajv.compile({ type: 'object', requird: ['a'] })).toThrow();
  });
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
    const longQ = await call('GET', `/api/public/boards/notices/posts?q=${'가'.repeat(101)}`, undefined, { auth: null, expect: 400 });
    expect(longQ.data.fieldErrors.q).toContain('100자');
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
    // CSRF 토큰 발급 — 204 + XSRF-TOKEN 쿠키(HttpOnly 아님)
    const csrf = await call('GET', '/api/admin/auth/csrf', undefined, { auth: null, expect: 204 });
    expect(csrf.headers.get('set-cookie')).toMatch(/^XSRF-TOKEN=[\w-]+;/);
    expect(csrf.headers.get('set-cookie')).not.toMatch(/HttpOnly/i);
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
    const badHtml = '<p onclick="x()" style="position:fixed">본문</p><script>alert(1)</script><img src="https://example.com/a.png">';
    const saved = await call('PUT', `/api/admin/posts/${id}`, { ...content, bodyHtml: badHtml, version: 1 }, { expect: 200 });
    // 서버가 정리해 저장한다
    expect(saved.data.bodyHtml).toBe('<p>본문</p><img src="https://example.com/a.png">');
    const blocked = await call('POST', `/api/admin/posts/${id}/publish`, { version: saved.data.version }, { expect: 400 });
    expect(blocked.data.issues.length).toBeGreaterThan(0);
    await call('PUT', `/api/admin/posts/${id}`, { ...content, version: 1 }, { expect: 409 });
    const fixed = await call(
      'PUT',
      `/api/admin/posts/${id}`,
      { ...content, bodyHtml: '<div class="krds-section"><h3>개요</h3><p>본문</p></div>', version: saved.data.version },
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

  it('페이지 추가 — 관리자만, 주소 규칙·중복 409, 빈 초안으로 만들어 저장·게시', async () => {
    const created = await call('POST', '/api/admin/pages', { path: '/Color/', title: '서울색', template: 'basic' }, { expect: 201 });
    expect(created.data).toMatchObject({ path: 'color', title: '서울색', template: 'basic', status: 'draft', protected: false, bodyHtml: '' });
    await call('POST', '/api/admin/pages', { path: 'color', title: '중복', template: 'basic' }, { expect: 409 });
    const bad = await call('POST', '/api/admin/pages', { path: 'board/x', title: '예약', template: 'basic' }, { expect: 400 });
    expect(bad.data.fieldErrors.path).toContain('board');
    await call('POST', '/api/admin/pages', { path: '한글', title: '형식', template: 'basic' }, { expect: 400 });
    // 계약 밖 템플릿은 요청 검사를 거치지 않고 직접 보낸다 — 서버가 400으로 거부해야 한다
    const badTemplate = await fetch(`${BASE}/api/admin/pages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ path: 'loc2', title: '템플릿', template: 'location' }),
    });
    expect(badTemplate.status).toBe(400);
    const saved = await call('PUT', `/api/admin/pages/${created.data.id}`, { title: '서울색', bodyHtml: '<h3>올해의 서울색</h3><p>설명</p>', attachments: [], fields: {}, version: 1 }, { expect: 200 });
    await call('POST', `/api/admin/pages/${created.data.id}/publish`, { version: saved.data.version }, { expect: 200 });
    const editorToken = await login('editor', 'editor1234!');
    await call('POST', '/api/admin/pages', { path: 'by-editor', title: '담당자', template: 'basic' }, { auth: editorToken, expect: 403 });
  });

  it('고정 페이지 — 저장·보호 페이지 거부·미리보기', async () => {
    const list = await call('GET', '/api/admin/pages', undefined, { expect: 200 });
    // 메뉴 분류: 메뉴에 연결된 페이지는 그 분류, 하위 페이지는 상위 페이지의 분류, 메뉴에 없으면 null
    const groupOf = (path: string) => list.data.find((p: Json) => p.path === path)?.menuGroup?.label ?? null;
    expect(groupOf('about/overview')).toBe('기관안내');
    expect(groupOf('business/startup')).toBe('사업안내');
    expect(groupOf('policy/privacy')).toBeNull();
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
    // 분류 추가·삭제 (7개까지)
    const current = await call('GET', '/api/admin/menu', undefined, { expect: 200 });
    const added = [...current.data.groups, { id: 'g-new-color', label: '서울색', visible: true, items: [] }];
    const savedAdd = await call('PUT', '/api/admin/menu', { groups: added, version: current.data.version }, { expect: 200 });
    expect(savedAdd.data.groups.map((g: Json) => g.label)).toContain('서울색');
    const tooMany = [...added, ...Array.from({ length: 5 }, (_, i) => ({ id: `g-x${i}`, label: `분류${i}`, visible: true, items: [] }))];
    // 계약 밖 값(분류 8개)은 요청 검사를 거치지 않고 직접 보낸다 — 서버가 400으로 거부해야 한다
    const rejected = await call('PUT', '/api/admin/menu', { groups: tooMany, version: savedAdd.data.version }, { expect: 400, validateRequest: false });
    expect(rejected.data.fieldErrors.groups).toContain('7개');
    await call('PUT', '/api/admin/menu', { groups: current.data.groups, version: savedAdd.data.version }, { expect: 200 });
    const settings = await call('GET', '/api/admin/settings', undefined, { expect: 200 });
    const { version, updatedAt: _u, updatedBy: _b, ...rest } = settings.data;
    const policy = await call('PUT', '/api/admin/settings', { ...rest, sns: [{ kind: 'blog', url: 'https://blog.example.com' }], passwordMaxAgeDays: 60, passwordExpiryAction: 'force', version }, { expect: 200 });
    expect(policy.data).toMatchObject({ passwordMaxAgeDays: 60, passwordExpiryAction: 'force' });
    await call('PUT', '/api/admin/settings', { ...rest, passwordMaxAgeDays: 400, version: version + 1 }, { expect: 400, validateRequest: false });
    await call('PUT', '/api/admin/settings', { ...rest, passwordMaxAgeDays: 90, passwordExpiryAction: 'notice', version: version + 1 }, { expect: 200 });
    const restored = await call('GET', '/api/admin/settings', undefined, { expect: 200 });
    const { version: v2 } = restored.data;
    const last = await call('PUT', '/api/admin/settings', { ...rest, version: v2 }, { expect: 200 });
    // 계약 밖 값(전화번호 형식 아님)은 직접 보낸다 — 서버가 400으로 거부해야 한다
    await call('PUT', '/api/admin/settings', { ...rest, phone: '대표번호', version: last.data.version }, { expect: 400, validateRequest: false });
  });

  it('외부 이미지 가져오기 — 허용 도메인만, 이동 주소도 검사, 파일 내용 확인', async () => {
    const settings = await call('GET', '/api/admin/settings', undefined, { expect: 200 });
    const { version, updatedAt: _u, updatedBy: _b, ...rest } = settings.data;
    // 허용 도메인 밖은 연결하기 전에 거부한다
    const denied = await call('POST', '/api/admin/files/import', { url: `http://127.0.0.1:${IMAGE_PORT}/a.png` }, { expect: 400 });
    expect(denied.data.message).toContain('허용하지 않은 도메인');
    await call('POST', '/api/admin/files/import', { url: 'ftp://seoul.go.kr/a.png' }, { expect: 400 });
    await call('POST', '/api/admin/files/import', { url: '아무 글자' }, { expect: 400 });

    await call('PUT', '/api/admin/settings', { ...rest, imageImportDomains: ['127.0.0.1'], version }, { expect: 200 });
    const imported = await call('POST', '/api/admin/files/import', { url: `http://127.0.0.1:${IMAGE_PORT}/a.png` }, { expect: 201 });
    expect(imported.data).toMatchObject({ name: 'a.png', mimeType: 'image/png', size: PNG_BYTES.length });
    expect(imported.data.url).toMatch(/\/files\/im-/);
    await call('POST', '/api/admin/files/import', { url: `http://127.0.0.1:${IMAGE_PORT}/move` }, { expect: 201 });
    const info = await call('GET', `/api/admin/files?ids=${imported.data.id},없는-id`, undefined, { expect: 200 });
    expect(info.data).toEqual([imported.data]);
    const fake = await call('POST', '/api/admin/files/import', { url: `http://127.0.0.1:${IMAGE_PORT}/fake.png` }, { expect: 400 });
    expect(fake.data.message).toContain('PNG');
    await call('PUT', '/api/admin/settings', { ...rest, version: version + 1 }, { expect: 200 });
  });

  it('사이트 본문 CSS — 올리면 본문 범위로 바꿔 공개, 이미지 짝, 되돌리기, 담당자 403', async () => {
    const before = await call('GET', '/api/admin/site-css', undefined, { expect: 200 });
    expect(before.data.url).toBeUndefined();
    const form = new FormData();
    form.append('file', new Blob([PNG_BYTES], { type: 'image/png' }), 'bg.png');
    const image = await call('POST', '/api/admin/files', form, { expect: 201 });
    const input = {
      sources: [{ name: 'contents.css', css: '.contents .tit { font-size: 1.2rem; background: url(../images/bg.png) } header { display: none } .x { background: url(https://t.example/p.gif) }' }],
      remBase: 15,
      wrapper: '.contents',
      assets: { 'bg.png': image.data.id },
    };
    const saved = await call('PUT', '/api/admin/site-css', { ...input, version: before.data.version }, { expect: 200 });
    expect(saved.data).toMatchObject({ sources: ['contents.css'], rules: 3, missingImages: [], removed: ['외부 주소 이미지'], classes: ['tit', 'x'] });
    expect(saved.data.url).toContain(`v=${saved.data.version}`);
    await call('PUT', '/api/admin/site-css', { ...input, version: before.data.version }, { expect: 409 });

    // 공개 CSS — 틀(header)은 본문 범위 안으로, rem→px, 이미지는 공개 파일
    await call('GET', `/api/public/site-css?v=${saved.data.version}`, undefined, { auth: null, expect: 200 });
    const css = await (await fetch(`${BASE}${saved.data.url}`)).text();
    expect(css).toContain('.cms-post-body .tit{');
    expect(css).toContain('font-size:18px');
    expect(css).toContain('.cms-post-body header{');
    expect(css).not.toMatch(/(^|\n)header/);
    expect(css).toContain(`url(/files/${image.data.id})`);
    expect(css).not.toContain('t.example');
    expect((await fetch(`${BASE}/files/${image.data.id}`)).status).toBe(200);
    const site = await call('GET', '/api/public/site', undefined, { auth: null, expect: 200 });
    expect(site.data.siteCssUrl).toBe(saved.data.url);

    // 잘못된 값 — rem 기준 범위, css가 아닌 파일
    // 계약 밖 값(rem 100)은 요청 검사를 거치지 않고 직접 보낸다
    const badRem = await fetch(`${BASE}/api/admin/site-css`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ ...input, remBase: 100, version: saved.data.version }),
    });
    expect(badRem.status).toBe(400);
    const notCss = await fetch(`${BASE}/api/admin/site-css`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ ...input, sources: [{ name: 'a.js', css: '' }], version: saved.data.version }),
    });
    expect(notCss.status).toBe(400);
    const twice = await call('PUT', '/api/admin/site-css', { ...input, sources: [...input.sources, ...input.sources], version: saved.data.version }, { expect: 400 });
    expect(twice.data.message).toContain('이름이 같은');

    // CSS가 쓰지 않는 파일은 assets에 넣어도 공개되지 않는다
    const privateForm = new FormData();
    privateForm.append('file', new Blob([PNG_BYTES], { type: 'image/png' }), 'secret.png');
    const secret = await call('POST', '/api/admin/files', privateForm, { expect: 201 });
    const sneaky = await call('PUT', '/api/admin/site-css', { ...input, assets: { ...input.assets, 'secret.png': secret.data.id }, version: saved.data.version }, { expect: 200 });
    expect((await fetch(`${BASE}/files/${secret.data.id}`)).status).toBe(404);
    expect((await fetch(`${BASE}${sneaky.data.url}`)).headers.get('cache-control')).toContain('immutable');
    expect((await fetch(`${BASE}/api/public/site-css?v=99999`)).headers.get('cache-control')).toBe('no-cache');

    // 비우기 → 되돌리기
    const cleared = await call('PUT', '/api/admin/site-css', { ...input, sources: [], version: sneaky.data.version }, { expect: 200 });
    expect(cleared.data.url).toBeUndefined();
    expect(cleared.data.history[0]).toMatchObject({ version: sneaky.data.version, sources: ['contents.css'], rules: 3 });
    await call('POST', '/api/admin/site-css/restore', { target: 9999, version: cleared.data.version }, { expect: 404 });
    const restored = await call('POST', '/api/admin/site-css/restore', { target: saved.data.version, version: cleared.data.version }, { expect: 200 });
    expect(restored.data).toMatchObject({ sources: ['contents.css'], rules: 3, version: cleared.data.version + 1 });

    expect(restored.data.files).toEqual(input.sources);
    expect(restored.data.assets).toEqual(input.assets);

    // 사이트 이미지 — 본문 CSS가 쓰는 이미지가 목록에 있고, 내용을 바꿔도 주소는 그대로
    const siteImages = await call('GET', '/api/admin/site-images', undefined, { expect: 200 });
    const bg = (siteImages.data as Json[]).find((f) => f.id === image.data.id);
    expect(bg?.usedBy).toEqual([{ kind: 'site-css', label: '본문 CSS' }]);
    const next = new FormData();
    next.append('file', new Blob([PNG_BYTES, Buffer.from('v2')], { type: 'image/png' }), 'bg.png');
    const replaced = await call('PUT', `/api/admin/files/${image.data.id}`, next, { expect: 200 });
    expect(replaced.data).toMatchObject({ id: image.data.id, url: image.data.url, size: PNG_BYTES.length + 2 });
    expect((await (await fetch(`${BASE}/files/${image.data.id}`)).arrayBuffer()).byteLength).toBe(PNG_BYTES.length + 2);
    const notImage = new FormData();
    notImage.append('file', new Blob([Buffer.from('%PDF-1.4')], { type: 'application/pdf' }), 'a.pdf');
    await call('PUT', `/api/admin/files/${image.data.id}`, notImage, { expect: 400 });
    await call('PUT', '/api/admin/files/없는-id', next, { expect: 404 });
    // 폴더째 고른 파일은 이름에 경로가 붙어 온다 — 파일 이름만 남긴다
    const nested = new FormData();
    nested.append('file', new Blob([PNG_BYTES], { type: 'image/png' }), 'site/images/s1/nested.png');
    expect((await call('POST', '/api/admin/files', nested, { expect: 201 })).data.name).toBe('nested.png');

    const editor = await login('editor', 'editor1234!');
    await call('GET', '/api/admin/site-css', undefined, { auth: editor, expect: 403 });
    await call('GET', '/api/admin/site-images', undefined, { auth: editor, expect: 200 });
    // 다른 시나리오에 영향이 없게 비운다
    await call('PUT', '/api/admin/site-css', { ...input, sources: [], version: restored.data.version }, { expect: 200 });
  });

  it('본문 style 정책 — limited는 허용 속성만 남기고, strict로 바꾸면 모두 지운다', async () => {
    const policy = await call('GET', '/api/admin/content-policy', undefined, { expect: 200 });
    expect(policy.data.style).toBe('limited');
    const bodyHtml = '<p style="text-align:center; position:fixed; z-index:99">가운데</p>';
    const content = { title: 'style 정책', pinned: false, attachments: [], bodyHtml };
    const created = await call('POST', '/api/admin/posts', { boardKey: 'notices', ...content }, { expect: 201 });
    expect(created.data.bodyHtml).toBe('<p style="text-align: center">가운데</p>');

    const settings = await call('GET', '/api/admin/settings', undefined, { expect: 200 });
    const { version, updatedAt: _u, updatedBy: _b, ...rest } = settings.data;
    // 계약 밖 값은 요청 검사를 거치지 않고 직접 보낸다 — 서버가 400으로 거부해야 한다
    const invalid = await fetch(`${BASE}/api/admin/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ ...rest, contentStyle: 'none', version }),
    });
    expect(invalid.status).toBe(400);
    await call('PUT', '/api/admin/settings', { ...rest, contentStyle: 'strict', version }, { expect: 200 });
    expect((await call('GET', '/api/admin/content-policy', undefined, { expect: 200 })).data.style).toBe('strict');
    const saved = await call('PUT', `/api/admin/posts/${created.data.id}`, { ...content, version: created.data.version }, { expect: 200 });
    expect(saved.data.bodyHtml).toBe('<p>가운데</p>');
    // 다른 시나리오에 영향이 없게 되돌린다
    await call('PUT', '/api/admin/settings', { ...rest, contentStyle: 'limited', version: version + 1 }, { expect: 200 });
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

describe('계약 테스트 — 독립 검토 보강', () => {
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

  it('파일 내용이 확장자와 다르면 400 (시그니처 확인)', async () => {
    token = await login('admin', 'admin1234!');
    const fake = new FormData();
    fake.append('file', new Blob(['MZfake']), 'fake.pdf');
    await call('POST', '/api/admin/files', fake, { expect: 400 });
  });

  it('파일 공개 규칙: 업로드만 → 404, 게시본이 쓰면 200(public 캐시), 게시 중단 → 404', async () => {
    token = await login('admin', 'admin1234!');
    const form = new FormData();
    form.append('file', new Blob([pngBytes], { type: 'image/png' }), '안내도.png');
    const up = await call('POST', '/api/admin/files', form, { expect: 201 });
    const fileId = up.data.id as string;
    await call('GET', `/files/${fileId}`, undefined, { auth: null, expect: 404 });
    const content = { title: '파일 공개 시험', pinned: false, bodyHtml: `<p><img src="/files/${fileId}" alt="안내도"></p>`, attachments: [] };
    const created = await call('POST', '/api/admin/posts', { boardKey: 'notices', ...content }, { expect: 201 });
    const published = await call('POST', `/api/admin/posts/${created.data.id}/publish`, { version: created.data.version }, { expect: 200 });
    const open = await call('GET', `/files/${fileId}`, undefined, { auth: null, expect: 200 });
    expect(open.headers.get('cache-control')).toContain('public');
    // 본문 글자에만 id가 있으면(링크·이미지 아님) 공개 근거가 되지 않는다
    const other = await call('POST', '/api/admin/files', (() => { const f = new FormData(); f.append('file', new Blob([pngBytes], { type: 'image/png' }), 'b.png'); return f; })(), { expect: 201 });
    const textOnly = await call('POST', '/api/admin/posts', { boardKey: 'notices', ...content, bodyHtml: `<p>/files/${other.data.id}"</p>` }, { expect: 201 });
    await call('POST', `/api/admin/posts/${textOnly.data.id}/publish`, { version: textOnly.data.version }, { expect: 200 });
    await call('GET', `/files/${other.data.id}`, undefined, { auth: null, expect: 404 });
    await call('POST', `/api/admin/posts/${created.data.id}/unpublish`, { version: published.data.version }, { expect: 200 });
    await call('GET', `/files/${fileId}`, undefined, { auth: null, expect: 404 });
  });

  it('상단고정: 1쪽 맨 위 number 0, 2쪽·검색에서는 빠짐, 번호는 total-(page-1)*size-i', async () => {
    const p1 = await call('GET', '/api/public/boards/notices/posts?page=1&size=10', undefined, { auth: null, expect: 200 });
    const pinned = p1.data.items.filter((r: Json) => r.number === 0);
    expect(pinned.length).toBeGreaterThan(0);
    expect(p1.data.items[0].number).toBe(0);
    const rest = p1.data.items.filter((r: Json) => r.number !== 0);
    rest.forEach((r: Json, i: number) => expect(r.number).toBe(p1.data.total - i));
    const p2 = await call('GET', '/api/public/boards/notices/posts?page=2&size=10', undefined, { auth: null, expect: 200 });
    expect(p2.data.items.some((r: Json) => r.number === 0)).toBe(false);
    p2.data.items.forEach((r: Json, i: number) => expect(r.number).toBe(p2.data.total - 10 - i));
    const q = await call('GET', '/api/public/boards/notices/posts?q=' + encodeURIComponent('안내'), undefined, { auth: null, expect: 200 });
    expect(q.data.items.some((r: Json) => r.number === 0)).toBe(false);
  });

  it('페이지: 템플릿에 없는 칸은 버리고, 저장 시 정리, 게시·게시 중단·휴지통·복원·재휴지통 409', async () => {
    token = await login('admin', 'admin1234!');
    const list = await call('GET', '/api/admin/pages', undefined, { expect: 200 });
    const loc = list.data.find((p: Json) => p.path === 'about/location');
    const page = await call('GET', `/api/admin/pages/${loc.id}`, undefined, { expect: 200 });
    const saved = await call(
      'PUT',
      `/api/admin/pages/${loc.id}`,
      { title: page.data.title, bodyHtml: '<p>교통 <a href="javascript:alert(1)">안내</a></p>', attachments: [], fields: { ...page.data.fields, evil: 'x' }, version: page.data.version },
      { expect: 200 }
    );
    expect(saved.data.fields.evil).toBeUndefined();
    expect(saved.data.bodyHtml).toBe('<p>교통 <a>안내</a></p>');

    const edu = list.data.find((p: Json) => p.path === 'business/education');
    let v = edu.version;
    v = (await call('POST', `/api/admin/pages/${edu.id}/unpublish`, { version: v }, { expect: 200 })).data.version;
    v = (await call('POST', `/api/admin/pages/${edu.id}/publish`, { version: v }, { expect: 200 })).data.version;
    v = (await call('POST', `/api/admin/pages/${edu.id}/trash`, { version: v }, { expect: 200 })).data.version;
    await call('POST', `/api/admin/pages/${edu.id}/trash`, { version: v }, { expect: 409 });
    await call('POST', `/api/admin/pages/${edu.id}/restore`, { version: v }, { expect: 200 });
  });

  it('메뉴: 게시 중이 아닌 대상은 공개 메뉴에서 빠지고, 휴지통 페이지를 가리켜도 저장은 된다', async () => {
    token = await login('admin', 'admin1234!');
    const menu = await call('GET', '/api/admin/menu', undefined, { expect: 200 });
    expect(menu.data.targets['page:business/archive'].available).toBe(false);
    const groups = structuredClone(menu.data.groups);
    groups[1].items.push({ id: 'new-archive', label: '지난 사업', visible: true, target: { kind: 'page', path: 'business/archive' } });
    const saved = await call('PUT', '/api/admin/menu', { groups, version: menu.data.version }, { expect: 200 });
    const pub = await call('GET', '/api/public/menu', undefined, { auth: null, expect: 200 });
    expect(JSON.stringify(pub.data)).not.toContain('지난 사업');
    const dup = structuredClone(saved.data.groups);
    dup[0].items.push({ ...dup[0].items[0], id: 'dup' });
    await call('PUT', '/api/admin/menu', { groups: dup, version: saved.data.version }, { expect: 400 });
  });

  it('로그인: 없는 아이디도 5번 실패하면 같은 잠금(429), 사용 중지 계정은 403', async () => {
    for (let i = 0; i < 5; i++) await call('POST', '/api/admin/auth/login', { username: 'nobody', password: 'x' }, { auth: null, expect: 401 });
    const locked = await call('POST', '/api/admin/auth/login', { username: 'nobody', password: 'x' }, { auth: null, expect: 429 });
    expect(locked.data.code).toBe('login-locked');
    expect(Number(locked.headers.get('retry-after'))).toBeGreaterThan(0);
    token = await login('admin', 'admin1234!');
    const issued = await call('POST', '/api/admin/users', { username: 'stopped', name: '중지', role: 'editor' }, { expect: 201 });
    await call('PUT', `/api/admin/users/${issued.data.account.id}`, { name: '중지', role: 'editor', active: false, version: 1 }, { expect: 200 });
    await call('POST', '/api/admin/auth/login', { username: 'stopped', password: issued.data.temporaryPassword }, { auth: null, expect: 403 });
  });

  it('없는 대상 404, 본인 초기화 409, 변경 기록 삭제 405', async () => {
    token = await login('admin', 'admin1234!');
    await call('PUT', '/api/admin/boards/zzzz', { name: 'x', listSize: 10, categories: [] }, { expect: 404 });
    await call('PUT', '/api/admin/posts/99999', { title: 'x', pinned: false, bodyHtml: '', attachments: [], version: 1 }, { expect: 404 });
    await call('POST', '/api/admin/posts/99999/publish', { version: 1 }, { expect: 404 });
    await call('GET', '/api/admin/posts/99999/preview', undefined, { expect: 404 });
    await call('PUT', '/api/admin/pages/99999', { title: 'x', bodyHtml: '', attachments: [], fields: {}, version: 1 }, { expect: 404 });
    await call('POST', '/api/admin/pages/99999/publish', { version: 1 }, { expect: 404 });
    await call('GET', '/api/admin/pages/99999/preview', undefined, { expect: 404 });
    await call('PUT', '/api/admin/users/999', { name: 'x', role: 'editor', active: true, version: 1 }, { expect: 404 });
    await call('POST', '/api/admin/users/999/reset-password', { version: 1 }, { expect: 404 });
    const me = await call('GET', '/api/admin/users/1', undefined, { expect: 200 });
    await call('POST', '/api/admin/users/1/reset-password', { version: me.data.version }, { expect: 409 });
    await call('DELETE', '/api/admin/audit', undefined, { expect: 405 });
  });

  it('변경 기록: 행동·수행자·대상이 규칙대로 남는다', async () => {
    token = await login('admin', 'admin1234!');
    const audit = await call('GET', '/api/admin/audit?size=100', undefined, { expect: 200 });
    const items = audit.data.items as Json[];
    const find = (action: string) => items.find((e) => e.action === action);
    expect(find('login.locked')?.actor?.username).toBe('(등록되지 않은 아이디)');
    expect(find('login.inactive')?.result).toBe('denied');
    expect(find('post.unpublish')?.target?.label).toContain('게시글 #');
    expect(find('page.trash')?.target?.type).toBe('page');
    expect(find('menu.save')?.actor?.username).toBe('admin');
    expect(find('access.denied')?.target?.label).toMatch(/^GET \/api\/admin\//);
    expect(find('account.update')?.detail).toContain('사용: 사용 중 → 사용 중지');
  });

  it('계약의 모든 동작을 한 번 이상 호출했다', () => {
    const missing = allOperations().filter((op) => !called.has(op));
    expect(missing).toEqual([]);
  });
});
