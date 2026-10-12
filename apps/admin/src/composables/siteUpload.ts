import { ApiError, MENU_GROUPS_MAX, MENU_LABEL_MAX, checkContent, type AdminApi, type AdminMenuGroup, type SiteImage } from '@hanui-cms/api';
import { BULK_MAX, NO_SECTION, checkRows, cleanClasses, convertClasses, type ClassConvert, groupRows, partitionFiles, rewriteLinks, suggestPrefix, toBulkRow, type BulkRow, type ExistingPage, type PickedEntry } from './bulkImport';
import { listBodyImages, matchFiles, replaceSources } from './bodyImages';
import { applyAutoFix } from './autoFix';
import { parseBody } from './dom';
import { pickCssFiles, type CssPick } from './siteCss';

/**
 * 파일 올리기 — 화면(내용관리 > 파일 올리기)과 터미널(pnpm cms:upload)이 함께 쓰는 처리 순서.
 * 고친 파일만 골라도 된다: 이미지는 같은 이름 이미지 내용 바꾸기, CSS는 같은 이름 파일만 바꾸기, HTML은 같은 주소면 본문 업데이트.
 * 순서: ① 이미지 바꾸기 → ② 본문 CSS(siteCss.ts) → ③ HTML 페이지 → ④ 메뉴 연결 → ⑤ 검사 통과 페이지 게시.
 * 이 파일은 vue·로그인 상태에 기대지 않는다(api를 받아 쓴다).
 */

export interface PickedSet {
  rows: BulkRow[];
  images: PickedEntry[];
  css: CssPick[];
  /** HTML이 BULK_MAX를 넘어 뺀 수 */
  htmlOver: number;
}

/** 고른 파일 읽기 — HTML·CSS·이미지 (하나만 있어도 된다) */
export const readPicked = async (entries: PickedEntry[]): Promise<PickedSet> => {
  const parts = partitionFiles(entries);
  const html = parts.html.slice(0, BULK_MAX);
  const rows = await Promise.all(html.map(async (e) => toBulkRow(e.file.name, e.path, await e.file.text())));
  return { rows, images: parts.images, css: pickCssFiles(parts.styles), htmlOver: Math.max(0, parts.html.length - BULK_MAX) };
};

export const loadExistingPages = async (api: AdminApi) => {
  const [live, trashed] = await Promise.all([api.listPages(), api.listPages({ status: 'trashed' })]);
  return new Map<string, ExistingPage>([...trashed, ...live].map((p) => [p.path, { id: p.id, status: p.status }]));
};

// ---------------------------------------------------------------- ① 이미지

/** 사이트에서 쓰는 이미지를 파일 이름으로 — 파일 이름은 사이트 전체에서 겹치지 않게 쓰는 약속(퍼블리싱 가이드 §4) */
export const indexSiteImages = (list: SiteImage[]) => {
  const map = new Map<string, SiteImage[]>();
  // 브라우저 폴더 고르기로 올린 파일은 이름에 폴더 경로가 붙어 있을 수 있다(예전 업로드) — 파일 이름만 본다
  for (const f of list) {
    const name = f.name.split(/[\\/]/).pop()!;
    map.set(name, [...(map.get(name) ?? []), f]);
  }
  return map;
};

export interface ImageReplace {
  picked: PickedEntry;
  /** 같은 이름으로 쓰고 있는 파일 (모두 바꾼다) */
  targets: SiteImage[];
}

/** 고른 이미지 중 사이트에 같은 이름이 있는 것(바꾸기)과 없는 것(HTML·CSS가 쓰면 그때 올라감) */
export const planImageReplace = (images: PickedEntry[], siteImages: Map<string, SiteImage[]>) => {
  const replace: ImageReplace[] = [];
  const fresh: PickedEntry[] = [];
  const seen = new Set<string>();
  for (const picked of images) {
    const name = picked.file.name;
    if (seen.has(name)) continue; // 같은 이름이 여러 폴더에 있으면 처음 것만
    seen.add(name);
    const targets = siteImages.get(name);
    if (targets?.length) replace.push({ picked, targets });
    else fresh.push(picked);
  }
  return { replace, fresh };
};

export const replaceImages = async (api: AdminApi, plans: ImageReplace[], onProgress?: (text: string) => void) => {
  let replaced = 0;
  const failed: string[] = [];
  for (const [i, plan] of plans.entries()) {
    onProgress?.(`이미지 바꾸는 중 (${i + 1}/${plans.length}) ${plan.picked.file.name}`);
    for (const target of plan.targets) {
      try {
        await api.replaceFile(target.id, plan.picked.file);
        replaced++;
      } catch (error) {
        failed.push(`${plan.picked.file.name} — ${error instanceof ApiError ? error.message : '바꾸지 못했습니다'}`);
      }
    }
  }
  return { replaced, failed };
};

// ---------------------------------------------------------------- ③ HTML 페이지

export interface SectionSetting {
  /** 이번에 가져올지 */
  on: boolean;
  /** 주소 앞 경로 */
  prefix: string;
  /** 메뉴 분류로 연결 */
  menu: boolean;
}

export const defaultSections = (rows: BulkRow[]) =>
  Object.fromEntries(groupRows(rows.filter((r) => r.include)).map((g) => [g.section, { on: true, prefix: suggestPrefix(g.rows), menu: g.section !== NO_SECTION }])) as Record<
    string,
    SectionSetting
  >;

export interface ImportResult {
  title: string;
  path: string;
  mode: 'new' | 'update';
  id?: number;
  version?: number;
  error?: string;
  images: number;
  /** 게시 전 검사의 고칠 항목 수 */
  blocking: number;
  /** 자동 고친 곳 수 */
  fixed: number;
  /** 새 주소로 바꾼 페이지 사이 링크 수 */
  links?: number;
}

export interface ImportOptions {
  /** 고른 HTML 전체 (페이지 사이 링크를 새 주소로 바꿀 때) */
  rows: BulkRow[];
  /** 이번에 가져올 행 */
  targets: BulkRow[];
  sections: Record<string, SectionSetting>;
  images: PickedEntry[];
  existing: Map<string, ExistingPage>;
  /** 지울 원본 클래스 (null이면 정리하지 않음) */
  removeClasses: Set<string> | null;
  /** KRDS 구조로 바꿀 원본 클래스 (제목·목록 → 구역). 정리할 때(removeClasses가 있을 때)만 쓴다 */
  convertClasses?: Map<string, ClassConvert>;
  autoFix: boolean;
  /** 사이트에 이미 있는 이미지 — 같은 이름이면 새로 올리지 않고 그 주소를 쓴다 */
  siteImages: Map<string, SiteImage[]>;
}

/** 주소 확인 결과 (같은 주소면 업데이트, 휴지통 주소·형식 오류는 error) */
export const checkTargets = (o: Pick<ImportOptions, 'sections' | 'existing'>, rows: BulkRow[]) => checkRows(rows, (s) => o.sections[s]?.prefix ?? '', o.existing);

/**
 * 아직 올리지 않은 본문 이미지 주소(`./images/s2/a.gif`)를 사이트에 이미 있는 같은 이름 이미지 주소로 바꾼다.
 * "이미지 파일 이름은 사이트 전체에서 겹치지 않게" 약속(decisions.md 2026-10-12 · 올리는 곳 하나)에 기댄다. 바꾼 곳 수를 돌려준다.
 */
export const linkSiteImages = (html: string, siteImages: Map<string, SiteImage[]>) => {
  if (!siteImages.size) return { html, places: 0 };
  const lower = new Map([...siteImages].map(([name, list]) => [name.toLowerCase(), list]));
  const map = new Map<string, string>();
  let places = 0;
  for (const img of listBodyImages(html)) {
    if (!img.src || img.fileId || /^(data:|[a-z][a-z0-9+.-]*:\/\/|\/\/)/i.test(img.src)) continue;
    let name = (img.src.split(/[?#]/)[0] ?? '').split('/').pop() ?? '';
    try {
      name = decodeURIComponent(name);
    } catch {
      // 잘못된 % 표기는 그대로 비교
    }
    const found = siteImages.get(name)?.[0] ?? lower.get(name.toLowerCase())?.[0];
    if (!found) continue;
    map.set(img.src, found.url);
    places++;
  }
  return { html: map.size ? replaceSources(html, map) : html, places };
};

export const importPages = async (api: AdminApi, o: ImportOptions, onProgress?: (text: string) => void) => {
  const results: ImportResult[] = [];
  const failedRows: BulkRow[] = [];
  const included = o.rows.filter((r) => r.include);
  const checks = checkTargets(o, included);
  const uploaded = new Map<string, string>();
  // 파일 → 새 주소 (이번에 고른 파일 전체 — 다른 묶음으로 나눠 가져와도 링크가 맞게)
  const pathOfFile = new Map(included.flatMap((r) => {
    const c = checks.get(r);
    return c && !c.error ? [[r.fileName.toLowerCase(), c.path] as [string, string]] : [];
  }));
  const urlOf = async (picked: PickedEntry) => {
    const existing = o.siteImages.get(picked.file.name)?.[0];
    if (existing) return existing.url;
    let url = uploaded.get(picked.path);
    if (!url) {
      url = (await api.uploadFile(picked.file)).url;
      uploaded.set(picked.path, url);
    }
    return url;
  };
  for (const [i, row] of o.targets.entries()) {
    const check = checks.get(row) ?? checkTargets(o, [row]).get(row)!;
    onProgress?.(`가져오는 중 ${i + 1}/${o.targets.length}: ${row.title}`);
    if (check.error) {
      failedRows.push(row);
      results.push({ title: row.title, path: check.path, mode: check.mode, error: check.error, images: 0, blocking: 0, fixed: 0 });
      continue;
    }
    try {
      // 이미지: 페이지 본문의 주소와 파일 이름으로 짝을 맞춘다 (사이트에 같은 이름이 있으면 그 주소, 없으면 한 번만 올림)
      let body = row.parsed.html;
      let linked = 0;
      if (o.images.length) {
        const plan = matchFiles(listBodyImages(body), o.images, new Map());
        const map = new Map<string, string>();
        for (const m of plan.matches) {
          const url = await urlOf(m.picked as PickedEntry);
          m.srcs.forEach((src) => map.set(src, url));
          linked += m.places;
        }
        body = replaceSources(body, map);
      }
      // 고른 이미지로 짝을 못 맞춘 주소(HTML만 다시 올린 경우 등)는 사이트에 이미 있는 같은 이름 이미지 주소로
      const fromSite = linkSiteImages(body, o.siteImages);
      body = fromSite.html;
      linked += fromSite.places;
      const links = rewriteLinks(body, pathOfFile);
      body = links.html;
      if (o.removeClasses) {
        if (o.convertClasses?.size) body = convertClasses(body, o.convertClasses).html;
        body = cleanClasses(body, o.removeClasses).html;
      }
      let fixed = 0;
      if (o.autoFix) {
        const r = applyAutoFix(body);
        body = r.html;
        fixed = r.changes.reduce((n, c) => n + c.count, 0);
      }
      const title = row.title.trim();
      let page;
      if (check.mode === 'update') {
        const current = await api.getPage(o.existing.get(check.path)!.id);
        page = await api.savePage(current.id, { title, bodyHtml: body, attachments: current.attachments, fields: current.fields, version: current.version });
      } else {
        const created = await api.createPage({ path: check.path, title, template: 'basic' });
        page = await api.savePage(created.id, { title, bodyHtml: body, attachments: [], fields: {}, version: created.version });
        o.existing.set(check.path, { id: page.id, status: page.status });
      }
      const blocking = checkContent(parseBody(page.bodyHtml)).filter((x) => x.severity === 'error').length;
      results.push({ title: page.title, path: check.path, mode: check.mode, id: page.id, version: page.version, images: linked, blocking, fixed, links: links.count });
    } catch (error) {
      failedRows.push(row);
      results.push({ title: row.title, path: check.path, mode: check.mode, error: error instanceof ApiError ? error.message : '가져오지 못했습니다.', images: 0, blocking: 0, fixed: 0 });
    }
  }
  return { results, failedRows };
};

// ---------------------------------------------------------------- ④ 메뉴

/** 묶음을 메뉴 분류로 — 같은 이름 분류가 있으면 그 분류에, 없으면 새 분류. 이미 메뉴에 있는 페이지는 두지 않는다. 안내 문구를 돌려준다 */
export const linkMenu = async (api: AdminApi, o: Pick<ImportOptions, 'sections'>, targets: BulkRow[], results: ImportResult[], pathOf: (row: BulkRow) => string | undefined) => {
  const wanted = groupRows(targets).filter((g) => g.section !== NO_SECTION && o.sections[g.section]?.menu);
  if (!wanted.length) return '';
  try {
    const menu = await api.getMenu();
    const groupsNext: AdminMenuGroup[] = structuredClone(menu.groups);
    const linkedPaths = new Set(groupsNext.flatMap((g) => g.items.flatMap((i) => (i.target.kind === 'page' ? [i.target.path] : []))));
    let added = 0;
    let seq = 0;
    let note = '';
    for (const g of wanted) {
      const pages = g.rows.map((r) => results.find((x) => x.id && x.path === pathOf(r))).filter((x): x is ImportResult => !!x && !linkedPaths.has(x.path));
      if (!pages.length) continue;
      let target = groupsNext.find((mg) => mg.label === g.section);
      if (!target) {
        if (groupsNext.length >= MENU_GROUPS_MAX) {
          note = `메뉴 분류가 ${MENU_GROUPS_MAX}개라 "${g.section}" 분류를 만들지 못했습니다. 메뉴설정에서 정리하세요.`;
          continue;
        }
        target = { id: `g-import-${Date.now().toString(36)}-${seq++}`, label: g.section, visible: true, items: [] };
        groupsNext.push(target);
      }
      for (const p of pages) {
        target.items.push({ id: `new-import-${Date.now().toString(36)}-${seq++}`, label: p.title.slice(0, MENU_LABEL_MAX), visible: true, target: { kind: 'page', path: p.path } });
        linkedPaths.add(p.path);
        added++;
      }
    }
    if (added) {
      await api.saveMenu({ groups: groupsNext, version: menu.version });
      note ||= `메뉴에 ${added}개 항목을 연결했습니다(초안 페이지는 게시해야 방문자에게 보입니다).`;
    }
    return note;
  } catch (error) {
    return `메뉴를 연결하지 못했습니다: ${error instanceof ApiError ? error.message : '다시 시도하세요'}. 메뉴설정에서 연결하세요.`;
  }
};

// ---------------------------------------------------------------- ⑤ 게시

export const publishPassed = async (api: AdminApi, results: ImportResult[]) => {
  const failed: string[] = [];
  let ok = 0;
  for (const r of results.filter((x) => x.id && x.blocking === 0)) {
    try {
      await api.publishPage(r.id!, r.version!);
      ok++;
    } catch (error) {
      failed.push(`${r.title} — ${error instanceof ApiError ? error.message : '게시하지 못했습니다'}`);
    }
  }
  return { ok, failed };
};
