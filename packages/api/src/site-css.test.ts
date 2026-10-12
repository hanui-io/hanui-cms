import { describe, expect, it } from 'vitest';
import parse from 'css-tree/parser';
import generate from 'css-tree/generator';
import { convertSiteCss, guessRemBase, guessWrapper } from './site-css';

const run = (css: string, opts: { remBase?: number; textBase?: number; wrapper?: string; assets?: Record<string, string> } = {}) =>
  convertSiteCss([{ name: 'a.css', css }], {
    remBase: opts.remBase ?? 16,
    textBase: opts.textBase,
    wrapper: opts.wrapper ?? '',
    assetUrl: (name) => opts.assets?.[name] ?? null,
  });

/**
 * 결과를 브라우저처럼 다시 읽어 보장을 확인한다 — 모든 선택자는 본문 클래스로 시작하고 그 뒤 첫 결합자는 형제(+ ~)가 아니며,
 * 주소는 올린 파일(/files/)·안전한 data 이미지뿐이다.
 */
const assertContained = (css: string) => {
  const ast = parse(css) as any;
  const visit = (node: any, inKeyframes = false) => {
    for (const n of node?.children?.toArray?.() ?? []) {
      if (n.type === 'Rule' && !inKeyframes) {
        for (const sel of n.prelude.children.toArray()) {
          const parts = sel.children.toArray();
          expect(parts[0], generate(sel)).toMatchObject({ type: 'ClassSelector', name: 'cms-post-body' });
          const comb = parts.find((p: any) => p.type === 'Combinator');
          if (comb) expect(['+', '~']).not.toContain(comb.name.trim());
        }
      }
      if (n.type === 'Atrule') expect(['media', 'supports', 'container', 'keyframes', '-webkit-keyframes']).toContain(n.name.toLowerCase());
      if (n.type === 'Url') expect(n.value).toMatch(/^(\/files\/|data:image\/(png|jpe?g|gif|webp);)/);
      if (n.type === 'Function') expect(['image-set', '-webkit-image-set', 'src', 'element', 'url']).not.toContain(n.name.toLowerCase());
      if (n.type === 'Raw') throw new Error(`읽을 수 없는 값이 남음: ${n.value}`);
      const nextKeyframes = inKeyframes || (n.type === 'Atrule' && /keyframes$/i.test(n.name));
      if (n.block) visit(n.block, nextKeyframes);
      if (n.value && typeof n.value === 'object') visit(n.value, nextKeyframes);
      visit(n, nextKeyframes);
    }
  };
  visit(ast);
};

describe('convertSiteCss — 본문 범위', () => {
  it('모든 선택자를 본문 범위로 가둔다', () => {
    const r = run('.tit { color: red } h2, p { margin: 0 }');
    expect(r.css).toContain('.cms-post-body .tit{color:red}');
    expect(r.css).toContain('.cms-post-body h2,.cms-post-body p{margin:0}');
    expect(r.rules).toBe(2);
    assertContained(r.css);
  });

  it('html·body·:root·감싸개는 본문 상자 자체로, 비슷한 이름(.contents_wide)은 안에 넣는다', () => {
    const r = run('html { color: #000 } body .x { a: b } :root { --c: 1 } .contents .tit { a: b } .contents { c: d } .contents_wide { e: f } body > .contents .y { g: h }', {
      wrapper: '.contents',
    });
    expect(r.css).toContain('.cms-post-body{color:#000}');
    expect(r.css).toContain('.cms-post-body .x{a:b}');
    expect(r.css).toContain('.cms-post-body .tit{a:b}');
    expect(r.css).toContain('.cms-post-body{c:d}');
    expect(r.css).toContain('.cms-post-body .contents_wide{e:f}');
    expect(r.css).toContain('.cms-post-body .y{g:h}');
    assertContained(r.css);
  });

  it('본문 옆(형제)으로 넘어가는 선택자는 — 이미 본문 클래스로 시작해도 — 버린다', () => {
    const r = run(
      '.contents ~ footer { a: b } .cms-post-body ~ .krds-footer { a: b } .cms-post-body.x + header { a: b } html + body { a: b } body > .contents ~ nav { a: b } + .x { a: b } .ok { a: b }',
      { wrapper: '.contents' }
    );
    expect(r.css).not.toMatch(/footer|header|nav/);
    expect(r.css).toContain('.cms-post-body .ok');
    expect(r.removed).toContain('본문 밖을 가리키는 선택자');
    assertContained(r.css);
  });

  it(':is() 안의 쉼표와 따옴표 안의 } 를 브라우저처럼 읽는다', () => {
    const r = run('.a:is(.b, .c) { x: y } .d::after { content: "}" } .header { display: none }');
    expect(r.css).toContain('.cms-post-body .a:is(.b,.c){x:y}');
    expect(r.css).toContain('.cms-post-body .header{display:none}');
    expect(r.css).toContain('content:"}"');
    assertContained(r.css);
  });

  it('닫히지 않은 문자열·주석·이스케이프로 규칙 경계를 흐려도 본문 밖으로 나가지 못한다', () => {
    const inputs = [
      '.a { content: "abc } .header { display: none }',
      '.a { content: "/*" } .b { c: d } /* "*/ .header { display: none }',
      '.a { x: \\7d } .header { display: none }',
      '.a\\7b { x: y } .header { display: none }',
      '.a { x: y',
      '@media screen { .a { x: y } } } .header { display: none }',
    ];
    for (const css of inputs) assertContained(run(css).css);
  });

  it('감싸개 바로 뒤의 태그·*는 본문 클래스에 붙지 않는다 (.cms-post-bodyx 방지), 큰 rem 값은 버린다', () => {
    const r = run('.contents* { a: b } body*p { c: d } .x { width: 1e400rem }', { wrapper: '.contents' });
    expect(r.css).not.toMatch(/cms-post-body[\w*]/);
    expect(r.css).not.toContain('Infinity');
    assertContained(r.css);
  });

  it('중첩 규칙·& 선택자·@layer·@scope는 버린다', () => {
    const r = run('.a { color: red; .b { x: y } & .c { x: y } } @layer x { .d { e: f } } @scope (.x) { .e { f: g } }');
    expect(r.css).not.toMatch(/ \.b| \.c| \.d| \.e|@layer|@scope/);
    assertContained(r.css);
  });
});

describe('convertSiteCss — 값 바꾸기·빼기', () => {
  it('본문 글자 크기 키우기 — 원본 15px 기준을 17px로: rem은 17 기준 px, 글자 크기·줄 높이 px는 17/15배, 그 밖의 px·em은 그대로', () => {
    const r = run('.a { font-size: 1.133rem; margin: 1rem 15px; line-height: 30px } .b { font: bold 15px/1.5 sans-serif; width: 300px } .c { font-size: 1.2em }', { remBase: 15, textBase: 17 });
    expect(r.css).toContain('font-size:19.26px');
    expect(r.css).toContain('margin:17px 15px');
    expect(r.css).toContain('line-height:34px');
    expect(r.css).toContain('font:bold 17px/1.5 sans-serif');
    expect(r.css).toContain('width:300px');
    expect(r.css).toContain('font-size:1.2em');
    expect(r.scaled).toBe(2);
    expect(run('.a { font-size: 15px }', { remBase: 15 }).css).toContain('font-size:15px');
  });

  it('rem을 원본 기준 px로 바꾼다', () => {
    const r = run('.a { font-size: 1.2rem; margin: .5rem 2rem }', { remBase: 15 });
    expect(r.css).toContain('font-size:18px');
    expect(r.css).toContain('margin:7.5px 30px');
    expect(r.rem).toBe(3);
  });

  it('이미지는 파일 이름으로 짝을 맞추고, 없는 이미지는 알린다', () => {
    const r = run('.a { background: url(../../images/comm/bg.png) no-repeat } .b { background: url("x/none.gif") }', {
      assets: { 'bg.png': '/files/up-1' },
    });
    expect(r.css).toContain('url(/files/up-1)no-repeat');
    expect(r.css).toContain('.cms-post-body .b{background:none}');
    expect(r.images).toEqual(['bg.png', 'none.gif']);
    expect(r.missingImages).toEqual(['none.gif']);
    assertContained(r.css);
  });

  it('외부 주소는 어떤 모양이든 불러오지 못한다 (이스케이프·image-set·사용자 정의 속성·svg data)', () => {
    const r = run(
      [
        '.a { background: url(https://t.example/p.gif) }',
        '.b { background: url("//t.example/p.gif") }',
        '.c { background: u\\72l(https://t.example/p.gif) }',
        '.d { background: image-set("https://t.example/p.gif" 1x) }',
        '.e { background: -webkit-image-set(url(https://t.example/p.gif) 1x) }',
        '.f { --x: url(https://t.example/p.gif); background: var(--x) }',
        '.g { background: url(data:image/svg+xml;utf8,<svg/>) }',
        '.h { background: url(data:image/png;base64,AAAA) }',
        '.i { background: url(https\\3a //t.example/p.gif) }',
        '.j { list-style: src("https://t.example/p.gif") }',
      ].join('\n')
    );
    expect(r.css).not.toContain('t.example');
    expect(r.css).not.toContain('svg');
    expect(r.css).toContain('data:image/png;base64,AAAA');
    assertContained(r.css);
  });

  it('@import·@font-face·스크립트 실행 속성은 뺀다. @media 안도 본문 범위로', () => {
    const r = run(
      '@import url(x.css); @font-face { font-family: X; src: url(x.woff) } .a { width: expression(alert(1)) } .b { behavior: url(x.htc) } .c { beh\\61vior: url(x.htc) } @media (max-width: 767px) { .d { e: f } }'
    );
    expect(r.css).not.toMatch(/@import|@font-face|expression|behavior|beh\\61vior|x\.htc/);
    expect(r.css).toContain('@media (max-width:767px){.cms-post-body .d{e:f}}');
    expect(r.removed).toEqual(expect.arrayContaining(['@import', '@font-face', '스크립트 실행 속성']));
    assertContained(r.css);
  });

  it('@keyframes는 선택자를 바꾸지 않고 안의 값만 고친다', () => {
    const r = run('@keyframes spin { from { top: 1rem } to { background: url(https://t.example/a.png) } }', { remBase: 10 });
    expect(r.css).toContain('@keyframes spin{from{top:10px}to{background:none}}');
    assertContained(r.css);
  });

  it('여러 파일은 이름순(앞 번호)으로 합치고, 꾸미는 클래스 목록을 준다', () => {
    const r = convertSiteCss(
      [
        { name: '10-fix.css', css: '.cms-post-body .org { gap: 1px }' },
        { name: '2-contents.css', css: '.org .item:not(.x) { a: b } .krds-x { c: d }' },
      ],
      { remBase: 16, wrapper: '', assetUrl: () => null }
    );
    expect(r.css.indexOf('2-contents.css')).toBeLessThan(r.css.indexOf('10-fix.css'));
    expect(r.css).toContain('.cms-post-body .org{gap:1px}');
    expect(r.classes).toEqual(['item', 'org', 'x']);
  });
});

describe('추정', () => {
  it('rem 기준 — html 글자 크기(px·%)', () => {
    expect(guessRemBase('html, body { font-size: 15px }')).toBe(15);
    expect(guessRemBase('a { color: red } b { c: d } html,body,th { font-size:15px; }')).toBe(15);
    expect(guessRemBase('html{font-size:62.5%}')).toBe(10);
    expect(guessRemBase('.a { font-size: 12px }')).toBeNull();
  });

  it('본문 감싸개 — 선택자 맨 앞에 많이 나오는 이름', () => {
    expect(guessWrapper('.contents .a{} .contents .b{} #content .c{}')).toBe('.contents');
    expect(guessWrapper('.a .b{}')).toBe('');
  });
});
