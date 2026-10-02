/**
 * 공개 메뉴·기관 정보를 렌더링 전에 한 번 받는다 (SSR 페이로드로 브라우저에 전달). 다른 미들웨어보다 먼저 돈다(파일 이름순).
 * API가 실패하면 납품 구성 기본값으로 화면을 그린다 — 오류 화면에도 공통 레이아웃이 필요하다.
 */
export default defineNuxtRouteMiddleware(async () => {
  const menu = useSiteMenu();
  const info = useSiteInfo();
  if (menu.value && info.value) return;
  const api = usePublicApi();
  const [menuResult, infoResult] = await Promise.allSettled([api.getMenu(), api.getSite()]);
  menu.value = menuResult.status === 'fulfilled' ? menuResult.value : null;
  info.value = infoResult.status === 'fulfilled' ? infoResult.value : null;
});
