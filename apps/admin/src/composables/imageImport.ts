import { ApiError, type SiteImage } from '@hanui-cms/api';
import { adminApi } from './useAuth';
import { parseBody } from './dom';
import { replaceSources } from './bodyImages';
import { indexSiteImages, linkSiteImages } from './siteUpload';

/**
 * 외부 이미지 한 번에 가져오기 — 기존 누리집 HTML을 옮길 때 남의 서버 이미지(https://…)를 업로드 파일로 바꾼다.
 * 서버가 사이트 설정의 허용 도메인에서만 내려받는다(SSRF 방어는 서버 몫). 화면은 주소를 모아 차례로 요청하고 본문의 src를 바꾼다.
 * 퍼블리싱 상대 주소(`./images/s2/a.gif`)는 내려받을 곳이 없으므로 사이트에 이미 올린 같은 이름 이미지로 바꾼다(파일 올리기와 같은 규칙).
 */
const UPLOADED = /\/files\/[\w-]+$/;
const EXTERNAL = /^https?:\/\//i;

/** 본문에서 가져올 외부 이미지 주소 (중복 제거, 나온 순서) */
export const externalImageSources = (html: string) => {
  const sources: string[] = [];
  for (const img of Array.from(parseBody(html).querySelectorAll('img'))) {
    const src = (img.getAttribute('src') ?? '').trim();
    if (EXTERNAL.test(src) && !UPLOADED.test(src) && !sources.includes(src)) sources.push(src);
  }
  return sources;
};

/** 업로드 파일도 외부 주소도 아닌 상대 주소 (중복 제거) */
const relativeImageSources = (html: string) => {
  const sources: string[] = [];
  for (const img of Array.from(parseBody(html).querySelectorAll('img'))) {
    const src = (img.getAttribute('src') ?? '').trim();
    if (src && !UPLOADED.test(src) && !/^(data:|[a-z][a-z0-9+.-]*:|\/\/)/i.test(src) && !sources.includes(src)) sources.push(src);
  }
  return sources;
};

const loadSiteImages = async () => {
  try {
    return indexSiteImages(await adminApi.listSiteImages());
  } catch {
    return new Map<string, SiteImage[]>();
  }
};

export interface ImageImportResult {
  /** 주소를 바꾼 본문 */
  html: string;
  imported: number;
  failed: { src: string; message: string }[];
}

export const importExternalImages = async (
  html: string,
  onProgress: (done: number, total: number) => void,
  request: (url: string) => Promise<{ url: string }> = (url) => adminApi.importImage(url),
  siteImages: () => Promise<Map<string, SiteImage[]>> = loadSiteImages
): Promise<ImageImportResult> => {
  const failed: ImageImportResult['failed'] = [];
  // ① 상대 주소 → 사이트에 있는 같은 이름 이미지
  let linked = 0;
  if (relativeImageSources(html).length) {
    const r = linkSiteImages(html, await siteImages());
    html = r.html;
    linked = r.places;
    for (const src of relativeImageSources(html)) failed.push({ src, message: '사이트에 같은 이름 이미지가 없습니다. 파일 올리기에서 이미지를 올리세요.' });
  }
  // ② 외부 주소 → 내려받아 업로드
  const sources = externalImageSources(html);
  const map = new Map<string, string>();
  onProgress(0, sources.length);
  // 원본 서버에 부담을 주지 않게 차례로 요청한다
  for (const [i, src] of sources.entries()) {
    try {
      map.set(src, (await request(src)).url);
    } catch (error) {
      failed.push({ src, message: error instanceof ApiError ? error.message : '가져오지 못했습니다.' });
    }
    onProgress(i + 1, sources.length);
  }
  return { html: replaceSources(html, map), imported: map.size + linked, failed };
};
