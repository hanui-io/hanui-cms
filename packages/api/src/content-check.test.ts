import { describe, expect, it } from 'vitest';
import { checkContent, hasBlockingIssues } from './content-check';
import { checkFile, fileKindOf } from './file-policy';

const doc = (...content: unknown[]) => ({ type: 'doc', content });
const p = (...content: unknown[]) => ({ type: 'paragraph', content });
const text = (value: string, href?: string) =>
  href ? { type: 'text', text: value, marks: [{ type: 'link', attrs: { href } }] } : { type: 'text', text: value };
const h = (level: number, value: string) => ({ type: 'heading', attrs: { level }, content: value ? [text(value)] : [] });
const img = (alt: string, src = 'http://localhost:4010/files/up-1') => ({ type: 'image', attrs: { src, alt } });
const cell = (type: 'tableHeader' | 'tableCell', value: string) => ({ type, content: [p(...(value ? [text(value)] : []))] });
const table = (...rows: unknown[][]) => ({ type: 'table', content: rows.map((cells) => ({ type: 'tableRow', content: cells })) });

const rules = (value: unknown) => checkContent(value).map((issue) => issue.rule);

describe('checkContent — 게시 전 본문 검사', () => {
  it('문제없는 문서는 결과가 없다', () => {
    const value = doc(
      h(2, '행사 개요'),
      p(text('자세한 내용은 '), text('정부24 행사 안내', 'https://www.gov.kr')),
      img('본관 1층 안내도 — 정문에서 오른쪽 첫 번째 건물'),
      table([cell('tableHeader', '구분'), cell('tableHeader', '일시')], [cell('tableCell', '개막'), cell('tableCell', '10월 15일')])
    );
    expect(checkContent(value)).toEqual([]);
  });

  it('빈 문서·null은 검사하지 않는다', () => {
    expect(checkContent(null)).toEqual([]);
    expect(checkContent({})).toEqual([]);
  });

  it('이미지 대체텍스트가 없거나 파일 이름·일반어면 오류', () => {
    expect(rules(doc(img('')))).toEqual(['image-alt-missing']);
    expect(rules(doc(img('poster_final.PNG')))).toEqual(['image-alt-filename']);
    expect(rules(doc(img('사진')))).toEqual(['image-alt-generic']);
  });

  it('대체텍스트가 너무 길면 경고만 하고 게시는 막지 않는다', () => {
    const issues = checkContent(doc(img('가'.repeat(151))));
    expect(issues.map((i) => i.rule)).toEqual(['image-alt-long']);
    expect(hasBlockingIssues(issues)).toBe(false);
  });

  it('업로드하지 않은 외부 이미지는 오류', () => {
    expect(rules(doc(img('지도', 'https://example.com/a.png')))).toEqual(['image-external']);
  });

  it('제목 셀이 없거나 비어 있는 표는 오류', () => {
    expect(rules(doc(table([cell('tableCell', '가'), cell('tableCell', '나')])))).toEqual(['table-no-header']);
    expect(rules(doc(table([cell('tableHeader', '구분'), cell('tableHeader', '')])))).toEqual(['table-empty-header']);
  });

  it('빈 제목, 본문 제목 없이 먼저 나온 소제목은 오류', () => {
    expect(rules(doc(h(2, '')))).toEqual(['heading-empty']);
    expect(rules(doc(h(3, '세부'), h(2, '개요')))).toEqual(['heading-order']);
    expect(rules(doc(h(2, '개요'), h(3, '세부')))).toEqual([]);
  });

  it('목적을 알 수 없는 링크 문구는 오류, 주소 그대로인 문구는 경고', () => {
    expect(rules(doc(p(text('여기', 'https://www.gov.kr'))))).toEqual(['link-text-generic']);
    const issues = checkContent(doc(p(text('https://www.gov.kr', 'https://www.gov.kr'))));
    expect(issues.map((i) => i.severity)).toEqual(['warning']);
  });

  it('nodeIndex는 문서를 앞에서부터 센 순번이다 (편집기 위치 이동용)', () => {
    // 0: heading, 1: text, 2: paragraph, 3: text, 4: image
    const issues = checkContent(doc(h(2, '개요'), p(text('설명')), img('')));
    expect(issues[0]?.nodeIndex).toBe(4);
    // 0: paragraph, 1: text "안내 ", 2: link text
    expect(checkContent(doc(p(text('안내 '), text('클릭', '/a'))))[0]?.nodeIndex).toBe(2);
  });
});

describe('file-policy — 업로드 파일 규칙', () => {
  it('허용 형식·용량만 통과한다', () => {
    expect(checkFile('안내문.pdf', 1024)).toBeNull();
    expect(checkFile('사진.JPG', 1024, ['image'])).toBeNull();
    expect(checkFile('setup.exe', 1024)).toMatch('형식');
    expect(checkFile('안내문.pdf', 1024, ['image'])).toMatch('형식');
    expect(checkFile('큰파일.pdf', 21 * 1024 * 1024)).toMatch('20MB');
    expect(checkFile('빈파일.pdf', 0)).toMatch('빈 파일');
  });

  it('확장자로 종류를 나눈다', () => {
    expect(fileKindOf('a.webp')).toBe('image');
    expect(fileKindOf('a.hwpx')).toBe('document');
    expect(fileKindOf('a.pdf.exe')).toBeNull();
    expect(fileKindOf('noext')).toBeNull();
  });
});
