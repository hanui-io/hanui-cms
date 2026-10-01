import type { BoardKey } from '@hanui-cms/api';

const boards: Record<BoardKey, string> = {
  notices: '공지사항',
  resources: '자료실',
};

/** 경로의 게시판 키 검증. 없는 게시판이면 404 */
export const useBoard = () => {
  const route = useRoute();
  const key = String(route.params.board) as BoardKey;
  if (!(key in boards)) {
    throw createError({ statusCode: 404, message: '게시판을 찾을 수 없습니다.' });
  }
  return { key, name: boards[key], basePath: `/board/${key}` };
};
