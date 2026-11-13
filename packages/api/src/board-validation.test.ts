import { describe, it, expect } from 'vitest';
import { parseCategories, validateBoardInput } from './board-validation';

const valid = { key: 'press', name: '보도자료', listSize: 10, listType: 'list' as const, categories: ['정책', '행사'] };

describe('validateBoardInput', () => {
  it('올바른 입력은 오류가 없다', () => {
    expect(validateBoardInput(valid)).toEqual({});
  });
  it('게시판 주소: 필수, 영문 소문자 시작·소문자/숫자/하이픈 2~30자', () => {
    expect(validateBoardInput({ ...valid, key: '' }).key).toBe('게시판 주소를 입력하세요.');
    expect(validateBoardInput({ ...valid, key: 'Press' }).key).toContain('영문 소문자');
    expect(validateBoardInput({ ...valid, key: '1news' }).key).toBeDefined();
    expect(validateBoardInput({ ...valid, key: 'a' }).key).toBeDefined();
    expect(validateBoardInput({ ...valid, key: 'news-2026' }).key).toBeUndefined();
  });
  it('수정 시에는 게시판 주소를 검사하지 않는다 (주소는 바꿀 수 없음)', () => {
    expect(validateBoardInput({ ...valid, key: '' }, { checkKey: false })).toEqual({});
  });
  it('이름: 필수, 30자 이하', () => {
    expect(validateBoardInput({ ...valid, name: '  ' }).name).toBe('게시판 이름을 입력하세요.');
    expect(validateBoardInput({ ...valid, name: '가'.repeat(31) }).name).toContain('30자');
  });
  it('목록 수: 10·15·20·30 중 하나', () => {
    expect(validateBoardInput({ ...valid, listSize: 12 }).listSize).toBe('목록 수를 선택하세요.');
    expect(validateBoardInput({ ...valid, listSize: 30 }).listSize).toBeUndefined();
  });
  it('목록 형태: list·gallery 중 하나', () => {
    expect(validateBoardInput({ ...valid, listType: 'gallery' }).listType).toBeUndefined();
    expect(validateBoardInput({ ...valid, listType: 'card' as 'list' }).listType).toBe('목록 형태를 선택하세요.');
    // 빠진 입력도 오류다 — 서버는 normalizeBoardInput에서 'list'를 채워 넣고 나서 검사한다
    expect(validateBoardInput({ ...valid, listType: undefined }).listType).toBe('목록 형태를 선택하세요.');
  });
  it('분류: 20자 이하, 중복 불가', () => {
    expect(validateBoardInput({ ...valid, categories: ['가'.repeat(21)] }).categories).toContain('20자');
    expect(validateBoardInput({ ...valid, categories: ['정책', '정책'] }).categories).toContain('중복');
  });
});

describe('parseCategories', () => {
  it('줄바꿈·쉼표로 나누고 공백·빈 항목을 뺀다', () => {
    expect(parseCategories(' 일반, 채용\n\n입찰 ,')).toEqual(['일반', '채용', '입찰']);
  });
});
