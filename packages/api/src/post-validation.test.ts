import { describe, it, expect } from 'vitest';
import { isEmptyBody, validatePost } from './post-validation';

describe('isEmptyBody', () => {
  it('태그·공백·빈 문단만 있으면 비어 있다', () => {
    expect(isEmptyBody('')).toBe(true);
    expect(isEmptyBody('<p></p>')).toBe(true);
    expect(isEmptyBody('<p>&nbsp; </p><p><br></p>')).toBe(true);
    expect(isEmptyBody('<p>안내</p>')).toBe(false);
  });
});

describe('validatePost', () => {
  const base = { title: '공지', pinned: false, bodyHtml: '<p>본문</p>' };
  it('초안 저장은 제목만 필수 (본문 없이 저장 가능)', () => {
    expect(validatePost({ ...base, bodyHtml: '' }, 'draft')).toEqual({});
    expect(validatePost({ ...base, title: ' ' }, 'draft').title).toBe('제목을 입력하세요.');
  });
  it('게시는 본문도 필수', () => {
    expect(validatePost({ ...base, bodyHtml: '<p></p>' }, 'publish').body).toBe('본문을 입력하세요.');
    expect(validatePost(base, 'publish')).toEqual({});
  });
  it('제목 200자 초과, 게시판에 없는 분류는 오류', () => {
    expect(validatePost({ ...base, title: '가'.repeat(201) }, 'draft').title).toContain('200자');
    expect(validatePost({ ...base, category: '없음' }, 'draft', ['일반']).category).toBeDefined();
    expect(validatePost({ ...base, category: '일반' }, 'draft', ['일반']).category).toBeUndefined();
  });

  it('이미지·표만 있는 본문도 게시할 수 있다 (독립 검토 Medium 3)', () => {
    expect(validatePost({ title: '포스터', bodyHtml: '<p><img src="/files/x" alt="행사 포스터: 10월 15일"></p>' }, 'publish')).toEqual({});
  });
});
