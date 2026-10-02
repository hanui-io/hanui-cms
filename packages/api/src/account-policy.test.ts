import { describe, expect, it } from 'vitest';
import { checkPassword, validateAccount } from './account-policy';

describe('checkPassword — 비밀번호 규칙', () => {
  it('2종류 10자 이상 또는 3종류 8자 이상이면 통과', () => {
    expect(checkPassword('hanulpass26')).toBeNull();
    expect(checkPassword('Hanul-26')).toBeNull();
  });
  it('규칙에 못 미치면 안내', () => {
    expect(checkPassword('short1')).toMatch('8자 이상으로');
    expect(checkPassword('onlyletters')).toMatch('2종류');
    expect(checkPassword('')).toBe('새 비밀번호를 입력하세요.');
    expect(checkPassword('has space1!')).toBe('비밀번호에 공백을 쓸 수 없습니다.');
  });
  it('아이디를 넣거나 현재 비밀번호와 같으면 안 된다', () => {
    expect(checkPassword('kimstaff-2026', { username: 'kimstaff' })).toBe('비밀번호에 아이디를 넣을 수 없습니다.');
    expect(checkPassword('Hanul-2026!', { current: 'Hanul-2026!' })).toBe('현재 비밀번호와 다른 비밀번호를 입력하세요.');
  });
});

describe('validateAccount — 계정 입력', () => {
  it('발급: 아이디 형식·이름·역할', () => {
    expect(validateAccount({ username: 'kimstaff', name: '김직원', role: 'editor' }, 'create')).toEqual({});
    expect(validateAccount({ username: '1abc', name: '', role: 'owner' }, 'create')).toEqual({
      username: '영문 소문자로 시작하는 영문 소문자·숫자 4~20자로 입력하세요.',
      name: '이름을 입력하세요.',
      role: '역할을 선택하세요.',
    });
  });
  it('수정은 아이디를 검사하지 않는다', () => {
    expect(validateAccount({ name: '김직원', role: 'admin' }, 'update')).toEqual({});
  });
});
