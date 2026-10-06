import { ApiError, serializeChildren } from '@hanui-cms/api';
import { adminApi } from './useAuth';
import { parseBody, parseDocument } from './htmlBody';
import { formatHtml } from './formatHtml';

/**
 * 외부 이미지 한 번에 가져오기 — 기존 누리집 HTML을 옮길 때 남의 서버 이미지(https://…)를 업로드 파일로 바꾼다.
 * 서버가 사이트 설정의 허용 도메인에서만 내려받는다(SSRF 방어는 서버 몫). 화면은 주소를 모아 차례로 요청하고 본문의 src를 바꾼다.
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

export interface ImageImportResult {
  /** 주소를 바꾼 본문 */
  html: string;
  imported: number;
  failed: { src: string; message: string }[];
}

/** 본문의 img src를 바꾼다 (같은 주소는 모두) */
export const replaceImageSources = (html: string, map: Map<string, string>) => {
  const body = parseBody(html);
  for (const img of Array.from(body.querySelectorAll('img'))) {
    const next = map.get((img.getAttribute('src') ?? '').trim());
    if (next) img.setAttribute('src', next);
  }
  return formatHtml(serializeChildren(body), parseDocument);
};

export const importExternalImages = async (
  html: string,
  onProgress: (done: number, total: number) => void,
  request: (url: string) => Promise<{ url: string }> = (url) => adminApi.importImage(url)
): Promise<ImageImportResult> => {
  const sources = externalImageSources(html);
  const map = new Map<string, string>();
  const failed: ImageImportResult['failed'] = [];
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
  return { html: map.size ? replaceImageSources(html, map) : html, imported: map.size, failed };
};
