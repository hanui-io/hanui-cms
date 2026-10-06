/**
 * 업로드 파일 정책 (F09) — 관리자 화면과 서버가 같은 규칙을 쓴다.
 * 초기 제안: docs/project-notes/first-delivery.md §2 — 최종 허용 목록은 기관 정책에 맞춰 고정한다.
 * 확장자만 믿지 않는다: 실제 백엔드는 파일 내용(시그니처)으로 형식을 다시 확인한다.
 */

export type FileKind = 'image' | 'document';

export const ALLOWED_EXTENSIONS: Record<FileKind, string[]> = {
  image: ['png', 'jpg', 'jpeg', 'webp', 'gif'],
  document: ['pdf', 'hwp', 'hwpx', 'docx', 'xlsx'],
};

/** 파일 하나의 최대 크기 (20MB) */
export const MAX_FILE_SIZE = 20 * 1024 * 1024;

/** input accept 값 (예: ".png,.jpg,…") */
export const acceptOf = (...kinds: FileKind[]) =>
  kinds.flatMap((kind) => ALLOWED_EXTENSIONS[kind].map((ext) => `.${ext}`)).join(',');

export const extensionOf = (name: string) => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
};

export const fileKindOf = (name: string): FileKind | null => {
  const ext = extensionOf(name);
  return (Object.keys(ALLOWED_EXTENSIONS) as FileKind[]).find((kind) => ALLOWED_EXTENSIONS[kind].includes(ext)) ?? null;
};

/** 허용하지 않는 파일이면 안내 문구, 괜찮으면 null */
export const checkFile = (name: string, size: number, kinds: FileKind[] = ['image', 'document']): string | null => {
  const kind = fileKindOf(name);
  if (!kind || !kinds.includes(kind)) {
    return `등록할 수 없는 파일 형식입니다. ${kinds.flatMap((k) => ALLOWED_EXTENSIONS[k]).join(', ')} 형식만 등록할 수 있습니다.`;
  }
  if (size <= 0) return '빈 파일은 등록할 수 없습니다.';
  if (size > MAX_FILE_SIZE) return '파일 하나는 20MB 이하만 등록할 수 있습니다.';
  return null;
};

/**
 * 파일 내용(시그니처) 확인 — 확장자만 바꾼 파일(예: 실행 파일을 .pdf로)을 거른다.
 * PNG·JPEG·WebP·GIF·PDF는 고유 머리 바이트, HWP(5.0)는 OLE 복합 문서, HWPX·DOCX·XLSX는 ZIP 머리를 본다.
 * (ZIP 안의 실제 구성까지는 보지 않는다 — 실제 백엔드는 문서 형식 검사 라이브러리로 더 확인한다)
 */
const SIGNATURES: Record<string, (b: Uint8Array) => boolean> = {
  png: (b) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v),
  jpg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  jpeg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  webp: (b) => String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP',
  gif: (b) => ['GIF87a', 'GIF89a'].includes(String.fromCharCode(...b.slice(0, 6))),
  pdf: (b) => String.fromCharCode(...b.slice(0, 5)) === '%PDF-',
  hwp: (b) => [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].every((v, i) => b[i] === v),
  hwpx: (b) => b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04,
  docx: (b) => b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04,
  xlsx: (b) => b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04,
};

/** 내용이 확장자와 맞지 않으면 안내 문구, 맞으면 null */
export const checkSignature = (name: string, head: Uint8Array): string | null => {
  const ext = extensionOf(name);
  const matches = SIGNATURES[ext];
  if (!matches) return '등록할 수 없는 파일 형식입니다.';
  return matches(head) ? null : `파일 내용이 ${ext.toUpperCase()} 형식이 아닙니다. 확장자만 바꾼 파일은 올릴 수 없습니다.`;
};
