import { ApiError } from '@hanui-cms/api';
import type { BoardKey } from '@hanui-cms/api';

const BOARDS: BoardKey[] = ['notices', 'resources'];

/**
 * 글 상세(/board/:board/:id)는 렌더링 전에 글을 받아 둔다.
 * 레이아웃의 현재 위치에 글 제목이 서버 HTML부터 들어가야 검색엔진·링크 미리보기·하이드레이션이 일치한다.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  const extra = useBreadcrumbExtra();
  if (to.name !== 'board-board-id') {
    extra.value = undefined;
    return;
  }

  const board = String(to.params.board) as BoardKey;
  const id = Number(to.params.id);
  if (!BOARDS.includes(board) || !Number.isInteger(id) || id < 1) {
    return abortNavigation(createError({ statusCode: 404, message: '게시글을 찾을 수 없습니다.' }));
  }

  const post = usePostDetail(board, id);
  if (!post.value) {
    try {
      post.value = await usePublicApi().getPost(board, id);
    } catch (error) {
      const notFound = error instanceof ApiError && error.status === 404;
      return abortNavigation(
        createError({
          statusCode: notFound ? 404 : 500,
          message: notFound ? '게시글을 찾을 수 없습니다.' : '게시글을 불러오지 못했습니다.',
        })
      );
    }
  }
  extra.value = post.value?.title;
});
