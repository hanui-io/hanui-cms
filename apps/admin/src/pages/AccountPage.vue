<script setup lang="ts">
/**
 * M13 내 계정 — 본인 정보·역할 조회, 비밀번호 변경 (모든 역할).
 * 임시 비밀번호로 로그인했으면 이 화면으로 보내고(라우터·서버 모두) 바꾼 뒤에 다른 기능을 쓰게 한다.
 * 비밀번호를 바꾸면 다른 기기의 세션은 끊기고 이 세션은 새 토큰으로 이어진다.
 */
import { computed, nextTick, ref } from 'vue';
import { useRouter } from 'vue-router';
import { Button, FormField, Input } from '@hanui/vue';
import { ApiValidationError, PASSWORD_RULE_TEXT, checkPassword } from '@hanui-cms/api';
import { ROLE_LABEL, adminApi, useAuth } from '../composables/useAuth';
import { useFlash } from '../composables/useFlash';

const auth = useAuth();
const router = useRouter();
const flash = useFlash();

const forced = computed(() => auth.mustChangePassword.value);
const form = ref({ current: '', next: '', confirm: '' });
const errors = ref<Record<string, string>>({});
const failure = ref<string | null>(null);
const saving = ref(false);

const FIELD_ORDER = ['current', 'next', 'confirm'];
const FIELD_LABEL: Record<string, string> = { current: '현재 비밀번호', next: '새 비밀번호', confirm: '새 비밀번호 확인' };
const errorSummaryRef = ref<HTMLElement | null>(null);
const errorList = computed(() => FIELD_ORDER.filter((f) => errors.value[f]));

const focusField = async (field: string) => {
  await nextTick();
  document.getElementById(`account-${field}`)?.focus();
};
const showErrors = async (next: Record<string, string>) => {
  errors.value = next;
  await nextTick();
  errorSummaryRef.value?.focus();
};

const submit = async () => {
  failure.value = null;
  const next: Record<string, string> = {};
  if (!form.value.current) next.current = '현재 비밀번호를 입력하세요.';
  const passwordError = checkPassword(form.value.next, { username: auth.user.value?.username, current: form.value.current });
  if (passwordError) next.next = passwordError;
  if (!form.value.confirm) next.confirm = '새 비밀번호를 한 번 더 입력하세요.';
  else if (form.value.confirm !== form.value.next) next.confirm = '새 비밀번호와 같게 입력하세요.';
  if (Object.keys(next).length) return showErrors(next);

  errors.value = {};
  saving.value = true;
  try {
    const wasForced = forced.value;
    auth.replaceSession(await adminApi.changePassword({ currentPassword: form.value.current, newPassword: form.value.next }));
    form.value = { current: '', next: '', confirm: '' };
    flash.show('비밀번호를 바꿨습니다. 다른 기기에서 로그인한 세션은 끊겼습니다.');
    if (wasForced) router.replace('/');
  } catch (error) {
    if (error instanceof ApiValidationError && Object.keys(error.fieldErrors).length) {
      await showErrors({
        ...(error.fieldErrors.currentPassword ? { current: error.fieldErrors.currentPassword } : {}),
        ...(error.fieldErrors.newPassword ? { next: error.fieldErrors.newPassword } : {}),
      });
    } else {
      failure.value = '비밀번호를 바꾸지 못했습니다. 잠시 후 다시 시도해 주세요.';
    }
  } finally {
    saving.value = false;
  }
};
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">내 계정</h1>
    </div>

    <p v-if="forced" class="admin-notice" role="alert">
      임시 비밀번호로 로그인했습니다. 새 비밀번호로 바꿔야 다른 기능을 쓸 수 있습니다.
    </p>

    <dl v-if="auth.user.value" class="admin-account-info">
      <div><dt>아이디</dt><dd>{{ auth.user.value.username }}</dd></div>
      <div><dt>이름</dt><dd>{{ auth.user.value.name }}</dd></div>
      <div><dt>역할</dt><dd>{{ ROLE_LABEL[auth.user.value.role] }}</dd></div>
    </dl>
    <p class="admin-account-help">이름·역할을 바꾸려면 기관 관리자에게 요청하세요.</p>

    <form class="admin-form admin-account-form" novalidate @submit.prevent="submit">
      <h2 class="admin-account-title">비밀번호 변경</h2>
      <div v-if="errorList.length" ref="errorSummaryRef" class="admin-alert" role="alert" tabindex="-1">
        <p><strong>입력 내용을 확인하세요.</strong></p>
        <ul class="admin-error-list">
          <li v-for="field in errorList" :key="field">
            <a :href="`#account-${field}`" @click.prevent="focusField(field)">{{ FIELD_LABEL[field] }}: {{ errors[field] }}</a>
          </li>
        </ul>
      </div>
      <p v-if="failure" class="admin-alert" role="alert">{{ failure }}</p>

      <!-- 비밀번호 관리 프로그램이 계정을 알아보도록 아이디를 숨겨 둔다 -->
      <input type="text" name="username" autocomplete="username" :value="auth.user.value?.username" hidden readonly />
      <FormField
        id="account-current"
        :label="forced ? '현재(임시) 비밀번호' : '현재 비밀번호'"
        required
        :status="errors.current ? 'error' : undefined"
        :message="errors.current"
      >
        <Input v-model="form.current" type="password" autocomplete="current-password" password-toggle />
      </FormField>
      <FormField
        id="account-next"
        label="새 비밀번호"
        required
        :hint="`${PASSWORD_RULE_TEXT}. 아이디를 넣을 수 없습니다.`"
        :status="errors.next ? 'error' : undefined"
        :message="errors.next"
      >
        <Input v-model="form.next" type="password" autocomplete="new-password" password-toggle />
      </FormField>
      <FormField
        id="account-confirm"
        label="새 비밀번호 확인"
        required
        :status="errors.confirm ? 'error' : undefined"
        :message="errors.confirm"
      >
        <Input v-model="form.confirm" type="password" autocomplete="new-password" password-toggle />
      </FormField>
      <div>
        <Button type="submit" :disabled="saving">{{ saving ? '바꾸는 중…' : '비밀번호 변경' }}</Button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.admin-account-info {
  display: flex;
  flex-direction: column;
  gap: var(--krds-gap-2);
  max-width: 64rem;
  padding: var(--krds-padding-6);
  border-radius: var(--krds-radius-medium3);
  background-color: var(--krds-light-color-surface-gray-subtler);
}
.admin-account-info div {
  display: flex;
  gap: var(--krds-gap-5);
}
.admin-account-info dt {
  min-width: 6rem;
  font-weight: var(--krds-font-weight-bold);
}
.admin-account-help {
  margin: var(--krds-gap-3) 0 var(--krds-gap-9);
  color: var(--krds-light-color-text-subtle);
}
.admin-account-form {
  max-width: 64rem;
}
.admin-account-title {
  font-size: var(--krds-pc-font-size-heading-small);
  font-weight: var(--krds-font-weight-bold);
}
</style>
