// 공개 사이트 콘텐츠 보안 정책(CSP) — 계약 "공개 사이트에 CSP(script-src 'self' + nonce)". 본문 정리기를 우회한 스크립트가 있어도 실행되지 않게 한다.
// 요청마다 새 nonce를 만들어 Nuxt가 넣는 <script>·<style>(head·본문 뒤)에만 붙인다. 화면 본문(게시글 HTML이 들어가는 곳)에는 붙이지 않는다.
// style 속성은 허용한다(style-src-attr) — 화면 구성 요소가 style="display:none"을 쓰고, 기관 설정 limited면 본문 인라인 style도 남는다. style은 스크립트를 실행하지 못한다.
import { randomBytes } from 'node:crypto';

export const cspPolicy = (nonce: string) =>
  [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join('; ');

/** 여는 태그 <script …>·<style …>에 nonce를 붙인다 */
export const withNonce = (chunk: string, nonce: string) => chunk.replace(/<(script|style)(?=[\s>])/g, `<$1 nonce="${nonce}"`);

export default defineNitroPlugin((nitro) => {
  // 개발 서버는 화면 즉시 갱신(HMR)이 인라인 스크립트를 쓰므로 운영 빌드에만 적용
  if (import.meta.dev) return;
  nitro.hooks.hook('render:html', (html, { event }) => {
    const nonce = randomBytes(16).toString('base64');
    html.head = html.head.map((c) => withNonce(c, nonce));
    html.bodyAppend = html.bodyAppend.map((c) => withNonce(c, nonce));
    setResponseHeader(event, 'Content-Security-Policy', cspPolicy(nonce));
  });
});
