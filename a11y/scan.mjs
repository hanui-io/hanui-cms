// 웹 접근성 자동 점검 — 공개 사이트·관리자 주요 화면을 axe-core(WCAG 2.0~2.2 A·AA 규칙)로 검사하고, 좁은 화면(320px)에서 가로 넘침을 본다.
// 대상: 설치한 HANUI CMS (Docker 운영 빌드 권장 — CSP 등 운영과 같게). 예시 구성(HANUI_SAMPLE_CONTENT=true)과 perf/seed.mjs의 글이 있어야 화면이 다 나온다.
// 실행: A11Y_BASE=http://localhost:8080 A11Y_ADMIN_PASSWORD=... node a11y/scan.mjs   (결과: a11y/reports/<날짜>.json·.md)
// 자동 점검은 KWCAG 2.2의 일부만 확인한다 — 키보드·화면낭독기·의미 판단은 수동 점검표(docs/a11y/checklist.md)로.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';

const BASE = process.env.A11Y_BASE ?? 'http://localhost:8080';
const ADMIN = process.env.A11Y_ADMIN ?? 'admin';
const PASSWORD = process.env.A11Y_ADMIN_PASSWORD;
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const VIEWPORTS = { pc: { width: 1440, height: 900 }, mobile: { width: 320, height: 640 } };
if (!PASSWORD) {
  console.error('A11Y_ADMIN_PASSWORD를 주세요.');
  process.exit(1);
}

/**
 * 확인한 오탐 — 수동 점검으로 문제가 아님을 확인한 것만, 근거와 함께. 위반 수에서 빼되 보고서에는 따로 남긴다.
 * (규칙 id + 대상 선택자 일부)
 */
const KNOWN_FALSE_POSITIVES = [
  {
    rule: 'scrollable-region-focusable',
    target: '.cm-scroller',
    reason:
      'HTML 소스 편집기(CodeMirror)의 스크롤 영역. 안의 편집 칸(.cm-content, contenteditable·role=textbox·aria-labelledby)이 Tab으로 초점을 받고 방향키로 스크롤된다(2026-10-16 키보드 확인). axe가 contenteditable을 초점 가능 요소로 세지 않아 생기는 오탐.',
  },
];
const isKnown = (rule, target) => KNOWN_FALSE_POSITIVES.find((k) => k.rule === rule && target.includes(k.target));

const api = async (path) => (await fetch(`${BASE}${path}`)).json();

/** 점검 대상 — 실제 데이터에서 글·페이지 번호를 찾는다 */
const targets = async () => {
  const boards = await api('/api/public/boards');
  const board = boards.find((b) => b.key === 'perf') ?? boards[0];
  const posts = (await api(`/api/public/boards/${board.key}/posts?size=1`)).items ?? [];
  const pub = [
    ['홈', '/'],
    ['게시판 목록', `/board/${board.key}`],
    ['게시판 검색 결과 없음', `/board/${board.key}?q=${encodeURIComponent('없는검색어')}`],
    ...(posts[0] ? [['글 보기', `/board/${board.key}/${posts[0].id}`]] : []),
    ['기관 소개(일반 페이지)', '/about/overview'],
    ['오시는 길', '/about/location'],
    ['사업 목록', '/business'],
    ['사업 하위 페이지', '/business/startup'],
    ['개인정보처리방침', '/policy/privacy'],
    ['사이트맵', '/sitemap'],
    ['없는 페이지(404)', '/no-such-page'],
  ];
  return { pub, postId: posts[0]?.id, board: board.key };
};

const adminTargets = (postId, pageId, userId) => [
  ['대시보드', '/admin/'],
  ['게시판 목록', '/admin/boards'],
  ['게시판 추가', '/admin/boards/new'],
  ['게시판 수정', '/admin/boards/notices/edit'],
  ['게시글 목록', '/admin/posts'],
  ['글 작성', '/admin/posts/new'],
  ['글 수정', `/admin/posts/${postId}/edit`],
  ['글 미리보기', `/admin/posts/${postId}/preview`],
  ['휴지통', '/admin/trash'],
  ['페이지 목록', '/admin/pages'],
  ['페이지 추가', '/admin/pages/new'],
  ['파일 올리기', '/admin/pages/import'],
  ['페이지 수정', `/admin/pages/${pageId}/edit`],
  ['메뉴 설정', '/admin/menus'],
  ['사이트 설정', '/admin/settings'],
  ['본문 CSS', '/admin/site-css'],
  ['계정 목록', '/admin/users'],
  ['계정 발급', '/admin/users/new'],
  ['계정 수정', `/admin/users/${userId}`],
  ['변경 기록', '/admin/audit'],
  ['내 계정', '/admin/account'],
  ['없는 관리자 화면', '/admin/no-such'],
];

/** 브라우저 안에서 실행 — 선택자마다 글자색·배경색 대비(WCAG 상대 휘도). 큰 글자(24px, 굵게 18.66px 이상)는 3:1, 그 밖 4.5:1 */
function measureContrast(selectors) {
  const parse = (c) => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const bgOf = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const [r, g, b, a = 1] = parse(getComputedStyle(e).backgroundColor);
      if (a > 0) return [r, g, b];
    }
    return [255, 255, 255];
  };
  return selectors.map((sel) => {
    const el = document.querySelector(sel);
    if (!el) return { target: sel, ratio: null };
    const cs = getComputedStyle(el);
    const [r, g, b] = parse(cs.color);
    const L1 = lum([r, g, b]);
    const L2 = lum(bgOf(el));
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
    const need = large ? 3 : 4.5;
    return { target: sel, ratio: Math.round(ratio * 100) / 100, need, pass: ratio >= need };
  });
}

/** 자동으로 판단하지 못한 항목 — 위치와 이유(수동 확인용) */
const incompleteOf = (result) =>
  result.incomplete.map((v) => ({
    id: v.id,
    help: v.help,
    count: v.nodes.length,
    nodes: v.nodes.slice(0, 10).map((n) => ({ target: n.target.join(' '), reason: [...n.any, ...n.all, ...n.none].map((c) => c.message).filter(Boolean).join(' / ').slice(0, 200) })),
  }));

const settle = async (page) => {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(300);
};

const check = async (page, area, name, path, viewport) => {
  await page.setViewportSize(VIEWPORTS[viewport]);
  await page.goto(`${BASE}${path}`);
  await settle(page);
  const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  // axe가 배경을 정하지 못한 대비 항목(겹침·배경 그림)은 글자색과 실제 배경색(위로 올라가며 처음 칠해진 색)으로 직접 계산한다
  const contrastTargets = result.incomplete.filter((v) => v.id === 'color-contrast').flatMap((v) => v.nodes.map((n) => n.target.join(' ')));
  const contrast = contrastTargets.length ? await page.evaluate(measureContrast, contrastTargets) : [];
  // 320px에서 가로 스크롤이 생기면 확대·좁은 화면 재배치(KWCAG 재배치) 위반 후보
  const overflow = viewport === 'mobile' ? await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) : 0;
  return {
    area,
    name,
    path,
    viewport,
    url: page.url(),
    violations: result.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      tags: v.tags.filter((t) => t.startsWith('wcag')),
      nodes: v.nodes.map((n) => ({ target: n.target.join(' '), summary: n.failureSummary?.split('\n').slice(0, 3).join(' / ') })),
    })),
    incomplete: incompleteOf(result),
    contrast,
    overflow,
  };
};

const browser = await chromium.launch();
const context = await browser.newContext({ locale: 'ko-KR' });
const page = await context.newPage();
const results = [];
const { pub, postId } = await targets();

for (const [name, path] of pub) for (const vp of Object.keys(VIEWPORTS)) results.push(await check(page, '공개', name, path, vp));

// 관리자: 로그인 화면을 먼저 보고, 로그인한 뒤 나머지
for (const vp of Object.keys(VIEWPORTS)) results.push(await check(page, '관리자', '로그인', '/admin/login', vp));
await page.setViewportSize(VIEWPORTS.pc);
await page.goto(`${BASE}/admin/login`);
await page.getByRole('textbox', { name: '아이디', exact: true }).fill(ADMIN);
await page.getByRole('textbox', { name: '비밀번호', exact: true }).fill(PASSWORD);
await page.getByRole('button', { name: '로그인', exact: true }).click();
await page.waitForURL((u) => !u.pathname.endsWith('/login'));
const pages = await page.evaluate(async () => (await fetch('/api/admin/pages')).json());
const users = await page.evaluate(async () => (await fetch('/api/admin/users')).json());
const pageId = (pages.find((p) => p.path === 'about/location') ?? pages[0]).id;
const userId = (users.find((u) => u.username !== 'admin') ?? users[0]).id;
for (const [name, path] of adminTargets(postId, pageId, userId)) for (const vp of Object.keys(VIEWPORTS)) results.push(await check(page, '관리자', name, path, vp));

// 글 수정의 다른 편집 방식(탭)도 본다
for (const tab of ['HTML 소스', '텍스트 수정']) {
  await page.setViewportSize(VIEWPORTS.pc);
  await page.goto(`${BASE}/admin/posts/${postId}/edit`);
  await settle(page);
  await page.getByRole('tab', { name: tab, exact: true }).click();
  await settle(page);
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  results.push({ area: '관리자', name: `글 수정 — ${tab}`, path: `/admin/posts/${postId}/edit`, viewport: 'pc', violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, tags: v.tags.filter((t) => t.startsWith('wcag')), nodes: v.nodes.map((n) => ({ target: n.target.join(' '), summary: n.failureSummary?.split('\n').slice(0, 3).join(' / ') })) })), incomplete: incompleteOf(r), overflow: 0 });
}
await browser.close();

// 확인한 오탐은 위반에서 빼서 따로 모은다
const knownHits = [];
for (const r of results) {
  r.violations = r.violations
    .map((v) => {
      const kept = v.nodes.filter((n) => {
        const k = isKnown(v.id, n.target);
        if (k) knownHits.push({ screen: `${r.area} ${r.name}(${r.viewport})`, rule: v.id, target: n.target, reason: k.reason });
        return !k;
      });
      return { ...v, nodes: kept };
    })
    .filter((v) => v.nodes.length);
}

// ---- 보고서
const stamp = new Date().toISOString().slice(0, 10);
mkdirSync(new URL('./reports/', import.meta.url), { recursive: true });
writeFileSync(new URL(`./reports/${stamp}.json`, import.meta.url), JSON.stringify({ base: BASE, tags: TAGS, results }, null, 1));
const totalViolations = results.reduce((n, r) => n + r.violations.length, 0);
const overflowed = results.filter((r) => r.overflow > 0);
const byRule = new Map();
for (const r of results) for (const v of r.violations) {
  const e = byRule.get(v.id) ?? { help: v.help, impact: v.impact, tags: v.tags, screens: [] };
  e.screens.push(`${r.area} ${r.name}(${r.viewport}) ${v.nodes.length}곳`);
  byRule.set(v.id, e);
}
const lines = [
  `# 웹 접근성 자동 점검 결과 (${stamp})`,
  '',
  `- 대상: ${BASE} — 화면 ${new Set(results.map((r) => `${r.area}${r.name}`)).size}개 × PC(1440px)·좁은 화면(320px)`,
  `- 규칙: axe-core ${TAGS.join(', ')}`,
  `- 위반: ${totalViolations}건 (규칙 ${byRule.size}종), 320px 가로 넘침: ${overflowed.length}화면`,
  '',
  '## 위반 규칙',
  '',
  ...(byRule.size ? [...byRule].flatMap(([id, e]) => [`### ${id} (${e.impact}) — ${e.help}`, '', `기준: ${e.tags.join(', ')}`, '', ...e.screens.map((s) => `- ${s}`), '']) : ['없음', '']),
  '## 확인한 오탐 (위반 수에서 뺌)',
  '',
  ...(knownHits.length ? knownHits.map((h) => `- ${h.screen} — ${h.rule} \`${h.target}\`: ${h.reason}`) : ['없음']),
  '',
  '## 320px 가로 넘침',
  '',
  ...(overflowed.length ? overflowed.map((r) => `- ${r.area} ${r.name}: ${r.overflow}px`) : ['없음']),
  '',
  '## 대비 직접 계산 (axe가 배경을 정하지 못한 글자)',
  '',
  (() => {
    const all = results.flatMap((r) => (r.contrast ?? []).map((c) => ({ ...c, screen: `${r.area} ${r.name}(${r.viewport})` })));
    const fail = all.filter((c) => c.ratio !== null && !c.pass);
    const low = all.reduce((m, c) => (c.ratio !== null && c.ratio < m ? c.ratio : m), Infinity);
    return `- ${all.length}곳 계산, 기준 미달 ${fail.length}곳, 가장 낮은 대비 ${low === Infinity ? '-' : low + ':1'}` + (fail.length ? '\n' + fail.map((c) => `  - ${c.screen} \`${c.target}\` ${c.ratio}:1 (기준 ${c.need}:1)`).join('\n') : '');
  })(),
  '',
  '## 자동으로 판단하지 못한 항목(수동 확인 필요)',
  '',
  ...[...new Map(results.flatMap((r) => r.incomplete.map((i) => [i.id, i.help]))).entries()].map(([id, help]) => `- ${id}: ${help}`),
];
writeFileSync(new URL(`./reports/${stamp}.md`, import.meta.url), lines.join('\n') + '\n');
console.log(lines.slice(0, 7).join('\n'));
console.log(`보고서: a11y/reports/${stamp}.md`);
process.exit(totalViolations || overflowed.length ? 1 : 0);
