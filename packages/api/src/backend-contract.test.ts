/**
 * 실제 백엔드 계약 검사 — apps/backend가 구현한 동작을 openapi.yaml(1.0.0)로 검사한다.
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
const IMPLEMENTED = ['GET /api/public/site'];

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
