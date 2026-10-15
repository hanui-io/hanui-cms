/** 본문 규칙 일꾼 스레드 — 무거운 정리·검사가 도우미의 요청 처리(이벤트 루프)를 막지 않게 */
import { parentPort } from 'node:worker_threads';
import { RuleInputError, checkJob, sanitizeJob, siteCssJob } from './work.ts';

parentPort!.on('message', (msg: { id: number; kind: 'sanitize' | 'check' | 'site-css'; args: any[] }) => {
  try {
    const result =
      msg.kind === 'sanitize' ? sanitizeJob(msg.args[0], msg.args[1], msg.args[2])
      : msg.kind === 'check' ? checkJob(msg.args[0], msg.args[1])
      : siteCssJob(msg.args[0], msg.args[1], msg.args[2], msg.args[3], msg.args[4]);
    parentPort!.postMessage({ id: msg.id, ok: true, result });
  } catch (e) {
    parentPort!.postMessage({ id: msg.id, ok: false, input: e instanceof RuleInputError, message: e instanceof Error ? e.message : String(e) });
  }
});
