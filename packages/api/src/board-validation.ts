import type { AdminBoardInput } from './admin-types';

export const BOARD_KEY_PATTERN = /^[a-z][a-z0-9-]{1,29}$/;
export const LIST_SIZES = [10, 15, 20, 30] as const;
export const MAX_CATEGORIES = 50;

/**
 * 게시판 설정 검증 — 관리자 화면과 mock 서버(추후 백엔드)가 같은 규칙을 쓴다.
 * 반환: 필드별 오류 메시지 (없으면 빈 객체)
 */
export const validateBoardInput = (input: Partial<AdminBoardInput>, options: { checkKey?: boolean } = {}) => {
  const errors: Record<string, string> = {};
  if (options.checkKey !== false) {
    const key = (input.key ?? '').trim();
    if (!key) errors.key = '게시판 주소를 입력하세요.';
    else if (!BOARD_KEY_PATTERN.test(key))
      errors.key = '영문 소문자로 시작하고 영문 소문자·숫자·하이픈(-)만 2~30자로 입력하세요.';
  }
  const name = (input.name ?? '').trim();
  if (!name) errors.name = '게시판 이름을 입력하세요.';
  else if (name.length > 30) errors.name = '게시판 이름은 30자 이하로 입력하세요.';
  if (!LIST_SIZES.includes(input.listSize as (typeof LIST_SIZES)[number]))
    errors.listSize = '목록 수를 선택하세요.';
  const categories = input.categories ?? [];
  if (categories.some((c) => c.length > 20)) errors.categories = '분류 이름은 20자 이하로 입력하세요.';
  else if (new Set(categories).size !== categories.length) errors.categories = '같은 분류가 중복되었습니다.';
  else if (categories.length > MAX_CATEGORIES) errors.categories = `분류는 ${MAX_CATEGORIES}개까지 만들 수 있습니다.`;
  return errors;
};

/** 요청 본문 → 게시판 입력 (서버 기준: 앞뒤 공백 제거, 분류는 빈 값 제외) — mock·실제 백엔드가 같은 규칙 */
export const normalizeBoardInput = (body: Record<string, unknown>): AdminBoardInput => ({
  key: String(body.key ?? '').trim(),
  name: String(body.name ?? '').trim(),
  listSize: Number(body.listSize),
  categories: Array.isArray(body.categories) ? body.categories.map((c) => String(c).trim()).filter(Boolean) : [],
});

/** 줄바꿈·쉼표로 구분한 분류 입력을 배열로 */
export const parseCategories = (text: string) =>
  text
    .split(/[\n,]/)
    .map((c) => c.trim())
    .filter(Boolean);
