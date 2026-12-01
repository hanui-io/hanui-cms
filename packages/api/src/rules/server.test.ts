/** 본문 규칙 도우미 — 정답 예제(fixtures)와 같은 결과를 HTTP로 돌려주는지, 토큰·크기·형식 오류 */
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { handle, stopWorkers } from './server';
import { MAX_DEPTH, nestingDepth } from './work';

const fixture = (name: string) =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../fixtures/${name}.json`, import.meta.url)), 'utf8')).cases as Record<string, any>[];

let server: Server;
let base = '';
beforeAll(async () => {
  server = createServer((req, res) => void handle(req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await stopWorkers();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const post = async (path: string, body: unknown) => {
  const res = await fetch(`${base}${path}`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
};

describe('본문 규칙 도우미', () => {
  it('정리 결과가 html-policy.json과 같다 (+ 다시 정리해도 같다)', async () => {
    for (const c of fixture('html-policy')) {
      const r = await post('/sanitize', { html: c.input, style: c.style, existingFileIds: [] });
      expect(r.data.html, c.name).toBe(c.output);
      expect((await post('/sanitize', { html: r.data.html, style: c.style })).data.html, c.name).toBe(c.output);
    }
  });

  it('전체 주소 → 상대 주소가 file-urls.json과 같다 (있는 id만)', async () => {
    for (const c of fixture('file-urls')) {
      const r = await post('/sanitize', { html: c.input, style: 'strict', existingFileIds: c.existing });
      expect(r.data.html, c.name).toBe(c.output);
    }
  });

  it('게시 전 검사가 content-check.json과 같다', async () => {
    for (const c of fixture('content-check')) {
      // 정답 예제는 /files/<아무 id>를 업로드 파일로 본다
      const uploaded = [...String(c.html).matchAll(/\/files\/([\w-]+)/g)].map((m) => m[1]);
      const r = await post('/check', { html: c.html, uploadedFileIds: uploaded });
      expect(r.data.issues.map(({ rule, severity, path }: any) => ({ rule, severity, path })), c.name).toEqual(c.issues);
      expect(r.data.blocking, c.name).toBe(c.issues.some((i: any) => i.severity === 'error'));
    }
  });

  it('본문이 쓰는 파일 id는 img src·a href의 상대 주소만', async () => {
    const r = await post('/sanitize', {
      html: '<p><img src="/files/up-1" alt="a"><a href="/files/up-2">첨부</a><a href="https://x.go.kr/files/up-3">밖</a> /files/up-4 <img src="/files/up-1" alt="b"></p>',
      style: 'strict',
    });
    expect(r.data.fileRefs).toEqual(['up-1', 'up-2']);
  });

  it('비교 키는 공백 차이를 무시하고, 빈 본문을 알려 준다', async () => {
    const a = await post('/sanitize', { html: '<p>가</p>\n\n  <p>나</p>', style: 'strict' });
    const b = await post('/sanitize', { html: '<p>가</p><p>나</p>', style: 'strict' });
    expect(a.data.compareKey).toBe(b.data.compareKey);
    expect((await post('/sanitize', { html: '<p>&nbsp;</p><p> </p>', style: 'strict' })).data.empty).toBe(true);
    expect((await post('/sanitize', { html: '<p><img src="/files/x" alt="포스터"></p>', style: 'strict' })).data.empty).toBe(false);
  });

  it('너무 깊게 겹친 본문은 422로 바로 거부하고 다른 요청은 계속 처리한다', async () => {
    const start = Date.now();
    const deep = await post('/sanitize', { html: '<div>'.repeat(200_000), style: 'strict' });
    expect(deep.status).toBe(422);
    expect(deep.data.message).toContain('깊게 겹쳐');
    expect((await post('/check', { html: '<span>'.repeat(MAX_DEPTH + 1) })).status).toBe(422);
    expect(Date.now() - start).toBeLessThan(3000);
    expect((await post('/sanitize', { html: '<p>정상</p>', style: 'strict' })).data.html).toBe('<p>정상</p>');
  });

  it('겹침 깊이는 끝 태그를 생략할 수 있는 요소·빈 요소를 세지 않는다', () => {
    expect(nestingDepth('<table>' + '<tr><td>칸'.repeat(500) + '</table>')).toBe(1);
    expect(nestingDepth('<ul>' + '<li>항목'.repeat(500) + '</ul>')).toBe(1);
    expect(nestingDepth('<div><div><span>a</span></div></div><br><img src="/x">')).toBe(3);
    expect(nestingDepth('<!-- <div><div> --><p>a')).toBe(0);
  });

  it('본문 CSS 변환이 site-css.json과 같다', async () => {
    for (const c of fixture('site-css')) {
      const assets = Object.fromEntries(Object.entries(c.assets as Record<string, string>).map(([k, id]) => [k, id]));
      const r = await post('/site-css', { sources: c.sources, remBase: c.remBase, textBase: c.textBase, wrapper: c.wrapper, assets });
      expect(r.status, c.name).toBe(200);
      const o = c.output;
      expect({ css: r.data.css, rules: r.data.rules, rem: r.data.rem, images: r.data.images, missingImages: r.data.missingImages, removed: r.data.removed, classes: r.data.classes }, c.name)
        .toEqual({ css: o.css, rules: o.rules, rem: o.rem, images: o.images, missingImages: o.missingImages, removed: o.removed, classes: o.classes });
    }
    expect((await post('/site-css', { sources: 'x', remBase: 16 })).status).toBe(400);

    // 한계(MAX_CSS_DEPTH=64)를 **넘으면** 거부한다. 전에는 5000겹을 보내
    // "변환하다 스택이 넘치는 것"에 기댔는데, 스택이 언제 넘치는지는 기계와
    // 실행마다 달라 같은 CI에서 두 번 통과하고 한 번 실패했다(2026-12-01).
    // 이제 한계값으로 판정하므로 어디서 돌려도 결과가 같다.
    const nest = (n: number) => '@media screen{'.repeat(n) + 'p{color:red}' + '}'.repeat(n);
    const deep = await post('/site-css', { sources: [{ name: 'a.css', css: nest(5000) }], remBase: 16, wrapper: '', assets: {} });
    expect(deep.status).toBe(422);
    expect(deep.data.message).toContain('너무 깊게');

    // 한계 바로 위/아래 — 경계에서 뒤집히는지 본다.
    const over = await post('/site-css', { sources: [{ name: 'a.css', css: nest(64) }], remBase: 16, wrapper: '', assets: {} });
    expect(over.status, '64겹 + 안쪽 규칙 = 65단계라 거부').toBe(422);
    const under = await post('/site-css', { sources: [{ name: 'a.css', css: nest(63) }], remBase: 16, wrapper: '', assets: {} });
    expect(under.status, '63겹 + 안쪽 규칙 = 64단계라 통과').toBe(200);
  });

  it('형식 오류 400, 너무 큰 요청 413, 없는 주소 404', async () => {
    expect((await post('/sanitize', '[1]')).status).toBe(400);
    expect((await post('/sanitize', '{')).status).toBe(400);
    expect((await post('/sanitize', { html: 1 })).status).toBe(400);
    expect((await post('/sanitize', { html: 'a'.repeat(9 * 1024 * 1024) })).status).toBe(413);
    expect((await post('/nope', {})).status).toBe(404);
  });
});
