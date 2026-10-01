/** 현재 게시판 (미들웨어 board.global이 존재를 확인하고 채운다) */
export const useBoard = () => {
  const board = useCurrentBoard().value;
  if (!board) throw createError({ statusCode: 404, message: '게시판을 찾을 수 없습니다.' });
  return { ...board, basePath: `/board/${board.key}` };
};
