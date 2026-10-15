/// <reference types="vite/client" />
/** 제품 버전 (vite.config.ts가 루트 package.json에서 넣는다) */
declare const __HANUI_VERSION__: string;
interface ImportMetaEnv {
  readonly VITE_API_BASE?: string;
  readonly VITE_PUBLIC_SITE?: string;
}
declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<object, object, unknown>;
  export default component;
}
