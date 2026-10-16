// 사용 설명서 묶기 — docs/manual/*.md(차례 순서)를 한 장짜리 HTML과 납품용 PDF로 만든다.
// 실행: node docs/manual/build.mjs   (결과: docs/manual/dist/manual.html·images/·hanui-cms-manual-<버전>.pdf — 배포판 묶음에 들어간다)
// 원본은 Markdown이다. 화면이 바뀌면 capture.mjs로 다시 찍고 이 스크립트를 다시 돌린다.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Marked } from 'marked';
import { chromium } from 'playwright';

const dir = fileURLToPath(new URL('./', import.meta.url));
const root = fileURLToPath(new URL('../../', import.meta.url));
const version = JSON.parse(readFileSync(`${root}package.json`, 'utf8')).version;
const dist = `${dir}dist/`;

// 차례: README(첫 장) 다음 번호 순서
const chapters = ['README.md', ...readdirSync(dir).filter((f) => /^\d{2}-.+\.md$/.test(f)).sort()];
const chapterId = (file) => (file === 'README.md' ? 'intro' : file.replace(/\.md$/, ''));

/** 제목 글자 → id (한글 유지, 공백은 -) */
const slug = (text) =>
  text
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');

const toc = [];
const renderChapter = (file) => {
  const id = chapterId(file);
  const used = new Set();
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const text = this.parser.parseInline(tokens);
        let hid = `${id}--${slug(text)}`;
        while (used.has(hid)) hid += '-';
        used.add(hid);
        if (depth <= 2) toc.push({ depth, text, href: `#${depth === 1 ? id : hid}` });
        return depth === 1 ? `<h1 id="${id}">${text}</h1>\n` : `<h${depth} id="${hid}">${text}</h${depth}>\n`;
      },
      link({ href, title, tokens }) {
        const text = this.parser.parseInline(tokens);
        // 장 사이 링크(02-posts.md, 02-posts.md#제목)는 한 장짜리 안의 위치로
        const m = href.match(/^(?:\.\/)?((?:README|\d{2}-[^#]+)\.md)(?:#(.+))?$/);
        if (m) href = m[2] ? `#${chapterId(m[1])}--${slug(decodeURIComponent(m[2]))}` : `#${chapterId(m[1])}`;
        // 같은 장 안의 링크(#제목)도 한 장짜리의 id(장--제목)로
        else if (href.startsWith('#')) href = `#${id}--${slug(decodeURIComponent(href.slice(1)))}`;
        const external = /^https?:/.test(href);
        return `<a href="${href}"${title ? ` title="${title}"` : ''}${external ? ' rel="noopener"' : ''}>${text}</a>`;
      },
    },
  });
  return `<section class="chapter" aria-labelledby="${id}">\n${marked.parse(readFileSync(`${dir}${file}`, 'utf8'))}</section>`;
};

const body = chapters.map(renderChapter).join('\n');
const tocHtml = toc
  .filter((t) => t.depth === 1 || t.depth === 2)
  .map((t) => `<li class="toc-${t.depth}"><a href="${t.href}">${t.text.replace(/<[^>]+>/g, '')}</a></li>`)
  .join('\n');

const html = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>HANUI CMS 사용 설명서 ${version}</title>
<style>
  :root { --text: #1e2124; --subtle: #464c53; --line: #cdd1d5; --primary: #0b50d0; --bg-soft: #f4f5f6; }
  * { box-sizing: border-box; }
  body { margin: 0; color: var(--text); font: 16px/1.7 Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif; word-break: keep-all; }
  .skip { position: absolute; left: -999px; }
  .skip:focus { left: 16px; top: 16px; background: #fff; padding: 8px; }
  main { max-width: 860px; margin: 0 auto; padding: 32px 16px 64px; }
  .cover { padding: 96px 0 48px; border-bottom: 2px solid var(--text); margin-bottom: 32px; }
  .cover h1 { font-size: 36px; margin: 0 0 8px; }
  .cover p { color: var(--subtle); margin: 0; }
  nav.toc h2 { font-size: 20px; }
  nav.toc ol { list-style: none; padding: 0; }
  nav.toc .toc-2 { padding-left: 1.5em; font-size: 15px; }
  h1 { font-size: 28px; border-bottom: 2px solid var(--text); padding-bottom: 8px; margin-top: 56px; }
  h2 { font-size: 22px; margin-top: 40px; }
  h3 { font-size: 18px; margin-top: 28px; }
  a { color: var(--primary); }
  img { max-width: 100%; height: auto; border: 1px solid var(--line); border-radius: 6px; display: block; margin: 12px 0; }
  table { border-collapse: collapse; width: 100%; margin: 12px 0; font-size: 15px; }
  th, td { border: 1px solid var(--line); padding: 6px 10px; text-align: left; vertical-align: top; }
  th { background: var(--bg-soft); }
  blockquote { margin: 12px 0; padding: 8px 16px; background: var(--bg-soft); border-left: 4px solid var(--primary); }
  code { background: var(--bg-soft); padding: 1px 4px; border-radius: 4px; font-size: 0.92em; }
  .chapter { break-before: page; }
  @media print {
    main { max-width: none; padding: 0; }
    .skip, nav.toc a::after { display: none; }
    a { color: var(--text); text-decoration: none; }
    img, table, blockquote { break-inside: avoid; }
    h1, h2, h3 { break-after: avoid; }
  }
</style>
</head>
<body>
<a class="skip" href="#content">본문 바로가기</a>
<main id="content">
<header class="cover">
  <h1>HANUI CMS 사용 설명서</h1>
  <p>버전 ${version} · 기관 홈페이지 담당자용</p>
</header>
<nav class="toc" aria-labelledby="toc-title"><h2 id="toc-title">차례</h2><ol>
${tocHtml}
</ol></nav>
${body}
</main>
</body>
</html>
`;

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
writeFileSync(`${dist}manual.html`, html);
if (existsSync(`${dir}images`)) cpSync(`${dir}images`, `${dist}images`, { recursive: true });

// PDF — 쪽 번호를 아래에
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`file://${dist}manual.html`, { waitUntil: 'load' });
await page.pdf({
  path: `${dist}hanui-cms-manual-${version}.pdf`,
  format: 'A4',
  printBackground: true,
  margin: { top: '18mm', bottom: '18mm', left: '16mm', right: '16mm' },
  displayHeaderFooter: true,
  headerTemplate: '<span></span>',
  footerTemplate: `<div style="width:100%;font-size:9px;color:#666;text-align:center">HANUI CMS 사용 설명서 ${version} · <span class="pageNumber"></span> / <span class="totalPages"></span></div>`,
  tagged: true,
  outline: true,
});
await browser.close();
console.log(`[manual] ${chapters.length}장 → docs/manual/dist/manual.html, hanui-cms-manual-${version}.pdf`);
