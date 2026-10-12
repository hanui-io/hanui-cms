import { checkFile, type AdminApi, type AdminSiteCss, type SiteImage } from '@hanui-cms/api';
import { convertSiteCss, guessRemBase, guessWrapper, type SiteCssResult, type SiteCssSource } from '@hanui-cms/api/site-css';

/**
 * 사이트 본문 CSS — 퍼블리싱 원본 CSS를 파일 올리기(화면·터미널)에서 올린다.
 * 변환 규칙은 서버와 같은 @hanui-cms/api/site-css. 화면은 미리 결과를 보여 주고, 저장할 때 서버가 다시 바꾼다.
 * 같은 이름 CSS만 바꾸고 나머지는 그대로 둔다(고친 파일만 올려도 되게). 빼기는 환경설정 > 본문 CSS.
 * 이 파일은 vue·로그인 상태에 기대지 않는다 — 터미널 올리기(scripts/cms-upload.ts)도 같은 코드를 쓴다.
 */

export const classesOf = (css: string) =>
  [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.([A-Za-z_][\w-]*)/g)].map((m) => m[1]!).filter((c) => !/^(cms-|krds-)/.test(c));

/** 원본 클래스 정리에서 기본으로 남길 클래스 — 제품 기본 CSS(site.css) + 올린 본문 CSS */
export const keepClasses = (productCss: string, site?: Pick<AdminSiteCss, 'classes'> | null) => new Set([...classesOf(productCss), ...(site?.classes ?? [])]);

/** 본문용이 아닐 가능성이 큰 CSS — 기본으로 끈다 (초기화·첫 화면·틀·외부 라이브러리) */
const NOT_BODY = /(reset|normalize|main|index|layout|header|footer|gnb|lnb|font|swiper|slick|bootstrap|jquery|\.min)\b/i;
export const defaultCssOn = (path: string) => !NOT_BODY.test(path.split('/').pop() ?? path);

export interface CssPick {
  path: string;
  file: File;
  on: boolean;
}

export const pickCssFiles = (entries: { file: File; path: string }[]): CssPick[] =>
  entries
    .filter((e) => /\.css$/i.test(e.path) && !/(^|\/)node_modules\//.test(e.path))
    .sort((a, b) => a.path.localeCompare(b.path, 'en', { numeric: true }))
    .map((e) => ({ ...e, on: defaultCssOn(e.path) }));

export const readSources = async (picks: CssPick[]): Promise<SiteCssSource[]> =>
  Promise.all(picks.filter((p) => p.on).map(async (p) => ({ name: p.path.split('/').pop() ?? p.path, css: await p.file.text() })));

/** 고른 CSS로 rem 기준·감싸개 추정 (모르면 null·없음) */
export const guessOptions = (sources: SiteCssSource[]) => {
  const all = sources.map((s) => s.css).join('\n');
  return { remBase: guessRemBase(all), wrapper: guessWrapper(all) };
};

/** 같은 이름은 바꾸고, 새 이름은 더하고, 고르지 않은 지금 CSS는 그대로 둔다 */
export const mergeSources = (current: SiteCssSource[], picked: SiteCssSource[]) => {
  const names = new Set(picked.map((s) => s.name));
  const kept = current.filter((s) => !names.has(s.name));
  return {
    sources: [...kept, ...picked],
    replaced: picked.filter((s) => current.some((c) => c.name === s.name)).map((s) => s.name),
    added: picked.filter((s) => !current.some((c) => c.name === s.name)).map((s) => s.name),
    kept: kept.map((s) => s.name),
  };
};

/** 미리 결과 — 이미지는 이름이 있으면(고른 파일·이미 올린 이미지) 짝이 맞는 것으로 본다 */
export const previewSiteCss = (sources: SiteCssSource[], remBase: number, wrapper: string, imageNames: Iterable<string>, textBase?: number): SiteCssResult => {
  const names = new Set(imageNames);
  return convertSiteCss(sources, { remBase, textBase, wrapper, assetUrl: (name) => (names.has(name) ? name : null) });
};

/**
 * 저장 — 합친 CSS가 쓰는 이미지를 이미 쓰는 짝 → 사이트에 있는 같은 이름 이미지 → 고른 파일(새로 올림) 순으로 찾는다.
 * (같은 이름 이미지의 내용 바꾸기는 파일 올리기의 이미지 단계가 먼저 한다.) 형식이 맞지 않는 이미지는 빼고 알린다.
 */
export const saveSiteCss = async (
  api: AdminApi,
  input: { current: AdminSiteCss; picked: SiteCssSource[]; remBase: number; textBase?: number; wrapper: string; images: File[]; siteImages: Map<string, SiteImage[]> },
  onProgress?: (text: string) => void
) => {
  const { sources } = mergeSources(input.current.files, input.picked);
  const pickedByName = new Map(input.images.map((f) => [f.name, f]));
  const needed = convertSiteCss(sources, { remBase: input.remBase, wrapper: input.wrapper, assetUrl: () => null }).images;
  const assets: Record<string, string> = {};
  const failed: string[] = [];
  for (const [i, name] of needed.entries()) {
    const existing = input.current.assets[name] ?? input.siteImages.get(name)?.[0]?.id;
    if (existing) {
      assets[name] = existing;
      continue;
    }
    const file = pickedByName.get(name);
    if (!file) continue;
    if (checkFile(file.name, file.size, ['image'])) {
      failed.push(name);
      continue;
    }
    onProgress?.(`CSS 이미지 올리는 중 (${i + 1}/${needed.length}) ${name}`);
    try {
      assets[name] = (await api.uploadFile(file)).id;
    } catch {
      failed.push(name);
    }
  }
  onProgress?.('본문 CSS 저장 중');
  const saved = await api.saveSiteCss({ sources, remBase: input.remBase, textBase: input.textBase, wrapper: input.wrapper, assets, version: input.current.version });
  return { saved, failed };
};
