/**
 * 개발용 mock API 서버 — 공개 API 계약(src/types.ts)을 흉내 낸다. 백엔드(전자정부 v5)로 대체된다.
 * 실행: pnpm mock  (Node 22.6+ 타입 제거 실행)  → http://localhost:4010
 * mock 데이터로 확인한 화면은 납품 완료로 보지 않는다.
 */
import { createServer } from 'node:http';
import type { Attachment, BoardKey, PageResult, PublicPostDetail, PublicPostSummary } from '../types.ts';

const PORT = Number(process.env.MOCK_PORT ?? 4010);

interface MockPost extends PublicPostDetail {
  board: BoardKey;
}

const titles: Record<BoardKey, string[]> = {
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
        {
          id: `f${id}-1`,
          name: `안내문_${id}.pdf`,
          size: 240 * 1024,
          mimeType: 'application/pdf',
          url: `http://localhost:${PORT}/files/f${id}-1`,
        },
        {
          id: `f${id}-2`,
          name: `신청서_${id}.hwp`,
          size: 17 * 1024,
          mimeType: 'application/x-hwp',
          url: `http://localhost:${PORT}/files/f${id}-2`,
        },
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
(Object.keys(titles) as BoardKey[]).forEach((board) => {
  const count = board === 'notices' ? 24 : 6;
  for (let i = 0; i < count; i++) {
    const title = titles[board][i % titles[board].length];
    const date = new Date(Date.UTC(2026, 8, 28 - i, 1));
    posts.push({
      id: seq,
      board,
      title: i < titles[board].length ? title : `${title} (${Math.floor(i / titles[board].length) + 1})`,
      publishedAt: date.toISOString(),
      bodyHtml: bodyHtml(title),
      attachments: makeAttachments(seq),
    });
    seq++;
  }
});

const send = (res: import('node:http').ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(body));
};

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const list = url.pathname.match(/^\/api\/public\/boards\/(notices|resources)\/posts$/);
  const detail = url.pathname.match(/^\/api\/public\/boards\/(notices|resources)\/posts\/(\d+)$/);
  const file = url.pathname.match(/^\/files\/([\w-]+)$/);

  if (req.method === 'GET' && list) {
    const board = list[1] as BoardKey;
    const q = (url.searchParams.get('q') ?? '').trim();
    const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1);
    const size = Math.min(50, Math.max(1, Number(url.searchParams.get('size') ?? 10) || 10));
    const matched = posts
      .filter((p) => p.board === board && (!q || p.title.includes(q)))
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    const total = matched.length;
    const items: PublicPostSummary[] = matched
      .slice((page - 1) * size, page * size)
      .map((p, i) => ({
        id: p.id,
        number: total - (page - 1) * size - i,
        title: p.title,
        publishedAt: p.publishedAt,
        hasAttachment: p.attachments.length > 0,
      }));
    const body: PageResult<PublicPostSummary> = {
      items,
      page,
      size,
      total,
      totalPages: Math.max(1, Math.ceil(total / size)),
    };
    return send(res, 200, body);
  }

  if (req.method === 'GET' && detail) {
    const post = posts.find((p) => p.board === detail[1] && p.id === Number(detail[2]));
    if (!post) return send(res, 404, { message: '게시글을 찾을 수 없습니다.' });
    const { board: _board, ...publicPost } = post;
    return send(res, 200, publicPost);
  }

  if (req.method === 'GET' && file) {
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${file[1]}.bin"`,
    });
    return res.end('mock file');
  }

  send(res, 404, { message: 'Not Found' });
});

server.listen(PORT, () => {
  console.log(`[mock-api] http://localhost:${PORT}  (게시판: notices ${24}건, resources 6건)`);
});
