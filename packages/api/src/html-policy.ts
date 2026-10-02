/**
 * 본문 HTML 허용 목록·정리기 — 결정: docs/project-notes/decisions.md (2026-10-02 · 본문은 HTML이 원본)
 *
 * KRDS 클래스 기반, 인라인 style 금지. script·style·iframe·form류·on* 이벤트 속성·javascript: 링크는 제거한다.
 * 화면(미리보기·저장 전 안내)과 서버(mock)가 같은 규칙을 쓴다. 실제 백엔드는 같은 목록을 Java 정리기(jsoup Safelist 등)로 구현한다.
 *
 * 파싱은 호출하는 쪽이 한다 — 브라우저는 DOMParser, Node는 linkedom. 이 파일은 표준 DOM API만 쓴다.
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
}

export const emptyReport = (): SanitizeReport => ({ droppedElements: {}, unwrappedElements: {}, removedAttributes: {}, unsafeUrls: 0 });

export const hasChanges = (r: SanitizeReport) =>
  Object.keys(r.droppedElements).length + Object.keys(r.unwrappedElements).length + Object.keys(r.removedAttributes).length + r.unsafeUrls > 0;

const bump = (map: Record<string, number>, key: string) => {
  map[key] = (map[key] ?? 0) + 1;
};

const isAllowedAttr = (tag: string, name: string) =>
  GLOBAL_ATTRS.has(name) || name.startsWith('aria-') || name.startsWith('data-') || !!TAG_ATTRS[tag]?.has(name);

/** 주소 검사 — 스킴이 있으면 허용 목록만, 없으면 상대 주소로 본다 (공백·제어문자 제거 후) */
const safeUrl = (value: string, pattern: RegExp) => {
  const v = value.replace(/[\u0000- \u007f]+/g, '');
  return pattern.test(v) || (!HAS_SCHEME.test(v) && v !== '');
};

const cleanElement = (el: Element, report: SanitizeReport) => {
  const tag = el.tagName.toLowerCase();
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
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
    }
  }
  // 새 창 링크는 원래 페이지를 조작하지 못하게 한다
  if (tag === 'a' && el.getAttribute('target') === '_blank') el.setAttribute('rel', 'noopener noreferrer');
};

const walk = (parent: Element, report: SanitizeReport) => {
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
      walk(el, report);
      bump(report.unwrappedElements, tag);
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      parent.removeChild(el);
      continue;
    }
    cleanElement(el, report);
    walk(el, report);
  }
};

/**
 * 파싱한 문서의 body를 허용 목록대로 정리하고 HTML과 보고서를 돌려준다.
 * parse 예: 브라우저 `(h) => new DOMParser().parseFromString(h, 'text/html')`, Node `(h) => parseHTML(...)`(linkedom)
 */
export const sanitizeHtml = (html: string, parse: (html: string) => Document): { html: string; report: SanitizeReport } => {
  const doc = parse(`<!doctype html><html><head></head><body>${html}</body></html>`);
  const report = emptyReport();
  walk(doc.body, report);
  return { html: doc.body.innerHTML.trim(), report };
};

/** 보고서를 사람이 읽을 문장 목록으로 */
export const describeReport = (r: SanitizeReport): string[] => {
  const lines: string[] = [];
  const list = (map: Record<string, number>) => Object.entries(map).map(([k, n]) => `${k} ${n}개`).join(', ');
  if (Object.keys(r.droppedElements).length) lines.push(`내용째 지움: ${list(r.droppedElements)}`);
  if (Object.keys(r.removedAttributes).length) lines.push(`속성 지움: ${list(r.removedAttributes)}`);
  if (r.unsafeUrls) lines.push(`허용하지 않는 주소 지움: ${r.unsafeUrls}개 (javascript:·data: 등)`);
  if (Object.keys(r.unwrappedElements).length) lines.push(`태그만 벗김(내용은 남김): ${list(r.unwrappedElements)}`);
  return lines;
};
