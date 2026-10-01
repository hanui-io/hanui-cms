import { sampleSite } from '@hanui-cms/site-config';
import type { SiteConfig } from '@hanui-cms/site-config';

/** 기관 설정 — 환경설정(M09) API가 생기면 서버에서 불러온다 */
export const useSite = (): SiteConfig => sampleSite;
