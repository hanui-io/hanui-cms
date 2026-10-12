import { BODY_HEADING_TOP, isAllowedId, serializeChildren } from '@hanui-cms/api';
import { parseBody, parseDocument } from './dom';
import { formatHtml } from './formatHtml';

/**
 * 자동 고치기 — 사람의 판단 없이 규칙만으로 고칠 수 있는 것만 고친다 (decisions.md 2026-10-06 · 구축·운영 두 가지 작업 방식).
 * 적용 전에 무엇을 바꾸는지 목록으로 보여 주고, 담당자가 "적용"해야 바꾼다(몰래 바꾸지 않음).
 * 대체텍스트 내용·링크 문구·글자색·제목 단계 건너뜀은 의미를 봐야 해서 고치지 않는다.
 */
export type FixKind = 'heading-h1' | 'heading-shift' | 'heading-empty' | 'id-reserved' | 'id-duplicate' | 'link-new-window' | 'table-scope';

export interface FixChange {
  kind: FixKind;
  /** 사람이 읽을 설명 (무엇을 어떻게) */
  label: string;
  count: number;
}

const LABEL: Record<FixKind, (n: number) => string> = {
  'heading-h1': (n) => `본문의 1단계 제목(h1) ${n}개를 본문 제목으로 바꿉니다 (페이지 제목이 h1).`,
  'heading-shift': (n) => `본문 제목 ${n}개의 단계를 h${BODY_HEADING_TOP}부터 시작하도록 맞춥니다 (h1 페이지 제목 · h2 사이드 메뉴 제목 — 서로의 단계 관계는 그대로).`,
  'heading-empty': (n) => `내용이 없는 제목 ${n}개를 지웁니다.`,
  'id-reserved': (n) => `공개 화면 틀이 쓰는 id·형식에 맞지 않는 id ${n}개 이름을 바꿉니다 (본문 안 #링크·aria 참조도 함께).`,
  'id-duplicate': (n) => `두 번째부터 겹치는 id ${n}개에 번호를 붙입니다 (첫 번째는 그대로).`,
  'link-new-window': (n) => `새 창으로 열리는 링크 ${n}개에 화면낭독기용 "(새 창)" 안내를 넣습니다.`,
  'table-scope': (n) => `표 제목 셀(th) ${n}개에 scope(열·행)를 넣습니다.`,
};

const REF_ATTRS = ['aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'headers', 'for'];

const renameTag = (el: Element, tag: string) => {
  const next = el.ownerDocument.createElement(tag);
  for (const a of Array.from(el.attributes)) next.setAttribute(a.name, a.value);
  while (el.firstChild) next.appendChild(el.firstChild);
  el.replaceWith(next);
};

/** 본문 안 참조(#링크·aria·headers·for)를 새 id로 */
const renameRefs = (body: Element, from: string, to: string) => {
  for (const a of Array.from(body.querySelectorAll('a[href]'))) if (a.getAttribute('href') === `#${from}`) a.setAttribute('href', `#${to}`);
  for (const attr of REF_ATTRS) {
    for (const el of Array.from(body.querySelectorAll(`[${attr}]`))) {
      const ids = el.getAttribute(attr)!.split(/\s+/);
      if (ids.includes(from)) el.setAttribute(attr, ids.map((id) => (id === from ? to : id)).join(' '));
    }
  }
};

const uniqueId = (base: string, used: Set<string>) => {
  let n = 2;
  while (used.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
};

const run = (html: string, serialize: boolean) => {
  const body = parseBody(html);
  const counts = new Map<FixKind, number>();
  const bump = (k: FixKind) => counts.set(k, (counts.get(k) ?? 0) + 1);

  // 제목
  for (const h of Array.from(body.querySelectorAll('h1,h2,h3,h4,h5,h6'))) {
    if (!(h.textContent ?? '').trim() && !h.querySelector('img[alt]:not([alt=""])')) {
      h.remove();
      bump('heading-empty');
    } else if (h.tagName.toLowerCase() === 'h1') {
      renameTag(h, 'h2');
      bump('heading-h1');
    }
  }

  // 제목 단계 맞추기 — 본문은 h3부터(BODY_HEADING_TOP, h1 페이지 제목 · h2 사이드 메뉴 제목). 가장 높은 제목이 h3가 되게 모두 같은 만큼 옮긴다(h6에서 멈춤)
  const headings = Array.from(body.querySelectorAll('h2,h3,h4,h5,h6'));
  const top = Math.min(...headings.map((h) => Number(h.tagName[1])));
  if (headings.length && top !== BODY_HEADING_TOP) {
    const delta = BODY_HEADING_TOP - top;
    for (const h of headings) {
      renameTag(h, `h${Math.min(6, Number(h.tagName[1]) + delta)}`);
      bump('heading-shift');
    }
  }

  // id — 예약·형식 위반은 이름을 바꾸고, 겹치면 두 번째부터 번호
  const used = new Set(Array.from(body.querySelectorAll('[id]')).map((el) => el.id));
  const seen = new Set<string>();
  for (const el of Array.from(body.querySelectorAll('[id]'))) {
    const id = el.id;
    if (!isAllowedId(id)) {
      const base = `c-${id.replace(/^[^A-Za-z]+/, '').replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 50) || 'id'}`;
      const next = used.has(base) || !isAllowedId(base) ? uniqueId(isAllowedId(base) ? base : 'c-id', used) : base;
      used.add(next);
      renameRefs(body, id, next);
      el.id = next;
      seen.add(next);
      bump('id-reserved');
    } else if (seen.has(id)) {
      const next = uniqueId(id, used);
      used.add(next);
      el.id = next;
      bump('id-duplicate');
    } else seen.add(id);
  }

  // 새 창 링크 안내
  for (const a of Array.from(body.querySelectorAll('a[target="_blank"]'))) {
    if (/새\s*창/.test(`${a.textContent ?? ''} ${a.getAttribute('title') ?? ''}`)) continue;
    const span = body.ownerDocument.createElement('span');
    span.className = 'sr-only';
    span.textContent = '(새 창)';
    a.appendChild(span);
    bump('link-new-window');
  }

  // 표 제목 셀 scope: thead 안은 col, tbody 행의 첫 칸 th는 row
  for (const th of Array.from(body.querySelectorAll('th:not([scope])'))) {
    const inHead = !!th.closest('thead');
    const firstInRow = th.parentElement?.firstElementChild === th;
    const scope = inHead ? 'col' : firstInRow ? 'row' : null;
    if (!scope) continue;
    th.setAttribute('scope', scope);
    bump('table-scope');
  }

  const changes: FixChange[] = [...counts].map(([kind, count]) => ({ kind, count, label: LABEL[kind](count) }));
  return { changes, html: serialize && changes.length ? formatHtml(serializeChildren(body), parseDocument) : html };
};

/** 고칠 것 목록 (본문은 바꾸지 않음) */
export const planAutoFix = (html: string) => run(html, false).changes;
/** 고친 본문과 바꾼 것 목록 */
export const applyAutoFix = (html: string) => run(html, true);
