<script setup lang="ts">
/**
 * 로그인 만료 전 안내 — 아무 동작이 없어 곧 로그아웃될 때 알리고 연장할 수 있게 한다 (KWCAG 2.2.1 응답시간 조절).
 * 창이 열리면 초점이 창으로 가고(Modal), 닫으면 원래 자리로 돌아간다. 남은 시간은 화면에만 갱신하고(매초 낭독하지 않음),
 * 창 제목·설명은 열릴 때 한 번 읽힌다.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { Button, Modal } from '@hanui/vue';
import { adminApi, useAuth } from '../composables/useAuth';
import { formatRemaining, useSessionTimer } from '../composables/useSessionTimer';

const auth = useAuth();
const router = useRouter();
const timer = useSessionTimer();
const extending = ref(false);
const failure = ref<string | null>(null);

const open = computed({
  get: () => auth.isLoggedIn.value && timer.warning.value,
  // Esc·닫기 — 이번에는 다시 띄우지 않는다(만료되면 로그인 화면으로)
  set: (value) => {
    if (!value) timer.dismiss();
  },
});
const left = computed(() => formatRemaining(timer.remaining.value ?? 0));

const extend = async () => {
  extending.value = true;
  failure.value = null;
  try {
    // 아무 요청이나 세션을 연장한다 — 응답이 오면 시계도 처음부터(onActivity)
    await adminApi.me();
  } catch {
    failure.value = '연장하지 못했습니다. 다시 로그인해 주세요.';
  } finally {
    extending.value = false;
  }
};

const logout = () => {
  auth.logout();
  router.push('/login');
};

onMounted(() =>
  timer.start(async () => {
    // 시간이 다 됐다 — 서버에 한 번 물어 끝났으면(401) 로그인 화면으로(다른 탭에서 쓰는 중이면 이어서 쓴다)
    try {
      await adminApi.me();
    } catch {
      // 401이면 onUnauthorized가 로그아웃했다 — 로그인 화면에 이유를 구체적으로 보인다
      if (!auth.isLoggedIn.value) auth.logoutReason.value = '아무 동작 없이 로그인 시간이 지나 로그아웃되었습니다. 다시 로그인해 주세요.';
    }
  })
);
onBeforeUnmount(() => timer.dismiss());
</script>

<template>
  <Modal v-model:open="open" title="로그인 시간 연장" size="sm">
    <p>
      아무 동작이 없어 <strong>{{ left }}</strong> 뒤 자동으로 로그아웃됩니다. 계속 쓰려면 [로그인 연장]을 누르세요.
      저장하지 않은 내용은 로그아웃되면 사라집니다.
    </p>
    <p v-if="failure" class="admin-alert" role="alert">{{ failure }}</p>
    <!-- 창이 열리면 첫 버튼에 초점이 간다 — 습관적으로 Enter를 눌러도 작업을 잃지 않게 [로그인 연장]을 먼저 둔다 -->
    <template #footer>
      <Button :disabled="extending" @click="extend">{{ extending ? '연장하는 중…' : '로그인 연장' }}</Button>
      <Button variant="secondary" @click="logout">로그아웃</Button>
    </template>
  </Modal>
</template>
