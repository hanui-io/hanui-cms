import { ref } from 'vue';

/**
 * 화면 이동 뒤에 보여줄 처리 결과 안내 (예: "게시판을 추가했습니다.").
 * show() 직후의 이동에서는 유지하고, 그다음 이동에서 지운다 (router.afterEach에서 onNavigate 호출).
 * 레이아웃이 role="status"로 렌더해 스크린리더에도 전달된다.
 */
const message = ref<string | null>(null);
let keepForNextNavigation = false;

export const useFlash = () => ({
  message,
  show(text: string) {
    message.value = text;
    keepForNextNavigation = true;
  },
  onNavigate() {
    if (keepForNextNavigation) keepForNextNavigation = false;
    else message.value = null;
  },
});
