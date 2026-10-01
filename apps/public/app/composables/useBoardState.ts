import type { BreadcrumbItem } from '@hanui/vue';
import type { PublicBoard, PublicPage, PublicPostDetail } from '@hanui-cms/api';

/**
 * 게시판 라우트 상태 — 라우트 미들웨어(board.global)가 렌더링 전에 채우고 레이아웃·페이지가 읽는다.
 * 레이아웃(현재 위치)이 페이지보다 먼저 서버 렌더링되므로 페이지가 아니라 미들웨어에서 정해야
 * 서버·브라우저 HTML이 일치한다(하이드레이션). SSR 페이로드로 브라우저에 전달된다.
 */

/** 공개 게시판 목록 (관리자가 만든 게시판) */
export const usePublicBoards = () => useState<PublicBoard[] | null>('public-boards', () => null);

/** 현재 게시판 */
export const useCurrentBoard = () => useState<PublicBoard | null>('current-board', () => null);

/** 글 상세 */
export const usePostDetail = (board: string, id: number) =>
  useState<PublicPostDetail | null>(`post:${board}:${id}`, () => null);

/** 현재 위치(Breadcrumb)에서 메뉴 경로 뒤에 덧붙일 항목 */
export const useBreadcrumbExtra = () =>
  useState<BreadcrumbItem[] | undefined>('breadcrumb-extra', () => undefined);

/** 고정 페이지 (미들웨어 page.global이 채운다) */
export const useStaticPage = (path: string) => useState<PublicPage | null>(`page:${path}`, () => null);
