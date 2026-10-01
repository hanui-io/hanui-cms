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
 * 편집기 본문 HTML을 공개 화면 마크업으로 맞춘다.
 * - 표: KRDS 표 마크업으로 감싼다 (`.krds-table-wrap > table.tbl.col.data`). 편집기가 넣은 너비 지정(colgroup·style)은 뺀다.
 * - 제목 셀: 첫 행은 scope="col", 그 밖(첫 열)은 scope="row"를 붙여 화면낭독기가 셀과 제목을 연결하게 한다.
 * - 앞뒤 빈 문단은 뺀다 (편집기는 표·이미지 뒤에 입력용 빈 문단을 항상 둔다).
 * 본문 HTML은 서버에서 허용 태그만 남긴(sanitize) 값이어야 한다. 이 함수는 보안 처리를 하지 않는다.
 */
export const toKrdsBody = (html: string) =>
  html
    .replace(/^(?:<p>(?:<br[^>]*>)?<\/p>)+|(?:<p>(?:<br[^>]*>)?<\/p>)+$/g, '')
    .replace(/<table(\s[^>]*)?>([\s\S]*?)<\/table>/g, (_match, _attrs, inner: string) => {
      let row = -1;
      const body = inner
        .replace(/<colgroup>[\s\S]*?<\/colgroup>/g, '')
        .replace(/<tr(\s[^>]*)?>|<th(\s[^>]*)?>/g, (tag: string) => {
          if (tag.startsWith('<tr')) {
            row += 1;
            return tag;
          }
          const attrs = tag.slice(3, -1).replace(/\s(scope|style)="[^"]*"/g, '');
          return `<th scope="${row === 0 ? 'col' : 'row'}"${attrs}>`;
        });
      return `<div class="krds-table-wrap"><table class="tbl col data">${body}</table></div>`;
    });
