/**
 * 업로드 파일 정책 (F09) — 관리자 화면과 서버가 같은 규칙을 쓴다.
 * 초기 제안: docs/project-notes/first-delivery.md §2 — 최종 허용 목록은 기관 정책에 맞춰 고정한다.
 * 확장자만 믿지 않는다: 실제 백엔드는 파일 내용(시그니처)으로 형식을 다시 확인한다.
 */

export type FileKind = 'image' | 'document';

export const ALLOWED_EXTENSIONS: Record<FileKind, string[]> = {
  image: ['png', 'jpg', 'jpeg', 'webp'],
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
