/**
 * 계정·비밀번호 규칙 (M01·M11·M13) — 화면과 서버가 같은 규칙을 쓴다.
 * mock 서버(Node 타입 제거 실행) 때문에 다른 규칙 파일에서 값을 import하지 않는다 (page-templates.ts 참고).
 *
 * 비밀번호: 영문·숫자·특수문자 중 2종류 이상 10자 이상, 또는 3종류 이상 8자 이상. 아이디·현재 비밀번호와 같으면 안 된다.
 * (기관 보안 지침이 따로 있으면 그 기준으로 바꾼다)
 */
export const USERNAME_PATTERN = /^[a-z][a-z0-9]{3,19}$/;
export const ACCOUNT_NAME_MAX = 20;
export const PASSWORD_MAX = 64;

export const PASSWORD_RULE_TEXT = '영문·숫자·특수문자 중 2종류 이상 10자 이상, 또는 3종류 이상 8자 이상';

const kindsOf = (password: string) =>
  [/[a-zA-Z]/, /[0-9]/, /[^a-zA-Z0-9\s]/].filter((pattern) => pattern.test(password)).length;

/** 비밀번호 규칙 위반이면 안내 문구, 괜찮으면 null */
export const checkPassword = (password: string, context: { username?: string; current?: string } = {}): string | null => {
  if (!password) return '새 비밀번호를 입력하세요.';
  if (/\s/.test(password)) return '비밀번호에 공백을 쓸 수 없습니다.';
  if (password.length > PASSWORD_MAX) return `비밀번호는 ${PASSWORD_MAX}자 이하로 입력하세요.`;
  const kinds = kindsOf(password);
  const ok = (kinds >= 2 && password.length >= 10) || (kinds >= 3 && password.length >= 8);
  if (!ok) return `${PASSWORD_RULE_TEXT}으로 입력하세요.`;
  if (context.username && password.toLowerCase().includes(context.username.toLowerCase())) return '비밀번호에 아이디를 넣을 수 없습니다.';
  if (context.current && password === context.current) return '현재 비밀번호와 다른 비밀번호를 입력하세요.';
  return null;
};

/** 계정 발급·수정 입력 검증. 오류 키: username·name·role */
export const validateAccount = (input: { username?: string; name: string; role: string }, mode: 'create' | 'update') => {
  const errors: Record<string, string> = {};
  if (mode === 'create') {
    const username = (input.username ?? '').trim();
    if (!username) errors.username = '아이디를 입력하세요.';
    else if (!USERNAME_PATTERN.test(username)) errors.username = '영문 소문자로 시작하는 영문 소문자·숫자 4~20자로 입력하세요.';
  }
  const name = input.name.trim();
  if (!name) errors.name = '이름을 입력하세요.';
  else if (name.length > ACCOUNT_NAME_MAX) errors.name = `이름은 ${ACCOUNT_NAME_MAX}자 이하로 입력하세요.`;
  if (input.role !== 'admin' && input.role !== 'editor') errors.role = '역할을 선택하세요.';
  return errors;
};
