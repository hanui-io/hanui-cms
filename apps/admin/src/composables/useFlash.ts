import { nextTick, ref } from 'vue';

/**
 * 처리 결과 안내 (예: "게시판을 추가했습니다."). 레이아웃이 role="status"로 렌더해 화면낭독기에도 전달된다.
 * - 같은 문구가 연달아 와도 다시 읽히도록 비웠다가 넣는다(WCAG 4.1.3).
 * - 안내 직후(2초 안) 이어지는 화면 이동에서는 유지하고, 그보다 나중 이동에서는 지운다 — 오래된 안내가 남지 않게.
 */
const message = ref<string | null>(null);
let shownAt = 0;
const KEEP_MS = 2000;

export const useFlash = () => ({
  message,
  show(text: string) {
    message.value = null;
    shownAt = Date.now();
    void nextTick(() => {
      message.value = text;
    });
  },
  clear() {
    message.value = null;
  },
  onNavigate() {
    if (Date.now() - shownAt > KEEP_MS) message.value = null;
  },
});
