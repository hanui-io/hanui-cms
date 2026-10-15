import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// 제품 버전은 저장소 루트 package.json 하나가 기준 — 백엔드(pom)·앱 패키지가 같은 값이어야 한다 (GS: 화면·설치물에서 같은 버전 확인)
const root = fileURLToPath(new URL('../../../', import.meta.url));
const versionOf = (path: string) => (JSON.parse(readFileSync(`${root}${path}`, 'utf8')) as { version: string }).version;

describe('제품 버전', () => {
  const product = versionOf('package.json');

  it('주.부.수 형식이다', () => {
    expect(product).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('백엔드 pom의 버전이 같다', () => {
    const pom = readFileSync(`${root}apps/backend/pom.xml`, 'utf8');
    // <parent> 블록을 뺀 첫 <version>이 이 프로젝트의 버전
    const own = pom.replace(/<parent>[\s\S]*?<\/parent>/, '').match(/<artifactId>hanui-cms-backend<\/artifactId>\s*<version>([^<]+)<\/version>/);
    expect(own?.[1]).toBe(product);
  });

  it('앱·패키지의 버전이 같다', () => {
    for (const p of ['apps/admin', 'apps/public', 'packages/api', 'packages/site-config', 'packages/views']) {
      expect(versionOf(`${p}/package.json`), p).toBe(product);
    }
  });
});
