import { serializeChildren } from '@hanui-cms/api';
import { parseBody, parseDocument } from './htmlBody';
import { formatHtml } from './formatHtml';

/**
 * 본문 이미지 목록·교체·폴더째 올리기 공용 규칙.
 * - 구축(개발자): HTML을 붙여 넣은 뒤 이미지 폴더를 올리면 파일 이름(과 폴더 이름)으로 짝을 맞춰 주소를 바꾼다.
 * - 운영(직원): 목록에서 한 장씩 교체하고 대체텍스트를 고친다.
 * 본문을 바꿀 때는 DOM으로 고친 뒤 코드 정리(formatHtml)로 직렬화한다 — 정리(허용 목록)는 저장할 때 서버가 한다.
 */
const FILE_ID = /\/files\/([\w-]+)$/;

export interface BodyImage {
  /** 본문 안 img 순번 (문서 순서) */
  index: number;
  src: string;
  alt: string | null;
  /** 업로드한 파일이면 id */
  fileId: string | null;
}

export const fileIdOf = (src: string) => FILE_ID.exec(src.split(/[?#]/)[0]!)?.[1] ?? null;

export const listBodyImages = (html: string): BodyImage[] =>
  Array.from(parseBody(html).querySelectorAll('img')).map((img, index) => {
    const src = (img.getAttribute('src') ?? '').trim();
    return { index, src, alt: img.getAttribute('alt'), fileId: fileIdOf(src) };
  });

const serialize = (body: Element) => formatHtml(serializeChildren(body), parseDocument);

/** index번째 이미지의 대체텍스트를 바꾼다 */
export const setImageAlt = (html: string, index: number, alt: string) => {
  const body = parseBody(html);
  const img = body.querySelectorAll('img')[index];
  if (!img) return html;
  img.setAttribute('alt', alt);
  return serialize(body);
};

/** 주소 → 새 주소 (같은 주소는 모두 바꾼다) */
export const replaceSources = (html: string, map: Map<string, string>) => {
  const body = parseBody(html);
  let changed = false;
  for (const img of Array.from(body.querySelectorAll('img'))) {
    const next = map.get((img.getAttribute('src') ?? '').trim());
    if (next) {
      img.setAttribute('src', next);
      changed = true;
    }
  }
  return changed ? serialize(body) : html;
};

// ---------------- 폴더째 올리기: 파일 이름으로 짝 맞추기

/** 주소·경로를 비교용 조각으로 (쿼리 제거, 디코딩, 소문자) — 'https://x/images/sub/a.png?v=1' → ['x','images','sub','a.png'] */
const segmentsOf = (path: string) => {
  let p = path.split(/[?#]/)[0]!;
  try {
    p = decodeURIComponent(p);
  } catch {
    /* 깨진 인코딩은 그대로 */
  }
  return p.replace(/^[a-z]+:\/\//i, '').split(/[\\/]/).filter((s) => s && s !== '.' && s !== '..').map((s) => s.toLowerCase());
};

/** 뒤에서부터 같은 조각 수 — 파일 이름이 다르면 0 */
const trailingMatch = (a: string[], b: string[]) => {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
};
/** 마지막 조각(파일 이름)의 확장자를 뗀다 — 본문은 .jpg인데 받아 둔 파일은 .gif인 경우 */
const stemOf = (segs: string[]) => (segs.length ? [...segs.slice(0, -1), segs[segs.length - 1]!.replace(/\.[a-z0-9]+$/, '')] : segs);

export interface PickedFile {
  file: File;
  /** 폴더 선택이면 'images/sub/a.png', 파일 선택이면 이름 */
  path: string;
}

export interface MatchPlan {
  /** 올릴 파일 → 바꿀 주소들. replace: 이미 올린 파일을 바꿈, link: 올리지 않은 주소에 연결. extDiff: 확장자만 다른 짝 */
  matches: { picked: PickedFile; srcs: string[]; places: number; kind: 'link' | 'replace'; extDiff: boolean }[];
  /** 본문에 짝이 없는 파일 (올리지 않음) */
  unmatched: PickedFile[];
  /** 같은 점수로 여러 파일과 짝이 되는 주소 — 폴더째 올리거나 한 장씩 교체 */
  ambiguous: { src: string; files: string[] }[];
}

/**
 * 짝 맞추기 — 주소마다 뒤에서부터 가장 많이 겹치는 파일을 고른다(파일 이름은 같아야 함).
 * 이름이 같은 파일이 없으면 확장자만 다른 파일과 맞춘다(올리기 전 확인에 "확장자 다름"으로 표시).
 * 업로드한 이미지는 주소에 이름이 없으므로 원래 파일 이름(uploadedNames)으로 비교한다.
 */
export const matchFiles = (images: BodyImage[], picked: PickedFile[], uploadedNames: Map<string, string>): MatchPlan => {
  const srcs = [...new Set(images.map((i) => i.src).filter(Boolean))];
  const bySrc = new Map<string, PickedFile>();
  const ambiguous: MatchPlan['ambiguous'] = [];
  const extDiffSrcs = new Set<string>();
  const fileSegs = picked.map((p) => segmentsOf(p.path));
  for (const src of srcs) {
    const id = fileIdOf(src);
    const name = id ? uploadedNames.get(id) : null;
    if (id && !name) continue; // 이름을 모르는 업로드 파일은 짝을 맞추지 않는다
    const segs = name ? [name.toLowerCase()] : segmentsOf(src);
    let scores = fileSegs.map((f) => trailingMatch(segs, f));
    let best = Math.max(0, ...scores);
    if (best < 1) {
      scores = fileSegs.map((f) => trailingMatch(stemOf(segs), stemOf(f)));
      best = Math.max(0, ...scores);
      if (best < 1) continue;
      extDiffSrcs.add(src);
    }
    const winners = picked.filter((_p, i) => scores[i] === best);
    if (winners.length > 1) ambiguous.push({ src, files: winners.map((w) => w.path) });
    else bySrc.set(src, winners[0]!);
  }
  const count = (src: string) => images.filter((i) => i.src === src).length;
  const matches: MatchPlan['matches'] = [];
  for (const p of picked) {
    const mine = srcs.filter((s) => bySrc.get(s) === p);
    if (!mine.length) continue;
    matches.push({
      picked: p,
      srcs: mine,
      places: mine.reduce((n, s) => n + count(s), 0),
      kind: mine.every((s) => fileIdOf(s)) ? 'replace' : 'link',
      extDiff: mine.some((s) => extDiffSrcs.has(s)),
    });
  }
  return { matches, unmatched: picked.filter((p) => !matches.some((m) => m.picked === p)), ambiguous };
};
