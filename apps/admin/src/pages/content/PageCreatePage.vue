<script setup lang="ts">
/**
 * 내용관리 > 페이지 추가 (기관 관리자) — decisions.md 2026-10-06 · CMS에서 페이지 추가
 * 주소·제목으로 빈 초안을 만들고 바로 편집 화면으로 간다. 주소는 공개 URL이라 만든 뒤 바꾸지 않는다.
 * 메뉴에 보이게 하려면 메뉴설정에서 연결한다. 새 페이지는 일반 페이지만(오시는 길·사업 목록은 납품 때 구성).
 */
import { computed, nextTick, ref } from 'vue';
import { useRouter } from 'vue-router';
import { Button, FormField, Input } from '@hanui/vue';
import { ApiError, ApiValidationError, PAGE_TEMPLATES, normalizePagePath, validatePageCreate } from '@hanui-cms/api';
import { adminApi } from '../../composables/useAuth';
import { useFlash } from '../../composables/useFlash';
import { adminHref, publicHref } from '../../config';

const router = useRouter();
const flash = useFlash();

const form = ref({ path: '', title: '' });
const errors = ref<Record<string, string>>({});
const failure = ref<string | null>(null);
const submitting = ref(false);
const FIELD_ORDER = ['path', 'title'];

/** 입력 중인 주소가 공개 사이트에서 어떻게 보이는지 */
const preview = computed(() => {
  const path = normalizePagePath(form.value.path);
  return path ? publicHref(`/${path}`) : '';
});

const focusFirstError = async () => {
  await nextTick();
  const first = FIELD_ORDER.find((f) => errors.value[f]);
  if (first) document.getElementById(`page-new-${first}`)?.focus();
};

const submit = async () => {
  failure.value = null;
  const input = { path: normalizePagePath(form.value.path), title: form.value.title.trim(), template: 'basic' as const };
  errors.value = validatePageCreate(input);
  if (Object.keys(errors.value).length) return focusFirstError();
  submitting.value = true;
  try {
    const page = await adminApi.createPage(input);
    flash.show(`'${page.title}' 페이지를 추가했습니다(초안). 내용을 넣고 게시한 뒤 메뉴설정에서 메뉴에 연결하세요.`);
    await router.push(`/pages/${page.id}/edit`);
  } catch (error) {
    if (error instanceof ApiValidationError && Object.keys(error.fieldErrors).length) {
      errors.value = error.fieldErrors;
      focusFirstError();
    } else if (error instanceof ApiError && error.status === 403) {
      failure.value = '페이지 추가 권한이 없습니다.';
    } else {
      failure.value = '추가하지 못했습니다. 입력 내용은 그대로 있으니 잠시 후 다시 시도해 주세요.';
    }
  } finally {
    submitting.value = false;
  }
};

const status = (field: string) => (errors.value[field] ? ('error' as const) : undefined);
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">페이지 추가</h1>
    </div>
    <p class="admin-page-desc">
      {{ PAGE_TEMPLATES.basic.label }}({{ PAGE_TEMPLATES.basic.description }})를 빈 초안으로 만들고 편집 화면으로 이동합니다.
      메뉴에 보이게 하려면 게시한 뒤 메뉴설정에서 연결하세요.
    </p>
    <form class="admin-form" novalidate @submit.prevent="submit">
      <p v-if="failure" class="admin-alert" role="alert">{{ failure }}</p>

      <FormField
        id="page-new-path"
        label="주소"
        required
        hint="영문 소문자·숫자·하이픈(-), 단계는 /로 나눠 3단계까지 (예: color, about/history). 공개 주소라 만든 뒤 바꿀 수 없습니다."
        :status="status('path')"
        :message="errors.path"
      >
        <Input v-model="form.path" name="path" autocomplete="off" spellcheck="false" />
      </FormField>
      <p v-if="preview && !errors.path" class="admin-page-url">공개 주소: <span>{{ preview }}</span></p>

      <FormField id="page-new-title" label="제목" required hint="공개 페이지의 큰 제목과 문서 제목에 쓰입니다." :status="status('title')" :message="errors.title">
        <Input v-model="form.title" name="title" />
      </FormField>

      <div class="admin-form-actions">
        <Button type="submit" :disabled="submitting">{{ submitting ? '추가 중…' : '추가하고 편집하기' }}</Button>
        <Button :href="adminHref('/pages')" variant="tertiary">취소</Button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.admin-page-desc {
  margin-bottom: var(--krds-gap-7);
  color: var(--krds-light-color-text-subtle);
}
.admin-page-url {
  margin-top: calc(var(--krds-gap-3) * -1);
  font-size: var(--krds-pc-font-size-body-small);
  color: var(--krds-light-color-text-subtle);
}
.admin-page-url span {
  overflow-wrap: anywhere;
}
</style>
