import { ref } from 'vue';
import type { StyleMode } from '@hanui-cms/api';
import { adminApi } from './useAuth';

/**
 * 본문 정리 규칙(기관 설정) — 편집 화면이 서버와 같게 미리 정리하도록 서버에서 받는다.
 * 받기 전·실패하면 안전한 쪽(strict)으로 정리한다. 서버가 저장할 때 다시 정리하므로 화면 값은 안내용이다.
 */
export const contentStyle = ref<StyleMode>('strict');

/** 편집 화면을 열 때마다 새로 받는다 (그사이 관리자가 설정을 바꿨을 수 있다) */
export const loadContentPolicy = async () => {
  try {
    contentStyle.value = (await adminApi.contentPolicy()).style;
  } catch {
    /* 그대로 둔다 */
  }
};
