/**
 * 사이트 본문 CSS 변환 — 퍼블리싱 원본 CSS를 공개 사이트 본문에만 쓰이게 바꾼다 (docs/publishing-guide.md §5)
 * 관리자 화면(미리 결과 보기)과 서버(저장할 때 다시 변환)가 같은 규칙을 쓴다. 저장 결과는 서버 변환이 기준이다.
 *
 * 글자 맞추기(정규식)가 아니라 CSS 파서(css-tree)로 읽고, 허용 목록에 있는 것만 다시 써서 내보낸다.
 * — 브라우저와 다르게 읽을 틈(이스케이프·닫히지 않은 문자열·주석)을 두지 않기 위해서다 (독립 검토 2026-10-12).
 *
 * 1. 선택자를 본문 범위로: `.tit` → `.cms-post-body .tit`, `html`·`body`·`:root`·감싸개(`.contents`) → `.cms-post-body`
 *    본문 옆(형제 `+`·`~`)으로 넘어가는 선택자, 중첩 규칙은 버린다 — KRDS 틀·관리자 화면을 바꾸지 못한다.
 * 2. rem → px (원본 rem 기준). KRDS는 10px라 그대로 두면 글자가 작아진다.
 * 3. url(): 파일 이름으로 CMS에 올린 이미지와 짝을 맞춘다. 외부 주소는 none으로. 허용 목록에 없는 함수(image-set 등)·읽을 수 없는 값이 든 선언은 버린다.
 * 4. 허용하는 @규칙은 @media·@supports·@container·@keyframes뿐 (@import·@font-face·@layer 등은 버림).
 */
/// <reference path="./css-tree-subpaths.d.ts" />
import parse from 'css-tree/parser';
import generate from 'css-tree/generator';
import { List, ident } from 'css-tree/utils';
import type { Atrule, Block, CssNode, Declaration, Rule, Selector, StyleSheet } from 'css-tree';

export const SITE_CSS_SCOPE = '.cms-post-body';
const SCOPE_CLASS = 'cms-post-body';
/** 한 번에 올리는 CSS 합계 */
export const SITE_CSS_MAX_BYTES = 1024 * 1024;
export const SITE_CSS_MAX_FILES = 20;
export const SITE_CSS_REM_RANGE = [8, 32] as const;
/** 바꿀 본문 글자 크기 기본값 — KRDS 본문(body-medium) 17px */
export const SITE_CSS_TEXT_BASE = 17;
export const SITE_CSS_WRAPPER_PATTERN = /^[.#][A-Za-z_][\w-]{0,58}$/;
/** 자주 쓰는 본문 감싸개 이름 — 원본 선택자 앞부분에서 찾는다 */
export const SITE_CSS_WRAPPERS = ['.contents', '#contents', '.content', '#content', '.sub_contents', '.sub-contents', '.sub_content', '.sub-content', '#txt'];

/** 값에 쓸 수 있는 함수 — 주소를 불러오는 함수(image-set·src·element 등)는 없다 */
const ALLOWED_FUNCTIONS = new Set(
  (
    'calc min max clamp var env rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix light-dark ' +
    'linear-gradient radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient repeating-conic-gradient ' +
    'translate translatex translatey translatez translate3d rotate rotatex rotatey rotatez rotate3d scale scalex scaley scalez scale3d ' +
    'skew skewx skewy matrix matrix3d perspective cubic-bezier steps counter counters attr format fit-content minmax repeat ' +
    'blur brightness contrast drop-shadow grayscale hue-rotate invert opacity saturate sepia inset circle ellipse polygon rect xywh ' +
    'abs sign round mod rem sin cos tan asin acos atan atan2 pow sqrt hypot log exp'
  ).split(' ')
);
const BLOCKED_PROPERTIES = new Set(['behavior', '-ms-behavior', '-moz-binding']);
const NESTED_ATRULES = new Set(['media', 'supports', 'container']);
const KEYFRAMES = new Set(['keyframes', '-webkit-keyframes']);
const SAFE_DATA_IMAGE = /^data:image\/(png|jpe?g|gif|webp);/i;

export interface SiteCssSource {
  /** 원본 파일 이름 (합치는 순서 = 이름순) */
  name: string;
  css: string;
}

export interface SiteCssOptions {
  /** 원본 rem 기준(px) */
  remBase: number;
  /**
   * 바꿀 본문 글자 크기(px) — 원본 기준(remBase)을 이 크기로 키운다(예: 10년 전 15px → KRDS 17px).
   * 원본의 rem은 이 크기 기준 px로, 글자 크기·줄 높이(font-size·font·line-height)의 px는 같은 비율로 바꾼다.
   * em은 본문 글자(KRDS 17px) 기준이라 따로 바꾸지 않아도 같은 비율이 된다. 없으면 remBase(키우지 않음).
   */
  textBase?: number;
  /** 원본 본문 감싸개 선택자 (없으면 '') */
  wrapper: string;
  /** 이미지 파일 이름 → 주소. 없으면 null(빠진 이미지로 알림) */
  assetUrl: (fileName: string) => string | null;
}

export interface SiteCssResult {
  css: string;
  /** 바꾼 규칙 수 */
  rules: number;
  /** rem → px 바꾼 곳 */
  rem: number;
  /** 글자 크기 px를 키운 곳 (textBase가 remBase와 다를 때) */
  scaled: number;
  /** CSS가 쓰는 이미지 파일 이름 */
  images: string[];
  /** 짝을 찾지 못한 이미지 파일 이름 */
  missingImages: string[];
  /** 뺀 것 (종류별 한 번씩) */
  removed: string[];
  /** CSS가 꾸미는 클래스 — 사이트 가져오기의 "원본 클래스 정리"가 기본으로 남긴다 */
  classes: string[];
}

const fileNameOf = (path: string) => path.split(/[?#]/)[0]!.split('/').pop() ?? '';
const name = (raw: string) => ident.decode(raw).toLowerCase();
const listOf = <T>(items: T[]) => new List<T>().fromArray(items);
const childrenOf = (node: CssNode): CssNode[] => ('children' in node && node.children ? (node.children as List<CssNode>).toArray() : []);
const hasRaw = (node: CssNode | null | undefined): boolean => !!node && (node.type === 'Raw' || childrenOf(node).some(hasRaw));

const parseCss = (css: string, onError?: () => void) =>
  parse(css, { parseCustomProperty: true, onParseError: () => onError?.() }) as StyleSheet;

export const convertSiteCss = (sources: SiteCssSource[], options: SiteCssOptions): SiteCssResult => {
  const { remBase } = options;
  const textBase = options.textBase ?? remBase;
  const scale = textBase / remBase;
  const TEXT_PROPS = new Set(['font-size', 'font', 'line-height']);
  /** 지금 고치는 선언이 글자 크기·줄 높이인가 */
  let textProp = false;
  let scaled = 0;
  const wrapper = SITE_CSS_WRAPPER_PATTERN.test(options.wrapper)
    ? { type: options.wrapper[0] === '#' ? 'IdSelector' : 'ClassSelector', name: options.wrapper.slice(1).toLowerCase() }
    : null;
  let rules = 0;
  let rem = 0;
  const images = new Set<string>();
  const missing = new Set<string>();
  const removed = new Set<string>();
  const classes = new Set<string>();

  // ---- 선택자
  const isRootish = (n: CssNode) =>
    (n.type === 'TypeSelector' && ['html', 'body'].includes(name(n.name))) ||
    (n.type === 'PseudoClassSelector' && name(n.name) === 'root' && !n.children) ||
    (n.type === 'ClassSelector' && name(n.name) === SCOPE_CLASS) ||
    (!!wrapper && n.type === wrapper.type && name((n as { name: string }).name) === wrapper.name);

  /** 본문 범위로 — 버려야 하면 null */
  const scopeSelector = (selector: Selector): Selector | null => {
    const nodes = childrenOf(selector);
    if (nodes.some((n) => n.type === 'NestingSelector') || hasRaw(selector)) return null;
    // 앞쪽의 html·body·:root·감싸개·본문 클래스는 본문 상자 자체로 본다 (`body .contents .tit` → 본문 안 .tit)
    let removedAny = false;
    while (nodes.length && isRootish(nodes[0]!)) {
      nodes.shift();
      removedAny = true;
      const next = nodes[0];
      if (next?.type === 'Combinator' && [' ', '>'].includes(next.name) && nodes[1] && isRootish(nodes[1])) nodes.shift();
    }
    // 결합자로 시작하는 선택자(`+ .x`)는 본문 상자 기준이 아니다
    if (!removedAny && nodes[0]?.type === 'Combinator') {
      removed.add('본문 밖을 가리키는 선택자');
      return null;
    }
    const scope: CssNode = { type: 'ClassSelector', name: SCOPE_CLASS };
    // 남은 첫 조각이 태그·*이면 본문 클래스에 붙여 쓸 수 없다(.cms-post-bodyx) — 본문 안으로 둔다
    const attach = removedAny && !(nodes[0] && nodes[0].type === 'TypeSelector');
    const out: CssNode[] = attach ? [scope, ...nodes] : [scope, ...(nodes[0]?.type === 'Combinator' ? [] : [{ type: 'Combinator', name: ' ' } as CssNode]), ...nodes];
    // 본문 상자의 형제(+ ~)로 넘어가면 틀을 바꿀 수 있다
    const firstCombinator = out.find((n) => n.type === 'Combinator') as { name: string } | undefined;
    if (firstCombinator && ['+', '~'].includes(firstCombinator.name.trim())) {
      removed.add('본문 밖을 가리키는 선택자');
      return null;
    }
    return { ...selector, children: listOf(out) };
  };

  const noteClasses = (node: CssNode) => {
    if (node.type === 'ClassSelector') {
      const c = ident.decode(node.name);
      if (!/^(cms-|krds-)/.test(c)) classes.add(c);
    }
    childrenOf(node).forEach(noteClasses);
  };

  // ---- 값
  /** 값 안을 고친다. 선언을 버려야 하면 false */
  const fixValue = (node: CssNode, replace: (next: CssNode) => void): boolean => {
    switch (node.type) {
      case 'Raw':
        removed.add('읽을 수 없는 값');
        return false;
      case 'Dimension':
        if (textProp && scale !== 1 && name(node.unit) === 'px') {
          const px = Math.round(Number(node.value) * scale * 100) / 100;
          if (Number.isFinite(px)) {
            scaled++;
            replace({ ...node, value: String(px) });
          }
        } else if (name(node.unit) === 'rem') {
          const px = Math.round(Number(node.value) * textBase * 100) / 100;
          if (!Number.isFinite(px) || Math.abs(px) > 100000) {
            removed.add('읽을 수 없는 값');
            return false;
          }
          rem++;
          replace({ ...node, value: String(px), unit: 'px' });
        }
        return true;
      case 'Url': {
        const url = node.value.trim();
        if (SAFE_DATA_IMAGE.test(url)) return true;
        const none: CssNode = { type: 'Identifier', name: 'none' };
        if (/^[a-z][\w+.-]*:/i.test(url) || url.startsWith('//')) {
          removed.add('외부 주소 이미지');
          replace(none);
          return true;
        }
        const file = fileNameOf(url);
        if (!file) {
          replace(none);
          return true;
        }
        images.add(file);
        const mapped = options.assetUrl(file);
        if (!mapped) missing.add(file);
        replace(mapped ? { ...node, value: mapped } : none);
        return true;
      }
      case 'Function':
        if (!ALLOWED_FUNCTIONS.has(name(node.name))) {
          removed.add(`${name(node.name)}() 함수`);
          return false;
        }
        break;
    }
    if (!('children' in node) || !node.children) return true;
    const items = (node.children as List<CssNode>).toArray();
    for (let i = 0; i < items.length; i++) {
      if (!fixValue(items[i]!, (next) => (items[i] = next))) return false;
    }
    (node as { children: List<CssNode> }).children = listOf(items);
    return true;
  };

  const fixDeclarations = (block: Block) => {
    const kept: CssNode[] = [];
    for (const child of childrenOf(block)) {
      if (child.type !== 'Declaration') {
        removed.add(child.type === 'Rule' ? '중첩 규칙' : '읽을 수 없는 규칙');
        continue;
      }
      const decl = child as Declaration;
      if (BLOCKED_PROPERTIES.has(name(decl.property))) {
        removed.add('스크립트 실행 속성');
        continue;
      }
      let value = decl.value as CssNode;
      textProp = TEXT_PROPS.has(name(decl.property));
      if (!fixValue(value, (next) => (value = next))) continue;
      kept.push({ ...decl, value } as Declaration);
    }
    block.children = listOf(kept);
  };

  // ---- 규칙
  const fixList = (nodes: CssNode[], inKeyframes = false): CssNode[] =>
    nodes.flatMap((node): CssNode[] => {
      if (node.type === 'Rule') {
        const rule = node as Rule;
        if (inKeyframes) {
          if (hasRaw(rule.prelude)) return [];
          fixDeclarations(rule.block);
          return [rule];
        }
        if (rule.prelude.type !== 'SelectorList') {
          removed.add('읽을 수 없는 규칙');
          return [];
        }
        const selectors = childrenOf(rule.prelude).flatMap((s) => {
          const scoped = s.type === 'Selector' ? scopeSelector(s) : null;
          return scoped ? [scoped] : [];
        });
        if (!selectors.length) return [];
        selectors.forEach(noteClasses);
        fixDeclarations(rule.block);
        rules++;
        return [{ ...rule, prelude: { ...rule.prelude, children: listOf<CssNode>(selectors) } } as Rule];
      }
      if (node.type === 'Atrule') {
        const at = node as Atrule;
        const atName = name(at.name);
        if ((NESTED_ATRULES.has(atName) || KEYFRAMES.has(atName)) && at.block && !hasRaw(at.prelude)) {
          at.block.children = listOf(fixList(childrenOf(at.block), KEYFRAMES.has(atName)));
          return [at];
        }
        removed.add(`@${atName}`);
        return [];
      }
      if (node.type !== 'Comment') removed.add('읽을 수 없는 규칙');
      return [];
    });

  const ordered = [...sources].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  const blocks = ordered.map(({ name: fileName, css }) => {
    const sheet = parseCss(css, () => removed.add('읽을 수 없는 부분'));
    const kept = fixList(childrenOf(sheet));
    return `/* ${fileNameOf(fileName).replace(/[^\w.가-힣-]/g, '_')} */\n${kept.map((n) => generate(n)).join('\n')}\n`;
  });

  return {
    css: blocks.join('\n'),
    rules,
    rem,
    scaled,
    images: [...images],
    missingImages: [...missing],
    removed: [...removed],
    classes: [...classes].sort(),
  };
};

/** 맨 위 규칙들의 (선택자 글자, 선언 블록) — 추정용 */
const topRules = (css: string) => {
  const out: { selectors: string[]; block: Block }[] = [];
  const visit = (nodes: CssNode[]) => {
    for (const n of nodes) {
      if (n.type === 'Rule' && n.prelude.type === 'SelectorList') out.push({ selectors: childrenOf(n.prelude).map((s) => generate(s)), block: n.block });
      else if (n.type === 'Atrule' && n.block && NESTED_ATRULES.has(name(n.name))) visit(childrenOf(n.block));
    }
  };
  visit(childrenOf(parseCss(css)));
  return out;
};

/** 원본 CSS의 rem 기준 추정 — `html { font-size: 62.5% | 15px }`. 못 찾으면 null */
export const guessRemBase = (css: string): number | null => {
  for (const { selectors, block } of topRules(css)) {
    if (!selectors.some((s) => /^(html|:root)$/i.test(s))) continue;
    for (const d of childrenOf(block)) {
      if (d.type !== 'Declaration' || name(d.property) !== 'font-size') continue;
      const v = childrenOf(d.value as CssNode)[0];
      if (v?.type === 'Percentage') return Math.round((Number(v.value) / 100) * 16 * 100) / 100;
      if (v?.type === 'Dimension' && name(v.unit) === 'px') return Number(v.value);
    }
  }
  return null;
};

/** 원본의 본문 감싸개 추정 — 선택자 맨 앞에 가장 많이 나오는 감싸개 이름. 없으면 '' */
export const guessWrapper = (css: string): string => {
  const count = new Map<string, number>();
  for (const { selectors } of topRules(css)) {
    for (const s of selectors) {
      const first = s.match(/^[.#][\w-]+/)?.[0];
      if (first && SITE_CSS_WRAPPERS.includes(first)) count.set(first, (count.get(first) ?? 0) + 1);
    }
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
};
