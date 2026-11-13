<script setup lang="ts">
/**
 * 게시판관리 > 게시판 추가 / 수정 (그누보드 게시판 생성·설정 대응, v1 1차 범위: 주소·이름·목록 수·목록 형태·분류)
 * 게시판 주소는 공개 URL이므로 만든 뒤에는 바꾸지 않는다. 검증 규칙은 서버와 공유한다(@hanui-cms/api).
 */
import { computed, nextTick, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { Button, FormField, Input, Select, Spinner, Textarea } from '@hanui/vue';
import { ApiError, ApiValidationError, DEFAULT_LIST_TYPE, LIST_SIZES, parseCategories, validateBoardInput } from '@hanui-cms/api';
import type { BoardListType } from '@hanui-cms/api';
import { adminApi } from '../../composables/useAuth';
import { useFlash } from '../../composables/useFlash';
import { adminHref } from '../../config';

// 라우트 값 이름을 key로 두면 Vue 예약 속성이라 prop으로 전달되지 않는다
const props = defineProps<{ boardKey?: string }>();
const router = useRouter();
const flash = useFlash();

const isEdit = computed(() => !!props.boardKey);
const title = computed(() => (isEdit.value ? '게시판 수정' : '게시판 추가'));

// listType은 Select가 문자열로 돌려주므로 폼에서는 string으로 두고, 제출할 때 계약 타입으로 좁힌다
const form = ref({ key: '', name: '', listSize: '10', listType: String(DEFAULT_LIST_TYPE), categories: '' });
const errors = ref<Record<string, string>>({});
const failure = ref<string | null>(null);
const loading = ref(isEdit.value);
const notFound = ref(false);
const submitting = ref(false);

const listSizeOptions = LIST_SIZES.map((n) => ({ value: String(n), label: `${n}개` }));
// 값은 계약 그대로 두고 담당자가 읽는 말만 여기서 붙인다
const listTypeOptions = [
  { value: 'list', label: '일반 목록 (제목 줄)' },
  { value: 'gallery', label: '갤러리 (썸네일 카드)' },
];
const FIELD_ORDER = ['key', 'name', 'listSize', 'listType', 'categories'];

onMounted(async () => {
  if (!props.boardKey) return;
  try {
    const board = await adminApi.getBoard(props.boardKey);
    form.value = { key: board.key, name: board.name, listSize: String(board.listSize), listType: board.listType, categories: board.categories.join('\n') };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound.value = true;
    else failure.value = '게시판 정보를 불러오지 못했습니다.';
  } finally {
    loading.value = false;
  }
});

const focusFirstError = async () => {
  await nextTick();
  const first = FIELD_ORDER.find((f) => errors.value[f]);
  if (first) document.getElementById(`board-${first}`)?.focus();
};

const submit = async () => {
  failure.value = null;
  const input = {
    key: form.value.key.trim(),
    name: form.value.name.trim(),
    listSize: Number(form.value.listSize),
    listType: form.value.listType as BoardListType,
    categories: parseCategories(form.value.categories),
  };
  errors.value = validateBoardInput(input, { checkKey: !isEdit.value });
  if (Object.keys(errors.value).length) return focusFirstError();

  submitting.value = true;
  try {
    if (isEdit.value) {
      await adminApi.updateBoard(props.boardKey!, { name: input.name, listSize: input.listSize, listType: input.listType, categories: input.categories });
      flash.show(`'${input.name}' 게시판 설정을 저장했습니다.`);
    } else {
      await adminApi.createBoard(input);
      flash.show(`'${input.name}' 게시판을 추가했습니다.`);
    }
    router.push('/boards');
  } catch (error) {
    if (error instanceof ApiValidationError && Object.keys(error.fieldErrors).length) {
      errors.value = error.fieldErrors;
      focusFirstError();
    } else if (error instanceof ApiError && error.status === 403) {
      failure.value = '게시판 설정 권한이 없습니다.';
    } else {
      failure.value = '저장하지 못했습니다. 입력 내용은 그대로 있으니 잠시 후 다시 시도해 주세요.';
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
      <h1 class="admin-page-title">{{ title }}</h1>
    </div>

    <Spinner v-if="loading" label="게시판 정보를 불러오는 중" />
    <div v-else-if="notFound">
      <p class="admin-alert" role="alert">게시판을 찾을 수 없습니다. 삭제되었거나 주소가 잘못되었습니다.</p>
      <p class="admin-back"><Button :href="adminHref('/boards')" variant="secondary" size="medium">게시판 목록으로</Button></p>
    </div>
    <form v-else class="admin-form" novalidate @submit.prevent="submit">
      <p v-if="failure" class="admin-alert" role="alert">{{ failure }}</p>

      <FormField
        id="board-key"
        label="게시판 주소"
        :required="!isEdit"
        :hint="isEdit ? '게시판 주소는 공개 주소라 바꿀 수 없습니다.' : '영문 소문자로 시작, 영문 소문자·숫자·하이픈(-) 2~30자. 공개 주소는 /board/주소 가 됩니다.'"
        :status="status('key')"
        :message="errors.key"
      >
        <Input v-model="form.key" name="key" :readonly="isEdit" autocomplete="off" />
      </FormField>

      <FormField id="board-name" label="게시판 이름" required :status="status('name')" :message="errors.name">
        <Input v-model="form.name" name="name" />
      </FormField>

      <FormField id="board-listSize" label="목록 수" required hint="목록 한 페이지에 보여줄 글 수" :status="status('listSize')" :message="errors.listSize">
        <Select v-model="form.listSize" name="listSize" :options="listSizeOptions" />
      </FormField>

      <FormField
        id="board-listType"
        label="목록 형태"
        required
        hint="갤러리는 글에 붙은 첫 이미지를 썸네일로 보여 줍니다. 이미지가 없는 글은 빈 자리로 둡니다."
        :status="status('listType')"
        :message="errors.listType"
      >
        <Select v-model="form.listType" name="listType" :options="listTypeOptions" />
      </FormField>

      <FormField
        id="board-categories"
        label="분류"
        hint="한 줄에 하나씩 입력합니다. 비워 두면 분류 없이 운영합니다."
        :status="status('categories')"
        :message="errors.categories"
      >
        <Textarea v-model="form.categories" name="categories" />
      </FormField>

      <div class="admin-form-actions">
        <Button type="submit" :disabled="submitting">{{ submitting ? '저장 중…' : '저장' }}</Button>
        <Button :href="adminHref('/boards')" variant="tertiary">취소</Button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.admin-back {
  margin-top: var(--krds-gap-7);
}
</style>
