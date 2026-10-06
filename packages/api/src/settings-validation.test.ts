import { describe, expect, it } from 'vitest';
import { validateSettings } from './settings-validation';

const base = {
  name: '한울진흥원(가상)',
  logo: null,
  address: '(00000) 가상시 예시로 123',
  phone: '000-0000-0000',
  hours: '',
  fax: '',
  copyright: '© 한울진흥원(가상)',
  identifier: '',
  sns: [],
  contentStyle: 'limited' as const,
  imageImportDomains: ['seoul.go.kr'],
};

describe('validateSettings — 사이트 설정 검증', () => {
  it('필수 칸이 있으면 통과 (선택 칸은 비워도 된다)', () => {
    expect(validateSettings(base)).toEqual({});
  });
  it('필수 칸 누락·전화 형식·길이를 알린다', () => {
    expect(validateSettings({ ...base, name: ' ', phone: '대표번호', fax: '12', address: '가'.repeat(101) })).toEqual({
      name: '기관명을 입력하세요.',
      phone: '숫자와 하이픈(-)으로 입력하세요. 예: 000-0000-0000',
      fax: '숫자와 하이픈(-)으로 입력하세요. 예: 000-0000-0000',
      address: '100자 이하로 입력하세요.',
    });
  });
  it('본문 style 정책은 limited·strict만', () => {
    expect(validateSettings({ ...base, contentStyle: 'strict' })).toEqual({});
    expect(validateSettings({ ...base, contentStyle: 'any' as never }).contentStyle).toBe('본문 style 정책을 선택하세요.');
  });
  it('이미지 가져오기 도메인은 도메인 형식만 (https://·경로 없이)', () => {
    expect(validateSettings({ ...base, imageImportDomains: [] })).toEqual({});
    expect(validateSettings({ ...base, imageImportDomains: ['https://seoul.go.kr/x'] }).imageImportDomains).toContain('도메인 형식이 아닙니다');
  });
  it('SNS는 https 주소만, 5개까지', () => {
    expect(validateSettings({ ...base, sns: [{ kind: 'youtube', url: 'http://youtube.com/x' }] })).toEqual({
      'sns-0': 'https://로 시작하는 주소를 입력하세요.',
    });
    const six = Array.from({ length: 6 }, () => ({ kind: 'blog' as const, url: 'https://blog.example.com' }));
    expect(validateSettings({ ...base, sns: six }).sns).toBe('SNS는 5개까지 등록할 수 있습니다.');
  });
});
