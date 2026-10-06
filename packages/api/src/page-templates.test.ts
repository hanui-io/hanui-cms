import { describe, expect, it } from 'vitest';
import { PAGE_TITLE_MAX, normalizePagePath, validatePage, validatePageCreate } from './page-templates';
import { POST_TITLE_MAX, validatePost } from './post-validation';

const base = { title: '오시는 길', bodyHtml: '', attachments: [], fields: {} };

describe('validatePage — 고정 페이지 검증', () => {
  it('초안은 제목만 있으면 저장된다 (필수 칸이 비어도)', () => {
    expect(validatePage(base, 'location', 'draft')).toEqual({});
  });

  it('게시할 때는 템플릿 필수 칸을 확인한다', () => {
    expect(validatePage(base, 'location', 'publish')).toEqual({ address: '주소를 입력하세요.' });
  });

  it('입력한 칸은 초안에서도 형식을 확인한다', () => {
    const errors = validatePage({ ...base, fields: { phone: '대표번호', mapUrl: 'javascript:alert(1)' } }, 'location', 'draft');
    expect(Object.keys(errors).sort()).toEqual(['mapUrl', 'phone']);
  });

  it('일반 페이지는 게시할 때 본문이 필수, 사업 목록은 선택', () => {
    expect(validatePage({ ...base, title: '기관 소개' }, 'basic', 'publish')).toEqual({ body: '본문을 입력하세요.' });
    expect(validatePage({ ...base, title: '사업 목록' }, 'business-index', 'publish')).toEqual({});
  });

  it('제목이 없으면 오류', () => {
    expect(validatePage({ ...base, title: ' ' }, 'basic', 'draft')).toEqual({ title: '제목을 입력하세요.' });
  });

  it('제목 길이·빈 본문 기준이 게시글과 같다', () => {
    expect(PAGE_TITLE_MAX).toBe(POST_TITLE_MAX);
    for (const bodyHtml of ['', '<p></p>', '<p>&nbsp; </p>', '<p>내용</p>', '<p><img src="/files/x" alt="포스터"></p>', '<table><tr><th>a</th></tr></table>']) {
      const page = 'body' in validatePage({ ...base, title: 'a', bodyHtml }, 'basic', 'publish');
      const post = 'body' in validatePost({ title: 'a', pinned: false, bodyHtml, attachments: [] }, 'publish');
      expect(page).toBe(post);
    }
  });
});

describe('validatePageCreate — 페이지 추가', () => {
  it('주소는 영문 소문자·숫자·하이픈, /로 3단계까지. 앞뒤 슬래시·대문자는 정리한다', () => {
    expect(normalizePagePath(' /Color/ ')).toBe('color');
    expect(validatePageCreate({ path: 'about/history', title: '연혁', template: 'basic' })).toEqual({});
    expect(validatePageCreate({ path: 'a/b/c/d', title: '깊음', template: 'basic' }).path).toContain('3단계');
    expect(validatePageCreate({ path: 'color_2026', title: '밑줄', template: 'basic' }).path).toContain('영문 소문자');
    expect(validatePageCreate({ path: '-x', title: '하이픈 시작', template: 'basic' }).path).toBeDefined();
  });
  it('사이트가 쓰는 주소·빈 제목·새로 만들 수 없는 템플릿은 거부한다', () => {
    expect(validatePageCreate({ path: 'sitemap', title: '가', template: 'basic' }).path).toContain('sitemap');
    expect(validatePageCreate({ path: 'files/x', title: '가', template: 'basic' }).path).toContain('files');
    expect(validatePageCreate({ path: 'x', title: ' ', template: 'basic' }).title).toBe('제목을 입력하세요.');
    expect(validatePageCreate({ path: 'x', title: '가', template: 'location' }).template).toBeDefined();
  });
});
