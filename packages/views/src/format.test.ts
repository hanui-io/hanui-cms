import { describe, it, expect } from 'vitest';
import { fileTypeLabel, formatDate, toKrdsBody } from './format';

describe('formatDate', () => {
  it('한국 시간 기준 YYYY-MM-DD (UTC 전날 밤도 한국 날짜로)', () => {
    expect(formatDate('2026-09-21T01:00:00.000Z')).toBe('2026-09-21');
    expect(formatDate('2026-09-20T16:30:00.000Z')).toBe('2026-09-21');
  });
});

describe('fileTypeLabel', () => {
  it('확장자를 대문자로, 없으면 "파일"', () => {
    expect(fileTypeLabel('안내.pdf')).toBe('PDF');
    expect(fileTypeLabel('신청서.hwpx')).toBe('HWPX');
    expect(fileTypeLabel('README')).toBe('파일');
  });
});

describe('toKrdsBody', () => {
  it('본문 표를 KRDS 표 마크업으로 감싼다', () => {
    expect(toKrdsBody('<p>a</p><table border="1"><tr><td>x</td></tr></table>')).toBe(
      '<p>a</p><div class="krds-table-wrap"><table class="tbl col data"><tr><td>x</td></tr></table></div>'
    );
  });
});
