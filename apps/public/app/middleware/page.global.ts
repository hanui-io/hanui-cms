import { ApiError } from '@hanui-cms/api';
import { findTrail } from '@hanui-cms/site-config';

/**
 * (미들웨어는 이름순으로 돈다 — board.global이 게시판 밖 화면의 현재 위치를 먼저 비운다)
 * 고정 페이지(/about/overview, /business/startup, /policy/privacy …)는 렌더링 전에 게시본을 받는다.
 * - 게시 중이 아니거나 없는 주소면 404 (초안·게시 중단·휴지통은 공개하지 않는다)
 * - 현재 위치: 메뉴에 정확히 있는 페이지는 메뉴 경로만, 메뉴 아래 하위 페이지(사업별 안내)나
 *   메뉴에 없는 페이지(정책)는 페이지 제목을 덧붙인다. 레이아웃이 먼저 렌더링되므로 여기서 정한다.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  // 사이트맵은 메뉴에 없으므로 현재 위치에 제목을 덧붙인다
  if (to.name === 'sitemap') {
    useBreadcrumbExtra().value = [{ label: '사이트맵' }];
    return;
  }
  if (to.name !== 'slug') return;

  const path = to.path.replace(/^\/+|\/+$/g, '');
  const page = useStaticPage(path);
  if (!page.value) {
    try {
      page.value = await usePublicApi().getPage(path);
    } catch (error) {
      const notFound = error instanceof ApiError && error.status === 404;
      return abortNavigation(
        createError({
          statusCode: notFound ? 404 : 500,
          message: notFound ? '페이지를 찾을 수 없습니다.' : '페이지를 불러오지 못했습니다.',
        })
      );
    }
  }

  const trail = findTrail(useSite().menu, `/${path}`);
  const exact = trail[trail.length - 1]?.path === `/${path}`;
  useBreadcrumbExtra().value = exact ? undefined : [{ label: page.value.title }];
});
