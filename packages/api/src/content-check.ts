/**
 * 게시 전 본문 검사 — 기계적으로 확인할 수 있는 접근성 오류를 찾는다.
 * 기준: docs/project-notes/first-delivery.md §4 "편집기는 대체텍스트 누락 등 기계적으로 확인 가능한 오류를 게시 전에 알리고 차단한다."
 *
 * - error는 게시를 막는다(서버도 같은 함수로 다시 검사). warning은 알리기만 한다.
 * - 내용이 적절한지(대체텍스트가 이미지를 제대로 설명하는지 등)는 판단하지 않는다 — 담당자 확인·교육으로 보완한다.
 * - 입력은 편집기 문서(Tiptap JSON). nodeIndex는 문서를 앞에서부터 차례로 훑을 때(doc 제외, 텍스트 포함)의 순번이라
 *   편집기에서 같은 순서로 세어 해당 위치로 이동할 수 있다.
 */

export type ContentIssueSeverity = 'error' | 'warning';

export interface ContentIssue {
  rule:
    | 'image-alt-missing'
    | 'image-alt-filename'
    | 'image-alt-generic'
    | 'image-alt-long'
    | 'image-external'
    | 'table-no-header'
    | 'table-empty-header'
    | 'heading-empty'
    | 'heading-order'
    | 'link-text-generic'
    | 'link-text-url';
  severity: ContentIssueSeverity;
  /** 사용자에게 보일 문구 (대상 + 문제 + 고칠 방법) */
  message: string;
  nodeIndex: number;
}

interface DocNode {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}

export interface ContentCheckOptions {
  /** 업로드한 파일 주소인지 — 외부 이미지(붙여넣기 등)를 막는다 */
  isUploadedSrc?: (src: string) => boolean;
}

const GENERIC_ALT = ['이미지', '사진', '그림', 'image', 'photo', 'picture', 'img'];
const GENERIC_LINK = ['여기', '여기를 클릭', '여기 클릭', '클릭', '클릭하세요', '바로가기', '더보기', '자세히', '자세히 보기', '링크', 'click', 'here', 'click here', 'more'];
const IMAGE_FILE = /\.(png|jpe?g|webp|gif|bmp|svg)$/i;
const ALT_MAX = 150;

const defaultUploadedSrc = (src: string) => /\/files\/[\w-]+$/.test(src);

const textOf = (node: DocNode): string =>
  node.type === 'text' ? (node.text ?? '') : (node.content ?? []).map(textOf).join('');

const normalize = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

export const checkContent = (doc: unknown, options: ContentCheckOptions = {}): ContentIssue[] => {
  const root = doc as DocNode | null;
  if (!root || typeof root !== 'object' || !Array.isArray(root.content)) return [];
  const isUploadedSrc = options.isUploadedSrc ?? defaultUploadedSrc;

  const issues: ContentIssue[] = [];
  const add = (rule: ContentIssue['rule'], severity: ContentIssueSeverity, message: string, nodeIndex: number) =>
    issues.push({ rule, severity, message, nodeIndex });

  let index = -1;
  let imageNo = 0;
  let tableNo = 0;
  let linkNo = 0;
  let seenH2 = false;

  /** 같은 주소로 이어진 텍스트를 링크 하나로 묶어 문구를 검사한다 */
  const checkLinks = (children: DocNode[], startIndex: number) => {
    let current: { href: string; text: string; nodeIndex: number } | null = null;
    const flush = () => {
      if (!current) return;
      linkNo += 1;
      const text = normalize(current.text);
      const label = `링크 ${linkNo}`;
      if (GENERIC_LINK.includes(text)) {
        add('link-text-generic', 'error', `${label} "${current.text.trim()}": 문구만으로 목적을 알 수 없습니다. 어디로 가는지 알 수 있게 바꾸세요 (예: 정부24 바로가기).`, current.nodeIndex);
      } else if (/^(https?:\/\/|www\.)/i.test(text)) {
        add('link-text-url', 'warning', `${label}: 주소가 그대로 링크 문구입니다. 화면낭독기가 주소를 한 글자씩 읽을 수 있으니 목적을 알 수 있는 문구를 권장합니다.`, current.nodeIndex);
      }
      current = null;
    };
    children.forEach((child, i) => {
      const href = child.type === 'text' ? child.marks?.find((m) => m.type === 'link')?.attrs?.href : undefined;
      if (typeof href === 'string') {
        if (current && current.href === href) current.text += child.text ?? '';
        else {
          flush();
          current = { href, text: child.text ?? '', nodeIndex: startIndex + i };
        }
      } else flush();
    });
    flush();
  };

  const visit = (node: DocNode) => {
    index += 1;
    const nodeIndex = index;
    const type = node.type;

    if (type === 'image') {
      imageNo += 1;
      const label = `이미지 ${imageNo}`;
      const alt = String(node.attrs?.alt ?? '').trim();
      const src = String(node.attrs?.src ?? '');
      if (!isUploadedSrc(src)) {
        add('image-external', 'error', `${label}: 업로드하지 않은 외부 이미지입니다. 이미지 버튼으로 파일을 올려 다시 넣으세요.`, nodeIndex);
      }
      if (!alt) add('image-alt-missing', 'error', `${label}: 대체텍스트가 없습니다. 이미지가 전달하는 내용을 입력하세요.`, nodeIndex);
      else if (IMAGE_FILE.test(alt)) add('image-alt-filename', 'error', `${label}: 대체텍스트가 파일 이름입니다. 이미지 내용을 설명하는 문구로 바꾸세요.`, nodeIndex);
      else if (GENERIC_ALT.includes(alt.toLowerCase())) add('image-alt-generic', 'error', `${label}: 대체텍스트 "${alt}"만으로는 내용을 알 수 없습니다. 이미지가 전달하는 내용을 입력하세요.`, nodeIndex);
      else if (alt.length > ALT_MAX) add('image-alt-long', 'warning', `${label}: 대체텍스트가 ${ALT_MAX}자를 넘습니다. 긴 설명은 본문에 쓰고 대체텍스트는 짧게 줄이기를 권장합니다.`, nodeIndex);
    }

    if (type === 'table') {
      tableNo += 1;
      const label = `표 ${tableNo}`;
      const cells = (node.content ?? []).flatMap((row) => row.content ?? []);
      const headers = cells.filter((cell) => cell.type === 'tableHeader');
      if (!headers.length) {
        add('table-no-header', 'error', `${label}: 제목 셀이 없습니다. 표 안에서 "첫 행 제목 셀" 또는 "첫 열 제목 셀"을 켜세요.`, nodeIndex);
      } else if (headers.some((cell) => !textOf(cell).trim())) {
        add('table-empty-header', 'error', `${label}: 비어 있는 제목 셀이 있습니다. 각 열(행)이 무엇인지 입력하세요.`, nodeIndex);
      }
    }

    if (type === 'heading') {
      const level = Number(node.attrs?.level);
      if (!textOf(node).trim()) {
        add('heading-empty', 'error', `빈 ${level === 2 ? '본문 제목' : '소제목'}이 있습니다. 내용을 입력하거나 일반 문단으로 바꾸세요.`, nodeIndex);
      } else if (level === 3 && !seenH2) {
        add('heading-order', 'error', `소제목 "${textOf(node).trim().slice(0, 20)}"이 본문 제목보다 먼저 나옵니다. 본문 제목으로 바꾸거나 앞에 본문 제목을 넣으세요.`, nodeIndex);
      }
      if (level === 2) seenH2 = true;
    }

    const children = node.content ?? [];
    if (children.some((child) => child.type === 'text')) checkLinks(children, index + 1);
    children.forEach(visit);
  };

  root.content.forEach(visit);
  return issues;
};

export const hasBlockingIssues = (issues: ContentIssue[]) => issues.some((issue) => issue.severity === 'error');
