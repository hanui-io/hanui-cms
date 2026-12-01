/**
 * 본문 규칙 작업 — 도우미(server.ts)가 일꾼 스레드(worker.ts)에서 돌린다. 규칙 코드는 화면·mock과 같은 TS.
 * 먼저 겹침 깊이를 본다: 끝 태그가 꼭 필요한 요소가 너무 깊게 겹친 본문(예: <div>를 수십만 번)은 파싱·정리 전에 거부한다
 * (재귀 정리가 오래 걸리거나 스택이 넘치지 않게 — 독립 검토 High).
 */
import { parseHTML } from 'linkedom';
import { relativeFileUrls, sanitizeHtml, type StyleMode } from '../html-policy.ts';
import { checkContent, hasBlockingIssues } from '../content-check.ts';
import { normalizeBodyForCompare } from '../body-compare.ts';
import { isEmptyBody } from '../post-validation.ts';
import { convertSiteCss } from '../site-css.ts';

export const MAX_DEPTH = 200;

/** 끝 태그를 생략할 수 있거나 내용이 없는 요소 — 깊이를 세지 않는다(옛 퍼블리싱 소스의 </td>·</li> 생략 허용) */
const NO_DEPTH = new Set([
  'p', 'li', 'dt', 'dd', 'tr', 'td', 'th', 'thead', 'tbody', 'tfoot', 'option', 'optgroup', 'colgroup', 'caption', 'rt', 'rp',
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr',
]);

/** 태그 겹침 깊이(보수적 추정) — 주석은 건너뛴다 */
export const nestingDepth = (html: string) => {
  let depth = 0;
  let max = 0;
  const tag = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)[^>]*?(\/?)>/g;
  for (let m = tag.exec(html); m; m = tag.exec(html)) {
    if (!m[2]) continue;
    const name = m[2].toLowerCase();
    if (NO_DEPTH.has(name) || m[3] === '/') continue;
    if (m[1]) depth = Math.max(0, depth - 1);
    else if (++depth > max) max = depth;
  }
  return max;
};

/**
 * CSS 블록 겹침 한계. 진짜 CSS는 `@layer > @supports > @media` 정도로 서너 겹이면
 * 충분하고, 중첩 문법(`&`)을 써도 열 겹을 넘기 어렵다. 64는 넉넉하게 잡은 값이다.
 */
export const MAX_CSS_DEPTH = 64;

/**
 * CSS 블록(`{}`) 겹침 깊이(보수적 추정) — 주석과 문자열 안의 중괄호는 세지 않는다.
 * (`content: "{"` 같은 값 때문에 멀쩡한 CSS를 거부하면 안 된다.)
 */
export const cssNestingDepth = (css: string) => {
  let depth = 0;
  let max = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      i = end === -1 ? css.length : end + 1;
    } else if (c === '"' || c === "'") {
      for (i++; i < css.length; i++) {
        if (css[i] === '\\') i++;
        else if (css[i] === c) break;
      }
    } else if (c === '{') {
      if (++depth > max) max = depth;
    } else if (c === '}') {
      depth = Math.max(0, depth - 1);
    }
  }
  return max;
};

export class RuleInputError extends Error {}

const parseDoc = (html: string) => parseHTML(html).document as unknown as Document;
const bodyOf = (html: string) => parseDoc(`<!doctype html><html><body>${html}</body></html>`).body;

const guard = (html: string) => {
  if (nestingDepth(html) > MAX_DEPTH) throw new RuleInputError(`태그가 너무 깊게 겹쳐 있습니다(${MAX_DEPTH}단계까지). 본문 구조를 정리해 주세요.`);
};

/**
 * 본문이 쓰는 우리 파일 id — 글자 포함이 아니라 실제 img src·a href의 상대 주소(/files/{id})만 (계약 "파일 공개 판정", mock fileRefs와 같음).
 * 다른 도메인 주소로 비공개 파일을 공개시키지 못하게 전체 주소는 보지 않는다.
 */
export const fileRefsOf = (html: string) => [
  ...new Set(
    Array.from(bodyOf(html).querySelectorAll('img[src], a[href]'))
      .map((el) => (el.getAttribute('src') ?? el.getAttribute('href') ?? '').match(/^\/files\/([\w-]+)$/)?.[1])
      .filter((x): x is string => !!x)
  ),
];

export const sanitizeJob = (html: string, style: StyleMode, existingFileIds: string[]) => {
  guard(html);
  const existing = new Set(existingFileIds);
  const clean = relativeFileUrls(sanitizeHtml(html, parseDoc, { style }).html, (id) => existing.has(id));
  return { html: clean, compareKey: normalizeBodyForCompare(clean), empty: isEmptyBody(clean), fileRefs: fileRefsOf(clean) };
};

export const checkJob = (html: string, uploadedFileIds: string[]) => {
  guard(html);
  const uploaded = new Set(uploadedFileIds);
  const issues = checkContent(bodyOf(html), {
    isUploadedSrc: (src) => {
      const m = src.match(/^\/files\/([\w-]+)$/);
      return !!m && uploaded.has(m[1]!);
    },
  });
  return { issues, blocking: hasBlockingIssues(issues), empty: isEmptyBody(html) };
};

/**
 * 본문 CSS 변환 (site-css.ts) — assets: CSS가 쓰는 이미지 파일 이름 → 주소(백엔드가 있는 이미지 파일만 넘긴다).
 * 결과 images(CSS가 쓰는 이미지 이름)로 백엔드가 쓰지 않는 짝을 지운다.
 */
export const siteCssJob = (sources: { name: string; css: string }[], remBase: number, textBase: number | undefined, wrapper: string, assets: Record<string, string>) => {
  // 파싱 전에 깊이를 본다 — HTML 쪽 guard()와 같은 방식.
  //
  // 전에는 변환하다 스택이 넘쳐 나는 RangeError를 잡아 422로 바꿨는데, **스택이
  // 언제 넘치는지는 기계와 실행마다 다르다.** 같은 CI에서 같은 코드가 두 번
  // 통과하고 한 번 실패했다(2026-12-01). 운영에서도 같은 CSS가 어떤 날은
  // 422로 안내되고 어떤 날은 그냥 통과하는 셈이라 한계를 명시한다.
  for (const s of sources) {
    if (cssNestingDepth(s.css) > MAX_CSS_DEPTH) {
      throw new RuleInputError(
        `CSS 안의 @규칙(@media 등)이 너무 깊게 겹쳐 있습니다(${MAX_CSS_DEPTH}단계까지). CSS 구조를 정리해 주세요.`
      );
    }
  }

  let r: ReturnType<typeof convertSiteCss>;
  try {
    r = convertSiteCss(sources, { remBase, textBase, wrapper, assetUrl: (name) => (Object.hasOwn(assets, name) ? assets[name]! : null) });
  } catch (e) {
    // 위 한계를 지나왔는데도 스택이 넘치면(깊이가 아닌 다른 재귀) 남겨 둔 그물.
    if (e instanceof RangeError) throw new RuleInputError('CSS 안의 @규칙(@media 등)이 너무 깊게 겹쳐 있습니다. CSS 구조를 정리해 주세요.');
    throw e;
  }
  return { css: r.css, rules: r.rules, rem: r.rem, images: r.images, missingImages: r.missingImages, removed: r.removed, classes: r.classes };
};
