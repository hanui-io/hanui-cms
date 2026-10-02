/**
 * HTML 코드 정리 — 블록 요소는 줄을 나눠 들여쓰고, 글줄 안 요소(a·strong·img 등)는 같은 줄에 둔다.
 * 태그 사이 공백만 바꾸므로 화면 모양은 같다(pre는 그대로 둔다). HTML 소스 편집에서 읽기 쉽게 하려는 용도다.
 */
const INLINE = new Set([
  'a', 'abbr', 'b', 'br', 'cite', 'code', 'em', 'i', 'img', 'kbd', 'mark', 'q', 's', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'wbr',
]);
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const PRESERVE = new Set(['pre', 'textarea', 'script', 'style']);

// HTML 공백(스페이스·탭·줄바꿈)만 공백으로 본다 — JS의 \s·trim()은 줄바꿈 없는 공백(&nbsp;)까지 지워 화면 간격이 사라진다
const WS = /[ \t\n\r\f]+/g;
const trimWs = (text: string) => text.replace(/^[ \t\n\r\f]+|[ \t\n\r\f]+$/g, '');
const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;');
const escapeAttr = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

const openTag = (el: Element) => {
  const attrs = Array.from(el.attributes)
    .map((a) => (a.value === '' && a.name !== 'alt' ? ` ${a.name}` : ` ${a.name}="${escapeAttr(a.value)}"`))
    .join('');
  return `<${el.tagName.toLowerCase()}${attrs}>`;
};

const isInlineNode = (node: Node) =>
  node.nodeType === Node.TEXT_NODE || (node.nodeType === Node.ELEMENT_NODE && INLINE.has((node as Element).tagName.toLowerCase()));

/** 블록 자손이 없는 요소 — 한 줄로 쓴다 */
const isInlineOnly = (el: Element): boolean => Array.from(el.childNodes).every((n) => n.nodeType === Node.COMMENT_NODE || (isInlineNode(n) && (n.nodeType === Node.TEXT_NODE || isInlineOnly(n as Element))));

export const formatHtml = (html: string, parse: (html: string) => Document, indentUnit = '  '): string => {
  const body = parse(`<!doctype html><html><body>${html}</body></html>`).body;
  const lines: string[] = [];
  const kept: string[] = [];

  /** 글줄 안 내용 한 줄로 (공백은 한 칸으로) */
  const inline = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return escapeText((node.textContent ?? '').replace(WS, ' '));
    if (node.nodeType === Node.COMMENT_NODE) return `<!--${node.textContent}-->`;
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    if (VOID.has(tag)) return openTag(el);
    // 글줄 안에 있어도 pre 등은 공백을 그대로 둔다 — 자리표시로 빼 두었다가 마지막에 되돌린다(줄 공백 정리에 접히지 않게)
    if (PRESERVE.has(tag)) return `\u0000${kept.push(el.outerHTML) - 1}\u0000`;
    return `${openTag(el)}${Array.from(el.childNodes).map(inline).join('')}</${tag}>`;
  };

  const block = (parent: Element, depth: number) => {
    const pad = indentUnit.repeat(depth);
    let run = '';
    const flush = () => {
      const text = trimWs(run.replace(WS, ' '));
      if (text) lines.push(pad + text);
      run = '';
    };
    for (const node of Array.from(parent.childNodes)) {
      if (isInlineNode(node) || node.nodeType === Node.COMMENT_NODE) {
        run += inline(node);
        continue;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      flush();
      const el = node as Element;
      const tag = el.tagName.toLowerCase();
      if (VOID.has(tag)) {
        lines.push(pad + openTag(el));
      } else if (PRESERVE.has(tag)) {
        lines.push(pad + el.outerHTML);
      } else if (isInlineOnly(el)) {
        lines.push(`${pad}${openTag(el)}${trimWs(Array.from(el.childNodes).map(inline).join('').replace(WS, ' '))}</${tag}>`);
      } else {
        lines.push(pad + openTag(el));
        block(el, depth + 1);
        lines.push(`${pad}</${tag}>`);
      }
    }
    flush();
  };

  block(body, 0);
  // 앞뒤 빈 문단(간편 편집기가 입력용으로 두는 것)은 뺀다 — 화면에 나타나지 않고 공개 출력에서도 빠진다
  const empty = /^<p>(<br>)?<\/p>$/;
  while (lines.length && empty.test(lines[0]!)) lines.shift();
  while (lines.length && empty.test(lines[lines.length - 1]!)) lines.pop();
  return lines.join('\n').replace(/\u0000(\d+)\u0000/g, (_m, i: string) => kept[Number(i)]!);
};
