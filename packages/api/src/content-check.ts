/**
 * 게시 전 본문 검사 — 본문 HTML에서 기계적으로 확인할 수 있는 접근성 오류를 찾는다.
 * 기준: docs/project-notes/first-delivery.md §4 "편집기는 대체텍스트 누락 등 기계적으로 확인 가능한 오류를 게시 전에 알리고 차단한다."
 *       decisions.md 2026-10-02 · 본문은 HTML이 원본
 *
 * - error는 게시를 막는다(서버도 같은 함수로 다시 검사). warning은 알리기만 한다.
 * - 내용이 적절한지(대체텍스트가 이미지를 제대로 설명하는지 등)는 판단하지 않는다 — 담당자 확인·교육으로 보완한다.
 * - 입력은 파싱한 본문 요소(body 등). 파싱은 호출하는 쪽이 한다(브라우저 DOMParser, Node linkedom).
 * - 위치: path(본문 기준 요소 순번 경로 — 미리보기에서 요소 찾기)와 snippet(여는 태그 — 소스에서 찾기).
 * mock 서버(Node 타입 제거 실행) 때문에 다른 규칙 파일에서 값을 import하지 않는다.
 */

/**
 * 본문 제목 시작 단계 — KRDS 사이트(krds.go.kr) 구조: h1 페이지 제목 · h2 사이드 메뉴 제목(lnb-tit) · h3 구역(sec-tit) · h4 내용(con-tit).
 * 본문은 h3부터 쓴다 (decisions.md 2026-10-12 · 본문 제목은 h3부터). 보이는 크기는 h3 heading-large(32px)부터.
 */
export const BODY_HEADING_TOP = 3;

export type ContentIssueSeverity = 'error' | 'warning';

export type ContentIssueRule =
  | 'image-alt-missing'
  | 'image-alt-filename'
  | 'image-alt-generic'
  | 'image-alt-long'
  | 'image-external'
  | 'table-no-header'
  | 'table-empty-header'
  | 'table-no-caption'
  | 'heading-h1'
  | 'heading-top'
  | 'heading-skip'
  | 'heading-empty'
  | 'link-empty'
  | 'link-text-generic'
  | 'link-text-url'
  | 'link-new-window'
  | 'id-duplicate'
  | 'id-reserved'
  | 'aria-ref-missing'
  | 'color-contrast';

export interface ContentIssue {
  rule: ContentIssueRule;
  severity: ContentIssueSeverity;
  /** 사용자에게 보일 문구 (대상 + 문제 + 고칠 방법) */
  message: string;
  /** 본문 요소 기준 자식 요소 순번 경로 (예: [2, 0] = 셋째 요소의 첫 자식) */
  path: number[];
  /** 문제 요소의 여는 태그 (소스에서 찾기용, 최대 120자) */
  snippet: string;
}

export interface ContentCheckOptions {
  /** 업로드한 파일 주소인지 — 외부 이미지를 막는다 */
  isUploadedSrc?: (src: string) => boolean;
}

const GENERIC_ALT = ['이미지', '사진', '그림', 'image', 'photo', 'picture', 'img'];
const GENERIC_LINK = ['여기', '여기를 클릭', '여기 클릭', '클릭', '클릭하세요', '바로가기', '더보기', '자세히', '자세히 보기', '링크', 'click', 'here', 'click here', 'more'];
const IMAGE_FILE = /\.(png|jpe?g|webp|gif|bmp|svg)$/i;
const ALT_MAX = 150;
/**
 * 공개 레이아웃·메뉴 컴포넌트·Nuxt가 쓰는 id — 본문에서 쓰면 바로가기·스타일이 엉킨다.
 * 정리기(html-policy.ts RESERVED_ID_LIST·RESERVED_ID_PREFIX)와 같아야 한다 — 규칙 파일끼리는 서로 불러오지 않으므로(mock이 Node로 바로 실행) 같은 값을 두고 content-check.test가 둘이 같은지 확인한다.
 */
export const RESERVED_IDS = [
  'wrap', 'container', 'main-content', 'krds-header', 'krds-footer', 'krds-masthead', 'krds-skip-link', 'breadcrumb',
  'mobile-nav', 'close-nav', 'teleports', 'app', '__nuxt', '__NUXT_DATA__', '__NUXT__', 'cms-post-files-title', 'cms-children-title',
];
export const RESERVED_ID_PREFIXES = /^(gnb-|mgnb-|lnb-|__)/i;
const isReservedId = (id: string) => RESERVED_ID_PREFIXES.test(id) || RESERVED_IDS.some((r) => r.toLowerCase() === id.toLowerCase());

const defaultUploadedSrc = (src: string) => /\/files\/[\w-]+$/.test(src);
const normalize = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

const openTag = (el: Element) => {
  const html = el.outerHTML;
  const end = html.indexOf('>');
  return (end > 0 ? html.slice(0, end + 1) : html).slice(0, 120);
};

const pathOf = (el: Element, root: Element) => {
  const path: number[] = [];
  let cur: Element | null = el;
  while (cur && cur !== root) {
    const parent: Element | null = cur.parentElement;
    if (!parent) break;
    path.unshift(Array.prototype.indexOf.call(parent.children, cur));
    cur = parent;
  }
  return path;
};

/** 링크 이름 — 글자, 안의 이미지 대체텍스트, aria-label, title 순 */
const linkName = (a: Element) =>
  normalize(
    a.getAttribute('aria-label') ||
      [a.textContent, ...Array.from(a.querySelectorAll('img')).map((img) => img.getAttribute('alt') ?? '')].join(' ') ||
      a.getAttribute('title')
  );

// ---- 글자색 대비 (인라인 style로 색을 바꾼 경우만 — KRDS 클래스 색은 KRDS가 대비를 맞춘다)
/** 공개 화면 기본 글자색·배경 (KRDS gray-90 / 흰색) */
const DEFAULT_FG: Rgb = [30, 33, 36];
const DEFAULT_BG: Rgb = [255, 255, 255];
type Rgb = [number, number, number];
const NAMED: Record<string, Rgb> = {
  black: [0, 0, 0], white: [255, 255, 255], red: [255, 0, 0], green: [0, 128, 0], blue: [0, 0, 255], yellow: [255, 255, 0],
  gray: [128, 128, 128], grey: [128, 128, 128], silver: [192, 192, 192], orange: [255, 165, 0], navy: [0, 0, 128], maroon: [128, 0, 0],
};
/** 색 값을 RGB로 — 알 수 없거나 반투명이면 null(검사하지 않음) */
const parseColor = (value: string): Rgb | null => {
  const v = value.trim().toLowerCase();
  if (NAMED[v]) return NAMED[v]!;
  let m = /^#([0-9a-f]{3})$/.exec(v);
  if (m) return m[1]!.split('').map((c) => parseInt(c + c, 16)) as Rgb;
  m = /^#([0-9a-f]{6})$/.exec(v);
  if (m) return [0, 2, 4].map((i) => parseInt(m![1]!.slice(i, i + 2), 16)) as Rgb;
  m = /^rgba?\(\s*(\d{1,3})\s*,?\s*(\d{1,3})\s*,?\s*(\d{1,3})\s*(?:[,/]\s*([\d.]+%?))?\s*\)$/.exec(v);
  if (m) {
    if (m[4] !== undefined && parseFloat(m[4]) < (m[4].endsWith('%') ? 100 : 1)) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3])].map((n) => Math.min(255, n)) as Rgb;
  }
  return null;
};
const luminance = ([r, g, b]: Rgb) => {
  const ch = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
};
export const contrastRatio = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
/** 요소 자신의 인라인 style 값 하나 */
const inlineStyle = (el: Element, prop: string) => {
  for (const part of (el.getAttribute('style') ?? '').split(';')) {
    const i = part.indexOf(':');
    if (i > 0 && part.slice(0, i).trim().toLowerCase() === prop) return part.slice(i + 1).trim();
  }
  return null;
};
/** 가장 가까운 조상(자신 포함, 본문 안)의 인라인 색 — 지정했는지, 값(알 수 없으면 null) */
const inheritedColor = (el: Element, root: Element, prop: 'color' | 'background-color') => {
  for (let cur: Element | null = el; cur && cur !== root.parentElement; cur = cur.parentElement) {
    const value = inlineStyle(cur, prop);
    if (value !== null) return { set: true, rgb: parseColor(value) };
    if (cur === root) break;
  }
  return { set: false, rgb: prop === 'color' ? DEFAULT_FG : DEFAULT_BG };
};
const hasOwnText = (el: Element) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && /\S/.test(n.textContent ?? ''));

export const checkContent = (root: Element | null | undefined, options: ContentCheckOptions = {}): ContentIssue[] => {
  if (!root) return [];
  const isUploadedSrc = options.isUploadedSrc ?? defaultUploadedSrc;
  const issues: ContentIssue[] = [];
  const add = (rule: ContentIssueRule, severity: ContentIssueSeverity, message: string, el: Element) =>
    issues.push({ rule, severity, message, path: pathOf(el, root), snippet: openTag(el) });

  // 문서 순서대로 훑는다
  const all = Array.from(root.querySelectorAll('*'));

  // ---- 이미지
  let imageNo = 0;
  // ---- 표
  let tableNo = 0;
  // ---- 제목
  let prevLevel = BODY_HEADING_TOP - 1; // 페이지 제목(h1)·사이드 메뉴 제목(h2) 다음
  // ---- 링크
  let linkNo = 0;
  // ---- id
  const ids = new Map<string, number>();
  for (const el of all) {
    const id = el.getAttribute('id');
    if (id) ids.set(id, (ids.get(id) ?? 0) + 1);
  }
  const reportedIds = new Set<string>();

  for (const el of all) {
    const tag = el.tagName.toLowerCase();

    if (tag === 'img') {
      imageNo += 1;
      const label = `이미지 ${imageNo}`;
      const src = el.getAttribute('src') ?? '';
      if (!isUploadedSrc(src)) add('image-external', 'error', `${label}: 업로드하지 않은 이미지(${src.slice(0, 40) || '주소 없음'})입니다. 파일을 올린 뒤 그 주소를 쓰세요.`, el);
      if (!el.hasAttribute('alt')) {
        add('image-alt-missing', 'error', `${label}: alt 속성이 없습니다. 내용이 있는 이미지는 대체텍스트를, 꾸밈용이면 alt=""를 넣으세요.`, el);
      } else {
        const alt = normalize(el.getAttribute('alt'));
        if (alt && IMAGE_FILE.test(alt)) add('image-alt-filename', 'error', `${label}: 대체텍스트가 파일 이름입니다. 이미지 내용을 설명하는 문구로 바꾸세요.`, el);
        else if (GENERIC_ALT.includes(alt.toLowerCase())) add('image-alt-generic', 'error', `${label}: 대체텍스트 "${alt}"만으로는 내용을 알 수 없습니다. 이미지가 전달하는 내용을 쓰세요.`, el);
        else if (alt.length > ALT_MAX) add('image-alt-long', 'warning', `${label}: 대체텍스트가 ${ALT_MAX}자를 넘습니다. 긴 설명은 본문에 쓰기를 권장합니다.`, el);
      }
    }

    if (tag === 'table') {
      tableNo += 1;
      const label = `표 ${tableNo}`;
      const headers = Array.from(el.querySelectorAll('th'));
      const layoutTable = el.getAttribute('role') === 'presentation';
      if (!layoutTable) {
        if (!headers.length) add('table-no-header', 'error', `${label}: 제목 셀(th)이 없습니다. 각 열·행의 제목을 th로 쓰세요.`, el);
        else if (headers.some((th) => !normalize(th.textContent) && !th.getAttribute('aria-label'))) {
          add('table-empty-header', 'error', `${label}: 비어 있는 제목 셀(th)이 있습니다. 각 열(행)이 무엇인지 쓰세요.`, el);
        }
        if (!normalize(el.querySelector('caption')?.textContent)) add('table-no-caption', 'warning', `${label}: 표 제목(caption)이 없습니다. 표가 무엇인지 caption으로 알려 주세요.`, el);
      }
    }

    const heading = /^h([1-6])$/.exec(tag);
    if (heading) {
      const level = Number(heading[1]);
      const text = normalize(el.textContent);
      if (!text) add('heading-empty', 'error', `빈 제목(h${level})이 있습니다. 내용을 쓰거나 일반 문단으로 바꾸세요.`, el);
      if (level === 1) add('heading-h1', 'error', `본문에 1단계 제목(h1) "${text.slice(0, 20)}"이 있습니다. 페이지 제목이 h1이므로 본문은 h${BODY_HEADING_TOP}부터 쓰세요.`, el);
      else if (level < BODY_HEADING_TOP) add('heading-top', 'error', `본문에 ${level}단계 제목(h${level}) "${text.slice(0, 20)}"이 있습니다. h2는 사이드 메뉴 제목이므로 본문은 h${BODY_HEADING_TOP}부터 쓰세요.`, el);
      else if (level > prevLevel + 1) add('heading-skip', 'error', `제목 "${text.slice(0, 20)}"이 h${prevLevel}에서 h${level}로 건너뜁니다. 단계를 차례대로 쓰세요(h${prevLevel + 1}).`, el);
      prevLevel = level;
    }

    if (tag === 'a' && el.hasAttribute('href')) {
      linkNo += 1;
      const label = `링크 ${linkNo}`;
      const name = linkName(el);
      if (!name) add('link-empty', 'error', `${label}: 링크 이름이 없습니다. 글자를 넣거나 안의 이미지에 대체텍스트를 쓰세요.`, el);
      else if (GENERIC_LINK.includes(name.toLowerCase())) add('link-text-generic', 'error', `${label} "${name}": 문구만으로 목적을 알 수 없습니다. 어디로 가는지 알 수 있게 바꾸세요.`, el);
      else if (/^(https?:\/\/|www\.)/i.test(name)) add('link-text-url', 'warning', `${label}: 주소가 그대로 링크 문구입니다. 목적을 알 수 있는 문구를 권장합니다.`, el);
      if (el.getAttribute('target') === '_blank' && !/새\s*창/.test(`${name} ${el.getAttribute('title') ?? ''}`)) {
        add('link-new-window', 'warning', `${label}: 새 창으로 열리는데 안내가 없습니다. 문구나 title에 "새 창"을 넣으세요.`, el);
      }
    }

    const id = el.getAttribute('id');
    if (id && !reportedIds.has(id)) {
      if (isReservedId(id)) add('id-reserved', 'error', `id "${id}"는 공개 화면 틀이 쓰는 이름입니다. 다른 이름으로 바꾸세요.`, el);
      else if ((ids.get(id) ?? 0) > 1) add('id-duplicate', 'error', `id "${id}"가 ${ids.get(id)}번 쓰였습니다. id는 한 번만 써야 합니다.`, el);
      reportedIds.add(id);
    }

    for (const attr of ['aria-labelledby', 'aria-describedby', 'aria-controls', 'headers']) {
      const refs = (el.getAttribute(attr) ?? '').split(/\s+/).filter(Boolean);
      const missing = refs.filter((ref) => !ids.has(ref));
      if (missing.length) add('aria-ref-missing', 'warning', `${attr}="${missing.join(' ')}"가 가리키는 id가 본문에 없습니다.`, el);
    }
  }
  // ---- 글자색 대비: 인라인 style로 글자색·배경색을 바꾼 글자만 본다
  for (const el of all) {
    if (!hasOwnText(el)) continue;
    const fg = inheritedColor(el, root, 'color');
    const bg = inheritedColor(el, root, 'background-color');
    if (!fg.set && !bg.set) continue;
    if (!fg.rgb || !bg.rgb) continue; // 알 수 없는 색(var·반투명 등)은 담당자 확인
    const ratio = contrastRatio(fg.rgb, bg.rgb);
    const text = normalize(el.textContent).slice(0, 20);
    const shown = Math.floor(ratio * 10) / 10;
    if (ratio < 3) add('color-contrast', 'error', `"${text}": 글자색과 배경의 대비가 ${shown}:1로 너무 낮습니다. 4.5:1 이상(큰 글자는 3:1)이 되게 색을 바꾸세요.`, el);
    else if (ratio < 4.5) add('color-contrast', 'warning', `"${text}": 글자색과 배경의 대비가 ${shown}:1입니다. 큰 글자(18pt, 굵게 14pt 이상)가 아니면 4.5:1 이상이 필요합니다.`, el);
  }

  return issues;
};

export const hasBlockingIssues = (issues: ContentIssue[]) => issues.some((issue) => issue.severity === 'error');

/** 경로로 요소 찾기 (미리보기에서 문제 위치 표시) */
export const elementAtPath = (root: Element, path: number[]): Element | null =>
  path.reduce<Element | null>((el, index) => (el ? (el.children[index] ?? null) : null), root);
