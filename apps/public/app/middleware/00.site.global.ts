/**
 * 공개 메뉴를 렌더링 전에 한 번 받는다 (SSR 페이로드로 브라우저에 전달). 다른 미들웨어보다 먼저 돈다(파일 이름순).
 * 메뉴 API가 실패하면 기본 메뉴(sample)로 화면을 그린다 — 오류 화면에도 공통 레이아웃이 필요하다.
 */
export default defineNuxtRouteMiddleware(async () => {
  const menu = useSiteMenu();
  if (menu.value) return;
  try {
    menu.value = await usePublicApi().getMenu();
  } catch {
    menu.value = null;
  }
});
