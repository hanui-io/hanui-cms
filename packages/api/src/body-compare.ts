/**
 * 본문 비교용 정규화 — "화면에 보이는 결과가 같으면 같은 본문"으로 본다. 변경 여부(dirty)·미게시 변경 판정에 쓴다.
 * 화면(관리자)과 mock 서버가 같은 함수를 쓴다(이 파일은 다른 규칙 파일을 import하지 않는다 — mock 실행 방식 때문).
 *
 * - 공백(스페이스·탭·줄바꿈) 연속은 한 칸으로 — HTML은 화면에서 접는다. 줄바꿈 없는 공백(&nbsp;)은 그대로 둔다.
 * - 블록 요소 경계 앞뒤의 공백은 지운다 — 코드 정리의 줄 나눔·들여쓰기는 화면에 나타나지 않는다.
 * - 글줄 요소(strong·a 등) 사이 공백은 남긴다 — "A B"와 "AB"는 화면이 다르다(독립 재검토 Low).
 * - pre·textarea 안은 그대로 둔다.
 */
const BLOCK =
  'address|article|aside|blockquote|br|caption|col|colgroup|dd|details|div|dl|dt|figcaption|figure|footer|h[1-6]|header|hr|img|li|nav|ol|p|pre|section|summary|table|tbody|td|tfoot|th|thead|tr|ul';
const AROUND_BLOCK = new RegExp(`[ \\t\\n\\r\\f]*(</?(?:${BLOCK})\\b[^>]*>)[ \\t\\n\\r\\f]*`, 'gi');

export const normalizeBodyForCompare = (html: string) => {
  const kept: string[] = [];
  // pre·textarea 내용은 빼 두었다가 되돌린다
  const masked = html.replace(/<(pre|textarea)\b[\s\S]*?<\/\1>/gi, (m) => `\u0000${kept.push(m) - 1}\u0000`);
  const normalized = masked
    .replace(/[ \t\n\r\f]+/g, ' ')
    .replace(AROUND_BLOCK, '$1')
    .trim();
  return normalized.replace(/\u0000(\d+)\u0000/g, (_m, i) => kept[Number(i)]!);
};

export const sameBodyHtml = (a: string, b: string) => normalizeBodyForCompare(a) === normalizeBodyForCompare(b);
