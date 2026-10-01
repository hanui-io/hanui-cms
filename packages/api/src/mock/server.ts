/**
 * 개발용 mock API 서버 — 공개·관리자 API 계약(src/types.ts, src/admin-types.ts)을 흉내 낸다. 백엔드(전자정부 v5)로 대체된다.
 * 실행: pnpm mock  (Node 22.6+ 타입 제거 실행)  → http://localhost:4010
 * 데이터는 메모리에만 있어 서버를 다시 켜면 처음 상태로 돌아간다.
 * mock 데이터로 확인한 화면은 납품 완료로 보지 않는다.
 *
 * 개발용 계정 (mock 전용 — 실제 계정이 아니다)
 *   admin  / admin1234!   기관 관리자
 *   editor / editor1234!  콘텐츠 담당자
 *
 * 게시글은 편집본(draft)과 공개본(published)을 따로 둔다 — 공개 API는 공개본만, 관리자 API는 편집본을 다룬다.
 * 보안 주의: 실제 백엔드는 bodyJson에서 HTML을 직접 만들고 허용 태그만 남긴다. mock은 받은 bodyHtml을 그대로 쓴다.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Attachment, PageResult, PublicPostDetail, PublicPostSummary } from '../types.ts';
import type {
  AdminBoard,
  AdminBoardInput,
  AdminPost,
  AdminPostSummary,
  AdminRecentPost,
  AdminUser,
  PostContent,
  PostStatus,
} from '../admin-types.ts';
import { validateBoardInput } from '../board-validation.ts';
import { validatePost } from '../post-validation.ts';

const PORT = Number(process.env.MOCK_PORT ?? 4010);

// ---------------------------------------------------------------- 데이터

interface MockPost {
  id: number;
  board: string;
  status: PostStatus;
  /** 편집본 */
  draft: PostContent;
  /** 공개본 (한 번도 게시하지 않았으면 null) */
  published: (PostContent & { publishedAt: string }) | null;
  attachments: Attachment[];
  version: number;
  updatedAt: string;
  updatedBy: string;
}

const users: (AdminUser & { password: string })[] = [
  { id: 1, username: 'admin', password: 'admin1234!', name: '김관리', role: 'admin' },
  { id: 2, username: 'editor', password: 'editor1234!', name: '이담당', role: 'editor' },
];

const boards: Omit<AdminBoard, 'postCount'>[] = [
  { key: 'notices', name: '공지사항', listSize: 10, categories: ['일반', '채용', '입찰'], createdAt: '2026-09-01T00:00:00.000Z' },
  { key: 'resources', name: '자료실', listSize: 10, categories: [], createdAt: '2026-09-01T00:00:00.000Z' },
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
};

const makeAttachments = (id: number): Attachment[] =>
  id % 3 === 0
    ? [
        { id: `f${id}-1`, name: `안내문_${id}.pdf`, size: 240 * 1024, mimeType: 'application/pdf', url: `http://localhost:${PORT}/files/f${id}-1` },
        { id: `f${id}-2`, name: `신청서_${id}.hwp`, size: 17 * 1024, mimeType: 'application/x-hwp', url: `http://localhost:${PORT}/files/f${id}-2` },
      ]
    : [];

const sampleHtml = (title: string) =>
  `<h2>안내 개요</h2><p>${title}에 관한 내용을 알려드립니다. 자세한 사항은 아래를 확인해 주시기 바랍니다.</p>` +
  `<ul><li><p>대상: 기관 누리집 이용자</p></li><li><p>기간: 2026년 10월 1일 ~ 10월 31일</p></li></ul>` +
  `<h2>문의</h2><p>담당 부서로 연락해 주시기 바랍니다.</p>`;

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
      bodyJson: null,
      bodyHtml: sampleHtml(base),
    };
    posts.push({
      id: seq,
      board,
      status: 'published',
      draft: { ...content },
      published: { ...content, publishedAt: date },
      attachments: makeAttachments(seq),
      version: 1,
      updatedAt: date,
      updatedBy: '이담당',
    });
    seq++;
  }
}

const withCount = (b: Omit<AdminBoard, 'postCount'>): AdminBoard => ({
  ...b,
  postCount: posts.filter((p) => p.board === b.key && p.status !== 'trashed').length,
});

const sameContent = (a: PostContent, b: PostContent) =>
  a.title === b.title && a.category === b.category && a.pinned === b.pinned && a.bodyHtml === b.bodyHtml;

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
  const { id, boardKey, title, category, pinned, status, hasUnpublishedChanges, updatedAt, updatedBy } = toAdminPost(p);
  return { id, boardKey, title, category, pinned, status, hasUnpublishedChanges, updatedAt, updatedBy };
};

// ---------------------------------------------------------------- 공통

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
};

const send = (res: ServerResponse, status: number, body?: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...CORS });
  res.end(body === undefined ? '' : JSON.stringify(body));
};

const readJson = (req: IncomingMessage) =>
  new Promise<Record<string, unknown>>((resolve) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });

/** mock 토큰: "mock-<userId>". 실제 백엔드는 세션 쿠키 등으로 대체 */
const authUser = (req: IncomingMessage) => {
  const match = (req.headers.authorization ?? '').match(/^Bearer mock-(\d+)$/);
  const user = match ? users.find((u) => u.id === Number(match[1])) : undefined;
  return user ? { id: user.id, username: user.username, name: user.name, role: user.role } : null;
};

const toBoardInput = (body: Record<string, unknown>): AdminBoardInput => ({
  key: String(body.key ?? '').trim(),
  name: String(body.name ?? '').trim(),
  listSize: Number(body.listSize),
  categories: Array.isArray(body.categories) ? body.categories.map((c) => String(c).trim()).filter(Boolean) : [],
});

const toContent = (body: Record<string, unknown>): PostContent => ({
  title: String(body.title ?? '').trim(),
  category: body.category ? String(body.category) : undefined,
  pinned: body.pinned === true,
  bodyJson: body.bodyJson ?? null,
  bodyHtml: String(body.bodyHtml ?? ''),
});

const publicDetail = (p: MockPost, content: PostContent, publishedAt: string): PublicPostDetail => ({
  id: p.id,
  title: content.title,
  category: content.category,
  publishedAt,
  bodyHtml: content.bodyHtml,
  attachments: p.attachments,
});

// ---------------------------------------------------------------- 라우팅

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const path = url.pathname;
  const method = req.method ?? 'GET';
  if (method === 'OPTIONS') return send(res, 204);

  // ---------- 공개 API (공개본만)
  const pubList = path.match(/^\/api\/public\/boards\/([\w-]+)\/posts$/);
  const pubDetail = path.match(/^\/api\/public\/boards\/([\w-]+)\/posts\/(\d+)$/);

  if (method === 'GET' && path === '/api/public/boards') {
    return send(res, 200, boards.map(({ key, name, listSize, categories }) => ({ key, name, listSize, categories })));
  }

  if (method === 'GET' && pubList) {
    const board = boards.find((b) => b.key === pubList[1]);
    if (!board) return send(res, 404, { message: '게시판을 찾을 수 없습니다.' });
    const q = (url.searchParams.get('q') ?? '').trim();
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
      hasAttachment: p.attachments.length > 0,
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

  if (method === 'GET' && /^\/files\/[\w-]+$/.test(path)) {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="mock.bin"' });
    return res.end('mock file');
  }

  // ---------- 관리자 API
  if (method === 'POST' && path === '/api/admin/auth/login') {
    const body = await readJson(req);
    const user = users.find((u) => u.username === body.username && u.password === body.password);
    if (!user) return send(res, 401, { message: '아이디 또는 비밀번호가 올바르지 않습니다.' });
    const { password: _p, ...publicUser } = user;
    return send(res, 200, { user: publicUser, token: `mock-${user.id}` });
  }

  if (!path.startsWith('/api/admin/')) return send(res, 404, { message: 'Not Found' });

  const user = authUser(req);
  if (!user) return send(res, 401, { message: '로그인이 필요합니다.' });

  if (method === 'GET' && path === '/api/admin/auth/me') return send(res, 200, user);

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
    const input = toBoardInput(await readJson(req));
    if (method === 'POST') {
      const fieldErrors = validateBoardInput(input);
      if (Object.keys(fieldErrors).length) return send(res, 400, { message: '입력 내용을 확인하세요.', fieldErrors });
      if (boards.some((b) => b.key === input.key))
        return send(res, 409, { message: '이미 사용 중인 게시판 주소입니다.', fieldErrors: { key: '이미 사용 중인 게시판 주소입니다.' } });
      const created = { ...input, createdAt: new Date().toISOString() };
      boards.push(created);
      return send(res, 201, withCount(created));
    }
    const board = boards.find((b) => b.key === boardPath![1]);
    if (!board) return send(res, 404, { message: '게시판을 찾을 수 없습니다.' });
    const fieldErrors = validateBoardInput(input, { checkKey: false });
    if (Object.keys(fieldErrors).length) return send(res, 400, { message: '입력 내용을 확인하세요.', fieldErrors });
    Object.assign(board, { name: input.name, listSize: input.listSize, categories: input.categories });
    return send(res, 200, withCount(board));
  }

  // ---- 게시글 (콘텐츠 담당자·기관 관리자 모두 가능)
  if (method === 'GET' && path === '/api/admin/posts') {
    const board = url.searchParams.get('board') ?? '';
    const status = (url.searchParams.get('status') ?? '') as PostStatus | '';
    const q = (url.searchParams.get('q') ?? '').trim();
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
    const board = boards.find((b) => b.key === body.boardKey);
    if (!board) return send(res, 400, { message: '게시판을 선택하세요.', fieldErrors: { boardKey: '게시판을 선택하세요.' } });
    const content = toContent(body);
    const fieldErrors = validatePost(content, 'draft', board.categories);
    if (Object.keys(fieldErrors).length) return send(res, 400, { message: '입력 내용을 확인하세요.', fieldErrors });
    const post: MockPost = {
      id: seq++,
      board: board.key,
      status: 'draft',
      draft: content,
      published: null,
      attachments: [],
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
    // 낙관적 잠금: 다른 사람이 먼저 저장했으면 덮어쓰지 않는다
    if (Number(body.version) !== post.version) {
      return send(res, 409, {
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
      if (post.status === 'trashed') return send(res, 409, { message: '휴지통의 글은 복원한 뒤 수정할 수 있습니다.' });
      const content = toContent(body);
      const fieldErrors = validatePost(content, 'draft', board?.categories);
      if (Object.keys(fieldErrors).length) return send(res, 400, { message: '입력 내용을 확인하세요.', fieldErrors });
      post.draft = content;
      return touch();
    }
    if (method === 'POST' && action === 'publish') {
      if (post.status === 'trashed') return send(res, 409, { message: '휴지통의 글은 게시할 수 없습니다.' });
      const fieldErrors = validatePost(post.draft, 'publish', board?.categories);
      if (Object.keys(fieldErrors).length) return send(res, 400, { message: '게시하려면 입력 내용을 확인하세요.', fieldErrors });
      post.published = { ...post.draft, publishedAt: post.published?.publishedAt ?? new Date().toISOString() };
      post.status = 'published';
      return touch();
    }
    if (method === 'POST' && action === 'unpublish') {
      if (post.status !== 'published') return send(res, 409, { message: '게시 중인 글만 게시 중단할 수 있습니다.' });
      post.status = 'unpublished';
      return touch();
    }
    if (method === 'POST' && action === 'trash') {
      post.status = 'trashed';
      return touch();
    }
    if (method === 'POST' && action === 'restore') {
      if (post.status !== 'trashed') return send(res, 409, { message: '휴지통의 글만 복원할 수 있습니다.' });
      // 복원은 초안으로 — 자동 재게시하지 않는다
      post.status = 'draft';
      return touch();
    }
  }

  send(res, 404, { message: 'Not Found' });
});

server.listen(PORT, () => {
  console.log(`[mock-api] http://localhost:${PORT}  (게시판 ${boards.length}개, 게시글 ${posts.length}건, 계정 admin·editor)`);
});
