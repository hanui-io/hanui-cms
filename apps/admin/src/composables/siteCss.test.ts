import { describe, expect, it } from 'vitest';
import { defaultCssOn, pickCssFiles } from './siteCss';

const entry = (path: string) => ({ path, file: new File([''], path.split('/').pop()!) });

describe('본문 CSS 고르기', () => {
  it('CSS만 이름순으로 고르고, 본문용이 아닐 것 같은 파일은 기본으로 끈다', () => {
    const picks = pickCssFiles([entry('site/css/reset.css'), entry('site/css/contents.css'), entry('site/a.html'), entry('site/css/comm.css'), entry('site/node_modules/x/x.css')]);
    expect(picks.map((p) => [p.path, p.on])).toEqual([
      ['site/css/comm.css', true],
      ['site/css/contents.css', true],
      ['site/css/reset.css', false],
    ]);
  });

  it('초기화·첫 화면·틀·라이브러리 CSS는 끈다', () => {
    expect(['main.css', 'layout.css', 'swiper-bundle.min.css', 'normalize.css', 'header.css'].map(defaultCssOn)).toEqual([false, false, false, false, false]);
    expect(['contents.css', 'sub.css', 'maintenance.css'].map(defaultCssOn)).toEqual([true, true, true]);
  });
});

describe('본문 CSS 합치기 — 고친 파일만 올려도 되게', () => {
  it('같은 이름은 바꾸고, 새 이름은 더하고, 나머지는 그대로 둔다', async () => {
    const { mergeSources } = await import('./siteCss');
    const r = mergeSources(
      [
        { name: 'comm.css', css: 'a' },
        { name: 'contents.css', css: 'b' },
      ],
      [
        { name: 'contents.css', css: 'b2' },
        { name: 'site-fix.css', css: 'c' },
      ]
    );
    expect(r.sources).toEqual([
      { name: 'comm.css', css: 'a' },
      { name: 'contents.css', css: 'b2' },
      { name: 'site-fix.css', css: 'c' },
    ]);
    expect([r.replaced, r.added, r.kept]).toEqual([['contents.css'], ['site-fix.css'], ['comm.css']]);
  });
});
