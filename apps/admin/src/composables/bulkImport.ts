import { MENU_LABEL_MAX, PAGE_TITLE_MAX, normalizePagePath, validatePageCreate } from '@hanui-cms/api';
import { parseHtmlFile, type ParsedHtmlFile } from './htmlFile';
import { parseBody, parseDocument } from './htmlBody';
import { serializeChildren } from '@hanui-cms/api';
import { formatHtml } from './formatHtml';

/**
 * 사이트 가져오기 — 퍼블리싱 폴더(HTML·이미지)를 고정 페이지 초안으로 옮긴다 (decisions.md 2026-10-06 · 사이트 가져오기).
 * - 파일마다 본문 영역만 가져온다(htmlFile).
 * - 묶음(섹션)을 알아낸다: data-cms-section → 왼쪽 메뉴(자기 링크가 있는 메뉴의 제목) → 현재 위치(breadcrumb) 둘째 단계.
 *   묶음마다 주소 앞 경로를 한 번 정하고, 메뉴 분류로 만들 수 있다.
 * - 같은 주소의 페이지가 있으면 본문을 업데이트한다(컨펌 후 수정본 다시 올리기).
 */
export const BULK_MAX = 100;
/** 입력 요소가 이만큼 있으면 게시판·예약·회원 같은 기능 화면으로 보고 기본으로 빼 둔다 */
export const FORM_SCREEN_MIN = 3;
export const NO_SECTION = '묶음 없음';

const IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i;
const HTML_EXT = /\.html?$/i;
const CSS_JS_EXT = /\.(css|scss|js)$/i;

export interface PickedEntry {
  file: File;
  /** 폴더째 골랐으면 상대 경로 (예: 2000n-main/images/s1/a.png) */
  path: string;
}

/** 고른 파일 나누기 — HTML·이미지·CSS/JS(가져오지 않음) */
export const partitionFiles = (entries: PickedEntry[]) => {
  const skipDir = /(^|\/)(node_modules|\.git|layout|include|inc)\//i;
  return {
    html: entries.filter((e) => HTML_EXT.test(e.path) && !skipDir.test(e.path)),
    images: entries.filter((e) => IMAGE_EXT.test(e.path) && !/(^|\/)node_modules\//.test(e.path)),
    styles: entries.filter((e) => CSS_JS_EXT.test(e.path) && !/(^|\/)node_modules\//.test(e.path)),
  };
};

const textOf = (el: Element | null | undefined) => (el ? (el.textContent ?? '').replace(/\s+/g, ' ').trim() : '');
const baseName = (href: string) => (href.split(/[?#]/)[0] ?? '').split('/').pop()?.toLowerCase() ?? '';
const CHROME = 'header, footer, [id*="header" i], [class*="header" i], [id*="gnb" i], [class*="gnb" i], [id*="footer" i], [class*="footer" i]';

export interface SectionInfo {
  section: string | null;
  /** 묶음 안 순서 (왼쪽 메뉴의 링크 순서) */
  order: number | null;
  /** 왼쪽 메뉴에서 이 페이지를 가리키는 링크 글자 — 제목 후보 */
  menuLabel: string | null;
}

/** 묶음(섹션) 알아내기 */
export const detectSection = (doc: Document, fileName: string): SectionInfo => {
  const marked = doc.querySelector('[data-cms-section]');
  const self = fileName.toLowerCase();
  // 왼쪽 메뉴: 자기 파일을 가리키는 링크가 있는 목록 (헤더·주메뉴·푸터 밖)
  const selfLinks = Array.from(doc.querySelectorAll('a[href]')).filter(
    (a) => baseName(a.getAttribute('href')!) === self && !a.closest(CHROME) && !a.closest('[id*="breadcrumb" i], [class*="breadcrumb" i], [class*="location" i]')
  );
  const nav = selfLinks.map((a) => a.closest('nav, ul, ol')).find((n): n is Element => !!n && n.querySelectorAll('a').length > 1);
  let section: string | null = marked ? marked.getAttribute('data-cms-section') || textOf(marked) || null : null;
  let order: number | null = null;
  let menuLabel: string | null = null;
  if (nav) {
    const links = Array.from(nav.querySelectorAll('a[href]'));
    const mine = links.find((a) => baseName(a.getAttribute('href')!) === self)!;
    order = links.indexOf(mine);
    menuLabel = textOf(mine) || null;
    if (!section) {
      // 메뉴를 감싼 상자(3단계까지)에서 메뉴 밖의 첫 제목
      for (let box: Element | null = nav.parentElement, n = 0; box && n < 3 && !section; box = box.parentElement, n++) {
        // 메뉴보다 앞에 있는 제목만 (메뉴 아래 "고객센터 안내" 같은 상자 제목은 묶음 이름이 아님)
        const heading = Array.from(box.querySelectorAll('h2, h3, strong')).find(
          (h) => !nav.contains(h) && !h.closest(CHROME) && !!(h.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING)
        );
        if (heading) section = textOf(heading) || null;
      }
    }
  }
  if (!section) {
    const crumb = doc.querySelector('[id*="breadcrumb" i], [class*="breadcrumb" i], [class*="location" i]');
    const steps = crumb ? Array.from(crumb.querySelectorAll('a, span, li')).map(textOf).filter(Boolean) : [];
    if (steps.length >= 3) section = steps[1]!;
  }
  return { section: section?.slice(0, MENU_LABEL_MAX) ?? null, order, menuLabel };
};

/** 제목 제안 — data-cms-title → 왼쪽 메뉴 링크 글자 → <title>의 사이트 이름 앞부분 → 본문 첫 제목 → 파일 이름 */
export const suggestTitle = (file: ParsedHtmlFile, fileName: string, menuLabel: string | null = null) => {
  const fromDoc = file.docTitle?.split(/\s*[:|]\s*|\s+[-–—]\s+/)[0]?.trim();
  const title = file.title || menuLabel || fromDoc || file.firstHeading || fileName.replace(HTML_EXT, '');
  return title.slice(0, PAGE_TITLE_MAX);
};

/** 주소 뒷부분 제안 — 파일 이름을 영문 소문자·숫자·하이픈으로 */
/** 순서 번호 — 이름 앞의 숫자(01-intro, 2_guide, 10.policy)는 순서로만 쓰고 주소에서 뺀다 */
const ORDER_PREFIX = /^(\d{1,4})[-_.\s]+/;
export const orderOf = (name: string) => {
  const m = ORDER_PREFIX.exec(name);
  return m ? Number(m[1]) : null;
};
export const stripOrder = (name: string) => name.replace(ORDER_PREFIX, '');

export const suggestTail = (fileName: string) =>
  stripOrder(fileName)
    .replace(HTML_EXT, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'page';

/** 묶음 앞 경로 + 뒷부분 */
export const joinPath = (prefix: string, tail: string) => normalizePagePath([normalizePagePath(prefix), normalizePagePath(tail)].filter(Boolean).join('/'));

export interface BulkRow {
  fileName: string;
  filePath: string;
  /** 파일 이름 앞 번호 (01-intro.html → 1) — 묶음 안 순서로 가장 먼저 쓴다 */
  fileOrder: number | null;
  /** 하위 폴더 이름 앞 번호 (01-center → 1) — 묶음 순서 */
  folderOrder: number | null;
  /** 고른 폴더 안의 하위 폴더 (예: 2000n-main/center/intro.html → center). 폴더 구조가 곧 주소 앞부분 */
  folder: string;
  parsed: ParsedHtmlFile;
  section: string;
  order: number | null;
  title: string;
  /** 주소 뒷부분 — 앞부분은 묶음이 정한다 */
  tail: string;
  include: boolean;
  /** 빼 둔 이유·알림 */
  notes: string[];
}

export const toBulkRow = (fileName: string, filePath: string, text: string): BulkRow => {
  const parsed = parseHtmlFile(text);
  const info = detectSection(parseDocument(text), fileName);
  const notes: string[] = [];
  let include = true;
  if (/^index/i.test(fileName) || fileName.startsWith('!')) {
    include = false;
    notes.push('첫 화면·목록 파일로 보입니다 — 첫 화면은 CMS 홈이 그립니다.');
  } else if (parsed.formCount >= FORM_SCREEN_MIN) {
    include = false;
    notes.push(`입력 요소 ${parsed.formCount}개 — 게시판·예약·회원 같은 기능 화면으로 보입니다(입력 요소는 저장할 때 지워짐). 게시판은 게시판관리에서 만드세요.`);
  } else if (parsed.formCount > 0) {
    notes.push(`입력 요소 ${parsed.formCount}개는 저장할 때 지워집니다.`);
  }
  if (include && parsed.region === 'body') {
    include = false;
    notes.push('본문 영역(data-cms-body·.contents·main 등)을 찾지 못했습니다 — 헤더·메뉴·푸터가 섞일 수 있습니다.');
  }
  if (include && !parsed.html.trim()) {
    include = false;
    notes.push('본문이 비어 있습니다.');
  }
  // 폴더째 골랐으면 첫 단계(고른 폴더 이름)를 빼고 남은 폴더
  const dirs = filePath.split('/').slice(0, -1);
  const subDirs = dirs.length > 1 ? dirs.slice(1) : [];
  const folder = subDirs.map(stripOrder).join('/');
  const folderOrder = subDirs.length ? orderOf(subDirs[subDirs.length - 1]!) : null;
  return {
    fileName,
    filePath,
    fileOrder: orderOf(fileName),
    folderOrder,
    folder,
    parsed,
    section: info.section ?? NO_SECTION,
    order: info.order,
    title: suggestTitle(parsed, fileName, info.menuLabel),
    tail: suggestTail(fileName),
    include,
    notes,
  };
};

export interface BulkGroup {
  section: string;
  rows: BulkRow[];
}

/** 묶음의 주소 앞 경로 제안 — 묶음의 파일이 모두 같은 하위 폴더에 있으면 그 폴더 (폴더 구조 = 주소 구조) */
export const suggestPrefix = (rows: BulkRow[]) => {
  const folders = [...new Set(rows.map((r) => r.folder))];
  return folders.length === 1 && folders[0] ? normalizePagePath(folders[0].toLowerCase().replace(/[^a-z0-9/-]+/g, '-')) : '';
};

/**
 * 묶음별로 — 묶음 순서: 폴더 번호(01-center) → 경로 이름순, "묶음 없음"은 마지막.
 * 묶음 안 순서: 파일 번호(01-intro) → 왼쪽 메뉴 링크 순서 → 경로 이름순.
 */
export const groupRows = (rows: BulkRow[]): BulkGroup[] => {
  const groups = new Map<string, BulkRow[]>();
  for (const row of [...rows].sort((a, b) => a.filePath.localeCompare(b.filePath))) groups.set(row.section, [...(groups.get(row.section) ?? []), row]);
  const big = Number.MAX_SAFE_INTEGER;
  const groupOrder = (list: BulkRow[]) => Math.min(...list.map((r) => r.folderOrder ?? big));
  return [...groups.entries()]
    .sort((a, b) => {
      if (a[0] === NO_SECTION || b[0] === NO_SECTION) return a[0] === NO_SECTION ? 1 : -1;
      return groupOrder(a[1]) - groupOrder(b[1]) || a[1][0]!.filePath.localeCompare(b[1][0]!.filePath);
    })
    .map(([section, list]) => ({
      section,
      rows: [...list].sort(
        (a, b) => (a.fileOrder ?? big) - (b.fileOrder ?? big) || (a.order ?? big) - (b.order ?? big) || a.filePath.localeCompare(b.filePath)
      ),
    }));
};

export interface ExistingPage {
  id: number;
  status: string;
}

export interface RowCheck {
  path: string;
  /** new: 새로 만듦, update: 같은 주소 페이지의 본문을 바꿈 */
  mode: 'new' | 'update';
  error?: string;
}

/** 가져오기 전 검사 — 주소 형식·예약 주소·제목, 표 안 중복, 휴지통 주소. 같은 주소 페이지가 있으면 업데이트 */
export const checkRows = (rows: BulkRow[], prefixOf: (section: string) => string, existing: Map<string, ExistingPage>) => {
  const result = new Map<BulkRow, RowCheck>();
  const seen = new Map<string, BulkRow>();
  for (const row of rows) {
    if (!row.include) continue;
    const path = joinPath(prefixOf(row.section), row.tail);
    const found = existing.get(path);
    const check: RowCheck = { path, mode: found && found.status !== 'trashed' ? 'update' : 'new' };
    const e = validatePageCreate({ path, title: row.title, template: 'basic' });
    if (e.path || e.title) check.error = (e.path ?? e.title)!;
    else if (found?.status === 'trashed') check.error = '휴지통에 같은 주소의 페이지가 있습니다. 복원하거나 다른 주소를 쓰세요.';
    else if (seen.has(path)) check.error = `"${seen.get(path)!.fileName}"과(와) 주소가 같습니다.`;
    seen.set(path, row);
    result.set(row, check);
  }
  return result;
};

/**
 * 페이지 사이 링크 바꾸기 — 본문의 `href="s102.html"`처럼 가져오는 파일을 가리키는 링크를 새 주소로(`/center/history`).
 * #앵커·?쿼리는 남긴다. 외부 주소(https://)·다른 파일은 그대로. 바꾼 수를 돌려준다.
 */
export const rewriteLinks = (html: string, pathOfFile: Map<string, string>) => {
  const body = parseBody(html);
  let count = 0;
  for (const a of Array.from(body.querySelectorAll('a[href]'))) {
    const href = a.getAttribute('href')!.trim();
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('#') || href.startsWith('//')) continue;
    const m = /^([^?#]*)([?#].*)?$/.exec(href)!;
    const target = pathOfFile.get(baseName(m[1]!));
    if (!target) continue;
    a.setAttribute('href', `/${target}${m[2] ?? ''}`);
    count++;
  }
  return { html: count ? formatHtml(serializeChildren(body), parseDocument) : html, count };
};

// ---------------- 원본 디자인 클래스 정리 (KRDS + 기관 브랜드 테마 ②)

/** 그대로 두는 클래스 — KRDS·CMS가 쓰는 것 */
const KEEP_CLASS = /^(krds-|cms-|sr-only$)/;
/** 같은 뜻의 KRDS 클래스로 바꾸는 것 — 숨김 글자를 그냥 지우면 화면에 드러난다 */
export const CLASS_RENAME: Record<string, string> = { blind: 'sr-only', 'ir_pm': 'sr-only', hidden: 'sr-only', 'screen_out': 'sr-only' };

/** 본문들에 쓰인 원본 클래스와 횟수 (KRDS·CMS 클래스, 바꿀 클래스는 빼고) */
export const collectClasses = (htmls: string[]) => {
  const count = new Map<string, number>();
  for (const html of htmls) {
    for (const el of Array.from(parseBody(html).querySelectorAll('[class]'))) {
      for (const c of Array.from(el.classList)) {
        if (KEEP_CLASS.test(c) || CLASS_RENAME[c]) continue;
        count.set(c, (count.get(c) ?? 0) + 1);
      }
    }
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

/**
 * 원본 클래스 지우기 — remove에 든 클래스는 지우고, 숨김 클래스(blind 등)는 sr-only로 바꾼다.
 * 클래스가 없어진 표·제목·목록은 CMS 본문 기본 모양(KRDS)으로 보인다. 지운 수를 돌려준다.
 */
export const cleanClasses = (html: string, remove: Set<string>) => {
  const body = parseBody(html);
  let count = 0;
  for (const el of Array.from(body.querySelectorAll('[class]'))) {
    const next: string[] = [];
    for (const c of Array.from(el.classList)) {
      if (CLASS_RENAME[c]) {
        next.push(CLASS_RENAME[c]!);
        count++;
      } else if (remove.has(c)) count++;
      else next.push(c);
    }
    if (next.length) el.setAttribute('class', [...new Set(next)].join(' '));
    else el.removeAttribute('class');
  }
  return { html: count ? formatHtml(serializeChildren(body), parseDocument) : html, count };
};
