/** 게시일을 YYYY-MM-DD로 — 서버(SSR)와 브라우저의 시간대가 달라도 같은 값이 나오도록 한국 시간 기준으로 고정한다 */
export const formatDate = (iso: string) => {
  const parts = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
};

/** 확장자 → 표시용 형식 (PDF, HWP …) */
export const fileTypeLabel = (name: string) => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toUpperCase() : '파일';
};

/**
 * 편집기 본문 HTML의 표를 KRDS 표 마크업으로 감싼다 (`.krds-table-wrap > table.tbl.col.data`).
 * 본문 HTML은 서버에서 허용 태그만 남긴(sanitize) 값이어야 한다. 이 함수는 보안 처리를 하지 않는다.
 */
export const toKrdsBody = (html: string) =>
  html
    .replace(/<table(\s[^>]*)?>/g, '<div class="krds-table-wrap"><table class="tbl col data">')
    .replace(/<\/table>/g, '</table></div>');
