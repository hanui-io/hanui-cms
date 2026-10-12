/**
 * 변경 기록(M12) 행동 이름·분류 — 서버 기록과 관리자 화면이 같은 값을 쓴다.
 * 기준: docs/project-notes/first-delivery.md F11 (로그인·권한 변경·게시·수정·삭제·복원의 수행자·시각·대상)
 * 비밀번호·임시 비밀번호·토큰은 기록하지 않는다.
 */
export const AUDIT_ACTIONS = {
  login: { label: '로그인', category: 'auth' },
  'login.failed': { label: '로그인 실패', category: 'auth' },
  'login.locked': { label: '로그인 잠김', category: 'auth' },
  'login.inactive': { label: '사용 중지 계정 로그인 시도', category: 'auth' },
  logout: { label: '로그아웃', category: 'auth' },
  'password.change': { label: '내 비밀번호 변경', category: 'account' },
  'account.create': { label: '계정 발급', category: 'account' },
  'account.update': { label: '계정 변경', category: 'account' },
  'account.reset-password': { label: '비밀번호 초기화', category: 'account' },
  'post.create': { label: '게시글 작성', category: 'content' },
  'post.save': { label: '게시글 저장', category: 'content' },
  'post.publish': { label: '게시글 게시', category: 'content' },
  'post.unpublish': { label: '게시글 게시 중단', category: 'content' },
  'post.trash': { label: '게시글 휴지통 이동', category: 'content' },
  'post.restore': { label: '게시글 복원', category: 'content' },
  'page.create': { label: '페이지 추가', category: 'settings' },
  'page.save': { label: '페이지 저장', category: 'content' },
  'page.publish': { label: '페이지 게시', category: 'content' },
  'page.unpublish': { label: '페이지 게시 중단', category: 'content' },
  'page.trash': { label: '페이지 휴지통 이동', category: 'content' },
  'page.restore': { label: '페이지 복원', category: 'content' },
  'file.upload': { label: '파일 업로드', category: 'content' },
  'file.import': { label: '외부 이미지 가져오기', category: 'content' },
  'file.replace': { label: '이미지 교체', category: 'content' },
  'board.create': { label: '게시판 추가', category: 'settings' },
  'board.update': { label: '게시판 수정', category: 'settings' },
  'menu.save': { label: '메뉴 설정 저장', category: 'settings' },
  'settings.save': { label: '사이트 설정 저장', category: 'settings' },
  'site-css.save': { label: '본문 CSS 올리기', category: 'settings' },
  'site-css.restore': { label: '본문 CSS 되돌리기', category: 'settings' },
  'access.denied': { label: '권한 없는 요청', category: 'denied' },
} as const;

export type AuditAction = keyof typeof AUDIT_ACTIONS;

export const AUDIT_CATEGORIES = {
  auth: '로그인',
  account: '계정',
  content: '콘텐츠',
  settings: '설정',
  denied: '권한 거부',
} as const;

export type AuditCategory = keyof typeof AUDIT_CATEGORIES;
