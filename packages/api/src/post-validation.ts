import type { PostContent } from './admin-types';

export const POST_TITLE_MAX = 200;

/** 편집기 문서가 비어 있는지 — 공백·빈 문단만 있으면 비어 있다 */
export const isEmptyBody = (html: string) =>
  // 이미지·표가 있으면 글자가 없어도 내용이 있는 본문이다 (포스터 한 장짜리 공지 등 — 대체텍스트는 게시 전 검사가 확인)
  !/<(img|table)\b/i.test(html) && html.replace(/<[^>]+>/g, '').replace(/&nbsp;|\s/g, '') === '';

/**
 * 게시글 검증. mode:
 * - draft: 초안 저장 — 제목만 확인 (작성 중 저장 허용)
 * - publish: 게시 — 제목·본문 필수
 */
export const validatePost = (input: Partial<PostContent>, mode: 'draft' | 'publish', categories: string[] = []) => {
  const errors: Record<string, string> = {};
  const title = (input.title ?? '').trim();
  if (!title) errors.title = '제목을 입력하세요.';
  else if (title.length > POST_TITLE_MAX) errors.title = `제목은 ${POST_TITLE_MAX}자 이하로 입력하세요.`;
  if (input.category && !categories.includes(input.category)) errors.category = '분류를 다시 선택하세요.';
  if (mode === 'publish' && isEmptyBody(input.bodyHtml ?? '')) errors.body = '본문을 입력하세요.';
  return errors;
};
