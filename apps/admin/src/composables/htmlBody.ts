import { computed, ref, watch, type Ref } from 'vue';
import { checkContent, sanitizeHtml, type ContentIssue, type SanitizeReport } from '@hanui-cms/api';
import { contentStyle } from './contentPolicy';

/**
 * 본문 HTML 공용 계산 — 정리(허용 목록)·정리 보고서·게시 전 검사·간편 편집 가능 여부.
 * 서버(mock)와 같은 규칙(html-policy·content-check)을 브라우저 DOMParser로 돌린다.
 * 입력할 때마다 계산하지 않도록 잠깐 기다렸다가(250ms) 계산한다.
 */
import { parseBody, parseDocument } from './dom';
export { parseBody, parseDocument } from './dom';

/**
 * 간편 편집기(Tiptap)가 그대로 다룰 수 있는 HTML인지 — 아니면 간편 편집으로 열 때 구조가 사라진다.
 * 허용: 문단·h2·h3·굵게·목록·링크·이미지·단순 표. class·id·aria 등 속성이 있으면 SI 구조로 본다.
 */
const SIMPLE_TAGS = new Set(['p', 'br', 'h2', 'h3', 'strong', 'b', 'ul', 'ol', 'li', 'a', 'img', 'table', 'colgroup', 'col', 'tbody', 'thead', 'tr', 'th', 'td']);
const SIMPLE_ATTRS: Record<string, Set<string>> = {
  a: new Set(['href', 'target', 'rel']),
  img: new Set(['src', 'alt']),
  th: new Set(['colspan', 'rowspan', 'scope', 'colwidth']),
  td: new Set(['colspan', 'rowspan', 'colwidth']),
  ol: new Set(['start']),
};

/**
 * 간편 편집기가 스스로 붙이고 스스로 다시 읽는 표 너비 style.
 * 공개 화면 변환(views/format.ts)이 colgroup과 함께 지우므로 본문 구조가 아니다.
 * 이것을 막으면 표 넣기 버튼이 만든 표가 곧바로 간편 편집을 잠갔다(2026-12-02 수정).
 */
const WIDTH_STYLE_TAGS = new Set(['table', 'colgroup', 'col']);
const WIDTH_ONLY_STYLE = /^(?:\s*min-width\s*:\s*[\d.]+px\s*;?)+$/;

export const simpleBlockers = (body: Element): string[] => {
  const found = new Set<string>();
  for (const el of Array.from(body.querySelectorAll('*'))) {
    const tag = el.tagName.toLowerCase();
    if (!SIMPLE_TAGS.has(tag)) {
      found.add(`<${tag}>`);
      continue;
    }
    for (const attr of Array.from(el.attributes)) {
      if (SIMPLE_ATTRS[tag]?.has(attr.name)) continue;
      if (attr.name === 'style' && WIDTH_STYLE_TAGS.has(tag) && WIDTH_ONLY_STYLE.test(attr.value)) continue;
      found.add(`${attr.name} 속성`);
    }
  }
  return [...found];
};

export const useHtmlBody = (html: Ref<string>) => {
  const settled = ref(html.value);
  let timer: ReturnType<typeof setTimeout> | undefined;
  watch(html, (value) => {
    clearTimeout(timer);
    timer = setTimeout(() => (settled.value = value), 250);
  });
  /** 저장 직전처럼 기다리지 않고 바로 계산해야 할 때 */
  const flush = () => {
    clearTimeout(timer);
    settled.value = html.value;
  };

  const sanitized = computed<{ html: string; report: SanitizeReport }>(() => sanitizeHtml(settled.value, parseDocument, { style: contentStyle.value }));
  const body = computed(() => parseBody(sanitized.value.html));
  const issues = computed<ContentIssue[]>(() => checkContent(body.value));
  const blockers = computed(() => simpleBlockers(body.value));
  return { sanitized, issues, blockers, flush };
};
