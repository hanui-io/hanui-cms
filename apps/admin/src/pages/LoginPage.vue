<script setup lang="ts">
/** M01 로그인 (F05) — 운영자가 발급한 계정. 실패 시 원인을 구체적으로 노출하지 않는다(아이디 존재 여부 비공개) */
import { nextTick, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Button, FormField, Input } from '@hanui/vue';
import { ApiError } from '@hanui-cms/api';
import { useAuth } from '../composables/useAuth';
import { useSite } from '../composables/useSite';
import { PRODUCT_VERSION } from '../config';

const site = useSite();
const auth = useAuth();
const route = useRoute();
const router = useRouter();

const username = ref('');
const password = ref('');
const errors = ref<{ username?: string; password?: string }>({});
const failure = ref<string | null>(null);
const submitting = ref(false);

const focusField = async (id: string) => {
  await nextTick();
  document.getElementById(id)?.focus();
};

const submit = async () => {
  failure.value = null;
  errors.value = {};
  if (!username.value.trim()) errors.value.username = '아이디를 입력하세요.';
  if (!password.value) errors.value.password = '비밀번호를 입력하세요.';
  if (errors.value.username) return focusField('login-username');
  if (errors.value.password) return focusField('login-password');

  submitting.value = true;
  try {
    const user = await auth.login(username.value.trim(), password.value);
    const redirect = typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') ? route.query.redirect : '/';
    router.replace(user.mustChangePassword ? '/account' : redirect);
  } catch (error) {
    // 401: 아이디·비밀번호 불일치(어느 쪽인지 알리지 않음) / 429: 잠김 / 403: 사용 중지 — 서버 문구를 그대로 보인다
    failure.value =
      error instanceof ApiError && error.status === 401
        ? '아이디 또는 비밀번호가 올바르지 않습니다. 5번 잘못 입력하면 잠시 잠깁니다.'
        : error instanceof ApiError && (error.status === 429 || error.status === 403)
          ? error.message
          : '로그인하지 못했습니다. 잠시 후 다시 시도해 주세요.';
    password.value = '';
    focusField('login-password');
  } finally {
    submitting.value = false;
  }
};
</script>

<template>
  <div class="admin-login">
    <main id="main-content" class="admin-login-box">
      <h1 class="admin-page-title">{{ site.name }} 관리자 로그인</h1>
      <p v-if="auth.logoutReason.value" class="admin-login-notice" role="status">{{ auth.logoutReason.value }}</p>
      <p v-if="failure" class="admin-alert" role="alert">{{ failure }}</p>
      <form class="admin-form" novalidate @submit.prevent="submit">
        <FormField
          id="login-username"
          label="아이디"
          required
          :status="errors.username ? 'error' : undefined"
          :message="errors.username"
        >
          <Input v-model="username" name="username" autocomplete="username" />
        </FormField>
        <FormField
          id="login-password"
          label="비밀번호"
          required
          :status="errors.password ? 'error' : undefined"
          :message="errors.password"
        >
          <Input v-model="password" type="password" name="password" autocomplete="current-password" password-toggle />
        </FormField>
        <Button type="submit" :disabled="submitting">{{ submitting ? '로그인 중…' : '로그인' }}</Button>
      </form>
      <p class="admin-login-help">계정은 기관 관리자가 발급합니다. 비밀번호를 잊으면 기관 관리자에게 초기화를 요청하세요.</p>
      <p class="admin-login-version">HANUI CMS {{ PRODUCT_VERSION }}</p>
    </main>
  </div>
</template>

<style scoped>
.admin-login {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  padding: var(--krds-gap-7) var(--krds-gap-5);
  background-color: var(--krds-light-color-surface-gray-subtler);
}
.admin-login-box {
  width: 100%;
  max-width: 48rem;
  padding: var(--krds-gap-10);
  border-radius: var(--krds-radius-large1);
  background-color: var(--krds-light-color-surface-white);
  display: flex;
  flex-direction: column;
  gap: var(--krds-gap-7);
}
.admin-login-box .admin-page-title {
  font-size: var(--krds-pc-font-size-heading-medium);
}
.admin-login-notice {
  color: var(--krds-light-color-text-subtle);
}
.admin-login-help,
.admin-login-version {
  font-size: var(--krds-pc-font-size-body-small);
  color: var(--krds-light-color-text-subtle);
}
</style>
