/**
 * HTML 읽기 — 브라우저 DOMParser. 터미널 올리기(scripts/cms-upload.ts)는 jsdom으로 같은 전역을 채워 같은 코드를 쓴다.
 * 이 파일은 vue·로그인 상태에 기대지 않는다(가져오기 처리 코드가 터미널에서도 돌도록).
 */
export const parseDocument = (html: string) => new DOMParser().parseFromString(html, 'text/html');
export const parseBody = (html: string) => parseDocument(`<!doctype html><html><body>${html}</body></html>`).body;
