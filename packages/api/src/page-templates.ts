import type { PageContent } from './admin-types';

/**
 * 고정 페이지 템플릿 (F03) — 템플릿(구조)은 개발자가 코드로 정하고, 담당자는 템플릿이 허용한 칸만 편집한다.
 * 페이지 추가는 기관 관리자가 한다(decisions.md 2026-10-06 · CMS에서 페이지 추가) — 새 페이지는 일반 페이지만.
 * 기준: docs/project-notes/sitemap-and-permissions.md (P02~P04·P08, M05)
 * 화면과 서버가 같은 정의·검증을 쓴다.
 *
 * mock 서버(Node 타입 제거 실행)는 확장자 없는 값 import를 풀지 못해 다른 규칙 파일을 import하지 않는다.
 * 제목 길이·빈 본문 판정은 게시글(post-validation)과 같아야 한다 — 테스트로 확인한다.
 */
export type PageTemplate = 'basic' | 'location' | 'business-index';

export interface PageField {
  key: string;
  label: string;
  hint?: string;
  required?: boolean;
  kind: 'text' | 'tel' | 'url';
}

export interface PageTemplateDef {
  label: string;
  /** 본문 외에 편집하는 칸 */
  fields: PageField[];
  /** 게시할 때 본문 필수 여부 */
  bodyRequired: boolean;
  /** 본문 칸 이름 */
  bodyLabel: string;
  description: string;
}

export const PAGE_TEMPLATES: Record<PageTemplate, PageTemplateDef> = {
  basic: {
    label: '일반 페이지',
    fields: [],
    bodyRequired: true,
    bodyLabel: '본문',
    description: '제목과 본문으로 구성됩니다.',
  },
  location: {
    label: '오시는 길',
    fields: [
      { key: 'address', label: '주소', required: true, kind: 'text', hint: '예: (00000) 가상시 예시로 123' },
      { key: 'phone', label: '대표전화', kind: 'tel', hint: '예: 000-0000-0000' },
      {
        key: 'mapUrl',
        label: '지도 링크',
        kind: 'url',
        hint: '지도 서비스에서 복사한 장소 주소 (https://로 시작). 방문자에게 새 창으로 열립니다.',
      },
    ],
    bodyRequired: false,
    bodyLabel: '교통 안내',
    description: '주소·대표전화·지도 링크와 교통 안내 본문으로 구성됩니다.',
  },
  'business-index': {
    label: '사업 목록',
    fields: [],
    bodyRequired: false,
    bodyLabel: '소개 문구',
    description: '소개 문구 아래에 게시 중인 하위 사업 페이지 목록이 자동으로 나옵니다.',
  },
};

/** 제목 최대 길이 (게시글 POST_TITLE_MAX와 같다) */
export const PAGE_TITLE_MAX = 200;

/** 본문이 비었는지 (게시글 isEmptyBody와 같다) */
const isEmptyBody = (html: string) =>
  // 이미지·표가 있으면 글자가 없어도 내용이 있는 본문이다 (포스터 한 장짜리 공지 등 — 대체텍스트는 게시 전 검사가 확인)
  !/<(img|table)\b/i.test(html) && html.replace(/<[^>]+>/g, '').replace(/&nbsp;|\s/g, '') === '';

/** 받침에 따라 목적격 조사(을/를)를 붙인다 — "주소를", "본문을" */
const withObject = (word: string) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return `${word}을(를)`;
  return `${word}${code % 28 === 0 ? '를' : '을'}`;
};

const PHONE = /^[0-9][0-9-]{6,18}[0-9]$/;
/** 템플릿 칸 하나의 최대 길이 */
export const PAGE_FIELD_MAX = 500;
const HTTP_URL = /^https?:\/\/[^\s]+$/i;

/**
 * 페이지 검증. mode:
 * - draft: 제목만 확인, 입력한 칸은 형식 확인
 * - publish: 템플릿 필수 칸·본문 필수 여부까지 확인
 */
export const validatePage = (input: Partial<PageContent>, template: PageTemplate, mode: 'draft' | 'publish') => {
  const def = PAGE_TEMPLATES[template];
  const errors: Record<string, string> = {};
  const title = (input.title ?? '').trim();
  if (!title) errors.title = '제목을 입력하세요.';
  else if (title.length > PAGE_TITLE_MAX) errors.title = `제목은 ${PAGE_TITLE_MAX}자 이하로 입력하세요.`;

  const fields = input.fields ?? {};
  for (const field of def.fields) {
    const value = (fields[field.key] ?? '').trim();
    if (!value) {
      if (mode === 'publish' && field.required) errors[field.key] = `${withObject(field.label)} 입력하세요.`;
      continue;
    }
    if (value.length > PAGE_FIELD_MAX) {
      errors[field.key] = `${PAGE_FIELD_MAX}자 이하로 입력하세요.`;
      continue;
    }
    if (field.kind === 'tel' && !PHONE.test(value)) errors[field.key] = '숫자와 하이픈(-)으로 입력하세요. 예: 000-0000-0000';
    if (field.kind === 'url' && !HTTP_URL.test(value)) errors[field.key] = 'http:// 또는 https://로 시작하는 주소를 입력하세요.';
  }

  if (mode === 'publish' && def.bodyRequired && isEmptyBody(input.bodyHtml ?? '')) {
    errors.body = `${withObject(def.bodyLabel)} 입력하세요.`;
  }
  return errors;
};

// ---------------- 페이지 추가 (기관 관리자)

/** 새로 만들 수 있는 템플릿 — 오시는 길·사업 목록은 납품 때 개발자가 구성한다 */
export const NEW_PAGE_TEMPLATES: PageTemplate[] = ['basic'];
export const PAGE_PATH_MAX = 100;
/** 공개 사이트가 이미 쓰는 첫 단계 주소 — 페이지 주소로 쓸 수 없다 */
export const RESERVED_PAGE_ROOTS = ['board', 'sitemap', 'files', 'api', 'admin', 'login', 'search', '_nuxt', '__nuxt_error'];
/** 영문 소문자·숫자·하이픈 조각을 /로 3단계까지 (예: about/history, color) */
const PAGE_PATH = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?){0,2}$/;

export interface PageCreateInput {
  path: string;
  title: string;
  template: PageTemplate;
}

/** 입력한 주소 정리 — 앞뒤 공백·슬래시, 대문자 */
export const normalizePagePath = (path: string) => path.trim().toLowerCase().replace(/^\/+|\/+$/g, '');

/** 페이지 추가 검증 (주소 중복은 서버가 확인) */
export const validatePageCreate = (input: PageCreateInput) => {
  const errors: Record<string, string> = {};
  const path = normalizePagePath(input.path ?? '');
  if (!path) errors.path = '주소를 입력하세요.';
  else if (path.length > PAGE_PATH_MAX) errors.path = `주소는 ${PAGE_PATH_MAX}자 이하로 입력하세요.`;
  else if (!PAGE_PATH.test(path)) errors.path = '영문 소문자·숫자·하이픈(-)으로, 단계는 /로 나눠 3단계까지 입력하세요. 예: about/history';
  else if (RESERVED_PAGE_ROOTS.includes(path.split('/')[0]!)) errors.path = `"${path.split('/')[0]}"(으)로 시작하는 주소는 사이트가 이미 쓰고 있습니다. 다른 주소를 쓰세요.`;
  const title = (input.title ?? '').trim();
  if (!title) errors.title = '제목을 입력하세요.';
  else if (title.length > PAGE_TITLE_MAX) errors.title = `${PAGE_TITLE_MAX}자 이하로 입력하세요.`;
  if (!NEW_PAGE_TEMPLATES.includes(input.template)) errors.template = '구성을 선택하세요.';
  return errors;
};
