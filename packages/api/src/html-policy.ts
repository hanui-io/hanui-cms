/**
 * 본문 HTML 허용 목록·정리기 — 결정: docs/project-notes/decisions.md (2026-10-02 · 본문은 HTML이 원본)
 *
 * KRDS 클래스 기반. script·style 요소·iframe·form류·on* 이벤트 속성·javascript: 링크는 제거한다.
 * 인라인 style 속성은 기관 설정(contentStyle)에 따른다 (결정: decisions.md 2026-10-06 · 본문 인라인 style 일부 허용)
 *   - limited(기본): 허용한 속성만 남긴다(너비·정렬·여백·테두리·색 등). 화면 덮기(position·z-index)·외부 주소(url())·숨기기는 지운다
 *   - strict: style 속성을 모두 지운다
 * 화면(미리보기·저장 전 안내)과 서버(mock)가 같은 규칙을 쓴다. 실제 백엔드는 같은 목록을 Java 정리기(jsoup Safelist 등)로 구현한다.
 *
 * 파싱은 호출하는 쪽이 한다 — 브라우저는 DOMParser, Node는 linkedom. 이 파일은 표준 DOM API만 쓴다.
 * 직렬화는 innerHTML에 맡기지 않고 직접 한다 — DOM 구현마다 속성값 이스케이프가 달라(linkedom은 &를 그대로 둠)
 * 브라우저가 한 번 더 디코딩하면 정리를 통과한 값이 금지 주소로 바뀌는 문제(독립 검토 보안 High 1)를 막는다.
 * id는 형식(영문으로 시작, 영문·숫자·-·_)만 허용하고, 공개 화면 틀·Nuxt가 쓰는 예약 id와 __로 시작하는 id는 지운다(DOM clobbering 방지).
 * mock 서버(Node 타입 제거 실행) 때문에 다른 규칙 파일에서 값을 import하지 않는다 (page-templates.ts 참고).
 */

/** 내용째 지우는 요소 (실행·외부 삽입·입력 요소) */
export const DROP_WITH_CONTENT = new Set([
  'script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'noscript', 'template',
  'form', 'input', 'button', 'select', 'option', 'optgroup', 'textarea', 'datalist', 'output',
  'link', 'meta', 'base', 'title', 'head', 'svg', 'math', 'canvas', 'audio', 'video', 'source', 'track', 'picture', 'portal',
]);

/** 남기는 요소. 목록에 없는 요소는 태그만 벗기고 내용은 남긴다 (예: font, center, main) */
export const ALLOWED_TAGS = new Set([
  'p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'a', 'strong', 'b', 'em', 'i', 'u', 's', 'small', 'sub', 'sup', 'mark', 'span', 'abbr', 'cite', 'q', 'time', 'code', 'pre', 'kbd',
  'div', 'section', 'article', 'aside', 'nav', 'header', 'footer', 'address', 'figure', 'figcaption', 'blockquote', 'details', 'summary',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'table', 'caption', 'colgroup', 'col', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'img',
]);

const GLOBAL_ATTRS = new Set(['class', 'id', 'title', 'lang', 'dir', 'role', 'tabindex']);

/** 인라인 style 정책 — limited: 허용 속성만 남김(기본), strict: 모두 지움 */
export type StyleMode = 'limited' | 'strict';
export const STYLE_MODES: Record<StyleMode, string> = {
  limited: '일부 허용 (너비·정렬·여백·테두리·색 등)',
  strict: '모두 지움 (KRDS 클래스만)',
};

/**
 * limited에서 남기는 CSS 속성. 화면을 덮거나(position·z-index·transform) 숨기거나(visibility·opacity·display:none)
 * 외부 주소를 부르는(background·background-image·content) 속성은 넣지 않는다.
 */
const STYLE_PROPS = new Set([
  'width', 'height', 'min-width', 'max-width', 'min-height', 'max-height',
  'text-align', 'vertical-align', 'text-indent', 'text-decoration', 'line-height', 'letter-spacing', 'white-space', 'word-break', 'overflow-wrap',
  'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-width', 'border-style', 'border-color', 'border-radius',
  'border-collapse', 'border-spacing',
  'color', 'background-color',
  'font-weight', 'font-style', 'font-size',
  'list-style-type', 'float', 'clear',
  'display', 'gap', 'row-gap', 'column-gap', 'justify-content', 'align-items', 'align-self', 'flex', 'flex-direction', 'flex-wrap',
  'flex-grow', 'flex-shrink', 'flex-basis', 'grid-template-columns', 'grid-column', 'table-layout',
]);
/** 값에 쓸 수 있는 글자 — 따옴표·역슬래시·꺾쇠·@·주석·세미콜론 없음 */
const STYLE_VALUE = /^[a-z0-9#.%,\s()+\-/]*$/i;
/** 값 안의 함수는 색·계산만 */
const STYLE_FUNCS = /^(rgb|rgba|hsl|hsla|calc|var|minmax|repeat)$/i;
const DISPLAY_VALUES = new Set(['block', 'inline', 'inline-block', 'flex', 'inline-flex', 'grid', 'table', 'table-cell', 'table-row', 'list-item']);

/** 한 선언이 남길 만한지 — 남기면 정리한 값, 아니면 null */
const cleanDeclaration = (prop: string, raw: string): string | null => {
  const value = raw.replace(/!important/gi, '').trim().replace(/\s+/g, ' ');
  if (!STYLE_PROPS.has(prop) || !value || !STYLE_VALUE.test(value)) return null;
  for (const m of value.matchAll(/([a-z-]+)\s*\(/gi)) if (!STYLE_FUNCS.test(m[1]!)) return null;
  if (prop === 'display' && !DISPLAY_VALUES.has(value.toLowerCase())) return null;
  // 음수 여백은 다른 내용 위로 겹칠 수 있다
  if (prop.startsWith('margin') && /(^|\s)-/.test(value)) return null;
  // 글자를 안 보이게 만드는 크기
  if (prop === 'font-size' && /^0(\D|$)/.test(value)) return null;
  return value;
};

/** style 속성값 정리 — 남는 선언과 지운 속성 이름 목록 */
export const cleanStyle = (style: string): { style: string; removed: string[] } => {
  const kept: string[] = [];
  const removed: string[] = [];
  for (const part of style.split(';')) {
    const colon = part.indexOf(':');
    if (colon < 0) {
      if (part.trim()) removed.push('(형식 오류)');
      continue;
    }
    const prop = part.slice(0, colon).trim().toLowerCase();
    const value = cleanDeclaration(prop, part.slice(colon + 1));
    if (value === null) removed.push(prop || '(형식 오류)');
    else kept.push(`${prop}: ${value}`);
  }
  return { style: kept.join('; '), removed };
};
const TAG_ATTRS: Record<string, Set<string>> = {
  a: new Set(['href', 'target', 'rel', 'download', 'hreflang']),
  img: new Set(['src', 'alt', 'width', 'height', 'loading', 'decoding']),
  th: new Set(['colspan', 'rowspan', 'headers', 'scope', 'abbr']),
  td: new Set(['colspan', 'rowspan', 'headers']),
  col: new Set(['span']),
  colgroup: new Set(['span']),
  ol: new Set(['start', 'reversed', 'type']),
  li: new Set(['value']),
  time: new Set(['datetime']),
  blockquote: new Set(['cite']),
  q: new Set(['cite']),
  details: new Set(['open']),
};

/** 공개 화면 틀·Nuxt가 쓰는 id — 본문에서 쓰면 문서 요소를 가로챈다 */
export const RESERVED_ID_LIST = [
  'wrap', 'container', 'main-content', 'krds-header', 'krds-footer', 'krds-masthead', 'krds-skip-link', 'breadcrumb',
  'mobile-nav', 'close-nav', 'teleports', 'app', '__nuxt', '__NUXT_DATA__', '__NUXT__', 'cms-post-files-title', 'cms-children-title',
];
/** 메뉴 컴포넌트·Nuxt가 만드는 id 접두어 (대소문자 구분 없음) */
export const RESERVED_ID_PREFIX = /^(gnb-|mgnb-|lnb-|__)/i;
const ID_FORMAT = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
/** 예약 id — 정리기(지움)와 게시 전 검사(id-reserved)가 같은 규칙을 쓴다 (API 계약 1.0) */
export const isReservedId = (id: string) => RESERVED_ID_PREFIX.test(id) || RESERVED_ID_LIST.some((r) => r.toLowerCase() === id.toLowerCase());
export const isAllowedId = (id: string) => ID_FORMAT.test(id) && !isReservedId(id);

const SAFE_HREF = /^(https?:|mailto:|tel:|\/|\.\.?\/|#|\?)/i;
const SAFE_SRC = /^(https?:|\/|\.\.?\/)/i;
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

export interface SanitizeReport {
  /** 지운 요소 이름 → 개수 (내용째 지움) */
  droppedElements: Record<string, number>;
  /** 태그만 벗긴 요소 이름 → 개수 */
  unwrappedElements: Record<string, number>;
  /** 지운 속성 이름 → 개수 (style·on* 등) */
  removedAttributes: Record<string, number>;
  /** 허용하지 않는 주소라 지운 href·src 수 */
  unsafeUrls: number;
  /** limited에서 style 안에서 지운 CSS 속성 → 개수 */
  removedStyles: Record<string, number>;
}

export const emptyReport = (): SanitizeReport => ({ droppedElements: {}, unwrappedElements: {}, removedAttributes: {}, unsafeUrls: 0, removedStyles: {} });

export const hasChanges = (r: SanitizeReport) =>
  Object.keys(r.droppedElements).length +
    Object.keys(r.unwrappedElements).length +
    Object.keys(r.removedAttributes).length +
    Object.keys(r.removedStyles).length +
    r.unsafeUrls >
  0;

const bump = (map: Record<string, number>, key: string) => {
  map[key] = (map[key] ?? 0) + 1;
};

/** 속성 이름 형식 — 따옴표·꺾쇠가 섞인 이상한 이름을 남기지 않는다 */
const ATTR_NAME = /^[a-z][a-z0-9-]*$/;
/** Nuxt·Vue가 내부에서 찾는 data 속성 — 본문이 흉내 내면 화면 동작을 가로챌 수 있다 (독립 재검토 Low) */
const RESERVED_DATA = /^data-(nuxt|island|prehydrate|v-|server-rendered|ce-)/;
const isAllowedAttr = (tag: string, name: string) =>
  ATTR_NAME.test(name) &&
  (GLOBAL_ATTRS.has(name) ||
    name.startsWith('aria-') ||
    (name.startsWith('data-') && !RESERVED_DATA.test(name)) ||
    !!TAG_ATTRS[tag]?.has(name));

/** 주소 검사 — 스킴이 있으면 허용 목록만, 없으면 상대 주소로 본다 (공백·제어문자 제거 후) */
const safeUrl = (value: string, pattern: RegExp) => {
  const v = value.replace(/[\u0000- \u007f]+/g, '');
  return pattern.test(v) || (!HAS_SCHEME.test(v) && v !== '');
};

const cleanElement = (el: Element, report: SanitizeReport, styleMode: StyleMode) => {
  const tag = el.tagName.toLowerCase();
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
    if (name === 'style' && styleMode === 'limited') {
      const { style, removed } = cleanStyle(attr.value);
      removed.forEach((prop) => bump(report.removedStyles, prop));
      if (style) el.setAttribute('style', style);
      else el.removeAttribute(attr.name);
      continue;
    }
    if (!isAllowedAttr(tag, name)) {
      el.removeAttribute(attr.name);
      bump(report.removedAttributes, name.startsWith('on') ? 'on* (이벤트)' : name);
      continue;
    }
    if (name === 'href' && !safeUrl(attr.value, SAFE_HREF)) {
      el.removeAttribute(attr.name);
      report.unsafeUrls += 1;
    } else if (name === 'src' && !safeUrl(attr.value, SAFE_SRC)) {
      el.removeAttribute(attr.name);
      report.unsafeUrls += 1;
    } else if (name === 'tabindex' && !/^(0|-1)$/.test(attr.value.trim())) {
      el.removeAttribute(attr.name);
      bump(report.removedAttributes, 'tabindex');
    } else if (name === 'id' && !isAllowedId(attr.value)) {
      el.removeAttribute(attr.name);
      bump(report.removedAttributes, 'id (예약·형식 위반)');
    }
  }
  // target이 있는 링크(새 창·이름 붙은 창)는 원래 페이지를 조작하지 못하게 한다 (대소문자 무관)
  if (tag === 'a' && el.hasAttribute('target')) {
    const target = el.getAttribute('target')!.trim().toLowerCase();
    if (target === '_self' || target === '') el.removeAttribute('target');
    else el.setAttribute('rel', 'noopener noreferrer');
  }
};

const walk = (parent: Element, report: SanitizeReport, styleMode: StyleMode) => {
  for (const node of Array.from(parent.childNodes)) {
    // 주석(8)·처리 명령(7)·CDATA(4)는 지운다. 글자(3)는 그대로
    if (node.nodeType === 8 || node.nodeType === 7 || node.nodeType === 4) {
      node.parentNode?.removeChild(node);
      continue;
    }
    if (node.nodeType !== 1) continue;
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    if (DROP_WITH_CONTENT.has(tag)) {
      el.parentNode?.removeChild(el);
      bump(report.droppedElements, tag);
      continue;
    }
    if (!ALLOWED_TAGS.has(tag)) {
      walk(el, report, styleMode);
      bump(report.unwrappedElements, tag);
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      parent.removeChild(el);
      continue;
    }
    cleanElement(el, report, styleMode);
    walk(el, report, styleMode);
  }
};

/**
 * 파싱한 문서의 body를 허용 목록대로 정리하고 HTML과 보고서를 돌려준다.
 * parse 예: 브라우저 `(h) => new DOMParser().parseFromString(h, 'text/html')`, Node `(h) => parseHTML(...)`(linkedom)
 */
// ---- 직렬화 (DOM 구현과 무관하게 같은 결과)
const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;');
const escapeAttr = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;');

export const serializeChildren = (parent: Node): string => {
  let out = '';
  for (const node of Array.from(parent.childNodes)) {
    if (node.nodeType === 3) out += escapeText(node.textContent ?? '');
    else if (node.nodeType === 1) {
      const el = node as Element;
      const tag = el.tagName.toLowerCase();
      const attrs = Array.from(el.attributes)
        .map((a) => ` ${a.name.toLowerCase()}="${escapeAttr(a.value)}"`)
        .join('');
      out += VOID_TAGS.has(tag) ? `<${tag}${attrs}>` : `<${tag}${attrs}>${serializeChildren(el)}</${tag}>`;
    }
  }
  return out;
};

/**
 * 표 바로 아래 tr을 tbody로 감싼다 — 브라우저(DOMParser)는 tbody를 스스로 넣고 서버 파서(linkedom)는 넣지 않아
 * 게시 전 검사의 위치(path)가 달라진다. 저장 HTML에 tbody를 적어 두면 어디서 읽어도 같은 트리가 된다 (API 계약 1.0).
 */
const wrapTableRows = (root: Element) => {
  for (const table of Array.from(root.querySelectorAll('table'))) {
    let group: Element | null = null;
    for (const child of Array.from(table.childNodes)) {
      if (child.nodeType === 1 && (child as Element).tagName.toLowerCase() === 'tr') {
        if (!group) {
          group = table.ownerDocument.createElement('tbody');
          table.insertBefore(group, child);
        }
        group.appendChild(child);
      } else if (child.nodeType === 1) group = null;
      else if (group && child.nodeType === 3) group.appendChild(child);
    }
  }
};

/**
 * 본문의 우리 파일 전체 주소(http(s)://어느-도메인/files/<있는 id>)를 상대 주소(/files/<id>)로 — 도메인이 바뀌어도 깨지지 않게 (API 계약 1.0).
 * 서버가 정리한 HTML(sanitizeHtml 결과, 속성은 큰따옴표)에 쓴다. exists: 우리 저장소에 있는 파일 id인지.
 */
export const relativeFileUrls = (html: string, exists: (fileId: string) => boolean) =>
  html.replace(/(\s(?:src|href)=")https?:\/\/[^/"]+(\/files\/([\w-]+))"/g, (whole, attr: string, rel: string, id: string) =>
    exists(id) ? `${attr}${rel}"` : whole
  );

const sanitizeOnce = (html: string, parse: (html: string) => Document, styleMode: StyleMode) => {
  const doc = parse(`<!doctype html><html><head></head><body>${html}</body></html>`);
  const report = emptyReport();
  walk(doc.body, report, styleMode);
  wrapTableRows(doc.body);
  return { html: serializeChildren(doc.body).trim(), report };
};

/**
 * 파싱한 문서의 body를 허용 목록대로 정리하고 HTML과 보고서를 돌려준다.
 * parse 예: 브라우저 `(h) => new DOMParser().parseFromString(h, 'text/html')`, Node `(h) => parseHTML(...)`(linkedom)
 * 결과는 멱등이다: 정리 결과를 다시 정리해도 같다. 혹시 달라지면(파서 차이) 같아질 때까지 다시 정리한다.
 * style은 기관 설정을 넘긴다. 넘기지 않으면 안전한 쪽(strict)으로 정리한다.
 */
export const sanitizeHtml = (
  html: string,
  parse: (html: string) => Document,
  options: { style?: StyleMode } = {}
): { html: string; report: SanitizeReport } => {
  const styleMode = options.style ?? 'strict';
  const first = sanitizeOnce(html, parse, styleMode);
  let current = first.html;
  for (let i = 0; i < 3; i++) {
    const again = sanitizeOnce(current, parse, styleMode).html;
    if (again === current) return { html: current, report: first.report };
    current = again;
  }
  // 수렴하지 않으면 안전하게 글자만 남긴다
  const doc = parse(`<!doctype html><html><body>${current}</body></html>`);
  return { html: escapeText(doc.body.textContent ?? ''), report: first.report };
};

/** 보고서를 사람이 읽을 문장 목록으로 */
export const describeReport = (r: SanitizeReport): string[] => {
  const lines: string[] = [];
  const list = (map: Record<string, number>) => Object.entries(map).map(([k, n]) => `${k} ${n}개`).join(', ');
  if (Object.keys(r.droppedElements).length) lines.push(`내용째 지움: ${list(r.droppedElements)}`);
  if (Object.keys(r.removedAttributes).length) lines.push(`속성 지움: ${list(r.removedAttributes)}`);
  if (Object.keys(r.removedStyles).length) lines.push(`style 안에서 지움: ${list(r.removedStyles)}`);
  if (r.unsafeUrls) lines.push(`허용하지 않는 주소 지움: ${r.unsafeUrls}개 (javascript:·data: 등)`);
  if (Object.keys(r.unwrappedElements).length) lines.push(`태그만 벗김(내용은 남김): ${list(r.unwrappedElements)}`);
  return lines;
};
