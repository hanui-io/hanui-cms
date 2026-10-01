import type { BoardKey, PublicPostDetail } from '@hanui-cms/api';

/** 글 상세 상태 — 미들웨어가 채우고 페이지가 읽는다 (SSR 페이로드로 브라우저에 전달) */
export const usePostDetail = (board: BoardKey, id: number) =>
  useState<PublicPostDetail | null>(`post:${board}:${id}`, () => null);

/**
 * 현재 위치(Breadcrumb) 마지막에 덧붙일 항목 — 메뉴에 없는 화면(글 상세)의 제목.
 * 레이아웃은 페이지보다 먼저 서버 렌더링되므로 페이지가 아니라 라우트 미들웨어에서 정한다.
 */
export const useBreadcrumbExtra = () => useState<string | undefined>('breadcrumb-extra', () => undefined);
