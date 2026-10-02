import { ApiError } from '@hanui-cms/api';
import { findTrail } from '@hanui-cms/site-config';

/**
 * 게시판 화면(/board/:board, /board/:board/:id)은 렌더링 전에 게시판·글을 확인한다.
 * - 게시판은 관리자가 만든 목록(공개 API)에서 찾는다. 없으면 404.
 * - 현재 위치: 메뉴에 있는 게시판은 메뉴 경로로, 메뉴에 없는 게시판(새로 만든 게시판)은 [게시판]을 덧붙인다.
 *   상세는 글 제목을 덧붙인다. 레이아웃이 먼저 서버 렌더링되므로 여기서 정해야 HTML이 일치한다.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  const extra = useBreadcrumbExtra();
  const current = useCurrentBoard();
  const isList = to.name === 'board-board';
  const isDetail = to.name === 'board-board-id';
  if (!isList && !isDetail) {
    extra.value = undefined;
    current.value = null;
    return;
  }

  const api = usePublicApi();
  const fail = (error: unknown, what: string) => {
    const notFound = error instanceof ApiError && error.status === 404;
    return abortNavigation(
      createError({
        statusCode: notFound ? 404 : 500,
        message: notFound ? `${what}을 찾을 수 없습니다.` : `${what}을 불러오지 못했습니다.`,
      })
    );
  };

  // 게시판 목록 (한 번 받으면 재사용 — 관리자 변경은 새로고침 시 반영)
  const boards = usePublicBoards();
  if (!boards.value) {
    try {
      boards.value = await api.listBoards();
    } catch (error) {
      return fail(error, '게시판');
    }
  }
  const board = boards.value.find((b) => b.key === String(to.params.board));
  if (!board) return abortNavigation(createError({ statusCode: 404, message: '게시판을 찾을 수 없습니다.' }));
  current.value = board;

  const basePath = `/board/${board.key}`;
  const inMenu = findTrail(useSite().menu, basePath).length > 0;
  const boardCrumb = inMenu ? [] : [{ label: board.name, href: basePath }];

  if (isList) {
    extra.value = boardCrumb.length ? boardCrumb : undefined;
    return;
  }

  const id = Number(to.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return abortNavigation(createError({ statusCode: 404, message: '게시글을 찾을 수 없습니다.' }));
  }
  const post = usePostDetail(board.key, id);
  // 서버 렌더링·하이드레이션 때는 받아 둔 값을 쓰고, 브라우저에서 화면을 옮길 때는 새로 받는다
  // (열어 둔 탭에서 게시 중단된 글·페이지가 계속 보이지 않게 — 독립 검토 Low 6)
  const fresh = import.meta.client && !useNuxtApp().isHydrating;
  if (!post.value || fresh) {
    try {
      post.value = await api.getPost(board.key, id);
    } catch (error) {
      return fail(error, '게시글');
    }
  }
  extra.value = [...boardCrumb, { label: post.value.title }];
});
