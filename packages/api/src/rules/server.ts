/**
 * 본문 규칙 도우미 — 실제 백엔드(Java)가 본문 정리·게시 전 검사를 맡기는 내부 전용 서버 (decisions.md 2026-10-13).
 * 화면 미리보기·mock과 같은 TS 코드(html-policy·content-check·body-compare·post-validation)를 그대로 쓴다 → 결과가 100% 같다.
 *
 * 실행: pnpm --filter @hanui-cms/api rules  (기본 127.0.0.1:4030)
 * 환경 변수: HANUI_RULES_HOST, HANUI_RULES_PORT, HANUI_RULES_TOKEN(있으면 X-Rules-Token 헤더가 같아야 한다 —
 *   127.0.0.1 밖에 열 때는 반드시 지정, 없으면 켜지 않는다), HANUI_RULES_WORKERS(일꾼 수, 기본 CPU 수·최대 4)
 *
 * POST /sanitize {html, style, existingFileIds} → {html, compareKey, empty, fileRefs}  (fileRefs: 본문 img src·a href의 /files/{id})
 * POST /check {html, uploadedFileIds} → {issues, blocking, empty}
 *   입력이 규칙상 처리할 수 없는 모양(너무 깊은 겹침 등)이면 422 {message} — 백엔드는 400(본문 입력 오류)으로 바꾼다.
 *   한 작업이 시간 제한(기본 8초)을 넘으면 그 일꾼을 끄고 새로 띄운다(503) — 한 요청이 다른 요청을 막지 않게.
 * POST /site-css {sources:[{name,css}], remBase, textBase?, wrapper, assets:{이름: 주소}} → {css, rules, rem, images, missingImages, removed, classes}
 *   본문 CSS 변환(site-css.ts). 확인(파일 수·크기·이름)은 백엔드가 먼저 한다.
 * GET /health → {ok: true}
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';

const HOST = process.env.HANUI_RULES_HOST ?? '127.0.0.1';
const PORT = Number(process.env.HANUI_RULES_PORT ?? 4030);
const TOKEN = process.env.HANUI_RULES_TOKEN ?? '';
const WORKERS = Math.max(1, Math.min(4, Number(process.env.HANUI_RULES_WORKERS) || availableParallelism()));
const JOB_TIMEOUT_MS = Number(process.env.HANUI_RULES_TIMEOUT_MS ?? 8000);
/** 본문 1M자(계약) — 한글 UTF-8·JSON 이스케이프를 넉넉히 */
const MAX_BODY = 8 * 1024 * 1024;

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// ---------------------------------------------------------------- 일꾼 스레드
interface Job {
  id: number;
  kind: 'sanitize' | 'check' | 'site-css';
  args: unknown[];
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
}
interface Slot {
  worker: Worker;
  job: Job | null;
  timer: ReturnType<typeof setTimeout> | null;
}
const WORKER_URL = new URL('./worker.ts', import.meta.url);
const queue: Job[] = [];
const slots: Slot[] = [];
let jobSeq = 1;

const spawn = (): Slot => {
  const slot: Slot = { worker: new Worker(WORKER_URL), job: null, timer: null };
  slot.worker.on('message', (msg: { id: number; ok: boolean; result?: unknown; input?: boolean; message?: string }) => {
    const job = slot.job;
    if (!job || job.id !== msg.id) return;
    finish(slot);
    if (msg.ok) job.resolve(msg.result);
    else job.reject(new HttpError(msg.input ? 422 : 500, msg.input ? msg.message! : '본문 규칙 처리 중 오류'));
    if (!msg.ok && !msg.input) console.error('[rules] 처리하지 못한 오류', msg.message);
    next();
  });
  slot.worker.on('error', (e) => {
    console.error('[rules] 일꾼 오류', e);
    replace(slot, new HttpError(500, '본문 규칙 처리 중 오류'));
  });
  return slot;
};
const finish = (slot: Slot) => {
  if (slot.timer) clearTimeout(slot.timer);
  slot.timer = null;
  slot.job = null;
};
/** 멈춘·죽은 일꾼은 끄고 새로 띄운다 */
const replace = (slot: Slot, error: Error) => {
  const job = slot.job;
  finish(slot);
  slot.worker.removeAllListeners();
  void slot.worker.terminate();
  const index = slots.indexOf(slot);
  if (index >= 0) slots[index] = spawn();
  job?.reject(error);
  next();
};
const next = () => {
  for (const slot of slots) {
    if (slot.job || !queue.length) continue;
    const job = queue.shift()!;
    slot.job = job;
    slot.timer = setTimeout(() => {
      console.error(`[rules] 작업이 ${JOB_TIMEOUT_MS}ms를 넘어 일꾼을 새로 띄웁니다`);
      replace(slot, new HttpError(503, '본문 처리가 너무 오래 걸립니다.'));
    }, JOB_TIMEOUT_MS);
    slot.worker.postMessage({ id: job.id, kind: job.kind, args: job.args });
  }
};
const run = (kind: Job['kind'], args: unknown[]) =>
  new Promise((resolve, reject) => {
    if (!slots.length) for (let i = 0; i < WORKERS; i++) slots.push(spawn());
    if (queue.length > 200) return reject(new HttpError(503, '본문 처리 요청이 많습니다.'));
    queue.push({ id: jobSeq++, kind, args, resolve, reject });
    next();
  });

// ---------------------------------------------------------------- HTTP
const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
};

const readJson = async (req: IncomingMessage): Promise<Record<string, unknown>> => {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new HttpError(413, '요청이 너무 큽니다.');
    chunks.push(chunk as Buffer);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('object');
    return value as Record<string, unknown>;
  } catch {
    throw new HttpError(400, 'JSON 형식이 아닙니다.');
  }
};

const text = (v: unknown, name: string) => {
  if (typeof v !== 'string') throw new HttpError(400, `${name}은 글자여야 합니다.`);
  return v;
};
const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

const authorized = (req: IncomingMessage) => {
  if (!TOKEN) return true;
  const given = Buffer.from(String(req.headers['x-rules-token'] ?? ''));
  const expected = Buffer.from(TOKEN);
  return given.length === expected.length && timingSafeEqual(given, expected);
};

export const handle = async (req: IncomingMessage, res: ServerResponse) => {
  try {
    const path = new URL(req.url ?? '/', 'http://rules').pathname;
    if (req.method === 'GET' && path === '/health') return send(res, 200, { ok: true });
    if (!authorized(req)) return send(res, 401, { message: '도우미 토큰이 맞지 않습니다.' });
    if (req.method === 'POST' && path === '/sanitize') {
      const body = await readJson(req);
      const style = body.style === 'limited' ? 'limited' : 'strict';
      return send(res, 200, await run('sanitize', [text(body.html, 'html'), style, ids(body.existingFileIds)]));
    }
    if (req.method === 'POST' && path === '/check') {
      const body = await readJson(req);
      return send(res, 200, await run('check', [text(body.html, 'html'), ids(body.uploadedFileIds)]));
    }
    if (req.method === 'POST' && path === '/site-css') {
      const body = await readJson(req);
      if (!Array.isArray(body.sources)) throw new HttpError(400, 'sources는 목록이어야 합니다.');
      const sources = body.sources.map((f) => ({ name: text((f as { name?: unknown })?.name, 'name'), css: text((f as { css?: unknown })?.css, 'css') }));
      const remBase = Number(body.remBase);
      const textBase = body.textBase === undefined || body.textBase === null ? undefined : Number(body.textBase);
      if (!Number.isFinite(remBase) || (textBase !== undefined && !Number.isFinite(textBase))) throw new HttpError(400, 'rem 기준이 숫자가 아닙니다.');
      const assets: Record<string, string> = {};
      if (body.assets && typeof body.assets === 'object' && !Array.isArray(body.assets)) {
        for (const [k, v] of Object.entries(body.assets as Record<string, unknown>)) if (typeof v === 'string') assets[k] = v;
      }
      return send(res, 200, await run('site-css', [sources, remBase, textBase, typeof body.wrapper === 'string' ? body.wrapper : '', assets]));
    }
    return send(res, 404, { message: 'Not Found' });
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { message: e.message });
    console.error('[rules] 처리하지 못한 오류', e);
    return send(res, 500, { message: '본문 규칙 처리 중 오류' });
  }
};

/** 테스트가 일꾼을 정리할 때 */
export const stopWorkers = async () => {
  await Promise.all(slots.splice(0).map((s) => s.worker.terminate()));
};

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

if (import.meta.url === `file://${process.argv[1]}`) {
  // 127.0.0.1 밖에 열면서 토큰이 없으면 켜지 않는다 — 무거운 처리를 아무나 부르지 못하게
  if (!LOOPBACK.has(HOST) && !TOKEN) {
    console.error('[rules] HANUI_RULES_HOST가 127.0.0.1이 아니면 HANUI_RULES_TOKEN을 지정해야 합니다.');
    process.exit(1);
  }
  const server = createServer((req, res) => void handle(req, res));
  server.requestTimeout = 15000;
  server.listen(PORT, HOST, () =>
    console.log(`[rules] http://${HOST}:${PORT} (본문 정리·게시 전 검사 도우미, 일꾼 ${WORKERS}${TOKEN ? ', 토큰 확인' : ''})`)
  );
}
