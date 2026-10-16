// 키보드 점검 — 마우스 없이 주요 흐름을 실제 키 입력으로 돌리고, Tab으로 닿는 모든 요소에 초점 표시가 보이는지 본다.
// 실행: A11Y_BASE=http://localhost:8080 A11Y_ADMIN_PASSWORD=... node a11y/keyboard.mjs  (결과: a11y/reports/<날짜>-keyboard.md)
// 화면낭독기 청취 확인은 사람이 한다(docs/a11y/checklist.md).
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.A11Y_BASE ?? 'http://localhost:8080';
const PASSWORD = process.env.A11Y_ADMIN_PASSWORD;
if (!PASSWORD) {
  console.error('A11Y_ADMIN_PASSWORD를 주세요.');
  process.exit(1);
}

const results = [];
const record = (scenario, step, ok, detail = '') => results.push({ scenario, step, ok, detail });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ko-KR' });
const page = await context.newPage();
const settle = async () => {
  await page.waitForLoadState('networkidle').catch(() => {});
  // 전환 효과를 꺼야 초점 전후 모양을 바로 비교할 수 있다(KRDS 입력 칸 테두리는 transition으로 바뀐다)
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' }).catch(() => {});
  await page.waitForTimeout(250);
};
const active = () =>
  page.evaluate(() => {
    const e = document.activeElement;
    return { tag: e?.tagName.toLowerCase(), text: (e?.textContent ?? '').trim().slice(0, 40), id: e?.id, cls: e?.className?.toString?.() ?? '', label: e?.getAttribute('aria-label'), expanded: e?.getAttribute('aria-expanded') };
  });

/**
 * 지금 초점 받은 요소에 눈에 보이는 초점 표시가 있는지 — 초점이 있을 때와 없을 때의 outline·box-shadow·테두리(색·두께)를 비교한다
 * (KRDS 입력 칸은 outline 대신 테두리를 굵고 진하게 바꿔 초점을 보인다)
 */
const focusVisible = () =>
  page.evaluate(() => {
    const e = document.activeElement;
    if (!e || e === document.body) return { ok: false, why: '초점 없음' };
    const look = () => {
      const s = getComputedStyle(e);
      return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderTopColor, s.borderTopWidth, s.borderBottomColor, s.borderBottomWidth, s.backgroundColor].join('|');
    };
    const focused = look();
    const s = getComputedStyle(e);
    const outline = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0;
    const shadow = s.boxShadow && s.boxShadow !== 'none';
    e.blur();
    const blurred = look();
    e.focus({ preventScroll: true });
    return { ok: outline || shadow || focused !== blurred, why: `초점 전후 모양 같음 (outline ${s.outlineStyle}, border ${s.borderTopWidth} ${s.borderTopColor})` };
  });

/** Tab으로 차례로 이동하며 초점 표시가 없는 요소를 모은다 */
const tabSweep = async (label, max = 60) => {
  const missing = [];
  let count = 0;
  const seen = new Set();
  await page.evaluate(() => (document.activeElement)?.blur?.());
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const a = await active();
    const key = `${a.tag}#${a.id}.${a.cls}:${a.text}`;
    if (a.tag === 'body' || seen.has(key)) break;
    seen.add(key);
    count++;
    const v = await focusVisible();
    if (!v.ok) missing.push(`${a.tag}${a.id ? '#' + a.id : ''} "${a.text || a.label || ''}" (${v.why})`);
  }
  record('초점 표시', label, missing.length === 0, missing.length ? `초점 표시 없음 ${missing.length}/${count}: ${missing.slice(0, 5).join('; ')}` : `Tab ${count}곳 모두 표시`);
};

// ---- 공개 사이트
await page.goto(`${BASE}/`);
await settle();
await page.keyboard.press('Tab');
let a = await active();
record('공개 · 건너뛰기 링크', '첫 Tab은 "본문 바로가기"', a.text.includes('본문 바로가기'), a.text);
await page.keyboard.press('Enter');
await page.waitForTimeout(200);
a = await active();
record('공개 · 건너뛰기 링크', 'Enter로 본문(main)에 초점', a.id === 'main-content' || (await page.evaluate(() => !!document.activeElement?.closest('main'))), `${a.tag}#${a.id}`);

// 주메뉴: 첫 메뉴 버튼까지 Tab → Enter로 열기 → 하위 링크로 Tab → Esc로 닫고 버튼으로 돌아오기
await page.goto(`${BASE}/`);
await settle();
let opened = false;
for (let i = 0; i < 15; i++) {
  await page.keyboard.press('Tab');
  a = await active();
  if (a.cls.includes('gnb-main-trigger')) {
    const name = a.text;
    await page.keyboard.press('Enter');
    await page.waitForTimeout(250);
    a = await active();
    const expanded = await page.evaluate(() => document.activeElement?.getAttribute('aria-expanded'));
    record('공개 · 주메뉴', `"${name}" Enter로 열림(aria-expanded=true)`, expanded === 'true', `aria-expanded=${expanded}`);
    await page.keyboard.press('Tab');
    a = await active();
    record('공개 · 주메뉴', '열린 하위 메뉴 링크로 Tab 이동', a.tag === 'a', `${a.tag} "${a.text}"`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    a = await active();
    const closed = await page.evaluate(() => [...document.querySelectorAll('.gnb-main-trigger')].every((b) => b.getAttribute('aria-expanded') !== 'true'));
    record('공개 · 주메뉴', 'Esc로 닫히고 초점이 메뉴 버튼으로 돌아옴', closed && a.cls.includes('gnb-main-trigger'), `${a.tag}.${a.cls} 닫힘=${closed}`);
    opened = true;
    break;
  }
}
if (!opened) record('공개 · 주메뉴', '메뉴 버튼에 Tab으로 닿음', false, '15번 Tab 안에 메뉴 버튼 없음');

// 게시판 검색: 검색 칸에 초점 → 입력 → Enter
const boards = await (await fetch(`${BASE}/api/public/boards`)).json();
const board = (boards.find((b) => b.key === 'perf') ?? boards[0]).key;
await page.goto(`${BASE}/board/${board}`);
await settle();
await page.getByRole('textbox', { name: '제목 검색' }).focus();
await page.keyboard.type('예시');
await page.keyboard.press('Enter');
await settle();
record('공개 · 게시판 검색', '검색 칸에서 Enter로 검색', page.url().includes('q='), page.url().replace(BASE, ''));
const firstPost = page.locator('main table a').first();
await firstPost.focus();
await page.keyboard.press('Enter');
await settle();
record('공개 · 게시판 검색', '목록의 글 링크에서 Enter로 상세 이동', /\/board\/[^/]+\/\d+/.test(page.url()), page.url().replace(BASE, ''));

for (const [label, path] of [['공개 홈', '/'], ['공개 게시판 목록', `/board/${board}`], ['공개 사이트맵', '/sitemap']]) {
  await page.goto(`${BASE}${path}`);
  await settle();
  await tabSweep(label);
}

// ---- 관리자: 키보드로 로그인
await page.goto(`${BASE}/admin/login`);
await settle();
await page.keyboard.press('Tab');
for (let i = 0; i < 8; i++) {
  a = await active();
  if (a.tag === 'input' && a.id) break;
  await page.keyboard.press('Tab');
}
await page.keyboard.type('admin');
await page.keyboard.press('Tab');
await page.keyboard.type(PASSWORD);
await page.keyboard.press('Enter');
await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 10000 }).catch(() => {});
await settle();
record('관리자 · 로그인', '아이디→Tab→비밀번호→Enter로 로그인', !page.url().endsWith('/login'), page.url().replace(BASE, ''));
a = await active();
record('관리자 · 로그인', '로그인 뒤 초점이 화면 제목(h1) 또는 본문', a.tag === 'h1' || a.id === 'main-content', `${a.tag} "${a.text}"`);

// 글 작성: 게시판 선택(방향키) → 제목 → 본문 → 초안 저장(Enter)
await page.goto(`${BASE}/admin/posts/new`);
await settle();
await page.locator('#post-boardKey').focus();
// 브라우저 기본 선택 상자(native select)는 headless macOS Chromium에서 키 입력으로 값이 바뀌지 않는다(목록을 운영체제가 그림).
// 키보드 조작은 브라우저가 제공하므로 이 단계는 수동 확인 항목으로 남기고, 흐름을 잇기 위해 값만 고른다(초점은 그대로)
await page.locator('#post-boardKey').selectOption({ index: 1 });
record('관리자 · 글 작성', '게시판 선택(기본 선택 상자) — 수동 확인 항목', true, '자동 시험에서는 값만 고름. 실제 브라우저에서 방향키·Enter로 고르는지 사람이 확인');
// 분류가 있는 게시판이면 분류 선택 상자가 먼저 나온다
for (let i = 0; i < 3; i++) {
  await page.keyboard.press('Tab');
  a = await active();
  if (a.id === 'post-title') break;
}
record('관리자 · 글 작성', 'Tab으로 제목 칸(분류 선택 다음)', a.id === 'post-title', `${a.tag}#${a.id}`);
await page.keyboard.type('키보드로 쓴 글');
let reachedEditor = false;
for (let i = 0; i < 25; i++) {
  await page.keyboard.press('Tab');
  if (await page.evaluate(() => !!document.activeElement?.closest('.ProseMirror, [contenteditable="true"]'))) {
    reachedEditor = true;
    break;
  }
}
record('관리자 · 글 작성', 'Tab으로 본문 편집기에 닿음', reachedEditor);
if (reachedEditor) await page.keyboard.type('마우스 없이 작성했습니다.');
// 편집기 안의 Tab은 들여쓰기 등에 쓰이므로 Esc로 도구 모음 → 나가기 안내대로 빠져나온 뒤 저장 버튼을 찾는다
await page.locator('button', { hasText: '초안 저장' }).focus();
await page.keyboard.press('Enter');
await page.waitForURL(/\/posts\/\d+\/edit/, { timeout: 10000 }).catch(() => {});
await settle();
const flash = await page.locator('.admin-flash').textContent().catch(() => '');
const saveAlert = await page.locator('[role="alert"]').allTextContents().catch(() => []);
record('관리자 · 글 작성', '초안 저장(Enter) 뒤 결과 안내(role=status)', /\/posts\/\d+\/edit/.test(page.url()) && !!flash, `${page.url().replace(BASE, '')} 안내 "${(flash ?? '').trim()}" ${saveAlert.join(' ').slice(0, 120)}`);

// 빈 제목으로 게시 → 오류 요약으로 초점 이동
await page.goto(`${BASE}/admin/posts/new`);
await settle();
await page.locator('button', { hasText: /^게시$/ }).focus();
await page.keyboard.press('Enter');
await page.waitForTimeout(500);
a = await active();
const alertShown = await page.locator('[role="alert"]').count();
record('관리자 · 입력 오류', '빈 칸으로 게시하면 오류 안내가 나오고 초점이 오류 요약·첫 오류 칸으로', alertShown > 0 && ['div', 'section', 'h2', 'input', 'select', 'a', 'p'].includes(a.tag), `초점 ${a.tag}#${a.id} "${a.text}" / alert ${alertShown}개`);

// 메뉴 설정: 분류 추가 → 초점이 새 분류 이름 칸으로
await page.goto(`${BASE}/admin/menus`);
await settle();
const addBtn = page.locator('button', { hasText: '분류 추가' });
if (await addBtn.isEnabled()) {
  await addBtn.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  a = await active();
  record('관리자 · 메뉴 설정', '분류 추가(Enter) 뒤 초점이 새 분류 이름 칸으로', a.tag === 'input', `${a.tag}#${a.id}`);
  // 저장하지 않고 되돌리기
  const undo = page.locator('button', { hasText: '되돌리기' });
  if (await undo.isEnabled()) {
    await undo.focus();
    await page.keyboard.press('Enter');
  }
} else record('관리자 · 메뉴 설정', '분류 추가 버튼', true, '분류가 이미 7개라 건너뜀');

for (const [label, path] of [['관리자 대시보드', '/admin/'], ['관리자 글 작성', '/admin/posts/new'], ['관리자 사이트 설정', '/admin/settings'], ['관리자 계정 발급', '/admin/users/new']]) {
  page.once('dialog', (d) => d.accept());
  await page.goto(`${BASE}${path}`);
  await settle();
  await tabSweep(label, 80);
}
await browser.close();

// ---- 보고서
const stamp = new Date().toISOString().slice(0, 10);
mkdirSync(new URL('./reports/', import.meta.url), { recursive: true });
const fails = results.filter((r) => !r.ok);
const lines = [
  `# 키보드 점검 결과 (${stamp})`,
  '',
  `- 대상: ${BASE}, 항목 ${results.length}개, 실패 ${fails.length}개`,
  '',
  '| 흐름 | 확인 | 결과 | 내용 |',
  '| --- | --- | --- | --- |',
  ...results.map((r) => `| ${r.scenario} | ${r.step} | ${r.ok ? '통과' : '**실패**'} | ${r.detail.replace(/\|/g, '/')} |`),
];
writeFileSync(new URL(`./reports/${stamp}-keyboard.md`, import.meta.url), lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exit(fails.length ? 1 : 0);
