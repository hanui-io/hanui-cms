/**
 * 터미널로 파일 올리기 — 관리자 "내용관리 > 파일 올리기"와 같은 처리(src/composables/siteUpload.ts·siteCss.ts)를 쓴다.
 *
 *   pnpm cms:upload <폴더> [옵션]          (CMS 저장소 폴더에서)
 *
 * 관리자 계정으로 로그인해 API로 올린다(CMS_USER·CMS_PASSWORD 환경 변수가 없으면 물어봄). 비밀번호는 저장하지 않는다.
 * 고친 파일만 든 폴더도 된다: 이미지는 같은 이름 이미지 내용 바꾸기, CSS는 같은 이름 파일만 바꾸기, HTML은 같은 주소면 본문 업데이트.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline';
import { JSDOM } from 'jsdom';

// 화면 코드가 쓰는 브라우저 전역(DOMParser 등)을 jsdom으로 채운다 — 화면과 같은 코드·같은 결과
const { window } = new JSDOM('');
for (const key of ['DOMParser', 'Node', 'Element', 'HTMLElement', 'NodeFilter', 'DocumentFragment', 'Text', 'Comment'] as const) {
  (globalThis as Record<string, unknown>)[key] ??= window[key];
}

const HELP = `사용법: pnpm cms:upload <폴더> [옵션]

  폴더 안의 HTML·CSS·이미지를 CMS에 올립니다 (관리자 > 내용관리 > 파일 올리기와 같은 규칙).
  고친 파일만 든 폴더도 됩니다 — 이미지는 같은 이름 이미지를 바꾸고, CSS는 같은 이름 파일만 바꾸고, HTML은 같은 주소 페이지를 업데이트합니다.

옵션
  --api <주소>        CMS API 주소 (기본 CMS_API 또는 http://localhost:4010)
  --user <아이디>      관리자 아이디 (기본 CMS_USER, 없으면 물어봄)
                      비밀번호는 CMS_PASSWORD 환경 변수 또는 입력
  --publish           가져온 페이지 중 검사 통과한 것을 게시
  --no-menu           묶음을 메뉴 분류로 연결하지 않음
  --no-menu-for <묶음,…> 이 묶음만 메뉴에 연결하지 않음 (예: --no-menu-for 기타)
  --only <묶음,…>      이 묶음만 가져오기 (예: --only 센터소개,이용안내)
  --keep-classes      원본 클래스를 정리하지 않음 (기본: 제목·표에만 붙은 클래스와 본문 CSS가 꾸미지 않는 클래스는 지움)
  --convert <클래스=방법,…> 원본 클래스를 KRDS 구조로 바꿈 — 방법: h3·h4·h5(제목), list-h3·list-h4(목록 → 구역)
                      (예: --convert tit_sub=h3,lst_info=list-h3)
  --no-autofix        자동 고치기 끄기
  --skip-images       같은 이름 이미지 바꾸기 건너뛰기
  --skip-css          본문 CSS 건너뛰기
  --css <파일,…>       올릴 CSS 이름 (기본: reset·main·layout 등을 뺀 전부)
  --rem <px>          원본 rem 기준 (기본: 원본 CSS에서 찾음)
  --text-base <px>    바꿀 본문 글자 크기 — 원본 rem 기준을 이 크기로 키움 (기본 17 = KRDS 본문, 원본 그대로는 --rem과 같은 값)
  --wrapper <선택자>   원본 본문 감싸개 (기본: 원본 CSS에서 찾음, 예 .contents)
  --dry-run           올리지 않고 무엇을 할지만 보기
  --help              이 도움말
`;

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    api: { type: 'string' },
    user: { type: 'string' },
    publish: { type: 'boolean', default: false },
    'no-menu': { type: 'boolean', default: false },
    'no-menu-for': { type: 'string' },
    only: { type: 'string' },
    'keep-classes': { type: 'boolean', default: false },
    convert: { type: 'string' },
    'no-autofix': { type: 'boolean', default: false },
    'skip-images': { type: 'boolean', default: false },
    'skip-css': { type: 'boolean', default: false },
    css: { type: 'string' },
    rem: { type: 'string' },
    'text-base': { type: 'string' },
    wrapper: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});

const fail = (message: string): never => {
  console.error(`\n✖ ${message}`);
  process.exit(1);
};

if (opt.help || !positionals[0]) {
  console.log(HELP);
  process.exit(opt.help ? 0 : 1);
}

// pnpm은 저장소 폴더에서 실행하므로, 상대 경로는 명령을 친 폴더 기준으로
const root = resolve(process.env.INIT_CWD ?? process.cwd(), positionals[0]!);
if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) fail(`폴더를 찾을 수 없습니다: ${root}`);
const dry = opt['dry-run'];

/** 폴더째 읽기 — 화면의 폴더 고르기와 같은 상대 경로(폴더이름/하위/파일) */
const walk = (dir: string): { path: string; file: File }[] =>
  readdirSync(dir).flatMap((name) => {
    if (name.startsWith('.') || name === 'node_modules') return [];
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return walk(full);
    return [{ path: `${basename(root)}/${relative(root, full).split('\\').join('/')}`, file: new File([readFileSync(full)], name) }];
  });

const ask = (question: string, hidden = false) =>
  new Promise<string>((done) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      const write = (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput.bind(rl);
      (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => write(s.startsWith(question) ? s : '');
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      done(answer.trim());
    });
  });

const main = async () => {
  // 화면 코드 — 전역을 채운 뒤에 불러온다
  const { createAdminApi, ApiError } = await import('@hanui-cms/api');
  const { CLASS_CONVERT_LABEL, classTags, collectClasses, defaultRemoveClasses, groupRows } = await import('../src/composables/bulkImport');
  const { keepClasses, readSources, guessOptions, mergeSources, previewSiteCss, saveSiteCss } = await import('../src/composables/siteCss');
  const up = await import('../src/composables/siteUpload');
  const productCss = readFileSync(new URL('../../../packages/site-config/src/site.css', import.meta.url), 'utf8');

  const base = opt.api ?? process.env.CMS_API ?? 'http://localhost:4010';
  let token: string | null = null;
  const api = createAdminApi(base, { getToken: () => token });

  console.log(`CMS ${base} · 폴더 ${root}${dry ? ' · 미리 보기(--dry-run, 올리지 않음)' : ''}`);
  const username = opt.user ?? process.env.CMS_USER ?? ((await ask('관리자 아이디 (admin): ')) || 'admin');
  const password = process.env.CMS_PASSWORD ?? (await ask('비밀번호: ', true));
  try {
    const login = await api.login({ username, password });
    token = login.token ?? null;
    if (login.user.mustChangePassword) fail('임시 비밀번호입니다. 관리자 화면에서 비밀번호를 바꾼 뒤 다시 실행하세요.');
    if (login.user.role !== 'admin') fail('기관 관리자 계정만 파일을 올릴 수 있습니다.');
  } catch (error) {
    fail(error instanceof ApiError ? `로그인 실패: ${error.message}` : `CMS에 연결하지 못했습니다(${base}). 서버가 켜져 있는지 확인하세요.`);
  }

  const set = await up.readPicked(walk(root));
  let siteImages = up.indexSiteImages(await api.listSiteImages());
  const existing = await up.loadExistingPages(api);
  console.log(`\n읽음: HTML ${set.rows.length}개${set.htmlOver ? `(+${set.htmlOver}개는 100개 넘어 뺌)` : ''} · CSS ${set.css.length}개 · 이미지 ${set.images.length}개`);
  let problems = 0;

  // ① 같은 이름 이미지 바꾸기
  const imagePlan = up.planImageReplace(set.images, siteImages);
  if (imagePlan.replace.length && !opt['skip-images']) {
    console.log(`\n[이미지] 사이트에 같은 이름 ${imagePlan.replace.length}개 — 내용 바꾸기(주소 그대로, 쓰는 곳 모두 반영)`);
    for (const p of imagePlan.replace) console.log(`  ${p.picked.file.name}  ← ${[...new Set(p.targets.flatMap((t) => t.usedBy.map((u) => u.label)))].join(', ')}`);
    if (!dry) {
      const r = await up.replaceImages(api, imagePlan.replace);
      console.log(`  바꿈 ${r.replaced}개${r.failed.length ? ` · 실패 ${r.failed.length}개:\n    ${r.failed.join('\n    ')}` : ''}`);
      problems += r.failed.length;
    }
  }

  if (imagePlan.fresh.length) console.log(`\n[이미지] 사이트에서 쓰지 않는 이름 ${imagePlan.fresh.length}개 — HTML·CSS가 쓰면 그때 올라갑니다${set.rows.length || set.css.length ? '' : ' (이번에는 올릴 곳 없음)'}`);

  // ② 본문 CSS — 같은 이름 파일만 바꾸고 나머지는 그대로
  let siteCss = await api.getSiteCss();
  /** 미리 보기에서는 올릴 CSS의 클래스로 "남김"을 센다 */
  let previewClasses: string[] | null = null;
  if (set.css.length && !opt['skip-css']) {
    const wanted = opt.css?.split(',').map((s) => s.trim()).filter(Boolean);
    const picks = set.css.map((p) => ({ ...p, on: wanted ? wanted.includes(p.file.name) : p.on }));
    const picked = await readSources(picks);
    const guess = guessOptions(await readSources(picks.map((p) => ({ ...p, on: true }))));
    const prev = siteCss.sources.length ? siteCss : null;
    const remBase = Number(opt.rem ?? guess.remBase ?? prev?.remBase ?? 16);
    const textBase = Number(opt['text-base'] ?? prev?.textBase ?? 17);
    const wrapper = opt.wrapper ?? (guess.wrapper || prev?.wrapper || '');
    const merged = mergeSources(siteCss.files, picked);
    const images = set.images.map((e) => e.file);
    const preview = previewSiteCss(merged.sources, remBase, wrapper, [...images.map((f) => f.name), ...Object.keys(siteCss.assets), ...siteImages.keys()], textBase);
    console.log(`\n[본문 CSS] 켬: ${picked.map((s) => s.name).join(', ') || '없음'} · 끔: ${picks.filter((p) => !p.on).map((p) => p.file.name).join(', ') || '없음'}`);
    console.log(`  바꿈 ${merged.replaced.join(', ') || '없음'} · 새로 ${merged.added.join(', ') || '없음'} · 그대로 ${merged.kept.join(', ') || '없음'}`);
    console.log(`  rem 기준 ${remBase}px${guess.remBase ? '(원본에서 찾음)' : ''}${textBase !== remBase ? ` → 본문 글자 ${textBase}px(글자 크기 px 키움 ${preview.scaled}곳)` : ''} · 감싸개 ${wrapper || '없음'} · 규칙 ${preview.rules}개 · 이미지 짝 ${preview.images.length - preview.missingImages.length}/${preview.images.length}`);
    if (preview.missingImages.length) console.log(`  ! 없는 이미지: ${preview.missingImages.join(', ')}`);
    if (preview.removed.length) console.log(`  뺀 것: ${preview.removed.join(', ')}`);
    previewClasses = preview.classes;
    if (picked.length && !dry) {
      const { saved, failed } = await saveSiteCss(api, { current: siteCss, picked, remBase, textBase, wrapper, images, siteImages });
      siteCss = saved;
      siteImages = up.indexSiteImages(await api.listSiteImages());
      console.log(`  등록함 — v${saved.version}, 규칙 ${saved.rules}개${failed.length ? ` · 올리지 못한 이미지 ${failed.join(', ')}` : ''}`);
      problems += failed.length;
    }
  }

  // ③ HTML 페이지
  if (set.rows.length) {
    const sections = up.defaultSections(set.rows);
    const only = opt.only?.split(',').map((s) => s.trim()).filter(Boolean);
    const noMenu = opt['no-menu-for']?.split(',').map((s) => s.trim()).filter(Boolean) ?? [];
    for (const [name, s] of Object.entries(sections)) {
      if (only && !only.includes(name)) s.on = false;
      if (opt['no-menu'] || noMenu.includes(name)) s.menu = false;
    }
    const active = set.rows.filter((r) => r.include && sections[r.section]?.on !== false);
    const targets = groupRows(active).flatMap((g) => g.rows);
    const keep = keepClasses(productCss, dry && previewClasses ? { classes: [...siteCss.classes, ...previewClasses] } : siteCss);
    const activeHtml = active.map((r) => r.parsed.html);
    const removeClasses = opt['keep-classes'] ? null : defaultRemoveClasses(collectClasses(activeHtml).map(([c]) => c), classTags(activeHtml), keep);
    const convertClasses = new Map<string, keyof typeof CLASS_CONVERT_LABEL>();
    for (const pair of opt.convert?.split(',').map((s) => s.trim()).filter(Boolean) ?? []) {
      const [name, to] = pair.split('=').map((s) => s.trim());
      if (!name || !to || !(to in CLASS_CONVERT_LABEL)) {
        console.error(`--convert ${pair}: "클래스=방법" 형식, 방법은 ${Object.keys(CLASS_CONVERT_LABEL).join('·')}`);
        process.exit(1);
      }
      convertClasses.set(name, to as keyof typeof CLASS_CONVERT_LABEL);
      removeClasses?.add(name);
    }
    const checks = up.checkTargets({ sections, existing }, set.rows.filter((r) => r.include));
    console.log(`\n[HTML] ${targets.length}개 페이지${set.rows.some((r) => !r.include) ? ` (빼 둔 파일 ${set.rows.filter((r) => !r.include).length}개: 첫 화면·기능 화면 등)` : ''}`);
    for (const g of groupRows(active)) {
      console.log(`  ${g.section} — 주소 앞 /${sections[g.section]!.prefix}${sections[g.section]!.menu ? ' · 메뉴 연결' : ''}`);
      for (const r of g.rows) {
        const c = checks.get(r)!;
        console.log(`    ${c.error ? '✖' : c.mode === 'update' ? '↻' : '+'} /${c.path}  ${r.title}${c.error ? `  — ${c.error}` : ''}`);
      }
    }
    if (removeClasses) console.log(`  원본 클래스: 남김 ${collectClasses(activeHtml).length - removeClasses.size}개(본문 CSS가 꾸미는 고유 블록) · 지움 ${removeClasses.size - convertClasses.size}개 · KRDS로 바꿈 ${convertClasses.size}개`);
    if (!dry && targets.length) {
      const options = { rows: set.rows, targets, sections, images: set.images, existing, removeClasses, convertClasses, autoFix: !opt['no-autofix'], siteImages };
      const { results } = await up.importPages(api, options, (t) => process.stdout.isTTY && process.stdout.write(`\r  ${t}`.padEnd(80)));
      if (process.stdout.isTTY) process.stdout.write('\n');
      for (const r of results) {
        console.log(
          r.id
            ? `  ${r.blocking ? `! 고칠 항목 ${r.blocking}` : '✓ 검사 통과'}  /${r.path} ${r.mode === 'update' ? '업데이트' : '새 페이지'}${r.images ? ` · 이미지 ${r.images}곳` : ''}${r.fixed ? ` · 자동 고침 ${r.fixed}곳` : ''}`
            : `  ✖ /${r.path} — ${r.error}`
        );
      }
      problems += results.filter((r) => !r.id).length;
      const note = await up.linkMenu(api, options, targets, results, (row) => checks.get(row)?.path);
      if (note) console.log(`  ${note}`);
      if (opt.publish) {
        const p = await up.publishPassed(api, results);
        console.log(`\n[게시] ${p.ok}개 게시${p.failed.length ? ` · 실패:\n  ${p.failed.join('\n  ')}` : ''}`);
        problems += p.failed.length;
      } else if (results.some((r) => r.id && !r.blocking)) {
        console.log('\n  페이지는 초안입니다. 게시하려면 --publish를 붙이거나 관리자 화면에서 게시하세요.');
      }
    }
  }

  await api.logout().catch(() => undefined);
  console.log(problems ? `\n끝 — 확인할 것 ${problems}개` : `\n끝${dry ? ' (미리 보기 — 아무것도 바꾸지 않음)' : ''}`);
  process.exit(problems ? 1 : 0);
};

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
