import type { AdminMenuGroup } from './admin-types';

/**
 * 메뉴 설정 검증 (M10) — 화면과 서버가 같은 규칙을 쓴다.
 * 오류 키: `group-<i>` (분류 이름), `item-<i>-<j>` (항목 이름), `groups` (분류 개수). 화면은 이 키로 입력칸 id를 만든다.
 * 분류(1단계)는 기관 관리자가 추가·삭제할 수 있다(decisions.md 2026-10-06 · 메뉴 분류 추가·삭제).
 */
export const MENU_LABEL_MAX = 20;
/** 주메뉴 한 줄에 들어가는 분류 수 (PC 1248px 기준) */
export const MENU_GROUPS_MAX = 7;

export const validateMenu = (groups: AdminMenuGroup[]) => {
  const errors: Record<string, string> = {};
  const label = (value: string, what: string) => {
    const text = value.trim();
    if (!text) return `${what} 이름을 입력하세요.`;
    if (text.length > MENU_LABEL_MAX) return `${what} 이름은 ${MENU_LABEL_MAX}자 이하로 입력하세요.`;
    return null;
  };
  if (groups.length > MENU_GROUPS_MAX) errors.groups = `분류는 ${MENU_GROUPS_MAX}개까지 만들 수 있습니다(주메뉴 한 줄).`;
  groups.forEach((group, i) => {
    const groupError = label(group.label, '분류');
    if (groupError) errors[`group-${i}`] = groupError;
    group.items.forEach((item, j) => {
      const itemError = label(item.label, '항목');
      if (itemError) errors[`item-${i}-${j}`] = itemError;
    });
  });
  return errors;
};

/** 메뉴 항목이 가리키는 공개 주소 */
export const menuTargetPath = (target: AdminMenuGroup['items'][number]['target']) =>
  target.kind === 'board' ? `/board/${target.key}` : `/${target.path}`;
