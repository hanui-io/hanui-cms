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
 * 본문 HTML을 공개 화면 마크업으로 맞춘다.
 * - 앞뒤 빈 문단은 뺀다 (편집기는 표·이미지 뒤에 입력용 빈 문단을 둔다).
 * - **class가 없는 표**(간편 편집기 결과)만 KRDS 표 마크업으로 감싸고(`.krds-table-wrap > table.tbl.col.data`), 편집기 너비 지정(colgroup)을 빼고,
 *   scope가 없는 제목 셀에 scope(첫 행 col, 그 밖 row)를 붙인다.
 * - class가 있는 표(SI가 KRDS 클래스로 만든 표)는 손대지 않는다.
 * 본문 HTML은 서버에서 허용 목록으로 정리한 값이어야 한다. 이 함수는 보안 처리를 하지 않는다.
 */
export const toKrdsBody = (html: string) =>
  html
    .replace(/^(?:<p>(?:<br[^>]*>)?<\/p>)+|(?:<p>(?:<br[^>]*>)?<\/p>)+$/g, '')
    .replace(/<table(\s[^>]*)?>([\s\S]*?)<\/table>/g, (match, attrs: string | undefined, inner: string) => {
      if (attrs && /\sclass\s*=/.test(attrs)) return match;
      let row = -1;
      const body = inner
        .replace(/<colgroup>[\s\S]*?<\/colgroup>/g, '')
        .replace(/<tr(\s[^>]*)?>|<th(\s[^>]*)?>/g, (tag: string) => {
          if (tag.startsWith('<tr')) {
            row += 1;
            return tag;
          }
          const rest = tag.slice(3, -1).replace(/\sstyle="[^"]*"/g, '');
          if (/\sscope=/.test(rest)) return `<th${rest}>`;
          return `<th scope="${row === 0 ? 'col' : 'row'}"${rest}>`;
        });
      return `<div class="krds-table-wrap"><table class="tbl col data">${body}</table></div>`;
    });
