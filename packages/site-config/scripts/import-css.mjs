#!/usr/bin/env node
/**
 * 퍼블리싱 원본 CSS를 사이트 본문 CSS(src/site.css)로 가져오기 — docs/publishing-guide.md §5
 *
 *   pnpm site-css <원본.css> [원본2.css …] [--rem-base 15] [--strip .contents] [--asset-base /site/]
 *
 * 하는 일
 *  1. 선택자를 본문 범위로: `.tit_square` → `.cms-post-body .tit_square`, `html`·`body`·`:root` → `.cms-post-body`
 *     (KRDS 헤더·메뉴·푸터·관리자 화면에 영향이 없게)
 *     --strip: 원본의 본문 감싸개 클래스(사이트 가져오기가 가져온 본문 영역, 예: .contents)를 본문 범위로 바꾼다
 *              `.contents .tit_square` → `.cms-post-body .tit_square`
 *  2. rem → px: 원본의 rem 기준(html 글자 크기, 기본 16)으로 바꾼다. KRDS는 기준이 10px라 그대로 두면 글자가 작아진다.
 *  3. url(../../images/a.png) → url(/site/images/a.png): 디자인 이미지는 apps/public/public/site/ 아래에 같은 구조로 둔다.
 *  4. @import·@font-face·@charset·소스맵 주석은 뺀다(폰트는 KRDS 글꼴을 쓴다).
 *  5. src/site.css의 "가져온 CSS" 구역만 바꾼다(직접 쓴 보정은 그대로).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCOPE = '.cms-post-body';
const here = dirname(fileURLToPath(import.meta.url));
const TARGET = resolve(here, '../src/site.css');
const START = '/* ===== 가져온 CSS 시작';
const END = '/* ===== 가져온 CSS 끝 ===== */';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  if (i < 0) return fallback;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
};
const remBase = Number(opt('--rem-base', '16'));
const assetBase = opt('--asset-base', '/site/');
const strip = opt('--strip', '');
const files = args;
if (!files.length) {
  console.error('사용법: pnpm site-css <원본.css> [원본2.css …] [--rem-base 15] [--strip .contents] [--asset-base /site/]');
  process.exit(1);
}

const stats = { rules: 0, rem: 0, urls: new Set(), skipped: [] };

const scopeSelector = (selector) =>
  selector
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      if (s.startsWith(SCOPE)) return s;
      // 원본 본문 감싸개(.contents) — 그 자체이거나 맨 앞이면 본문 범위로
      if (strip && (s === strip || s.startsWith(`${strip} `) || s.startsWith(`${strip}:`) || s.startsWith(`${strip}.`) || s.startsWith(`${strip}>`))) {
        return `${SCOPE}${s.slice(strip.length)}`;
      }
      // html·body·:root는 본문 상자 자체로
      const m = /^(html|body|:root)(\s*body)?\b/i.exec(s);
      if (m) return `${SCOPE}${s.slice(m[0].length)}`;
      return `${SCOPE} ${s}`;
    })
    .join(',\n');

const convertBody = (body) =>
  body
    .replace(/(?<![\w.-])(\d*\.?\d+)rem\b/g, (_m, n) => {
      stats.rem++;
      return `${Math.round(Number(n) * remBase * 100) / 100}px`;
    })
    .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (whole, q, url) => {
      if (/^(data:|https?:|\/\/|\/)/i.test(url)) return whole;
      const clean = url.replace(/^(\.\.?\/)+/, '');
      stats.urls.add(clean);
      return `url(${q}${assetBase}${clean}${q})`;
    });

/** 블록 단위로 읽는다 — @media·@supports 안은 한 번 더 들어가고, @keyframes·@font-face 등은 그대로 두거나 뺀다 */
const transform = (css) => {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open < 0) break;
    const head = css.slice(i, open).trim();
    // 짝 맞는 닫는 괄호
    let depth = 1;
    let j = open + 1;
    while (j < css.length && depth) {
      if (css[j] === '{') depth++;
      else if (css[j] === '}') depth--;
      j++;
    }
    const inner = css.slice(open + 1, j - 1);
    if (/^@(media|supports)/i.test(head)) out += `${head} {\n${transform(inner)}}\n`;
    else if (/^@font-face/i.test(head)) stats.skipped.push('@font-face');
    else if (/^@(-webkit-)?keyframes/i.test(head)) out += `${head} {${inner}}\n`;
    else if (head.startsWith('@')) stats.skipped.push(head.split(/\s/)[0]);
    else if (head) {
      stats.rules++;
      out += `${scopeSelector(head)} {${convertBody(inner)}}\n`;
    }
    i = j;
  }
  return out;
};

const blocks = files.map((file) => {
  let css = readFileSync(file, 'utf8');
  css = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@charset[^;]*;/gi, '')
    .replace(/@import[^;]*;/gi, () => {
      stats.skipped.push('@import');
      return '';
    });
  return `/* ${basename(file)} */\n${transform(css)}`;
});

const today = new Date().toISOString().slice(0, 10);
const section = `${START}: ${files.map((f) => basename(f)).join(', ')} (${today}, rem 기준 ${remBase}px${strip ? `, 감싸개 ${strip}` : ''}) — pnpm site-css로 다시 만듦. 여기는 직접 고치지 말고 원본을 고친 뒤 다시 가져오세요 ===== */\n${blocks.join('\n')}${END}`;

const current = readFileSync(TARGET, 'utf8');
const s = current.indexOf(START);
const e = current.indexOf(END);
const next = s >= 0 && e > s ? current.slice(0, s) + section + current.slice(e + END.length) : `${current.trimEnd()}\n\n${section}\n`;
writeFileSync(TARGET, next);

console.log(`src/site.css에 가져왔습니다 — 규칙 ${stats.rules}개, rem→px ${stats.rem}곳 (기준 ${remBase}px)`);
if (stats.urls.size) {
  console.log(`\n디자인 이미지 ${stats.urls.size}개 — apps/public/public${assetBase} 아래에 같은 경로로 두세요:`);
  for (const u of stats.urls) console.log(`  ${assetBase}${u}`);
}
const skipped = [...new Set(stats.skipped)];
if (skipped.length) console.log(`\n뺀 것: ${skipped.join(', ')} (폰트는 KRDS 글꼴, import한 파일은 따로 가져오기)`);
