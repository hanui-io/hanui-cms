import type { SiteSettingsInput } from './admin-types';

/**
 * 사이트 설정 검증 (M09) — 화면과 서버가 같은 규칙을 쓴다.
 * mock 서버(Node 타입 제거 실행) 때문에 다른 규칙 파일에서 값을 import하지 않는다 (page-templates.ts 참고).
 * 오류 키: 필드 이름, SNS는 `sns-<i>`.
 */
export const SNS_KINDS = {
  instagram: '인스타그램',
  youtube: '유튜브',
  'sns-x': '엑스(X)',
  facebook: '페이스북',
  blog: '블로그',
} as const;
export type SnsKind = keyof typeof SNS_KINDS;
export const SNS_MAX = 5;
export const IMPORT_DOMAINS_MAX = 10;
/** SNS 주소 최대 길이 */
export const SNS_URL_MAX = 2048;
/** 도메인(예: seoul.go.kr) 또는 IPv4 */
const DOMAIN = /^(?=.{1,253}$)(?:(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}|\d{1,3}(?:\.\d{1,3}){3})$/;

const PHONE = /^[0-9][0-9-]{6,18}[0-9]$/;
const HTTPS_URL = /^https:\/\/[^\s]+$/i;

const LIMITS: Record<'name' | 'address' | 'hours' | 'copyright' | 'identifier', number> = {
  name: 40,
  address: 100,
  hours: 40,
  copyright: 100,
  identifier: 80,
};

export const validateSettings = (input: SiteSettingsInput) => {
  const errors: Record<string, string> = {};
  const required: [keyof SiteSettingsInput, string][] = [
    ['name', '기관명을 입력하세요.'],
    ['address', '주소를 입력하세요.'],
    ['phone', '대표전화를 입력하세요.'],
    ['copyright', '저작권 문구를 입력하세요.'],
  ];
  for (const [key, message] of required) {
    if (!String(input[key] ?? '').trim()) errors[key] = message;
  }
  for (const [key, max] of Object.entries(LIMITS) as [keyof typeof LIMITS, number][]) {
    if (!errors[key] && (input[key] ?? '').trim().length > max) errors[key] = `${max}자 이하로 입력하세요.`;
  }
  for (const key of ['phone', 'fax'] as const) {
    const value = (input[key] ?? '').trim();
    if (value && !PHONE.test(value)) errors[key] = '숫자와 하이픈(-)으로 입력하세요. 예: 000-0000-0000';
  }
  if (input.contentStyle !== 'limited' && input.contentStyle !== 'strict') errors.contentStyle = '본문 style 정책을 선택하세요.';
  const domains = input.imageImportDomains ?? [];
  if (domains.length > IMPORT_DOMAINS_MAX) errors.imageImportDomains = `가져올 도메인은 ${IMPORT_DOMAINS_MAX}개까지 등록할 수 있습니다.`;
  else {
    const bad = domains.find((d) => !DOMAIN.test(d));
    if (bad !== undefined) errors.imageImportDomains = `도메인 형식이 아닙니다: ${bad || '(빈 값)'}. 예: seoul.go.kr (https://·경로 없이)`;
  }
  if (input.sns.length > SNS_MAX) errors.sns = `SNS는 ${SNS_MAX}개까지 등록할 수 있습니다.`;
  input.sns.forEach((sns, i) => {
    if (!(sns.kind in SNS_KINDS)) errors[`sns-${i}`] = 'SNS 종류를 선택하세요.';
    else if (sns.url.trim().length > SNS_URL_MAX) errors[`sns-${i}`] = `주소는 ${SNS_URL_MAX}자 이하로 입력하세요.`;
    else if (!HTTPS_URL.test(sns.url.trim())) errors[`sns-${i}`] = 'https://로 시작하는 주소를 입력하세요.';
  });
  // 비밀번호 변경 주기 (계약 1.1.0) — 빼면 지금 값 유지
  if (input.passwordMaxAgeDays !== undefined && !(Number.isInteger(input.passwordMaxAgeDays) && input.passwordMaxAgeDays >= 0 && input.passwordMaxAgeDays <= 365)) {
    errors.passwordMaxAgeDays = '0~365일 사이로 입력하세요(0이면 주기 없음).';
  }
  if (input.passwordExpiryAction !== undefined && input.passwordExpiryAction !== 'notice' && input.passwordExpiryAction !== 'force') {
    errors.passwordExpiryAction = '안내 또는 강제를 선택하세요.';
  }
  return errors;
};
