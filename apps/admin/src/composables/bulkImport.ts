import { PAGE_TITLE_MAX, normalizePagePath, validatePageCreate } from '@hanui-cms/api';
import type { ParsedHtmlFile } from './htmlFile';

/**
 * HTML 여러 개 한 번에 가져오기 — 퍼블리싱 결과(페이지마다 HTML 파일)를 고정 페이지 초안으로 만든다.
 * 파일마다 본문 영역만 가져오고(htmlFile), 제목·주소를 제안한다. 담당자가 표에서 고친 뒤 가져온다.
 */
export const BULK_MAX = 50;
/** 입력 요소가 이만큼 있으면 게시판·예약·회원 같은 기능 화면으로 보고 기본으로 빼 둔다 */
export const FORM_SCREEN_MIN = 3;

/** 제목 제안 — data-cms-title → <title>의 사이트 이름 앞부분 → 본문 첫 제목 → 파일 이름 */
export const suggestTitle = (file: ParsedHtmlFile, fileName: string) => {
  const fromDoc = file.docTitle?.split(/\s*[:|]\s*|\s+[-–—]\s+/)[0]?.trim();
  const title = file.title || fromDoc || file.firstHeading || fileName.replace(/\.html?$/i, '');
  return title.slice(0, PAGE_TITLE_MAX);
};

/** 주소 제안 — 앞 경로 + 파일 이름(영문 소문자·숫자·하이픈으로) */
export const suggestPath = (fileName: string, prefix = '') => {
  const base = fileName
    .replace(/\.html?$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const head = normalizePagePath(prefix);
  return normalizePagePath([head, base || 'page'].filter(Boolean).join('/'));
};

export interface BulkRow {
  fileName: string;
  /** 폴더째 골랐으면 상대 경로 */
  filePath: string;
  parsed: ParsedHtmlFile;
  title: string;
  path: string;
  include: boolean;
  /** 기본으로 빼 둔 이유 등 알림 */
  notes: string[];
}

export const toBulkRow = (fileName: string, filePath: string, parsed: ParsedHtmlFile, prefix = ''): BulkRow => {
  const notes: string[] = [];
  let include = true;
  if (parsed.formCount >= FORM_SCREEN_MIN) {
    include = false;
    notes.push(`입력 요소 ${parsed.formCount}개 — 게시판·예약·회원 같은 기능 화면으로 보입니다(입력 요소는 저장할 때 지워짐). 게시판은 게시판관리에서 만드세요.`);
  } else if (parsed.formCount > 0) {
    notes.push(`입력 요소 ${parsed.formCount}개는 저장할 때 지워집니다.`);
  }
  if (parsed.region === 'body') {
    include = false;
    notes.push('본문 영역(data-cms-body·.contents·main 등)을 찾지 못했습니다 — 헤더·메뉴·푸터가 섞일 수 있습니다.');
  }
  if (!parsed.html.trim()) {
    include = false;
    notes.push('본문이 비어 있습니다.');
  }
  return { fileName, filePath, parsed, title: suggestTitle(parsed, fileName), path: suggestPath(fileName, prefix), include, notes };
};

/** 가져오기 전 검사 — 행마다 오류 (주소 형식·사이트 예약 주소·제목, 기존 페이지·표 안 중복 주소) */
export const validateBulkRows = (rows: BulkRow[], existingPaths: Set<string>) => {
  const errors: Record<number, string> = {};
  const seen = new Map<string, number>();
  rows.forEach((row, i) => {
    if (!row.include) return;
    const e = validatePageCreate({ path: row.path, title: row.title, template: 'basic' });
    const path = normalizePagePath(row.path);
    if (e.path || e.title) errors[i] = (e.path ?? e.title)!;
    else if (existingPaths.has(path)) errors[i] = '이미 있는 페이지 주소입니다. 다른 주소를 쓰거나 이 파일을 빼세요.';
    else if (seen.has(path)) errors[i] = `${seen.get(path)! + 1}번째 파일과 주소가 같습니다.`;
    seen.set(path, i);
  });
  return errors;
};
