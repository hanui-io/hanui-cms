import { sampleSite } from '@hanui-cms/site-config';
import type { MenuNode, SiteConfig } from '@hanui-cms/site-config';
import type { PublicSite } from '@hanui-cms/api';

/** 공개 메뉴 (메뉴설정 M10 결과). 미들웨어 00.site.global이 렌더링 전에 채운다 */
export const useSiteMenu = () => useState<MenuNode[] | null>('site-menu', () => null);

/** 기관 정보 (사이트 설정 M09 결과). 미들웨어 00.site.global이 렌더링 전에 채운다 */
export const useSiteInfo = () => useState<PublicSite | null>('site-info', () => null);

/**
 * 기관 설정 = 납품 구성(sample: 푸터 바로가기·정책 링크) + 사이트 설정(기관명·로고·주소·연락처·저작권·SNS) + 메뉴설정.
 * API를 받지 못하면 납품 구성 기본값으로 그린다.
 */
export const useSite = (): SiteConfig => {
  const info = useSiteInfo().value;
  return {
    ...sampleSite,
    ...(info
      ? {
          name: info.name,
          logoSrc: info.logoSrc,
          address: info.address,
          contacts: info.contacts,
          copyright: info.copyright,
          identifier: info.identifier,
          sns: info.sns,
        }
      : {}),
    menu: useSiteMenu().value ?? sampleSite.menu,
  };
};
