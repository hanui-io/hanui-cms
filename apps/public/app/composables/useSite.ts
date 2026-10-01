import { sampleSite } from '@hanui-cms/site-config';
import type { SiteConfig } from '@hanui-cms/site-config';

/** 기관 설정. 지금은 가상 기관 샘플 — 관리자 M09·M10(사이트·메뉴 설정) API가 생기면 서버에서 불러온다 */
export const useSite = (): SiteConfig => sampleSite;
