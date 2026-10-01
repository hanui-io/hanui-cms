/**
 * 개발용 mock API 서버 — 공개·관리자 API 계약(src/types.ts, src/admin-types.ts)을 흉내 낸다. 백엔드(전자정부 v5)로 대체된다.
 * 실행: pnpm mock  (Node 22.6+ 타입 제거 실행)  → http://localhost:4010
 * 데이터는 메모리에만 있어 서버를 다시 켜면 처음 상태로 돌아간다.
 * mock 데이터로 확인한 화면은 납품 완료로 보지 않는다.
 *
 * 개발용 계정 (mock 전용 — 실제 계정이 아니다)
 *   admin  / admin1234!   기관 관리자
 *   editor / editor1234!  콘텐츠 담당자
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Attachment, PageResult, PublicPostDetail, PublicPostSummary } from '../types.ts';
import type { AdminBoard, AdminBoardInput, AdminRecentPost, AdminUser } from '../admin-types.ts';
import { validateBoardInput } from '../board-validation.ts';

const PORT = Number(process.env.MOCK_PORT ?? 4010);

// ---------------------------------------------------------------- 데이터

interface MockPost extends PublicPostDetail {
  board: string;
  status: AdminRecentPost['status'];
  updatedAt: string;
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

const bodyHtml = (title: string) => `
<h2>안내 개요</h2>
<p>${title}에 관한 내용을 알려드립니다. 자세한 사항은 아래를 확인해 주시기 바랍니다.</p>
<ul><li>대상: 기관 누리집 이용자</li><li>기간: 2026년 10월 1일 ~ 10월 31일</li></ul>
<h2>문의</h2>
<p>담당 부서로 연락해 주시기 바랍니다.</p>
<table><caption>문의처 안내 표로 부서와 전화번호로 구성되어 있다.</caption>
<thead><tr><th scope="col">부서</th><th scope="col">전화번호</th></tr></thead>
<tbody><tr><td>기획팀</td><td>000-0000-0000</td></tr></tbody></table>`;

const posts: MockPost[] = [];
let seq = 1;
for (const board of Object.keys(titles)) {
  const count = board === 'notices' ? 24 : 6;
  for (let i = 0; i < count; i++) {
    const list = titles[board]!;
    const title = list[i % list.length]!;
    const date = new Date(Date.UTC(2026, 8, 28 - i, 1)).toISOString();
    posts.push({
      id: seq,
      board,
      title: i < list.length ? title : `${title} (${Math.floor(i / list.length) + 1})`,
      publishedAt: date,
      updatedAt: date,
      status: 'published',
      bodyHtml: bodyHtml(title),
      attachments: makeAttachments(seq),
      // 분류를 쓰는 게시판은 순서대로 분류를 붙인다 (공지사항: 일반·채용·입찰)
      category: board === 'notices' ? ['일반', '채용', '입찰'][i % 3] : undefined,
    });
    seq++;
  }
}

const withCount = (b: Omit<AdminBoard, 'postCount'>): AdminBoard => ({
  ...b,
  postCount: posts.filter((p) => p.board === b.key).length,
});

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

// ---------------------------------------------------------------- 라우팅

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const path = url.pathname;
  const method = req.method ?? 'GET';
  if (method === 'OPTIONS') return send(res, 204);

  // ---------- 공개 API (게시본만)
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
    const matched = posts
      .filter(
        (p) =>
          p.board === board.key &&
          p.status === 'published' &&
          (!q || p.title.includes(q)) &&
          (!category || p.category === category)
      )
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    const total = matched.length;
    const items: PublicPostSummary[] = matched.slice((page - 1) * size, page * size).map((p, i) => ({
      id: p.id,
      number: total - (page - 1) * size - i,
      title: p.title,
      publishedAt: p.publishedAt,
      hasAttachment: p.attachments.length > 0,
      category: p.category,
    }));
    const body: PageResult<PublicPostSummary> = { items, page, size, total, totalPages: Math.max(1, Math.ceil(total / size)) };
    return send(res, 200, body);
  }

  if (method === 'GET' && pubDetail) {
    const post = posts.find((p) => p.board === pubDetail[1] && p.id === Number(pubDetail[2]) && p.status === 'published');
    if (!post) return send(res, 404, { message: '게시글을 찾을 수 없습니다.' });
    const { board: _b, status: _s, updatedAt: _u, ...publicPost } = post;
    return send(res, 200, publicPost);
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

  if (path.startsWith('/api/admin/')) {
    const user = authUser(req);
    if (!user) return send(res, 401, { message: '로그인이 필요합니다.' });

    if (method === 'GET' && path === '/api/admin/auth/me') return send(res, 200, user);

    if (method === 'GET' && path === '/api/admin/posts/recent') {
      const recent: AdminRecentPost[] = [...posts]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 5)
        .map((p) => ({
          id: p.id,
          boardKey: p.board,
          boardName: boards.find((b) => b.key === p.board)?.name ?? p.board,
          title: p.title,
          status: p.status,
          updatedAt: p.updatedAt,
        }));
      return send(res, 200, recent);
    }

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
  }

  send(res, 404, { message: 'Not Found' });
});

server.listen(PORT, () => {
  console.log(`[mock-api] http://localhost:${PORT}  (게시판 ${boards.length}개, 게시글 ${posts.length}건, 계정 admin·editor)`);
});
