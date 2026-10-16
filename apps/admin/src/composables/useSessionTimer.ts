import { computed, ref } from 'vue';

/**
 * 로그인 만료 시계 — 서버 세션은 아무 요청이 없으면 정해진 시간(sessionTimeoutSeconds, 기본 30분) 뒤 끝난다.
 * 만료 2분 전에 알림 창을 띄워 연장할 수 있게 한다 (KWCAG 2.2.1 응답시간 조절).
 * 서버가 응답할 때마다(touch) 다시 잰다. 시간이 다 되면 onExpire(서버에 한 번 물어 401이면 로그아웃)를 부른다.
 */
export const WARN_BEFORE_SECONDS = 120;
const DEFAULT_TIMEOUT_SECONDS = 1800;

const deadline = ref<number | null>(null);
const now = ref(Date.now());
/** 사용자가 알림 창을 닫으면 다음 연장 전까지 다시 띄우지 않는다 */
const dismissed = ref(false);
let timeoutSeconds = DEFAULT_TIMEOUT_SECONDS;
let ticker: ReturnType<typeof setInterval> | null = null;
/** 만료 처리를 이미 부른 마감 시각 — 같은 마감에 두 번 부르지 않는다(네트워크 오류로 판정이 안 나도 매초 묻지 않게) */
let expiredFor: number | null = null;

/** 남은 초 (로그인하지 않았으면 null) */
const remaining = computed(() => (deadline.value === null ? null : Math.max(0, Math.ceil((deadline.value - now.value) / 1000))));
const warning = computed(() => remaining.value !== null && remaining.value <= WARN_BEFORE_SECONDS && !dismissed.value);

export const useSessionTimer = () => ({
  remaining,
  warning,
  /** 서버가 응답함 — 유지 시간을 처음부터 다시 잰다 */
  touch(seconds?: number) {
    if (seconds && seconds > 0) timeoutSeconds = seconds;
    now.value = Date.now();
    deadline.value = now.value + timeoutSeconds * 1000;
    dismissed.value = false;
  },
  /** 로그아웃 — 시계를 멈춘다 */
  stop() {
    deadline.value = null;
    dismissed.value = false;
  },
  dismiss() {
    dismissed.value = true;
  },
  /** 1초마다 남은 시간을 갱신한다. 0이 되면 onExpire를 한 번 부른다 */
  start(onExpire: () => Promise<unknown> | void) {
    if (ticker) return;
    ticker = setInterval(async () => {
      now.value = Date.now();
      if (remaining.value === 0 && deadline.value !== expiredFor) {
        expiredFor = deadline.value;
        await onExpire();
      }
    }, 1000);
  },
  /** 시험용 — 시계를 멈추고 처음 상태로 */
  reset() {
    if (ticker) clearInterval(ticker);
    ticker = null;
    deadline.value = null;
    dismissed.value = false;
    timeoutSeconds = DEFAULT_TIMEOUT_SECONDS;
    expiredFor = null;
  },
});

/** 남은 시간을 "1분 30초"처럼 */
export const formatRemaining = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m ? (s ? `${m}분 ${s}초` : `${m}분`) : `${s}초`;
};
