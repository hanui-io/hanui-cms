import { describe, expect, it } from 'vitest';
import { menuTargetPath, validateMenu } from './menu-validation';

const group = (label: string, items: string[] = []) => ({
  id: label,
  label,
  visible: true,
  items: items.map((l, i) => ({ id: `${label}-${i}`, label: l, visible: true, target: { kind: 'board' as const, key: 'notices' } })),
});

describe('validateMenu — 메뉴 설정 검증', () => {
  it('분류는 7개까지 (주메뉴 한 줄)', () => {
    const group = (i: number) => ({ id: `g${i}`, label: `분류${i}`, visible: true, items: [] });
    expect(validateMenu(Array.from({ length: 7 }, (_, i) => group(i))).groups).toBeUndefined();
    expect(validateMenu(Array.from({ length: 8 }, (_, i) => group(i))).groups).toContain('7개');
  });

  it('이름이 모두 있으면 통과', () => {
    expect(validateMenu([group('기관안내', ['기관 소개'])])).toEqual({});
  });
  it('빈 이름·20자 초과는 분류·항목 위치 키로 알린다', () => {
    expect(validateMenu([group('기관안내', ['', '가'.repeat(21)]), group(' ')])).toEqual({
      'item-0-0': '항목 이름을 입력하세요.',
      'item-0-1': '항목 이름은 20자 이하로 입력하세요.',
      'group-1': '분류 이름을 입력하세요.',
    });
  });
  it('대상 주소', () => {
    expect(menuTargetPath({ kind: 'board', key: 'notices' })).toBe('/board/notices');
    expect(menuTargetPath({ kind: 'page', path: 'about/overview' })).toBe('/about/overview');
  });
});
