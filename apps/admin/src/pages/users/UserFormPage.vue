<script setup lang="ts">
/**
 * M11 계정 발급·편집 (기관 관리자)
 * - 발급: 아이디·이름·역할 → 서버가 만든 임시 비밀번호를 한 번만 보여 준다. 첫 로그인 때 바꾸게 한다.
 * - 편집: 이름·역할·사용 여부. 사용 중지는 확인 후 저장하며 그 계정의 기존 세션은 바로 끊긴다.
 * - 비밀번호 초기화: 확인 후 새 임시 비밀번호를 한 번만 보여 준다. 기존 세션은 끊긴다.
 * - 마지막 활성 기관 관리자 강등·사용 중지, 본인 사용 중지는 서버가 거부하고 이유를 안내한다.
 */
import { computed, nextTick, onMounted, ref } from 'vue';
import { onBeforeRouteLeave, useRouter } from 'vue-router';
import { Badge, Button, FormField, Input, Modal, Spinner } from '@hanui/vue';
import {
  ApiError,
  ApiValidationError,
  validateAccount,
  type AdminAccount,
  type AdminRole,
} from '@hanui-cms/api';
import { ROLE_LABEL, adminApi, useAuth } from '../../composables/useAuth';
import { useFlash } from '../../composables/useFlash';
import TemporaryPasswordNotice from '../../components/TemporaryPasswordNotice.vue';
import { adminHref } from '../../config';

const props = defineProps<{ userId?: string }>();
const router = useRouter();
const auth = useAuth();
const flash = useFlash();

const isNew = computed(() => !props.userId);
const account = ref<AdminAccount | null>(null);
const loading = ref(!isNew.value);
const loadError = ref<string | null>(null);
const form = ref({ username: '', name: '', role: 'editor' as AdminRole, active: true });
const errors = ref<Record<string, string>>({});
const failure = ref<string | null>(null);
const saving = ref(false);
const issued = ref<{ username: string; password: string } | null>(null);
const confirmDeactivate = ref(false);
const confirmReset = ref(false);

const savedSnapshot = ref(JSON.stringify(form.value));
const dirty = computed(() => JSON.stringify(form.value) !== savedSnapshot.value);

const isSelf = computed(() => !!account.value && account.value.id === auth.user.value?.id);

const apply = (a: AdminAccount) => {
  account.value = a;
  form.value = { username: a.username, name: a.name, role: a.role, active: a.active };
  savedSnapshot.value = JSON.stringify(form.value);
};

onBeforeRouteLeave(() => !dirty.value || window.confirm('저장하지 않은 변경이 있습니다. 이 화면을 떠날까요?'));

onMounted(async () => {
  if (isNew.value) return;
  try {
    apply(await adminApi.getAccount(Number(props.userId)));
  } catch (error) {
    loadError.value = error instanceof ApiError && error.status === 404 ? '계정을 찾을 수 없습니다.' : '계정을 불러오지 못했습니다.';
  } finally {
    loading.value = false;
  }
});

const FIELD_ORDER = ['username', 'name', 'role'];
const FIELD_LABEL: Record<string, string> = { username: '아이디', name: '이름', role: '역할' };
const errorSummaryRef = ref<HTMLElement | null>(null);
const errorList = computed(() => FIELD_ORDER.filter((f) => errors.value[f]));
const focusField = async (field: string) => {
  await nextTick();
  document.getElementById(field === 'role' ? 'user-role-editor' : `user-${field}`)?.focus();
};
const showErrors = async (next: Record<string, string>) => {
  errors.value = next;
  await nextTick();
  errorSummaryRef.value?.focus();
};

const handleError = async (error: unknown, action: string) => {
  if (error instanceof ApiValidationError && Object.keys(error.fieldErrors).length) await showErrors(error.fieldErrors);
  else if (error instanceof ApiError && (error.status === 409 || error.status === 403)) failure.value = error.message;
  else failure.value = `${action}하지 못했습니다. 잠시 후 다시 시도해 주세요.`;
};

const create = async () => {
  const next = validateAccount(form.value, 'create');
  if (Object.keys(next).length) return showErrors(next);
  errors.value = {};
  saving.value = true;
  try {
    const result = await adminApi.createAccount({ username: form.value.username.trim(), name: form.value.name.trim(), role: form.value.role });
    issued.value = { username: result.account.username, password: result.temporaryPassword };
    apply(result.account);
  } catch (error) {
    await handleError(error, '계정을 발급');
  } finally {
    saving.value = false;
  }
};

const update = async () => {
  if (!account.value) return;
  saving.value = true;
  failure.value = null;
  try {
    apply(
      await adminApi.updateAccount(account.value.id, {
        name: form.value.name.trim(),
        role: form.value.role,
        active: form.value.active,
        version: account.value.version,
      })
    );
    flash.show(form.value.active ? '계정을 저장했습니다.' : '계정 사용을 중지했습니다. 이 계정의 로그인 세션은 바로 끊겼습니다.');
  } catch (error) {
    await handleError(error, '저장');
  } finally {
    saving.value = false;
    confirmDeactivate.value = false;
  }
};

const submit = async () => {
  failure.value = null;
  if (isNew.value) return create();
  const next = validateAccount(form.value, 'update');
  if (Object.keys(next).length) return showErrors(next);
  errors.value = {};
  // 사용 중지로 바꾸면 한 번 더 확인한다
  if (account.value?.active && !form.value.active) {
    confirmDeactivate.value = true;
    return;
  }
  await update();
};

const resetPassword = async () => {
  if (!account.value) return;
  saving.value = true;
  failure.value = null;
  try {
    const result = await adminApi.resetPassword(account.value.id, account.value.version);
    apply(result.account);
    issued.value = { username: result.account.username, password: result.temporaryPassword };
  } catch (error) {
    await handleError(error, '비밀번호를 초기화');
  } finally {
    saving.value = false;
    confirmReset.value = false;
  }
};

const issueAnother = () => {
  issued.value = null;
  account.value = null;
  form.value = { username: '', name: '', role: 'editor', active: true };
  savedSnapshot.value = JSON.stringify(form.value);
  router.replace('/users/new');
};
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">{{ isNew ? '계정 발급' : '계정 편집' }}</h1>
      <Badge v-if="account && !isNew" variant="bg-light" :color="account.active ? 'success' : 'gray'">
        {{ account.active ? '사용 중' : '사용 중지' }}
      </Badge>
    </div>

    <Spinner v-if="loading" label="계정을 불러오는 중" />
    <div v-else-if="loadError">
      <p class="admin-alert" role="alert">{{ loadError }}</p>
      <p class="admin-back"><Button :href="adminHref('/users')" variant="secondary" size="medium">계정 목록으로</Button></p>
    </div>

    <!-- 발급 완료: 임시 비밀번호를 한 번만 보인다 -->
    <div v-else-if="isNew && issued" class="admin-form admin-user-form">
      <TemporaryPasswordNotice :username="issued.username" :password="issued.password" />
      <p class="admin-user-actions">
        <Button :href="adminHref('/users')" variant="secondary" size="medium">계정 목록으로</Button>
        <Button size="medium" variant="tertiary" @click="issueAnother">다른 계정 발급</Button>
      </p>
    </div>

    <form v-else class="admin-form admin-user-form" novalidate @submit.prevent="submit">
      <TemporaryPasswordNotice v-if="issued" :username="issued.username" :password="issued.password" />

      <div v-if="errorList.length" ref="errorSummaryRef" class="admin-alert" role="alert" tabindex="-1">
        <p><strong>입력 내용을 확인하세요.</strong></p>
        <ul class="admin-error-list">
          <li v-for="field in errorList" :key="field">
            <a :href="`#user-${field}`" @click.prevent="focusField(field)">{{ FIELD_LABEL[field] }}: {{ errors[field] }}</a>
          </li>
        </ul>
      </div>
      <p v-if="failure" class="admin-alert" role="alert">{{ failure }}</p>

      <FormField
        v-if="isNew"
        id="user-username"
        label="아이디"
        required
        hint="영문 소문자로 시작하는 영문 소문자·숫자 4~20자. 발급 후 바꿀 수 없습니다."
        :status="errors.username ? 'error' : undefined"
        :message="errors.username"
      >
        <Input v-model="form.username" autocomplete="off" />
      </FormField>
      <dl v-else class="admin-user-meta">
        <div><dt>아이디</dt><dd>{{ account?.username }}</dd></div>
        <div><dt>마지막 로그인</dt><dd>{{ account?.lastLoginAt?.slice(0, 16).replace('T', ' ') ?? '없음' }}</dd></div>
      </dl>

      <FormField id="user-name" label="이름" required :status="errors.name ? 'error' : undefined" :message="errors.name">
        <Input v-model="form.name" />
      </FormField>

      <fieldset class="admin-fieldset" :aria-describedby="errors.role ? 'user-role-error' : 'user-role-hint'">
        <legend>역할<span class="hanui-required"> (필수)</span></legend>
        <div class="krds-form-check">
          <input id="user-role-editor" v-model="form.role" type="radio" name="user-role" value="editor" />
          <label for="user-role-editor">{{ ROLE_LABEL.editor }} — 게시글·페이지 작성·게시</label>
        </div>
        <div class="krds-form-check">
          <input id="user-role-admin" v-model="form.role" type="radio" name="user-role" value="admin" />
          <label for="user-role-admin">{{ ROLE_LABEL.admin }} — 담당자 업무 + 게시판·메뉴·사이트 설정·계정 관리</label>
        </div>
        <p v-if="errors.role" id="user-role-error" class="form-hint-invalid">{{ errors.role }}</p>
        <p v-else id="user-role-hint" class="form-hint">역할을 바꾸면 서버 권한은 바로 바뀌고, 그 사람의 화면 메뉴는 다음 요청이나 화면을 새로 열 때 맞춰집니다.</p>
      </fieldset>

      <div v-if="!isNew" class="admin-user-active">
        <div class="krds-form-check">
          <input id="user-active" v-model="form.active" type="checkbox" :disabled="isSelf" aria-describedby="user-active-hint" />
          <label for="user-active">사용 중</label>
        </div>
        <p id="user-active-hint" class="form-hint">
          {{ isSelf ? '본인 계정은 사용 중지할 수 없습니다.' : '끄면 로그인할 수 없고, 이미 로그인한 세션도 바로 끊깁니다. 작성한 글은 그대로 남습니다.' }}
        </p>
      </div>

      <div class="admin-post-actions">
        <Button :href="adminHref('/users')" variant="tertiary">목록으로</Button>
        <Button type="submit" :disabled="saving">{{ saving ? '처리 중…' : isNew ? '발급' : '저장' }}</Button>
      </div>

      <section v-if="!isNew && !isSelf" class="admin-user-reset" aria-labelledby="user-reset-title">
        <h2 id="user-reset-title" class="admin-user-reset-title">비밀번호 초기화</h2>
        <p>비밀번호를 잊었을 때 새 임시 비밀번호를 발급합니다. 기존 비밀번호와 로그인 세션은 바로 쓸 수 없게 됩니다.</p>
        <Button size="medium" variant="secondary" :disabled="saving" @click="confirmReset = true">비밀번호 초기화</Button>
      </section>
      <p v-else-if="isSelf" class="admin-user-self">본인 비밀번호는 <a :href="adminHref('/account')">내 계정</a>에서 바꿉니다.</p>
    </form>

    <Modal v-model:open="confirmDeactivate" title="계정 사용을 중지할까요?" size="sm">
      <p>'{{ account?.name }}'({{ account?.username }}) 계정은 로그인할 수 없게 되고, 이미 로그인한 세션도 바로 끊깁니다. 다시 사용하게 하려면 "사용 중"을 켜면 됩니다.</p>
      <template #footer="{ close }">
        <Button size="medium" variant="tertiary" @click="close">취소</Button>
        <Button size="medium" :disabled="saving" @click="update">사용 중지</Button>
      </template>
    </Modal>
    <Modal v-model:open="confirmReset" title="비밀번호를 초기화할까요?" size="sm">
      <p>'{{ account?.name }}'({{ account?.username }}) 계정에 새 임시 비밀번호를 발급합니다. 지금 쓰는 비밀번호와 로그인 세션은 바로 쓸 수 없게 됩니다.</p>
      <template #footer="{ close }">
        <Button size="medium" variant="tertiary" @click="close">취소</Button>
        <Button size="medium" :disabled="saving" @click="resetPassword">초기화</Button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
.admin-user-form {
  max-width: 72rem;
}
.admin-user-meta {
  display: flex;
  flex-direction: column;
  gap: var(--krds-gap-2);
}
.admin-user-meta div {
  display: flex;
  gap: var(--krds-gap-5);
}
.admin-user-meta dt {
  min-width: 9rem;
  font-weight: var(--krds-font-weight-bold);
}
.admin-user-actions {
  display: flex;
  gap: var(--krds-gap-3);
}
.admin-user-reset {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--krds-gap-3);
  padding: var(--krds-padding-6);
  border: 0.1rem solid var(--krds-light-color-divider-gray-light);
  border-radius: var(--krds-radius-medium3);
}
.admin-user-reset-title {
  font-size: var(--krds-pc-font-size-heading-xsmall);
  font-weight: var(--krds-font-weight-bold);
}
.admin-user-self {
  color: var(--krds-light-color-text-subtle);
}
</style>
