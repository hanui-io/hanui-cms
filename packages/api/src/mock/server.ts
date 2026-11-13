/**
 * 개발용 mock API 서버 — 공개·관리자 API 계약(src/types.ts, src/admin-types.ts)을 흉내 낸다. 백엔드(전자정부 v5)로 대체된다.
 * 실행: pnpm mock  (Node 22.6+ 타입 제거 실행)  → http://localhost:4010
 * 데이터는 메모리에만 있어 서버를 다시 켜면 처음 상태로 돌아간다.
 * mock 데이터로 확인한 화면은 납품 완료로 보지 않는다.
 *
 * 개발용 계정 (mock 전용 — 실제 계정이 아니다)
 *   admin  / admin1234!   기관 관리자
 *   editor / editor1234!  콘텐츠 담당자
 * 비밀번호는 scrypt 해시로만 둔다. 토큰 "mock-<id>-<세션 버전>" — 비밀번호 초기화·변경·비활성화 때 세션 버전을 올려 기존 세션을 끊는다.
 *
 * 게시글은 편집본(draft)과 공개본(published)을 따로 둔다 — 공개 API는 공개본만, 관리자 API는 편집본을 다룬다.
 * 파일(/files/:id)은 게시 중인 공개본이 쓰는 것만 방문자에게 열린다. 그 밖의 파일은 로그인 때 받은
 * mock 쿠키(HttpOnly)가 있어야 열린다 — 실제 백엔드는 세션 쿠키로 같은 규칙을 적용한다.
 * 본문은 HTML이 원본이다. 저장할 때 허용 목록(html-policy.ts)으로 정리하고, 게시할 때 HTML을 검사한다(content-check.ts).
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomInt, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { Readable } from 'node:stream';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Attachment, PageResult, PublicMenuNode, PublicPage, PublicSite, PublicPostDetail, PublicPostSummary } from '../types.ts';
import type {
  AdminBoard,
  AdminBoardInput,
  AdminAccount,
  AdminRole,
  AuditEvent,
  AdminSiteSettings,
  SiteSettingsInput,
  AdminSiteCss,
  SiteCssInput,
  SiteCssHistoryItem,
  SiteImage,
  AdminMenuGroup,
  AdminMenuItem,
  MenuTargetInfo,
  AdminPage,
  AdminPageSummary,
  PageContent,
  AdminPost,
  AdminPostSummary,
  AdminRecentPost,
  AdminUser,
  PostContent,
  PostStatus,
} from '../admin-types.ts';
import { normalizeBoardInput, validateBoardInput } from '../board-validation.ts';
import { validatePost } from '../post-validation.ts';
import { MAX_FILE_SIZE, checkFile, checkSignature, extensionOf } from '../file-policy.ts';
import { checkContent, hasBlockingIssues } from '../content-check.ts';
import { relativeFileUrls, sanitizeHtml } from '../html-policy.ts';
import { sameBodyHtml } from '../body-compare.ts';
import { parseHTML } from 'linkedom';
import { PAGE_TEMPLATES, normalizePagePath, validatePage, validatePageCreate, type PageTemplate } from '../page-templates.ts';
import { pageSeed } from './page-seed.ts';
import { menuSeed } from './menu-seed.ts';
import { validateMenu } from '../menu-validation.ts';
import { SNS_KINDS, validateSettings, type SnsKind } from '../settings-validation.ts';
import { checkPassword, validateAccount } from '../account-policy.ts';
import { AUDIT_ACTIONS, AUDIT_CATEGORIES, type AuditAction, type AuditCategory } from '../audit-labels.ts';
import { SITE_CSS_MAX_BYTES, SITE_CSS_MAX_FILES, SITE_CSS_REM_RANGE, SITE_CSS_WRAPPER_PATTERN, convertSiteCss, type SiteCssResult } from '../site-css.ts';

const PORT = Number(process.env.MOCK_PORT ?? 4010);

// ---- 파일로 저장 (개발용) — MOCK_DATA_DIR가 있으면 바뀐 내용을 state.json·files/에 저장하고 켤 때 불러온다.
// `pnpm mock`은 packages/api/.mock-data를 쓴다(git 제외). 처음 상태로: `pnpm mock:reset`. 계약 테스트는 저장하지 않는다(설정 없음).
// 실제 백엔드는 DB에 저장하므로 이 기능이 필요 없다.
const DATA_DIR = process.env.MOCK_DATA_DIR ? join(process.cwd(), process.env.MOCK_DATA_DIR) : null;
const FILES_DIR = DATA_DIR ? join(DATA_DIR, 'files') : null;
if (FILES_DIR) mkdirSync(FILES_DIR, { recursive: true });
/** 올린 파일의 내용은 바로 디스크에 (state.json에는 정보만) */
const persistFile = (file: { id: string; data: Buffer }, overwrite = false) => {
  if (!FILES_DIR) return;
  const target = join(FILES_DIR, file.id);
  if (overwrite || !existsSync(target)) writeFileSync(target, file.data);
};

// ---------------------------------------------------------------- 데이터

interface MockPost {
  id: number;
  board: string;
  status: PostStatus;
  /** 편집본 */
  draft: PostContent;
  /** 공개본 (한 번도 게시하지 않았으면 null) */
  published: (PostContent & { publishedAt: string }) | null;
  version: number;
  updatedAt: string;
  updatedBy: string;
}

// ---- 계정 (M11). 비밀번호는 해시로만 둔다
interface MockUser {
  id: number;
  username: string;
  name: string;
  role: AdminRole;
  active: boolean;
  mustChangePassword: boolean;
  salt: string;
  hash: string;
  /** 올리면 기존 토큰이 모두 무효 */
  sessionVersion: number;
  lastLoginAt?: string;
  createdAt: string;
  version: number;
}

const hashPassword = (password: string, salt: string) => scryptSync(password, salt, 32).toString('hex');
const verifyPassword = (user: MockUser, password: string) =>
  timingSafeEqual(Buffer.from(hashPassword(password, user.salt), 'hex'), Buffer.from(user.hash, 'hex'));
const setPassword = (user: MockUser, password: string) => {
  user.salt = randomUUID();
  user.hash = hashPassword(password, user.salt);
};

/** 임시 비밀번호 — 비밀번호 규칙(3종류 8자 이상)을 만족하고 헷갈리는 글자(0·O·l·1)를 뺀다 */
const temporaryPassword = () => {
  const pick = (chars: string, n: number) => Array.from({ length: n }, () => chars[randomInt(chars.length)]).join('');
  const raw = pick('abcdefghjkmnpqrstuvwxyz', 4) + pick('ABCDEFGHJKLMNPQRSTUVWXYZ', 3) + pick('23456789', 3) + pick('!@#$%', 2);
  return raw
    .split('')
    .sort(() => randomInt(3) - 1)
    .join('');
};

const makeUser = (id: number, username: string, password: string, name: string, role: AdminRole): MockUser => {
  const user: MockUser = {
    id,
    username,
    name,
    role,
    active: true,
    mustChangePassword: false,
    salt: '',
    hash: '',
    sessionVersion: 1,
    createdAt: '2026-09-01T00:00:00.000Z',
    version: 1,
  };
  setPassword(user, password);
  return user;
};

const users: MockUser[] = [makeUser(1, 'admin', 'admin1234!', '김관리', 'admin'), makeUser(2, 'editor', 'editor1234!', '이담당', 'editor')];
let userSeq = 3;
const LOGIN_MAX_FAILURES = 5;
/** 로그인 실패·잠금 — 입력한 아이디 기준 (없는 아이디도 같은 규칙) */
const loginTries = new Map<string, { count: number; lockedUntil: number; lastAt: number }>();
/** 없는 아이디에도 같은 해시 계산을 하기 위한 가짜 계정 */
const DUMMY_USER = makeUser(0, '__dummy__', randomUUID(), '', 'editor');
const LOCK_MINUTES = 10;

/** 로그인 유지 시간(초) — 실제 백엔드 기본 30분과 같게. 만료 전 안내 화면을 빨리 보려면 MOCK_SESSION_TIMEOUT_SECONDS(예: 130) */
const SESSION_TIMEOUT_SECONDS = Number(process.env.MOCK_SESSION_TIMEOUT_SECONDS) || 1800;
const toSessionUser = (u: MockUser): AdminUser => ({
  id: u.id,
  username: u.username,
  name: u.name,
  role: u.role,
  ...(u.mustChangePassword ? { mustChangePassword: true } : {}),
  sessionTimeoutSeconds: SESSION_TIMEOUT_SECONDS,
});
const toAccount = (u: MockUser): AdminAccount => ({
  id: u.id,
  username: u.username,
  name: u.name,
  role: u.role,
  active: u.active,
  mustChangePassword: u.mustChangePassword,
  ...(u.lastLoginAt ? { lastLoginAt: u.lastLoginAt } : {}),
  createdAt: u.createdAt,
  version: u.version,
});
const tokenOf = (u: MockUser) => `mock-${u.id}-${u.sessionVersion}`;

const boards: Omit<AdminBoard, 'postCount'>[] = [
  { key: 'notices', name: '공지사항', listSize: 10, listType: 'list', categories: ['일반', '채용', '입찰'], createdAt: '2026-09-01T00:00:00.000Z' },
  { key: 'resources', name: '자료실', listSize: 10, listType: 'list', categories: [], createdAt: '2026-09-01T00:00:00.000Z' },
  // 갤러리형 목록 확인용 — 글마다 이미지 첨부가 있어 썸네일이 보인다
  { key: 'photos', name: '사진으로 보는 소식', listSize: 15, listType: 'gallery', categories: [], createdAt: '2026-09-01T00:00:00.000Z' },
];

const titles: Record<string, string[]> = {
  notices: [
    '2026년 하반기 민원 안내',
    '홈페이지 점검에 따른 서비스 일시 중단 안내',
    '개인정보 처리방침 개정 안내',
    '추석 연휴 운영시간 변경 안내',
    '2026 사업 안내',
    '청사 주차장 공사 안내',
    '정보공개 청구 방법 안내',
    '채용 서류전형 합격자 발표',
  ],
  resources: ['2026 사업 안내서', '민원 서식 모음', '연간 업무계획', '기관 소개 자료'],
  photos: ['가을 문화한마당', '어린이 도서관 개관식', '청사 주변 환경정비', '겨울철 제설 대비 훈련', '주민 간담회'],
};

// ---- 파일 저장소 (메모리)
interface StoredFile extends Attachment {
  data: Buffer;
}
const files = new Map<string, StoredFile>();
const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  pdf: 'application/pdf',
  hwp: 'application/x-hwp',
  hwpx: 'application/haansofthwpx',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
/** 파일 주소는 사이트 기준 상대 주소 — 리버스 프록시 아래 같은 도메인(/files/*는 /api 밖)에서 연다. 도메인이 바뀌어도 본문 주소가 깨지지 않게 (계약 독립 검토 B1) */
const fileUrl = (id: string) => `/files/${id}`;
const toAttachment = ({ data: _d, ...file }: StoredFile): Attachment => file;
/** 파일 이름만 (브라우저 폴더 고르기는 "폴더/하위/파일"로 보낸다) */
const baseName = (name: string) => name.split(/[\\/]/).pop() || name;
const storeFile = (id: string, rawName: string, data: Buffer, size = data.length): Attachment => {
  const name = baseName(rawName);
  const file: StoredFile = { id, name, size, mimeType: MIME[extensionOf(name)] ?? 'application/octet-stream', url: fileUrl(id), data };
  files.set(id, file);
  persistFile(file);
  return toAttachment(file);
};
const MAX_ATTACHMENTS = 10;

const makeAttachments = (id: number): Attachment[] =>
  id % 3 === 0
    ? [
        storeFile(`f${id}-1`, `안내문_${id}.pdf`, Buffer.from('mock pdf'), 240 * 1024),
        storeFile(`f${id}-2`, `신청서_${id}.hwp`, Buffer.from('mock hwp'), 17 * 1024),
      ]
    : [];

// 갤러리 썸네일 확인용 16×16 단색 PNG — 실제 사진을 담지 않고도 비율·잘림·빈 자리를 볼 수 있다
const THUMB_PNG = [
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR42mNQzftCEmIY1TCqYfhqAAAPGocQigfm7AAAAABJRU5ErkJggg==',
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFUlEQVR42mNg6EokDY1qGNUwfDUAAI8Z6wF14UlAAAAAAElFTkSuQmCC',
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR42mPIrWgiCTGMahjVMHw1AADGO2cQCQYltwAAAABJRU5ErkJggg==',
];

/**
 * 갤러리 게시판 첨부 — 넷 중 셋에만 이미지를 둔다.
 * 이미지가 없는 글은 썸네일 자리를 빈 칸으로 두는 동작을 개발 중에도 보게 하려는 것이다.
 * 첫 번째가 pdf인 글을 섞어, 썸네일이 "첨부 첫 장"이 아니라 "첫 이미지"임을 확인한다.
 */
const makePhotoAttachments = (id: number, index: number): Attachment[] => {
  if (index % 4 === 3) return [storeFile(`g${id}-1`, `행사계획_${id}.pdf`, Buffer.from('mock pdf'), 120 * 1024)];
  const image = storeFile(`g${id}-img`, `사진_${id}.png`, Buffer.from(THUMB_PNG[index % THUMB_PNG.length]!, 'base64'));
  return index % 4 === 1
    ? [storeFile(`g${id}-doc`, `참가안내_${id}.pdf`, Buffer.from('mock pdf'), 80 * 1024), image]
    : [image];
};

const sampleHtml = (title: string) =>
  `<h3>안내 개요</h3><p>${title}에 관한 내용을 알려드립니다. 자세한 사항은 아래를 확인해 주시기 바랍니다.</p>` +
  `<ul><li><p>대상: 기관 누리집 이용자</p></li><li><p>기간: 2026년 10월 1일 ~ 10월 31일</p></li></ul>` +
  `<h3>문의</h3><p>담당 부서로 연락해 주시기 바랍니다.</p>`;

const posts: MockPost[] = [];
let seq = 1;
for (const board of Object.keys(titles)) {
  const count = board === 'notices' ? 24 : 6;
  for (let i = 0; i < count; i++) {
    const list = titles[board]!;
    const base = list[i % list.length]!;
    const date = new Date(Date.UTC(2026, 8, 28 - i, 1)).toISOString();
    const content: PostContent = {
      title: i < list.length ? base : `${base} (${Math.floor(i / list.length) + 1})`,
      category: board === 'notices' ? ['일반', '채용', '입찰'][i % 3] : undefined,
      pinned: board === 'notices' && i === 4, // "2026 사업 안내"를 상단고정 예시로
      bodyHtml: sampleHtml(base),
      attachments: board === 'photos' ? makePhotoAttachments(seq, i) : makeAttachments(seq),
    };
    posts.push({
      id: seq,
      board,
      status: 'published',
      draft: { ...content },
      published: { ...content, publishedAt: date },
      version: 1,
      updatedAt: date,
      updatedBy: '이담당',
    });
    seq++;
  }
}

// ---- 고정 페이지 (개발자가 납품 때 구성 — 주소·템플릿·보호 여부는 담당자가 바꾸지 않는다)
interface MockPage {
  id: number;
  path: string;
  template: PageTemplate;
  protected: boolean;
  status: PostStatus;
  draft: PageContent;
  published: (PageContent & { publishedAt: string }) | null;
  version: number;
  updatedAt: string;
  updatedBy: string;
}


const pages: MockPage[] = pageSeed.map((seed, i) => {
  const content: PageContent = { title: seed.title, bodyHtml: seed.html, attachments: [], fields: seed.fields ?? {} };
  const date = new Date(Date.UTC(2026, 8, 1 + i, 1)).toISOString();
  return {
    id: i + 1,
    path: seed.path,
    template: seed.template,
    protected: seed.protected,
    status: seed.draftOnly ? 'draft' : 'published',
    draft: { ...content, fields: { ...content.fields } },
    published: seed.draftOnly ? null : { ...content, publishedAt: date },
    version: 1,
    updatedAt: date,
    updatedBy: '김관리',
  };
});

/** 태그 사이 공백(코드 정리의 줄 나눔·들여쓰기)만 다르면 같은 본문으로 본다 */
const sameBody = sameBodyHtml;

const samePage = (a: PageContent, b: PageContent) =>
  a.title === b.title &&
  sameBody(a.bodyHtml, b.bodyHtml) &&
  a.attachments.map((f) => f.id).join(',') === b.attachments.map((f) => f.id).join(',') &&
  JSON.stringify(a.fields) === JSON.stringify(b.fields);

const toAdminPage = (p: MockPage): AdminPage => ({
  id: p.id,
  path: p.path,
  template: p.template,
  protected: p.protected,
  ...p.draft,
  status: p.status,
  hasUnpublishedChanges: p.status === 'published' && !!p.published && !samePage(p.draft, p.published),
  version: p.version,
  updatedAt: p.updatedAt,
  updatedBy: p.updatedBy,
  publishedAt: p.published?.publishedAt,
});

/**
 * 페이지가 속한 메뉴 분류 — 페이지 자신이 메뉴에 연결돼 있으면 그 분류, 아니면 가장 가까운 상위 페이지의 분류
 * (business/startup은 메뉴에 없어도 사업 목록(business)의 분류). 어디에도 없으면 null.
 */
const menuGroupOf = (path: string): AdminPageSummary['menuGroup'] => {
  const parts = path.split('/');
  for (let n = parts.length; n > 0; n--) {
    const candidate = parts.slice(0, n).join('/');
    if (n < parts.length && !pages.some((p) => p.path === candidate)) continue;
    const index = menu.groups.findIndex((g) => g.items.some((i) => i.target.kind === 'page' && i.target.path === candidate));
    if (index >= 0) return { id: menu.groups[index]!.id, label: menu.groups[index]!.label, order: index };
  }
  return null;
};

const toPageSummary = (p: MockPage): AdminPageSummary => {
  const { id, path, title, template, protected: isProtected, status, hasUnpublishedChanges, version, updatedAt, updatedBy } = toAdminPage(p);
  return { id, path, title, template, protected: isProtected, status, hasUnpublishedChanges, version, updatedAt, updatedBy, menuGroup: menuGroupOf(path) };
};

const isLivePage = (p: MockPage) => p.status === 'published' && !!p.published;

const toPublicPage = (p: MockPage, content: PageContent, updatedAt: string): PublicPage => ({
  path: p.path,
  title: content.title,
  template: p.template,
  bodyHtml: content.bodyHtml,
  fields: content.fields,
  attachments: content.attachments,
  updatedAt,
  // 바로 아래 단계의 게시 중인 페이지만
  children: pages
    .filter((c) => isLivePage(c) && c.path.startsWith(`${p.path}/`) && !c.path.slice(p.path.length + 1).includes('/'))
    .sort((a, b) => a.id - b.id)
    .map((c) => ({ path: c.path, title: c.published!.title })),
});

// ---- 메뉴 (M10). 분류는 납품 때 구성 — 관리자는 이름·순서·표시와 분류 안 항목을 관리한다
const menu: { groups: AdminMenuGroup[]; version: number; updatedAt: string; updatedBy: string } = {
  groups: structuredClone(menuSeed),
  version: 1,
  updatedAt: '2026-09-01T00:00:00.000Z',
  updatedBy: '김관리',
};

const targetKey = (t: AdminMenuItem['target']) => (t.kind === 'board' ? `board:${t.key}` : `page:${t.path}`);

const PAGE_STATE_REASON: Record<PostStatus, string> = {
  draft: '페이지가 초안이라 방문자에게 숨겨집니다.',
  unpublished: '페이지가 게시 중단되어 방문자에게 숨겨집니다.',
  trashed: '페이지가 휴지통에 있어 방문자에게 숨겨집니다.',
  published: '',
};

const targetInfo = (t: AdminMenuItem['target']): MenuTargetInfo => {
  if (t.kind === 'board') {
    const board = boards.find((b) => b.key === t.key);
    return board
      ? { label: `게시판: ${board.name}`, path: `/board/${board.key}`, available: true }
      : { label: `게시판: ${t.key}`, path: `/board/${t.key}`, available: false, reason: '게시판이 없어 방문자에게 숨겨집니다.' };
  }
  const page = pages.find((p) => p.path === t.path);
  if (!page) return { label: `페이지: /${t.path}`, path: `/${t.path}`, available: false, reason: '페이지가 없어 방문자에게 숨겨집니다.' };
  const available = isLivePage(page);
  return {
    label: `페이지: ${page.draft.title}`,
    path: `/${page.path}`,
    available,
    ...(available ? {} : { reason: PAGE_STATE_REASON[page.status] }),
  };
};

/** 연결할 수 있는 모든 대상 + 지금 메뉴가 가리키는 대상의 상태 */
const menuTargets = () => {
  const all: AdminMenuItem['target'][] = [
    ...boards.map((b) => ({ kind: 'board' as const, key: b.key })),
    ...pages.filter((p) => p.status !== 'trashed').map((p) => ({ kind: 'page' as const, path: p.path })),
    ...menu.groups.flatMap((g) => g.items.map((i) => i.target)),
  ];
  return Object.fromEntries(all.map((t) => [targetKey(t), targetInfo(t)]));
};

const toAdminMenu = () => ({ ...menu, targets: menuTargets() });

/** 방문자용 메뉴 — 숨김·게시 중이 아닌 대상·빈 분류를 뺀다 */
const toPublicMenu = (): PublicMenuNode[] =>
  menu.groups
    .filter((g) => g.visible)
    .map((g) => ({
      label: g.label,
      children: g.items
        .filter((i) => i.visible && targetInfo(i.target).available)
        .map((i) => ({ label: i.label, path: targetInfo(i.target).path })),
    }))
    .filter((g) => g.children.length > 0);

// ---- 사이트 설정 (M09). 가상 기관 — 실제 기관명·주소가 아니다
const settings: AdminSiteSettings = {
  name: 'HANUI',
  logo: null,
  address: '(00000) 가상시 예시로 123 HANUI',
  phone: '000-0000-0000',
  hours: '평일 09시~18시',
  fax: '000-0000-0001',
  copyright: '© HANUI. All rights reserved.',
  identifier: '',
  sns: [],
  contentStyle: 'limited',
  // 개발용 예시 — 서울시 누리집 HTML 이전 시험용. 실제 기관은 납품 때 자기 누리집 도메인을 넣는다
  imageImportDomains: ['seoul.go.kr'],
  passwordMaxAgeDays: 90,
  passwordExpiryAction: 'notice',
  version: 1,
  updatedAt: '2026-09-01T00:00:00.000Z',
  updatedBy: '김관리',
};

// ---- 사이트 본문 CSS — 올린 원본(input)을 두고, 저장·되돌리기 때 변환한 결과(result)를 공개 CSS로 내보낸다
interface SiteCssVersion {
  input: SiteCssInput;
  /** 저장할 때 센 규칙 수 (기록 목록을 그릴 때 다시 변환하지 않게) */
  rules: number;
  version: number;
  updatedAt: string;
  updatedBy: string;
}
const siteCss: { current: SiteCssVersion; history: SiteCssVersion[] } = {
  current: { input: { sources: [], remBase: 16, wrapper: '', assets: {} }, rules: 0, version: 1, updatedAt: '2026-09-01T00:00:00.000Z', updatedBy: '김관리' },
  history: [],
};
const SITE_CSS_HISTORY_MAX = 10;
const convertSiteCssInput = (input: SiteCssInput): SiteCssResult =>
  convertSiteCss(input.sources, {
    remBase: input.remBase,
    textBase: input.textBase,
    wrapper: input.wrapper,
    // CSS 파일과 같은 서버 주소라 상대 경로로 둔다
    assetUrl: (name) => (input.assets[name] && files.has(input.assets[name]) ? `/files/${input.assets[name]}` : null),
  });
let siteCssResult = convertSiteCssInput(siteCss.current.input);
const siteCssUrl = () => (siteCss.current.input.sources.length ? `/api/public/site-css?v=${siteCss.current.version}` : undefined);
const toHistoryItem = (v: SiteCssVersion): SiteCssHistoryItem => ({
  version: v.version,
  sources: v.input.sources.map((f) => f.name),
  rules: v.rules,
  updatedAt: v.updatedAt,
  updatedBy: v.updatedBy,
});
const toAdminSiteCss = (): AdminSiteCss => {
  const url = siteCssUrl();
  const { current } = siteCss;
  return {
    ...(url ? { url } : {}),
    sources: current.input.sources.map((f) => f.name),
    files: current.input.sources.map((f) => ({ ...f })),
    assets: { ...current.input.assets },
    remBase: current.input.remBase,
    ...(current.input.textBase ? { textBase: current.input.textBase } : {}),
    wrapper: current.input.wrapper,
    rules: siteCssResult.rules,
    missingImages: siteCssResult.missingImages,
    removed: siteCssResult.removed,
    classes: siteCssResult.classes,
    version: current.version,
    updatedAt: current.updatedAt,
    updatedBy: current.updatedBy,
    history: siteCss.history.map(toHistoryItem),
  };
};
/** 새 버전으로 바꾸고 이전 것은 기록에 (최근 것 먼저) */
const replaceSiteCss = (input: SiteCssInput, by: string) => {
  siteCss.history.unshift(siteCss.current);
  siteCss.history.splice(SITE_CSS_HISTORY_MAX);
  siteCssResult = convertSiteCssInput(input);
  siteCss.current = { input, rules: siteCssResult.rules, version: siteCss.current.version + 1, updatedAt: new Date().toISOString(), updatedBy: by };
};
/** 올린 내용 확인 — 형식·개수·용량·rem 기준·감싸개 */
const readSiteCssInput = (body: Record<string, unknown>): { input?: SiteCssInput; error?: string } => {
  const sources = Array.isArray(body.sources) ? body.sources : null;
  if (!sources) return { error: 'CSS 파일 목록이 없습니다.' };
  if (sources.length > SITE_CSS_MAX_FILES) return { error: `CSS 파일은 한 번에 ${SITE_CSS_MAX_FILES}개까지 올릴 수 있습니다.` };
  const list = sources.map((f) => ({ name: String((f as { name?: unknown }).name ?? ''), css: String((f as { css?: unknown }).css ?? '') }));
  if (list.some((f) => !/\.css$/i.test(f.name) || f.name.length > 200 || /[\\/]/.test(f.name))) return { error: '.css 파일 이름(200자 이하, 경로 없이)만 올릴 수 있습니다.' };
  if (new Set(list.map((f) => f.name)).size !== list.length) return { error: '이름이 같은 CSS 파일이 있습니다. 이름을 바꾸거나 하나만 고르세요.' };
  if (list.reduce((n, f) => n + Buffer.byteLength(f.css), 0) > SITE_CSS_MAX_BYTES) return { error: 'CSS 합계가 1MB를 넘습니다. 본문에 쓰는 CSS만 올리세요.' };
  const remBase = Number(body.remBase);
  if (!(remBase >= SITE_CSS_REM_RANGE[0] && remBase <= SITE_CSS_REM_RANGE[1])) return { error: `rem 기준은 ${SITE_CSS_REM_RANGE[0]}~${SITE_CSS_REM_RANGE[1]}px로 넣으세요.` };
  const textBase = body.textBase === undefined || body.textBase === null ? undefined : Number(body.textBase);
  if (textBase !== undefined && !(textBase >= SITE_CSS_REM_RANGE[0] && textBase <= SITE_CSS_REM_RANGE[1])) return { error: `본문 글자 크기는 ${SITE_CSS_REM_RANGE[0]}~${SITE_CSS_REM_RANGE[1]}px로 넣으세요.` };
  const wrapper = String(body.wrapper ?? '').trim();
  if (wrapper && !SITE_CSS_WRAPPER_PATTERN.test(wrapper)) return { error: '본문 감싸개는 .contents나 #content처럼 클래스·id 하나로 넣으세요.' };
  // 이미지 짝은 CSS가 실제로 쓰는 이름 + 이미지 파일만 남긴다 — 다른 파일(비공개 첨부 등)을 이 경로로 공개하지 못하게
  const used = new Set(convertSiteCss(list, { remBase, wrapper, assetUrl: () => null }).images);
  const assets: Record<string, string> = {};
  for (const [name, id] of Object.entries((body.assets as Record<string, unknown>) ?? {})) {
    const file = files.get(String(id));
    if (used.has(name) && file?.mimeType.startsWith('image/')) assets[name] = file.id;
  }
  return { input: { sources: list, remBase, ...(textBase !== undefined ? { textBase } : {}), wrapper, assets } };
};
const usedBySiteCss = (id: string) => Object.values(siteCss.current.input.assets).includes(id);

const toPublicSite = (): PublicSite => ({
  name: settings.name,
  ...(settings.logo ? { logoSrc: settings.logo.url } : {}),
  address: settings.address,
  contacts: [
    { title: `대표전화 ${settings.phone}`, ...(settings.hours ? { note: `(${settings.hours})` } : {}) },
    ...(settings.fax ? [{ title: `팩스 ${settings.fax}` }] : []),
  ],
  copyright: settings.copyright,
  ...(settings.identifier ? { identifier: settings.identifier } : {}),
  sns: settings.sns.map((s) => ({ label: SNS_KINDS[s.kind], href: s.url, icon: s.kind })),
  ...(siteCssUrl() ? { siteCssUrl: siteCssUrl() } : {}),
});

const withCount = (b: Omit<AdminBoard, 'postCount'>): AdminBoard => ({
  ...b,
  postCount: posts.filter((p) => p.board === b.key && p.status !== 'trashed').length,
});

const attachmentKey = (c: PostContent) => c.attachments.map((f) => f.id).join(',');
const sameContent = (a: PostContent, b: PostContent) =>
  a.title === b.title &&
  a.category === b.category &&
  a.pinned === b.pinned &&
  sameBody(a.bodyHtml, b.bodyHtml) &&
  attachmentKey(a) === attachmentKey(b);

const toAdminPost = (p: MockPost): AdminPost => ({
  id: p.id,
  boardKey: p.board,
  ...p.draft,
  status: p.status,
  hasUnpublishedChanges: p.status === 'published' && !!p.published && !sameContent(p.draft, p.published),
  version: p.version,
  updatedAt: p.updatedAt,
  updatedBy: p.updatedBy,
  publishedAt: p.published?.publishedAt,
});

const toSummary = (p: MockPost): AdminPostSummary => {
  const { id, boardKey, title, category, pinned, status, hasUnpublishedChanges, version, updatedAt, updatedBy } = toAdminPost(p);
  return { id, boardKey, title, category, pinned, status, hasUnpublishedChanges, version, updatedAt, updatedBy };
};

// ---------------------------------------------------------------- 공통

/** 쿠키(credentials)를 쓰므로 * 대신 요청한 로컬 개발 주소만 허용한다 */
const setCors = (req: IncomingMessage, res: ServerResponse) => {
  const origin = req.headers.origin ?? '';
  if (/^http:\/\/localhost:\d+$/.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-XSRF-TOKEN');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
};

const send = (res: ServerResponse, status: number, body?: unknown) => {
  (res as AuditResponse).auditBody = body;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body === undefined ? '' : JSON.stringify(body));
};

/** 요청 모양이 틀림(깨진 JSON·객체가 아닌 본문·칸 종류가 다름) → 400 "요청 형식이 올바르지 않습니다." (실제 백엔드와 같음, 오류 칸 없음) */
class BadRequest extends Error {}
/** 입력 오류 → 400 "입력 내용을 확인하세요." + fieldErrors */
class Invalid extends Error {
  readonly fieldErrors: Record<string, string>;
  constructor(fieldErrors: Record<string, string>) {
    super('입력 내용을 확인하세요.');
    this.fieldErrors = fieldErrors;
  }
}

/** 본문은 JSON 객체만 받는다(빈 본문은 빈 객체). 그 밖이면 BadRequest */
const readJson = (req: IncomingMessage) =>
  new Promise<Record<string, unknown>>((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      let body: unknown;
      try {
        body = raw ? JSON.parse(raw) : {};
      } catch {
        return reject(new BadRequest());
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return reject(new BadRequest());
      resolve(body as Record<string, unknown>);
    });
  });

/**
 * 칸 종류 확인 — 값이 있는데 종류가 다르면 BadRequest (실제 백엔드는 JSON을 정해진 형으로 읽다가 실패하면 400).
 * 백엔드처럼 숫자 글자("10")는 숫자로, "true"/"false"는 참/거짓으로 받아 준다.
 */
const expectKinds = (body: Record<string, unknown>, kinds: Record<string, 'boolean' | 'array' | 'object' | 'integer'>) => {
  for (const [key, kind] of Object.entries(kinds)) {
    const v = body[key];
    if (v === undefined || v === null) continue;
    const ok =
      kind === 'array' ? Array.isArray(v)
      : kind === 'object' ? typeof v === 'object' && !Array.isArray(v)
      : kind === 'boolean' ? typeof v === 'boolean' || v === 'true' || v === 'false'
      : Number.isInteger(typeof v === 'string' && /^-?\d+$/.test(v.trim()) ? Number(v) : v);
    if (!ok) throw new BadRequest();
  }
};

const POST_STATUSES: readonly PostStatus[] = ['draft', 'published', 'unpublished', 'trashed'];
/** YYYY-MM-DD이고 실제 있는 날짜 */
const isIsoDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

/** 요청의 version — 빠지면 400(fieldErrors.version), 정수가 아니면 400(요청 형식). 서버 값과 다르면 부른 쪽이 409 */
const versionOf = (body: Record<string, unknown>) => {
  if (body.version === undefined || body.version === null) throw new Invalid({ version: '버전이 없습니다. 새로고침한 뒤 다시 하세요.' });
  expectKinds(body, { version: 'integer' });
  return Number(body.version);
};

/**
 * mock 토큰 "mock-<id>-<세션 버전>"을 확인한다. 실제 백엔드는 세션 쿠키로 대체한다.
 * 역할은 요청마다 저장된 값을 읽으므로 역할 변경이 기존 세션에도 바로 반영된다.
 */
const sessionFrom = (token: string | undefined): { user?: MockUser; reason?: string } => {
  const match = (token ?? '').match(/^mock-(\d+)-(\d+)$/);
  if (!match) return { reason: '로그인이 필요합니다.' };
  const user = users.find((u) => u.id === Number(match[1]));
  if (!user) return { reason: '로그인이 필요합니다.' };
  if (!user.active) return { reason: '사용이 중지된 계정입니다. 기관 관리자에게 문의하세요.' };
  if (user.sessionVersion !== Number(match[2])) return { reason: '비밀번호나 계정 정보가 바뀌어 다시 로그인해야 합니다.' };
  return { user };
};
const authUser = (req: IncomingMessage) => sessionFrom((req.headers.authorization ?? '').replace(/^Bearer /, ''));

/** 파일 열람용 mock 쿠키 (로그인 때 발급, HttpOnly) */
const SESSION_COOKIE = 'hanui_mock_session';
const cookieUser = (req: IncomingMessage) =>
  sessionFrom((req.headers.cookie ?? '').match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`))?.[1]).user ?? null;
const setSessionCookie = (res: ServerResponse, u: MockUser) =>
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${tokenOf(u)}; HttpOnly; SameSite=Lax; Path=/`);

const toBoardInput = normalizeBoardInput;

// ---- 외부 이미지 가져오기 — 서버가 대신 요청하므로 내부망을 찌르는 요청(SSRF)을 막는다
// 실제 백엔드: DNS 확인한 주소로 바로 연결(주소 고정 — DNS rebinding 방지), 프록시 없이, 응답 크기는 스트림 단계에서 제한
/** 계약 테스트 전용 — 로컬 http 시험 서버에서 가져오기를 허용한다 */
const allowLocalImport = process.env.MOCK_IMPORT_ALLOW_LOCAL === '1';
const IMPORT_TIMEOUT_MS = 10000;
const IMPORT_MAX_REDIRECTS = 3;
const IMAGE_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

const isPrivateAddress = (ip: string) => {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v.startsWith('::ffff:')) return isPrivateAddress(v.slice(7));
    return v === '::1' || v === '::' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v);
  }
  const [a, b] = ip.split('.').map(Number) as [number, number];
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
};
const importDomainAllowed = (host: string) => settings.imageImportDomains.some((d) => host === d || host.endsWith(`.${d}`));

const importImage = async (raw: string): Promise<{ file: Attachment } | { error: string }> => {
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return { error: '주소 형식이 올바르지 않습니다.' };
  }
  for (let hop = 0; hop <= IMPORT_MAX_REDIRECTS; hop++) {
    if (target.protocol !== 'https:' && !(allowLocalImport && target.protocol === 'http:')) return { error: 'https 주소의 이미지만 가져올 수 있습니다.' };
    if (target.username || target.password) return { error: '계정 정보가 든 주소는 가져올 수 없습니다.' };
    const host = target.hostname.toLowerCase();
    if (!importDomainAllowed(host)) return { error: `허용하지 않은 도메인(${host})입니다. 사이트 설정에서 가져올 도메인을 추가하세요.` };
    let addresses: { address: string }[];
    try {
      addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    } catch {
      return { error: `도메인(${host})을 찾을 수 없습니다.` };
    }
    if (!allowLocalImport && addresses.some((a) => isPrivateAddress(a.address))) return { error: '내부망 주소의 이미지는 가져올 수 없습니다.' };

    let res: Response;
    try {
      res = await fetch(target, { redirect: 'manual', signal: AbortSignal.timeout(IMPORT_TIMEOUT_MS) });
    } catch {
      return { error: '원본 서버에 연결하지 못했습니다(응답 없음·시간 초과).' };
    }
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      // 이동한 주소도 같은 검사를 거친다
      target = new URL(location, target);
      continue;
    }
    if (!res.ok || !res.body) return { error: `원본 서버가 ${res.status}로 응답했습니다.` };

    const chunks: Buffer[] = [];
    let size = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_FILE_SIZE) {
        await reader.cancel();
        return { error: '이미지 하나는 20MB 이하만 가져올 수 있습니다.' };
      }
      chunks.push(Buffer.from(value));
    }
    const data = Buffer.concat(chunks);
    // 파일 이름: 주소의 마지막 부분. 확장자가 없거나 이미지가 아니면 응답 형식으로 붙인다
    let name = decodeURIComponent(target.pathname.split('/').pop() || 'image').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 100) || 'image';
    const typeExt = IMAGE_TYPES[(res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase()];
    if (!['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(extensionOf(name)) && typeExt) name = `${name}.${typeExt}`;
    const error = checkFile(name, size, ['image']) ?? checkSignature(name, new Uint8Array(data.subarray(0, 16)));
    if (error) return { error };
    return { file: storeFile(`im-${randomUUID()}`, name, data) };
  }
  return { error: '주소 이동(리다이렉트)이 너무 많습니다.' };
};

// ---- 본문 HTML: 저장할 때 정리, 게시할 때 검사 (화면과 같은 규칙)
const parseDoc = (html: string) => parseHTML(html).document as unknown as Document;
// 인라인 style은 기관 설정(contentStyle)을 따른다 — 설정을 바꿔도 이미 저장된 본문은 다음 저장 때 다시 정리된다
/** 본문의 우리 파일 전체 주소(http://어느-도메인/files/<있는 id>)는 상대 주소(/files/<id>)로 — 도메인이 바뀌어도 깨지지 않게 */
const toRelativeFiles = (html: string) => relativeFileUrls(html, (id) => files.has(id));
const cleanHtml = (value: unknown) => toRelativeFiles(sanitizeHtml(String(value ?? ''), parseDoc, { style: settings.contentStyle }).html);
const bodyOf = (html: string) => parseDoc(`<!doctype html><html><body>${html}</body></html>`).body;

/** 저장 요청의 첨부 id를 서버에 있는 파일로 바꾼다. 모르는 id나 개수 초과면 오류 문구 */
const resolveAttachments = (value: unknown): { list: Attachment[]; error?: string } => {
  const ids = Array.isArray(value) ? value.map((item) => String((item as { id?: unknown })?.id ?? '')) : [];
  if (ids.length > MAX_ATTACHMENTS) return { list: [], error: `첨부파일은 ${MAX_ATTACHMENTS}개까지 등록할 수 있습니다.` };
  const list = ids.map((id) => files.get(id));
  if (list.some((file) => !file)) return { list: [], error: '업로드되지 않은 첨부파일이 있습니다. 다시 첨부하세요.' };
  return { list: (list as StoredFile[]).map(toAttachment) };
};

const toContent = (body: Record<string, unknown>, attachments: Attachment[]): PostContent => ({
  title: String(body.title ?? '').trim(),
  category: body.category ? String(body.category) : undefined,
  pinned: body.pinned === true,
  bodyHtml: cleanHtml(body.bodyHtml),
  attachments,
});

/** 게시 중인 공개본(게시글·고정 페이지)이 쓰는 파일인지 (첨부 또는 본문 이미지) */
// 본문은 글자 포함 여부가 아니라 실제 img src·a href만 본다 (독립 검토 보안 Medium 4)
const fileRefs = (html: string) =>
  Array.from(bodyOf(html).querySelectorAll('img[src], a[href]'))
    // 상대 주소(/files/<id>)만 — 다른 도메인 주소로 비공개 파일을 공개시키지 못하게 (계약 독립 검토 B1)
    .map((el) => (el.getAttribute('src') ?? el.getAttribute('href') ?? '').match(/^\/files\/([\w-]+)$/)?.[1])
    .filter((x): x is string => !!x);
const usesFile = (content: { attachments: Attachment[]; bodyHtml: string }, id: string) =>
  content.attachments.some((f) => f.id === id) || fileRefs(content.bodyHtml).includes(id);
const isPublicFile = (id: string) =>
  settings.logo?.id === id ||
  usedBySiteCss(id) ||
  posts.some((p) => p.status === 'published' && p.published && usesFile(p.published, id)) ||
  pages.some((p) => isLivePage(p) && usesFile(p.published!, id));

/** 사이트에서 쓰는 이미지 파일과 쓰는 곳 — 편집본·공개본 본문, 본문 CSS, 로고 */
const listSiteImages = (): SiteImage[] => {
  const uses = new Map<string, SiteImage['usedBy']>();
  const add = (id: string, use: SiteImage['usedBy'][number]) => {
    const list = uses.get(id) ?? [];
    if (!list.some((u) => u.kind === use.kind && u.id === use.id)) list.push(use);
    uses.set(id, list);
  };
  for (const p of pages) {
    if (p.status === 'trashed') continue;
    for (const c of [p.draft, p.published]) if (c) fileRefs(c.bodyHtml).forEach((id) => add(id, { kind: 'page', id: p.id, label: `${p.draft.title} (/${p.path})` }));
  }
  for (const p of posts) {
    if (p.status === 'trashed') continue;
    for (const c of [p.draft, p.published]) if (c) fileRefs(c.bodyHtml).forEach((id) => add(id, { kind: 'post', id: p.id, label: p.draft.title }));
  }
  Object.values(siteCss.current.input.assets).forEach((id) => add(id, { kind: 'site-css', label: '본문 CSS' }));
  if (settings.logo) add(settings.logo.id, { kind: 'logo', label: '로고' });
  return [...uses.entries()].flatMap(([id, usedBy]) => {
    const file = files.get(id);
    return file && file.mimeType.startsWith('image/') ? [{ ...toAttachment(file), usedBy }] : [];
  });
};

const isUploadedSrc = (src: string) => {
  // 업로드 결과 주소(/files/id) — 저장할 때 전체 주소는 상대 주소로 바뀐다
  const match = src.match(/^\/files\/([\w-]+)$/);
  return !!match && files.has(match[1]!);
};

/** multipart/form-data 요청 본문 읽기 (Node 내장 Request.formData) */
const readForm = (req: IncomingMessage, url: URL) =>
  new Request(url, {
    method: req.method,
    headers: req.headers as Record<string, string>,
    body: Readable.toWeb(req) as ReadableStream,
    duplex: 'half',
  } as RequestInit).formData();

const publicDetail = (p: MockPost, content: PostContent, publishedAt: string): PublicPostDetail => ({
  id: p.id,
  title: content.title,
  category: content.category,
  publishedAt,
  bodyHtml: content.bodyHtml,
  attachments: content.attachments,
});

// ---------------------------------------------------------------- 변경 기록 (M12)
// 응답이 끝날 때 한 곳에서 기록한다 — 성공한 변경 요청, 권한 거부(403), 로그인 결과.
// 대상 이름은 응답 본문에서 필요한 칸만 꺼낸다(임시 비밀번호·토큰은 꺼내지 않는다). 조회(GET)는 기록하지 않는다.

type AuditResponse = ServerResponse & {
  auditBody?: unknown;
  auditActor?: AuditEvent['actor'];
  /** 핸들러가 남기는 바뀐 내용 요약 */
  auditDetail?: string;
  /** 로그인 시도 아이디 */
  auditUsername?: string;
};

const auditLog: AuditEvent[] = [];
let auditSeq = 1;

const record = (event: Omit<AuditEvent, 'id' | 'at' | 'ip'>, req: IncomingMessage) => {
  auditLog.push({ id: auditSeq++, at: new Date().toISOString(), ip: req.socket.remoteAddress ?? undefined, ...event });
};

type Body = Record<string, unknown>;
const titled = (type: 'post' | 'page', body: Body) => ({ type, id: String(body.id), label: `${type === 'post' ? '게시글' : '페이지'} #${body.id} "${body.title}"` });

const AUDIT_RULES: { method: string; pattern: RegExp; action: (m: RegExpMatchArray) => AuditAction; target: (m: RegExpMatchArray, body: Body) => AuditEvent['target'] }[] = [
  { method: 'POST', pattern: /^\/api\/admin\/posts$/, action: () => 'post.create', target: (_m, b) => titled('post', b) },
  { method: 'PUT', pattern: /^\/api\/admin\/posts\/\d+$/, action: () => 'post.save', target: (_m, b) => titled('post', b) },
  { method: 'POST', pattern: /^\/api\/admin\/posts\/\d+\/(publish|unpublish|trash|restore)$/, action: (m) => `post.${m[1]}` as AuditAction, target: (_m, b) => titled('post', b) },
  { method: 'POST', pattern: /^\/api\/admin\/pages$/, action: () => 'page.create', target: (_m, b) => titled('page', b) },
  { method: 'PUT', pattern: /^\/api\/admin\/pages\/\d+$/, action: () => 'page.save', target: (_m, b) => titled('page', b) },
  { method: 'POST', pattern: /^\/api\/admin\/pages\/\d+\/(publish|unpublish|trash|restore)$/, action: (m) => `page.${m[1]}` as AuditAction, target: (_m, b) => titled('page', b) },
  { method: 'POST', pattern: /^\/api\/admin\/files\/import$/, action: () => 'file.import', target: (_m, b) => ({ type: 'file', id: String(b.id), label: String(b.name) }) },
  { method: 'PUT', pattern: /^\/api\/admin\/files\/[\w-]+$/, action: () => 'file.replace', target: (_m, b) => ({ type: 'file', id: String(b.id), label: String(b.name) }) },
  { method: 'POST', pattern: /^\/api\/admin\/files$/, action: () => 'file.upload', target: (_m, b) => ({ type: 'file', id: String(b.id), label: String(b.name) }) },
  { method: 'POST', pattern: /^\/api\/admin\/boards$/, action: () => 'board.create', target: (_m, b) => ({ type: 'board', id: String(b.key), label: `${b.name} (/board/${b.key})` }) },
  { method: 'PUT', pattern: /^\/api\/admin\/boards\/[\w-]+$/, action: () => 'board.update', target: (_m, b) => ({ type: 'board', id: String(b.key), label: `${b.name} (/board/${b.key})` }) },
  { method: 'PUT', pattern: /^\/api\/admin\/menu$/, action: () => 'menu.save', target: () => ({ type: 'menu', label: '공개 메뉴' }) },
  { method: 'PUT', pattern: /^\/api\/admin\/settings$/, action: () => 'settings.save', target: () => ({ type: 'settings', label: '사이트 설정' }) },
  { method: 'PUT', pattern: /^\/api\/admin\/site-css$/, action: () => 'site-css.save', target: (_m, b) => ({ type: 'site-css', label: `본문 CSS v${b.version}` }) },
  { method: 'POST', pattern: /^\/api\/admin\/site-css\/restore$/, action: () => 'site-css.restore', target: (_m, b) => ({ type: 'site-css', label: `본문 CSS v${b.version} (되돌림)` }) },
  {
    method: 'POST',
    pattern: /^\/api\/admin\/users$/,
    action: () => 'account.create',
    target: (_m, b) => {
      const a = b.account as AdminAccount;
      return { type: 'account', id: String(a.id), label: `${a.name} (${a.username})` };
    },
  },
  {
    method: 'PUT',
    pattern: /^\/api\/admin\/users\/\d+$/,
    action: () => 'account.update',
    target: (_m, b) => ({ type: 'account', id: String(b.id), label: `${b.name} (${b.username})` }),
  },
  {
    method: 'POST',
    pattern: /^\/api\/admin\/users\/\d+\/reset-password$/,
    action: () => 'account.reset-password',
    target: (_m, b) => {
      const a = b.account as AdminAccount;
      return { type: 'account', id: String(a.id), label: `${a.name} (${a.username})` };
    },
  },
  { method: 'POST', pattern: /^\/api\/admin\/account\/password$/, action: () => 'password.change', target: () => undefined },
];

const auditOnFinish = (req: IncomingMessage, res: AuditResponse, path: string, method: string) => {
  const status = res.statusCode;
  const body = (res.auditBody ?? {}) as Body;

  if (path === '/api/admin/auth/login' && method === 'POST') {
    const username = res.auditUsername ?? '';
    if (status === 200) {
      const u = body.user as AdminUser;
      return record({ actor: { id: u.id, username: u.username, name: u.name }, action: 'login', result: 'success' }, req);
    }
    const action: AuditAction = status === 429 ? 'login.locked' : status === 403 ? 'login.inactive' : 'login.failed';
    return record({ actor: username ? { username } : null, action, result: status === 401 ? 'failure' : 'denied' }, req);
  }
  if (path === '/api/admin/auth/logout') {
    if (res.auditActor) record({ actor: res.auditActor, action: 'logout', result: 'success' }, req);
    return;
  }
  if (status === 403 && res.auditActor) {
    return record(
      { actor: res.auditActor, action: 'access.denied', result: 'denied', target: { type: 'request', label: `${method} ${path}` }, detail: String(body.message ?? '') },
      req
    );
  }
  if (status < 200 || status >= 300 || method === 'GET') return;
  for (const rule of AUDIT_RULES) {
    const m = rule.method === method ? path.match(rule.pattern) : null;
    if (!m) continue;
    return record(
      { actor: res.auditActor ?? null, action: rule.action(m), result: 'success', target: rule.target(m, body), ...(res.auditDetail ? { detail: res.auditDetail } : {}) },
      req
    );
  }
};

/** 조회 필터 — 날짜는 한국 시간 기준 */
const kstDate = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600000).toISOString().slice(0, 10);

// ---------------------------------------------------------------- 저장·불러오기 (MOCK_DATA_DIR)
const STATE_VERSION = 1;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
const saveState = () => {
  if (!DATA_DIR) return;
  const state = {
    version: STATE_VERSION,
    savedAt: new Date().toISOString(),
    users,
    userSeq,
    boards,
    posts,
    seq,
    pages,
    menu,
    settings,
    siteCss,
    auditLog,
    auditSeq,
    files: [...files.values()].map(toAttachment),
  };
  const target = join(DATA_DIR, 'state.json');
  writeFileSync(`${target}.tmp`, JSON.stringify(state));
  renameSync(`${target}.tmp`, target); // 쓰는 도중에 꺼져도 이전 파일이 남게
};
/** 바뀐 요청 뒤에 잠깐 모아서 저장 */
const scheduleSave = () => {
  if (!DATA_DIR) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      saveState();
    } catch (error) {
      console.error('[mock-api] 저장 실패', error);
    }
  }, 300);
};
const loadState = () => {
  if (!DATA_DIR || !existsSync(join(DATA_DIR, 'state.json'))) return false;
  try {
    const state = JSON.parse(readFileSync(join(DATA_DIR, 'state.json'), 'utf8'));
    if (state.version !== STATE_VERSION) {
      console.warn('[mock-api] 저장 형식이 달라 처음 데이터로 시작합니다 (pnpm mock:reset 권장)');
      return false;
    }
    users.splice(0, users.length, ...state.users);
    userSeq = state.userSeq;
    boards.splice(0, boards.length, ...state.boards);
    posts.splice(0, posts.length, ...state.posts);
    seq = state.seq;
    pages.splice(0, pages.length, ...state.pages);
    Object.assign(menu, state.menu);
    Object.assign(settings, state.settings);
    if (state.siteCss) Object.assign(siteCss, state.siteCss);
    for (const v of [siteCss.current, ...siteCss.history]) v.rules ??= convertSiteCssInput(v.input).rules;
    auditLog.splice(0, auditLog.length, ...state.auditLog);
    auditSeq = state.auditSeq;
    files.clear();
    for (const f of state.files as Attachment[]) {
      const path = join(FILES_DIR!, f.id);
      files.set(f.id, { ...f, url: fileUrl(f.id), data: existsSync(path) ? readFileSync(path) : Buffer.alloc(0) });
    }
    siteCssResult = convertSiteCssInput(siteCss.current.input);
    // 예전 저장분: 전체 주소(http://localhost:4010/files/…)를 상대 주소로 (2026-10-13)
    for (const item of [...posts, ...pages] as { draft: { bodyHtml: string; attachments: Attachment[] }; published: { bodyHtml: string; attachments: Attachment[] } | null }[]) {
      for (const c of [item.draft, item.published]) {
        if (!c) continue;
        c.bodyHtml = toRelativeFiles(c.bodyHtml);
        c.attachments = c.attachments.map((a) => ({ ...a, url: fileUrl(a.id) }));
      }
    }
    if (settings.logo) settings.logo = { ...settings.logo, url: fileUrl(settings.logo.id) };
    return true;
  } catch (error) {
    console.error('[mock-api] 저장 파일을 읽지 못해 처음 데이터로 시작합니다', error);
    return false;
  }
};

// ---------------------------------------------------------------- 라우팅

const handle = async (req: IncomingMessage, res: ServerResponse) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const path = url.pathname;
  const method = req.method ?? 'GET';
  setCors(req, res);
  res.on('finish', () => {
    auditOnFinish(req, res as AuditResponse, path, method);
    // 로그인·파일 열람 외에 바뀌는 요청이면 저장 (실패 응답도 변경 기록이 남으므로 함께)
    if (method !== 'GET' && method !== 'OPTIONS') scheduleSave();
  });
  if (method === 'OPTIONS') return send(res, 204);

  // ---------- 공개 API (공개본만)
  const pubList = path.match(/^\/api\/public\/boards\/([\w-]+)\/posts$/);
  const pubDetail = path.match(/^\/api\/public\/boards\/([\w-]+)\/posts\/(\d+)$/);

  if (method === 'GET' && path === '/api/public/boards') {
    return send(res, 200, boards.map(({ key, name, listSize, listType, categories }) => ({ key, name, listSize, listType, categories })));
  }

  if (method === 'GET' && pubList) {
    const board = boards.find((b) => b.key === pubList[1]);
    if (!board) return send(res, 404, { message: '게시판을 찾을 수 없습니다.' });
    const q = (url.searchParams.get('q') ?? '').trim();
    if (q.length > 100) return send(res, 400, { message: '검색어는 100자 이하로 입력하세요.', fieldErrors: { q: '검색어는 100자 이하로 입력하세요.' } });
    const category = (url.searchParams.get('category') ?? '').trim();
    const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1);
    const size = Math.min(50, Math.max(1, Number(url.searchParams.get('size') ?? board.listSize) || board.listSize));
    const visible = posts.filter((p) => p.board === board.key && p.status === 'published' && p.published);
    const matched = visible
      .filter((p) => (!q || p.published!.title.includes(q)) && (!category || p.published!.category === category))
      .sort((a, b) => b.published!.publishedAt.localeCompare(a.published!.publishedAt));
    // 상단고정 글은 검색·분류 조건이 없을 때 첫 페이지 맨 위에 따로 보인다 (그누보드 공지)
    const pinned = !q && !category && page === 1 ? matched.filter((p) => p.published!.pinned) : [];
    const total = matched.length;
    const toRow = (p: MockPost, number: number): PublicPostSummary => ({
      id: p.id,
      number,
      title: p.published!.title,
      publishedAt: p.published!.publishedAt,
      hasAttachment: p.published!.attachments.length > 0,
      // 갤러리 썸네일 — 첨부 순서대로 보고 첫 이미지를 쓴다 (대표 이미지 지정 칸을 두지 않는다).
      // 이미지가 없으면 칸을 아예 빼서 백엔드(record @JsonInclude NON_ABSENT)와 같은 모양을 만든다.
      ...(() => {
        const thumb = p.published!.attachments.find((a) => a.mimeType.startsWith('image/'));
        return thumb ? { thumbUrl: thumb.url } : {};
      })(),
      category: p.published!.category,
      pinned: p.published!.pinned,
    });
    const items = [
      ...pinned.map((p) => toRow(p, 0)),
      ...matched.slice((page - 1) * size, page * size).map((p, i) => toRow(p, total - (page - 1) * size - i)),
    ];
    const body: PageResult<PublicPostSummary> = { items, page, size, total, totalPages: Math.max(1, Math.ceil(total / size)) };
    return send(res, 200, body);
  }

  if (method === 'GET' && pubDetail) {
    const post = posts.find((p) => p.board === pubDetail[1] && p.id === Number(pubDetail[2]));
    if (!post || post.status !== 'published' || !post.published) return send(res, 404, { message: '게시글을 찾을 수 없습니다.' });
    return send(res, 200, publicDetail(post, post.published, post.published.publishedAt));
  }

  if (method === 'GET' && path === '/api/public/menu') return send(res, 200, toPublicMenu());
  if (method === 'GET' && path === '/api/public/site') return send(res, 200, toPublicSite());
  if (method === 'GET' && path === '/api/public/site-css') {
    res.writeHead(200, {
      'Content-Type': 'text/css; charset=utf-8',
      // 주소에 버전이 있으므로 오래 두어도 된다 (새로 올리면 주소가 바뀜)
      'Cache-Control': url.searchParams.get('v') === String(siteCss.current.version) ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.end(siteCssResult.css);
  }

  if (method === 'GET' && path === '/api/public/pages') {
    const pagePath = (url.searchParams.get('path') ?? '').replace(/^\/+|\/+$/g, '');
    const page = pages.find((p) => p.path === pagePath);
    if (!page || !isLivePage(page)) return send(res, 404, { message: '페이지를 찾을 수 없습니다.' });
    return send(res, 200, toPublicPage(page, page.published!, page.published!.publishedAt));
  }

  const filePath = path.match(/^\/files\/([\w-]+)$/);
  if (method === 'GET' && filePath) {
    const file = files.get(filePath[1]!);
    const isPublic = !!file && isPublicFile(file.id);
    // 비공개 파일은 존재 여부도 알리지 않는다 (404)
    if (!file || (!isPublic && !cookieUser(req))) return send(res, 404, { message: '파일을 찾을 수 없습니다.' });
    const inline = file.mimeType.startsWith('image/');
    res.writeHead(200, {
      'Content-Type': file.mimeType,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      'Cache-Control': isPublic ? 'public, max-age=60' : 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.end(file.data);
  }

  // ---------- 관리자 API
  // CSRF 토큰 발급 — 실제 백엔드는 Spring Security CookieCsrfTokenRepository(HttpOnly 아님)로 XSRF-TOKEN 쿠키를 준다.
  // mock은 발급만 하고 검사하지 않는다(Bearer 토큰을 쓰므로). 계약: 상태를 바꾸는 요청은 X-XSRF-TOKEN 헤더로 같은 값을 보낸다.
  if (method === 'GET' && path === '/api/admin/auth/csrf') {
    res.setHeader('Set-Cookie', `XSRF-TOKEN=${randomUUID()}; SameSite=Lax; Path=/`);
    res.writeHead(204).end();
    return;
  }

  if (method === 'POST' && path === '/api/admin/auth/login') {
    const body = await readJson(req);
    const fail = { message: '아이디 또는 비밀번호가 올바르지 않습니다.' };
    const username = String(body.username ?? '');
    const account = users.find((u) => u.username === username);
    // 감사 기록: 없는 아이디는 입력값을 남기지 않는다(비밀번호를 아이디 칸에 잘못 넣은 경우 등)
    (res as AuditResponse).auditUsername = account ? account.username : '(등록되지 않은 아이디)';
    // 있는 아이디·없는 아이디의 응답(시간·문구·잠금)을 같게 한다 — 계정 존재를 흘리지 않도록(독립 검토 보안 Medium 3)
    // 아이디 없음은 있을 수 없는 계정 — 잠금 횟수에 세지 않고 바로 실패 (실제 백엔드와 같음)
    if (!username) return send(res, 401, fail);
    const now = Date.now();
    // 오래된 기록은 지운다 (임의 아이디로 기록이 끝없이 늘지 않게 — 실제 백엔드는 TTL 저장소)
    for (const [key, value] of loginTries) if (value.lockedUntil < now && now - value.lastAt > LOCK_MINUTES * 60000) loginTries.delete(key);
    const tries = loginTries.get(username) ?? { count: 0, lockedUntil: 0, lastAt: now };
    tries.lastAt = now;
    if (tries.lockedUntil > now) {
      const minutes = Math.ceil((tries.lockedUntil - now) / 60000);
      res.setHeader('Retry-After', String(Math.ceil((tries.lockedUntil - now) / 1000)));
      return send(res, 429, {
        code: 'login-locked',
        message: `로그인을 ${LOGIN_MAX_FAILURES}번 잘못해 잠시 잠겼습니다. ${minutes}분 뒤 다시 시도하거나 기관 관리자에게 비밀번호 초기화를 요청하세요.`,
      });
    }
    const ok = account ? verifyPassword(account, String(body.password ?? '')) : (verifyPassword(DUMMY_USER, String(body.password ?? '')), false);
    if (!ok) {
      tries.count += 1;
      if (tries.count >= LOGIN_MAX_FAILURES) {
        tries.lockedUntil = now + LOCK_MINUTES * 60000;
        tries.count = 0;
      }
      loginTries.set(username, tries);
      return send(res, 401, fail);
    }
    loginTries.delete(username);
    if (!account) return send(res, 401, fail);
    // 비밀번호가 맞을 때만 사용 중지 여부를 알린다 (계정 존재를 흘리지 않도록)
    if (!account.active) return send(res, 403, { message: '사용이 중지된 계정입니다. 기관 관리자에게 문의하세요.' });
    account.lastLoginAt = new Date().toISOString();
    setSessionCookie(res, account);
    return send(res, 200, { user: toSessionUser(account), token: tokenOf(account) });
  }

  if (method === 'POST' && path === '/api/admin/auth/logout') {
    const leaving = authUser(req).user;
    if (leaving) (res as AuditResponse).auditActor = { id: leaving.id, username: leaving.username, name: leaving.name };
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
    return send(res, 204);
  }

  if (!path.startsWith('/api/admin/')) return send(res, 404, { message: 'Not Found' });

  const session = authUser(req);
  if (!session.user) return send(res, 401, { message: session.reason });
  const me = session.user;
  const user = toSessionUser(me);
  (res as AuditResponse).auditActor = { id: me.id, username: me.username, name: me.name };

  if (method === 'GET' && path === '/api/admin/auth/me') return send(res, 200, user);
  // 본문 정리 규칙 — 글·페이지 편집 화면이 서버와 같게 미리 정리하도록 (모든 역할)
  if (method === 'GET' && path === '/api/admin/content-policy') return send(res, 200, { style: settings.contentStyle });

  // ---- 내 비밀번호 변경 (모든 역할). 다른 세션은 끊고 이 세션에 새 토큰을 준다
  if (method === 'POST' && path === '/api/admin/account/password') {
    const body = await readJson(req);
    const current = String(body.currentPassword ?? '');
    const next = String(body.newPassword ?? '');
    if (!verifyPassword(me, current)) {
      return send(res, 400, { message: '입력 내용을 확인하세요.', fieldErrors: { currentPassword: '현재 비밀번호가 맞지 않습니다.' } });
    }
    const error = checkPassword(next, { username: me.username, current });
    if (error) return send(res, 400, { message: '입력 내용을 확인하세요.', fieldErrors: { newPassword: error } });
    setPassword(me, next);
    me.mustChangePassword = false;
    me.sessionVersion += 1;
    me.version += 1;
    setSessionCookie(res, me);
    return send(res, 200, { user: toSessionUser(me), token: tokenOf(me) });
  }

  // 임시 비밀번호로 로그인했으면 비밀번호를 바꾸기 전에는 다른 기능을 쓸 수 없다 (화면 이동과 별개로 서버도 막는다)
  if (me.mustChangePassword) {
    return send(res, 403, { message: '임시 비밀번호를 먼저 바꾸세요.', code: 'password-change-required' });
  }

  // ---- 계정 관리 (기관 관리자만)
  if (path === '/api/admin/users' || path.startsWith('/api/admin/users/')) {
    if (me.role !== 'admin') return send(res, 403, { message: '계정 관리 권한이 없습니다.' });

    if (method === 'GET' && path === '/api/admin/users') return send(res, 200, users.map(toAccount));

    if (method === 'POST' && path === '/api/admin/users') {
      const body = await readJson(req);
      const input = { username: String(body.username ?? '').trim(), name: String(body.name ?? '').trim(), role: String(body.role ?? '') };
      const fieldErrors = validateAccount(input, 'create');
      if (!fieldErrors.username && users.some((u) => u.username === input.username)) fieldErrors.username = '이미 사용 중인 아이디입니다.';
      if (Object.keys(fieldErrors).length) return send(res, 400, { message: '입력 내용을 확인하세요.', fieldErrors });
      const temp = temporaryPassword();
      const created = makeUser(userSeq++, input.username, temp, input.name, input.role as AdminRole);
      created.mustChangePassword = true;
      created.createdAt = new Date().toISOString();
      users.push(created);
      return send(res, 201, { account: toAccount(created), temporaryPassword: temp });
    }

    // 계정 번호는 숫자 — 숫자가 아니면 요청 형식 오류(실제 백엔드와 같음)
    if (/^\/api\/admin\/users\/[^/]*[^\d/][^/]*(\/reset-password)?$/.test(path)) throw new BadRequest();
    const userPath = path.match(/^\/api\/admin\/users\/(\d+)(\/reset-password)?$/);
    const target = userPath ? users.find((u) => u.id === Number(userPath[1])) : undefined;
    if (!userPath || !target) return send(res, 404, { message: '계정을 찾을 수 없습니다.' });
    if (method === 'GET' && !userPath[2]) return send(res, 200, toAccount(target));

    const body = await readJson(req);
    if (versionOf(body) !== target.version) {
      return send(res, 409, { code: 'version-conflict', message: '다른 관리자가 먼저 이 계정을 바꿨습니다. 최신 정보를 불러온 뒤 다시 하세요.' });
    }

    if (method === 'POST' && userPath[2]) {
      if (target.id === me.id) return send(res, 409, { code: 'self-action', message: '본인 비밀번호는 내 계정에서 바꾸세요.' });
      const temp = temporaryPassword();
      setPassword(target, temp);
      target.mustChangePassword = true;
      target.sessionVersion += 1;
      loginTries.delete(target.username);
      target.version += 1;
      return send(res, 200, { account: toAccount(target), temporaryPassword: temp });
    }

    if (method === 'PUT' && !userPath[2]) {
      const input = { name: String(body.name ?? '').trim(), role: String(body.role ?? ''), active: body.active !== false };
      const fieldErrors = validateAccount(input, 'update');
      if (Object.keys(fieldErrors).length) return send(res, 400, { message: '입력 내용을 확인하세요.', fieldErrors });
      if (target.id === me.id && !input.active) return send(res, 409, { code: 'self-action', message: '본인 계정은 비활성화할 수 없습니다.' });
      const losesAdmin = target.role === 'admin' && target.active && (input.role !== 'admin' || !input.active);
      const otherAdmins = users.filter((u) => u.id !== target.id && u.role === 'admin' && u.active).length;
      if (losesAdmin && otherAdmins === 0) {
        return send(res, 409, {
          code: 'last-admin',
          message: '마지막 기관 관리자는 강등하거나 비활성화할 수 없습니다. 다른 계정을 먼저 기관 관리자로 지정하세요.',
        });
      }
      const ROLE_NAME: Record<string, string> = { admin: '기관 관리자', editor: '콘텐츠 담당자' };
      const changes = [
        target.name !== input.name ? `이름: ${target.name} → ${input.name}` : '',
        target.role !== input.role ? `역할: ${ROLE_NAME[target.role]} → ${ROLE_NAME[input.role]}` : '',
        target.active !== input.active ? `사용: ${target.active ? '사용 중' : '사용 중지'} → ${input.active ? '사용 중' : '사용 중지'}` : '',
      ].filter(Boolean);
      (res as AuditResponse).auditDetail = changes.length ? changes.join(', ') : '바뀐 내용 없음';
      const deactivated = target.active && !input.active;
      target.name = input.name;
      target.role = input.role as AdminRole;
      target.active = input.active;
      if (deactivated) target.sessionVersion += 1; // 기존 세션 즉시 차단
      target.version += 1;
      return send(res, 200, toAccount(target));
    }
  }

  // ---- 파일 정보 조회 (본문 이미지 목록의 원래 파일 이름). 없는 id는 빼고 돌려준다
  if (method === 'GET' && path === '/api/admin/files') {
    const ids = (url.searchParams.get('ids') ?? '').split(',').map((id) => id.trim()).filter(Boolean).slice(0, 100);
    return send(res, 200, ids.flatMap((id) => (files.has(id) ? [toAttachment(files.get(id)!)] : [])));
  }

  // ---- 사이트 이미지 목록·이미지 교체 (기관 관리자) — 파일 올리기에서 같은 이름 이미지를 바꿀 때
  if (method === 'GET' && path === '/api/admin/site-images') {
    // 조회는 콘텐츠 담당자도(글·페이지의 외부 이미지 가져오기가 씀) — 바꾸기는 기관 관리자만
    return send(res, 200, listSiteImages());
  }
  const replacePath = path.match(/^\/api\/admin\/files\/([\w-]+)$/);
  if (method === 'PUT' && replacePath) {
    if (user.role !== 'admin') return send(res, 403, { message: '이미지를 바꿀 권한이 없습니다.' });
    const target = files.get(replacePath[1]!);
    if (!target || !target.mimeType.startsWith('image/')) return send(res, 404, { message: '바꿀 이미지를 찾을 수 없습니다.' });
    let file: FormDataEntryValue | null = null;
    try {
      file = (await readForm(req, url)).get('file');
    } catch {
      return send(res, 400, { message: '파일을 읽지 못했습니다. 다시 선택하세요.' });
    }
    if (!file || typeof file === 'string') return send(res, 400, { message: '파일을 선택하세요.' });
    const error = checkFile(file.name, file.size, ['image']);
    if (error) return send(res, 400, { message: error });
    const data = Buffer.from(await file.arrayBuffer());
    const signatureError = checkSignature(file.name, new Uint8Array(data.subarray(0, 16)));
    if (signatureError) return send(res, 400, { message: signatureError });
    Object.assign(target, { name: baseName(file.name), size: data.length, mimeType: MIME[extensionOf(file.name)] ?? target.mimeType, data });
    persistFile(target, true);
    return send(res, 200, toAttachment(target));
  }

  // ---- 외부 이미지 가져오기 (기존 누리집 HTML 이전). 사이트 설정의 허용 도메인에서만, https만
  if (method === 'POST' && path === '/api/admin/files/import') {
    const body = await readJson(req);
    const result = await importImage(String(body.url ?? ''));
    return 'error' in result ? send(res, 400, { message: result.error }) : send(res, 201, result.file);
  }

  // ---- 파일 업로드 (콘텐츠 담당자·기관 관리자). 형식·용량은 서버에서 다시 확인한다
  if (method === 'POST' && path === '/api/admin/files') {
    let file: FormDataEntryValue | null = null;
    try {
      file = (await readForm(req, url)).get('file');
    } catch {
      return send(res, 400, { message: '파일을 읽지 못했습니다. 다시 선택하세요.' });
    }
    if (!file || typeof file === 'string') return send(res, 400, { message: '파일을 선택하세요.' });
    const error = checkFile(file.name, file.size);
    if (error) return send(res, 400, { message: error });
    const data = Buffer.from(await file.arrayBuffer());
    // 확장자만 바꾼 파일을 거른다 (계약: 확장자와 내용 모두 확인)
    const signatureError = checkSignature(file.name, new Uint8Array(data.subarray(0, 16)));
    if (signatureError) return send(res, 400, { message: signatureError });
    return send(res, 201, storeFile(`up-${randomUUID()}`, file.name, data));
  }

  if (method === 'GET' && path === '/api/admin/posts/recent') {
    const recent: AdminRecentPost[] = posts
      .filter((p) => p.status !== 'trashed')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 5)
      .map((p) => ({
        id: p.id,
        boardKey: p.board,
        boardName: boards.find((b) => b.key === p.board)?.name ?? p.board,
        title: p.draft.title,
        status: p.status === 'trashed' ? 'unpublished' : p.status,
        updatedAt: p.updatedAt,
      }));
    return send(res, 200, recent);
  }

  // ---- 게시판
  if (method === 'GET' && path === '/api/admin/boards') return send(res, 200, boards.map(withCount));

  const boardPath = path.match(/^\/api\/admin\/boards\/([\w-]+)$/);
  if (method === 'GET' && boardPath) {
    const board = boards.find((b) => b.key === boardPath[1]);
    return board ? send(res, 200, withCount(board)) : send(res, 404, { message: '게시판을 찾을 수 없습니다.' });
  }

  // 게시판 생성·수정은 기관 관리자만 (게시판 유형 추가는 사이트 구조 변경)
  if ((method === 'POST' && path === '/api/admin/boards') || (method === 'PUT' && boardPath)) {
    if (user.role !== 'admin') return send(res, 403, { message: '게시판 설정 권한이 없습니다.' });
    const raw = await readJson(req);
    expectKinds(raw, { listSize: 'integer', categories: 'array' });
    const input = toBoardInput(raw);
    if (method === 'POST') {
      const fieldErrors = validateBoardInput(input);
      if (Object.keys(fieldErrors).length) return send(res, 400, { message: '입력 내용을 확인하세요.', fieldErrors });
      if (boards.some((b) => b.key === input.key))
        return send(res, 409, { code: 'duplicate', message: '이미 사용 중인 게시판 주소입니다.', fieldErrors: { key: '이미 사용 중인 게시판 주소입니다.' } });
      const created = { ...input, createdAt: new Date().toISOString() };
      boards.push(created);
      return send(res, 201, withCount(created));
    }
    const board = boards.find((b) => b.key === boardPath![1]);
    if (!board) return send(res, 404, { message: '게시판을 찾을 수 없습니다.' });
    const fieldErrors = validateBoardInput(input, { checkKey: false });
    if (Object.keys(fieldErrors).length) return send(res, 400, { message: '입력 내용을 확인하세요.', fieldErrors });
    Object.assign(board, { name: input.name, listSize: input.listSize, listType: input.listType, categories: input.categories });
    return send(res, 200, withCount(board));
  }

  // ---- 게시글 (콘텐츠 담당자·기관 관리자 모두 가능)
  if (method === 'GET' && path === '/api/admin/posts') {
    const board = url.searchParams.get('board') ?? '';
    const status = (url.searchParams.get('status') ?? '') as PostStatus | '';
    if (status && !POST_STATUSES.includes(status)) throw new Invalid({ status: '알 수 없는 상태입니다.' });
    const q = (url.searchParams.get('q') ?? '').trim();
    if (q.length > 100) return send(res, 400, { message: '검색어는 100자 이하로 입력하세요.', fieldErrors: { q: '검색어는 100자 이하로 입력하세요.' } });
    const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1);
    const size = Math.min(50, Math.max(1, Number(url.searchParams.get('size') ?? 20) || 20));
    const matched = posts
      .filter(
        (p) =>
          (!board || p.board === board) &&
          (status ? p.status === status : p.status !== 'trashed') &&
          (!q || p.draft.title.includes(q))
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const body: PageResult<AdminPostSummary> = {
      items: matched.slice((page - 1) * size, page * size).map(toSummary),
      page,
      size,
      total: matched.length,
      totalPages: Math.max(1, Math.ceil(matched.length / size)),
    };
    return send(res, 200, body);
  }

  if (method === 'POST' && path === '/api/admin/posts') {
    const body = await readJson(req);
    expectKinds(body, { pinned: 'boolean', attachments: 'array' });
    const board = boards.find((b) => b.key === body.boardKey);
    if (!board) return send(res, 400, { message: '게시판을 선택하세요.', fieldErrors: { boardKey: '게시판을 선택하세요.' } });
    const attachments = resolveAttachments(body.attachments);
    const content = toContent(body, attachments.list);
    const fieldErrors = validatePost(content, 'draft', board.categories);
    if (attachments.error) fieldErrors.attachments = attachments.error;
    if (Object.keys(fieldErrors).length) return send(res, 400, { message: '입력 내용을 확인하세요.', fieldErrors });
    const post: MockPost = {
      id: seq++,
      board: board.key,
      status: 'draft',
      draft: content,
      published: null,
      version: 1,
      updatedAt: new Date().toISOString(),
      updatedBy: user.name,
    };
    posts.push(post);
    return send(res, 201, toAdminPost(post));
  }

  const postPath = path.match(/^\/api\/admin\/posts\/(\d+)(?:\/(publish|unpublish|trash|restore|preview))?$/);
  if (postPath) {
    const post = posts.find((p) => p.id === Number(postPath[1]));
    if (!post) return send(res, 404, { message: '게시글을 찾을 수 없습니다.' });
    const action = postPath[2];
    const board = boards.find((b) => b.key === post.board);

    if (method === 'GET' && !action) return send(res, 200, toAdminPost(post));
    if (method === 'GET' && action === 'preview') {
      return send(res, 200, publicDetail(post, post.draft, post.published?.publishedAt ?? post.updatedAt));
    }

    const body = await readJson(req);
    expectKinds(body, { pinned: 'boolean', attachments: 'array' });
    // 낙관적 잠금: 다른 사람이 먼저 저장했으면 덮어쓰지 않는다
    if (versionOf(body) !== post.version) {
      return send(res, 409, {
        code: 'version-conflict',
        message: '다른 사용자가 먼저 이 글을 저장했습니다. 내 입력은 그대로 두었으니 최신 내용을 확인한 뒤 다시 저장하세요.',
      });
    }
    const touch = () => {
      post.version += 1;
      post.updatedAt = new Date().toISOString();
      post.updatedBy = user.name;
      return send(res, 200, toAdminPost(post));
    };

    if (method === 'PUT' && !action) {
      if (post.status === 'trashed') return send(res, 409, { code: 'invalid-state', message: '휴지통의 글은 복원한 뒤 수정할 수 있습니다.' });
      const attachments = resolveAttachments(body.attachments);
      const content = toContent(body, attachments.list);
      const fieldErrors = validatePost(content, 'draft', board?.categories);
      if (attachments.error) fieldErrors.attachments = attachments.error;
      if (Object.keys(fieldErrors).length) return send(res, 400, { message: '입력 내용을 확인하세요.', fieldErrors });
      post.draft = content;
      return touch();
    }
    if (method === 'POST' && action === 'publish') {
      if (post.status === 'trashed') return send(res, 409, { code: 'invalid-state', message: '휴지통의 글은 게시할 수 없습니다.' });
      const fieldErrors = validatePost(post.draft, 'publish', board?.categories);
      if (Object.keys(fieldErrors).length) return send(res, 400, { message: '게시하려면 입력 내용을 확인하세요.', fieldErrors });
      // 게시 전 본문 검사 — 오류가 있으면 상태를 바꾸지 않고 기존 공개본을 유지한다
      const issues = checkContent(bodyOf(post.draft.bodyHtml), { isUploadedSrc });
      if (hasBlockingIssues(issues)) {
        const count = issues.filter((i) => i.severity === 'error').length;
        return send(res, 400, {
          message: '게시 전 검사에서 고칠 항목이 있습니다.',
          fieldErrors: { body: `본문 검사 오류 ${count}건을 고친 뒤 게시하세요.` },
          issues,
        });
      }
      post.published = { ...post.draft, publishedAt: post.published?.publishedAt ?? new Date().toISOString() };
      post.status = 'published';
      return touch();
    }
    if (method === 'POST' && action === 'unpublish') {
      if (post.status !== 'published') return send(res, 409, { code: 'invalid-state', message: '게시 중인 글만 게시 중단할 수 있습니다.' });
      post.status = 'unpublished';
      return touch();
    }
    if (method === 'POST' && action === 'trash') {
      if (post.status === 'trashed') return send(res, 409, { code: 'invalid-state', message: '이미 휴지통에 있는 글입니다.' });
      post.status = 'trashed';
      return touch();
    }
    if (method === 'POST' && action === 'restore') {
      if (post.status !== 'trashed') return send(res, 409, { code: 'invalid-state', message: '휴지통의 글만 복원할 수 있습니다.' });
      // 복원은 초안으로 — 자동 재게시하지 않는다
      post.status = 'draft';
      return touch();
    }
  }

  // ---- 변경 기록 조회 (기관 관리자만, 수정·삭제 API 없음)
  if (path === '/api/admin/audit' || path.startsWith('/api/admin/audit/')) {
    if (me.role !== 'admin') return send(res, 403, { message: '변경 기록 조회 권한이 없습니다.' });
    if (method !== 'GET' || path !== '/api/admin/audit') return send(res, 405, { message: '변경 기록은 고치거나 지울 수 없습니다.' });
    const q = url.searchParams;
    const category = q.get('category') as AuditCategory | null;
    const actor = (q.get('actor') ?? '').trim().toLowerCase();
    const result = q.get('result');
    const from = q.get('from') ?? '';
    const to = q.get('to') ?? '';
    // 실제 백엔드와 같은 검사: 날짜(YYYY-MM-DD)·쪽 번호·크기는 형식이 틀리면 요청 형식 오류, 분류·결과는 칸 오류
    if ([from, to].some((d) => d && !isIsoDate(d))) throw new BadRequest();
    if (['page', 'size'].some((k) => q.has(k) && !/^-?\d+$/.test(q.get(k)!.trim()))) throw new BadRequest();
    const auditErrors: Record<string, string> = {};
    if (category && !(category in AUDIT_CATEGORIES)) auditErrors.category = '알 수 없는 분류입니다.';
    if (result && !['success', 'denied', 'failure'].includes(result)) auditErrors.result = '알 수 없는 결과입니다.';
    if (Object.keys(auditErrors).length) throw new Invalid(auditErrors);
    const page = Math.max(1, Number(q.get('page') ?? 1) || 1);
    const size = Math.min(100, Math.max(1, Number(q.get('size') ?? 30) || 30));
    const matched = auditLog
      .filter(
        (e) =>
          (!category || AUDIT_ACTIONS[e.action].category === category) &&
          (!actor || (e.actor?.username ?? '').toLowerCase().includes(actor) || (e.actor?.name ?? '').toLowerCase().includes(actor)) &&
          (!result || e.result === result) &&
          (!from || kstDate(e.at) >= from) &&
          (!to || kstDate(e.at) <= to)
      )
      .slice()
      .reverse();
    return send(res, 200, {
      items: matched.slice((page - 1) * size, page * size),
      page,
      size,
      total: matched.length,
      totalPages: Math.max(1, Math.ceil(matched.length / size)),
    });
  }

  // ---- 사이트 설정 (기관 관리자만)
  if (path === '/api/admin/settings') {
    if (user.role !== 'admin') return send(res, 403, { message: '사이트 설정 권한이 없습니다.' });
    if (method === 'GET') return send(res, 200, settings);
    if (method === 'PUT') {
      const body = await readJson(req);
      if (versionOf(body) !== settings.version) {
        return send(res, 409, { code: 'version-conflict', message: '다른 관리자가 먼저 설정을 저장했습니다. 최신 설정을 불러온 뒤 다시 바꾸세요.' });
      }
      const text = (key: string) => String(body[key] ?? '').trim();
      const logoId = (body.logo as { id?: unknown } | null)?.id;
      const logo = logoId ? files.get(String(logoId)) : undefined;
      const input: SiteSettingsInput = {
        name: text('name'),
        logo: logo ? toAttachment(logo) : null,
        address: text('address'),
        phone: text('phone'),
        hours: text('hours'),
        fax: text('fax'),
        copyright: text('copyright'),
        identifier: text('identifier'),
        sns: (Array.isArray(body.sns) ? body.sns : []).map((item) => ({
          kind: String((item as { kind?: unknown }).kind) as SnsKind,
          url: String((item as { url?: unknown }).url ?? '').trim(),
        })),
        contentStyle: body.contentStyle as SiteSettingsInput['contentStyle'],
        imageImportDomains: (Array.isArray(body.imageImportDomains) ? body.imageImportDomains : []).map((d) => String(d).trim().toLowerCase()).filter(Boolean),
        // 계정 정책 (계약 1.1.0) — 빼면 지금 값 유지. mock은 값만 저장하고 정책(주기 안내·강제)은 흉내 내지 않는다(실제 백엔드가 적용)
        passwordMaxAgeDays: body.passwordMaxAgeDays === undefined ? settings.passwordMaxAgeDays : (body.passwordMaxAgeDays as number),
        passwordExpiryAction: body.passwordExpiryAction === undefined ? settings.passwordExpiryAction : (body.passwordExpiryAction as 'notice' | 'force'),
      };
      const fieldErrors = validateSettings(input);
      if (logoId && !logo) fieldErrors.logo = '로고 파일을 다시 올리세요.';
      else if (logo && !logo.mimeType.startsWith('image/')) fieldErrors.logo = '로고는 이미지 파일만 쓸 수 있습니다.';
      if (Object.keys(fieldErrors).length) return send(res, 400, { message: '입력 내용을 확인하세요.', fieldErrors });
      Object.assign(settings, input, { version: settings.version + 1, updatedAt: new Date().toISOString(), updatedBy: user.name });
      return send(res, 200, settings);
    }
  }

  // ---- 사이트 본문 CSS (기관 관리자만)
  if (path === '/api/admin/site-css' || path === '/api/admin/site-css/restore') {
    if (user.role !== 'admin') return send(res, 403, { message: '본문 CSS를 바꿀 권한이 없습니다.' });
    if (method === 'GET' && path === '/api/admin/site-css') return send(res, 200, toAdminSiteCss());
    const stale = () => send(res, 409, { code: 'version-conflict', message: '다른 관리자가 먼저 본문 CSS를 바꿨습니다. 새로고침한 뒤 다시 올리세요.' });
    if (method === 'PUT' && path === '/api/admin/site-css') {
      const body = await readJson(req);
      if (versionOf(body) !== siteCss.current.version) return stale();
      const { input, error } = readSiteCssInput(body);
      if (!input) return send(res, 400, { message: error });
      replaceSiteCss(input, user.name);
      (res as AuditResponse).auditDetail = input.sources.length ? `파일 ${input.sources.map((f) => f.name).join(', ')} · 규칙 ${siteCssResult.rules}개` : '본문 CSS 비움';
      return send(res, 200, toAdminSiteCss());
    }
    if (method === 'POST' && path === '/api/admin/site-css/restore') {
      const body = await readJson(req);
      if (versionOf(body) !== siteCss.current.version) return stale();
      const target = siteCss.history.find((v) => v.version === Number(body.target));
      if (!target) return send(res, 404, { message: '되돌릴 버전을 찾을 수 없습니다.' });
      replaceSiteCss(target.input, user.name);
      (res as AuditResponse).auditDetail = `v${target.version}의 내용으로`;
      return send(res, 200, toAdminSiteCss());
    }
  }

  // ---- 메뉴 설정 (기관 관리자만)
  if (path === '/api/admin/menu') {
    if (user.role !== 'admin') return send(res, 403, { message: '메뉴 설정 권한이 없습니다.' });
    if (method === 'GET') return send(res, 200, toAdminMenu());
    if (method === 'PUT') {
      const body = await readJson(req);
      if (versionOf(body) !== menu.version) {
        return send(res, 409, { code: 'version-conflict', message: '다른 관리자가 먼저 메뉴를 저장했습니다. 최신 메뉴를 불러온 뒤 다시 바꾸세요.' });
      }
      // 분류 목록이 없거나 배열이 아니면 거부 — 메뉴를 통째로 지워 저장하지 않게 (실제 백엔드와 같음)
      if (!Array.isArray(body.groups)) return send(res, 400, { message: '입력 내용을 확인하세요.', fieldErrors: { groups: '메뉴 분류 목록이 없습니다.' } });
      const groups = body.groups as AdminMenuGroup[];
      // 분류는 추가·삭제할 수 있다. 분류·항목 id는 화면이 만든 값을 쓰되 형식이 이상하거나 겹치면 새로 붙인다 (실제 백엔드와 같음)
      const groupIds = new Set<string>();
      const itemIds = new Set<string>();
      const freshId = (raw: unknown, prefix: string, used: Set<string>) => {
        let id = typeof raw === 'string' || typeof raw === 'number' ? String(raw) : '';
        if (!/^[\w-]{1,40}$/.test(id) || used.has(id)) id = `${prefix}${randomUUID().slice(0, 8)}`;
        used.add(id);
        return id;
      };
      const clean: AdminMenuGroup[] = groups.map((g) => ({
        id: freshId(g.id, 'g-', groupIds),
        label: String(g.label ?? '').trim(),
        visible: g.visible !== false,
        items: (Array.isArray(g.items) ? g.items : []).map((i) => ({
          id: freshId(i.id, 'i-', itemIds),
          label: String(i.label ?? '').trim(),
          visible: i.visible !== false,
          target:
            i.target?.kind === 'board'
              ? { kind: 'board' as const, key: String(i.target.key) }
              : { kind: 'page' as const, path: String((i.target as { path?: unknown })?.path ?? '') },
        })),
      }));
      const fieldErrors = validateMenu(clean);
      const seen = new Set<string>();
      clean.forEach((g, gi) =>
        g.items.forEach((item, ii) => {
          const key = targetKey(item.target);
          const exists =
            item.target.kind === 'board'
              ? boards.some((b) => b.key === (item.target as { key: string }).key)
              : // 휴지통 페이지도 연결은 유지한다 — 방문자에게만 숨겨진다(관리 화면 안내와 같은 정책)
                pages.some((p) => p.path === (item.target as { path: string }).path);
          if (!exists) fieldErrors[`item-${gi}-${ii}`] = '연결한 게시판·페이지가 없습니다. 항목을 빼세요.';
          else if (seen.has(key)) fieldErrors[`item-${gi}-${ii}`] = '같은 게시판·페이지가 메뉴에 이미 있습니다.';
          seen.add(key);
        })
      );
      if (Object.keys(fieldErrors).length) return send(res, 400, { message: '입력 내용을 확인하세요.', fieldErrors });
      menu.groups = clean;
      menu.version += 1;
      menu.updatedAt = new Date().toISOString();
      menu.updatedBy = user.name;
      return send(res, 200, toAdminMenu());
    }
  }

  // ---- 고정 페이지 (콘텐츠 담당자·기관 관리자 모두 내용 편집 가능. 주소·템플릿·보호 여부는 바꿀 수 없다)
  if (method === 'GET' && path === '/api/admin/pages') {
    const status = (url.searchParams.get('status') ?? '') as PostStatus | '';
    if (status && !POST_STATUSES.includes(status)) throw new Invalid({ status: '알 수 없는 상태입니다.' });
    const list = pages
      .filter((p) => (status ? p.status === status : p.status !== 'trashed'))
      // 납품 때 구성한 순서 (상위 페이지 다음에 하위 페이지)
      .sort((a, b) => a.id - b.id)
      .map(toPageSummary);
    return send(res, 200, list);
  }

  // 페이지 추가 — 기관 관리자만 (사이트 구조 변경). 빈 초안으로 만들고 메뉴 연결은 메뉴설정에서
  if (method === 'POST' && path === '/api/admin/pages') {
    if (user.role !== 'admin') return send(res, 403, { message: '페이지 추가 권한이 없습니다.' });
    const body = await readJson(req);
    const input = { path: normalizePagePath(String(body.path ?? '')), title: String(body.title ?? '').trim(), template: String(body.template ?? '') as PageTemplate };
    const fieldErrors = validatePageCreate(input);
    if (Object.keys(fieldErrors).length) return send(res, 400, { message: '입력 내용을 확인하세요.', fieldErrors });
    const existing = pages.find((p) => p.path === input.path);
    if (existing) {
      const message = existing.status === 'trashed' ? '휴지통에 같은 주소의 페이지가 있습니다. 복원하거나 다른 주소를 쓰세요.' : '이미 있는 주소입니다.';
      return send(res, 409, { code: 'duplicate', message, fieldErrors: { path: message } });
    }
    const now = new Date().toISOString();
    const content: PageContent = { title: input.title, bodyHtml: '', attachments: [], fields: {} };
    const page: MockPage = {
      id: Math.max(0, ...pages.map((p) => p.id)) + 1,
      path: input.path,
      template: input.template,
      protected: false,
      status: 'draft',
      draft: content,
      published: null,
      version: 1,
      updatedAt: now,
      updatedBy: user.name,
    };
    pages.push(page);
    return send(res, 201, toAdminPage(page));
  }

  const pagePath = path.match(/^\/api\/admin\/pages\/(\d+)(?:\/(publish|unpublish|trash|restore|preview))?$/);
  if (pagePath) {
    const page = pages.find((p) => p.id === Number(pagePath[1]));
    if (!page) return send(res, 404, { message: '페이지를 찾을 수 없습니다.' });
    const action = pagePath[2];

    if (method === 'GET' && !action) return send(res, 200, toAdminPage(page));
    if (method === 'GET' && action === 'preview') {
      return send(res, 200, toPublicPage(page, page.draft, page.published?.publishedAt ?? page.updatedAt));
    }

    const body = await readJson(req);
    expectKinds(body, { fields: 'object', attachments: 'array' });
    if (versionOf(body) !== page.version) {
      return send(res, 409, {
        code: 'version-conflict',
        message: '다른 사용자가 먼저 이 페이지를 저장했습니다. 내 입력은 그대로 두었으니 최신 내용을 확인한 뒤 다시 저장하세요.',
      });
    }
    const touch = () => {
      page.version += 1;
      page.updatedAt = new Date().toISOString();
      page.updatedBy = user.name;
      return send(res, 200, toAdminPage(page));
    };

    if (method === 'PUT' && !action) {
      if (page.status === 'trashed') return send(res, 409, { code: 'invalid-state', message: '휴지통의 페이지는 복원한 뒤 수정할 수 있습니다.' });
      const attachments = resolveAttachments(body.attachments);
      const rawFields = (body.fields ?? {}) as Record<string, unknown>;
      // 템플릿에 정의된 칸만 받는다
      const fields = Object.fromEntries(
        PAGE_TEMPLATES[page.template].fields.map((f) => [f.key, String(rawFields[f.key] ?? '').trim()]).filter(([, v]) => v)
      );
      const content: PageContent = {
        title: String(body.title ?? '').trim(),
        bodyHtml: cleanHtml(body.bodyHtml),
        attachments: attachments.list,
        fields,
      };
      const fieldErrors = validatePage(content, page.template, 'draft');
      if (attachments.error) fieldErrors.attachments = attachments.error;
      if (Object.keys(fieldErrors).length) return send(res, 400, { message: '입력 내용을 확인하세요.', fieldErrors });
      page.draft = content;
      return touch();
    }
    if (method === 'POST' && action === 'publish') {
      if (page.status === 'trashed') return send(res, 409, { code: 'invalid-state', message: '휴지통의 페이지는 게시할 수 없습니다.' });
      const fieldErrors = validatePage(page.draft, page.template, 'publish');
      if (Object.keys(fieldErrors).length) return send(res, 400, { message: '게시하려면 입력 내용을 확인하세요.', fieldErrors });
      const issues = checkContent(bodyOf(page.draft.bodyHtml), { isUploadedSrc });
      if (hasBlockingIssues(issues)) {
        const count = issues.filter((i) => i.severity === 'error').length;
        return send(res, 400, {
          message: '게시 전 검사에서 고칠 항목이 있습니다.',
          fieldErrors: { body: `본문 검사 오류 ${count}건을 고친 뒤 게시하세요.` },
          issues,
        });
      }
      page.published = { ...page.draft, fields: { ...page.draft.fields }, publishedAt: new Date().toISOString() };
      page.status = 'published';
      return touch();
    }
    if (method === 'POST' && (action === 'unpublish' || action === 'trash') && page.protected) {
      return send(res, 409, { code: 'protected-page', message: '보호 페이지는 게시 중단하거나 휴지통으로 옮길 수 없습니다. 내용을 수정해 다시 게시하세요.' });
    }
    if (method === 'POST' && action === 'unpublish') {
      if (page.status !== 'published') return send(res, 409, { code: 'invalid-state', message: '게시 중인 페이지만 게시 중단할 수 있습니다.' });
      page.status = 'unpublished';
      return touch();
    }
    if (method === 'POST' && action === 'trash') {
      if (page.status === 'trashed') return send(res, 409, { code: 'invalid-state', message: '이미 휴지통에 있는 페이지입니다.' });
      page.status = 'trashed';
      return touch();
    }
    if (method === 'POST' && action === 'restore') {
      if (page.status !== 'trashed') return send(res, 409, { code: 'invalid-state', message: '휴지통의 페이지만 복원할 수 있습니다.' });
      page.status = 'draft';
      return touch();
    }
  }

  send(res, 404, { message: 'Not Found' });
};

const server = createServer(async (req, res) => {
  try {
    await handle(req, res);
  } catch (error) {
    if (res.headersSent) return;
    if (error instanceof BadRequest) return send(res, 400, { message: '요청 형식이 올바르지 않습니다.' });
    if (error instanceof Invalid) return send(res, 400, { message: error.message, fieldErrors: error.fieldErrors });
    console.error('[mock-api]', error);
    send(res, 500, { message: '서버 오류가 발생했습니다.' });
  }
});

const restored = loadState();
if (DATA_DIR && !restored) {
  // 처음 데이터의 첨부 파일 내용도 저장해 둔다
  for (const f of files.values()) persistFile(f);
  saveState();
}

server.listen(PORT, () => {
  console.log(
    `[mock-api] http://localhost:${PORT}  (게시판 ${boards.length}개, 게시글 ${posts.length}건, 페이지 ${pages.length}개, 계정 ${users.length}개)` +
      (DATA_DIR ? `\n[mock-api] ${restored ? '저장된 데이터를 불러왔습니다' : '처음 데이터로 시작합니다'} — ${DATA_DIR} (처음 상태로: pnpm mock:reset)` : '')
  );
});
