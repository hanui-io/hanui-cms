// 개발 중 컴포넌트 라이브러리를 옆 저장소 소스로 — HANUI_VUE_LOCAL=1 pnpm dev:admin (또는 dev:public)
// 평소·Docker 빌드는 npm의 @hanui/vue(잠금 파일 버전)를 쓴다. package.json·잠금 파일은 바꾸지 않는다.
// 옆 저장소에서 `pnpm --filter @hanui/vue dev`(변경 감시 빌드)를 같이 켜 두면 고친 내용이 바로 보인다.
// HANUI_VUE_LOCAL에 경로를 주면 그 위치의 packages/vue를 쓴다(기본 ../hanui/packages/vue).
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const setting = process.env.HANUI_VUE_LOCAL;
const root = !setting
  ? null
  : setting === '1' || setting === 'true'
    ? fileURLToPath(new URL('../../hanui/packages/vue', import.meta.url))
    : resolve(setting);

if (root && !existsSync(resolve(root, 'dist/index.mjs'))) {
  throw new Error(`HANUI_VUE_LOCAL: ${root}/dist/index.mjs가 없습니다. 옆 저장소에서 pnpm --filter @hanui/vue build를 먼저 실행하세요.`);
}
if (root) console.info(`[hanui-vue-local] @hanui/vue → ${root}`);

/** Vite resolve.alias — 켜지 않았으면 빈 목록 */
export const hanuiVueAlias = root
  ? [
      { find: /^@hanui\/vue\/styles\.css$/, replacement: resolve(root, 'dist/vue.css') },
      { find: /^@hanui\/vue$/, replacement: resolve(root, 'dist/index.mjs') },
    ]
  : [];

/** dev 서버가 저장소 밖 파일을 제공하도록 허용할 경로 */
export const hanuiVueAllow = root ? [root] : [];
