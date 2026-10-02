<script setup lang="ts">
/**
 * 임시 비밀번호 안내 — 발급·초기화 직후 한 번만 보인다. 나타나면 이 영역으로 초점을 옮긴다.
 * 서버는 기존 비밀번호를 조회하는 기능을 두지 않는다 (sitemap-and-permissions.md M11).
 */
import { nextTick, onMounted, ref } from 'vue';
import { Button } from '@hanui/vue';

const props = defineProps<{ username: string; password: string }>();
const boxRef = ref<HTMLElement | null>(null);
const copied = ref('');

onMounted(async () => {
  await nextTick();
  boxRef.value?.focus();
});

const copy = async () => {
  try {
    await navigator.clipboard.writeText(props.password);
    copied.value = '임시 비밀번호를 복사했습니다.';
  } catch {
    copied.value = '복사하지 못했습니다. 직접 옮겨 적으세요.';
  }
};
</script>

<template>
  <section ref="boxRef" class="admin-temp-password" aria-labelledby="temp-password-title" tabindex="-1">
    <h2 id="temp-password-title" class="admin-temp-password-title">임시 비밀번호</h2>
    <p>
      <strong>{{ username }}</strong> 계정의 임시 비밀번호입니다. 이 화면을 떠나면 다시 볼 수 없습니다. 본인에게 안전한 방법으로 전달하세요.
      첫 로그인 때 새 비밀번호로 바꾸게 됩니다.
    </p>
    <p class="admin-temp-password-value">
      <code>{{ password }}</code>
      <Button size="small" variant="secondary" @click="copy">복사</Button>
    </p>
    <p class="sr-only" aria-live="polite">{{ copied }}</p>
  </section>
</template>

<style scoped>
.admin-temp-password {
  padding: var(--krds-padding-6);
  border: 0.2rem solid var(--krds-light-color-border-primary);
  border-radius: var(--krds-radius-medium3);
  background-color: var(--krds-light-color-surface-secondary-subtler);
}
.admin-temp-password:focus {
  outline: 0.3rem solid var(--krds-light-color-border-primary);
  outline-offset: 0.2rem;
}
.admin-temp-password-title {
  font-size: var(--krds-pc-font-size-heading-xsmall);
  font-weight: var(--krds-font-weight-bold);
  margin-bottom: var(--krds-gap-2);
}
.admin-temp-password-value {
  display: flex;
  align-items: center;
  gap: var(--krds-gap-3);
  margin-top: var(--krds-gap-3);
}
.admin-temp-password-value code {
  padding: var(--krds-padding-2) var(--krds-padding-4);
  border-radius: var(--krds-radius-small2, 0.4rem);
  background-color: var(--krds-light-color-surface-white, #fff);
  font-family: ui-monospace, monospace;
  font-size: var(--krds-pc-font-size-body-large);
  letter-spacing: 0.1em;
}
</style>
