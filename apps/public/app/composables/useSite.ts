import { sampleSite } from '@hanui-cms/site-config';
import type { MenuNode, SiteConfig } from '@hanui-cms/site-config';

/** 공개 메뉴 (메뉴설정 M10 결과). 미들웨어 00.site.global이 렌더링 전에 채운다 */
export const useSiteMenu = () => useState<MenuNode[] | null>('site-menu', () => null);

/**
 * 기관 설정. 메뉴는 공개 API(메뉴설정)에서, 나머지(기관명·주소·푸터)는 아직 가상 기관 샘플 —
 * 환경설정(M09) API가 생기면 함께 서버에서 불러온다.
 */
export const useSite = (): SiteConfig => ({ ...sampleSite, menu: useSiteMenu().value ?? sampleSite.menu });
