<script setup lang="ts">
/**
 * M04 게시글 작성·수정 — 기준: docs/project-notes/notice-wireframes.md §2
 *
 * - 초안 저장: 제목만 있으면 저장된다. 게시는 본문도 필수(서버도 같은 규칙).
 * - 게시 중인 글을 수정 저장해도 공개본은 그대로다 → "현재 공개본과 다른 변경이 있습니다".
 * - 미리보기는 저장된 편집본을 보여준다. 변경이 있으면 먼저 저장하고, 저장 실패 시 열지 않는다.
 * - 저장·게시 실패 시 입력을 지우지 않는다. 다른 사람이 먼저 저장했으면(409) 덮어쓰지 않고 안내한다.
 * - 저장하지 않은 변경이 있으면 화면을 떠날 때 확인한다.
 * - 첨부는 고르는 즉시 업로드하고, 저장할 때 업로드된 항목만 글에 연결한다. 업로드 중에는 저장·게시를 막는다.
 * - 게시 전 본문 검사(content-check): 오류가 있으면 게시하지 않고 항목별로 해당 위치로 이동할 수 있게 한다(서버도 다시 검사).
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { Badge, Button, FileUpload, FormField, Input, Modal, Select, Spinner } from '@hanui/vue';
import type { FileUploadItem } from '@hanui/vue';
import {
  ApiError,
  ApiValidationError,
  MAX_FILE_SIZE,
  POST_TITLE_MAX,
  acceptOf,
  checkContent,
  hasBlockingIssues,
  validatePost,
  type AdminBoard,
  type AdminPost,
  type Attachment,
  type ContentIssue,
  type PostContent,
} from '@hanui-cms/api';
import { adminApi } from '../../composables/useAuth';
import { useFlash } from '../../composables/useFlash';
import { POST_STATUS } from '../../composables/postStatus';
import RichEditor from '../../components/RichEditor.vue';

const props = defineProps<{ postId?: string }>();
const route = useRoute();
const router = useRouter();
const flash = useFlash();

const boards = ref<AdminBoard[]>([]);
const post = ref<AdminPost | null>(null);
const loading = ref(true);
const loadError = ref<string | null>(null);

const form = ref({ boardKey: '', category: '', title: '', pinned: false, bodyHtml: '', bodyJson: null as unknown });

// ---------------- 첨부
const MAX_ATTACHMENTS = 10;
const ATTACH_ACCEPT = acceptOf('image', 'document');
const fileItems = ref<FileUploadItem[]>([]);
/** 업로드가 끝난 첨부 (id → 서버 항목) */
const uploaded = new Map<string, Attachment>();
const doneIds = computed(() => fileItems.value.filter((i) => i.status === 'done').map((i) => i.id));
const uploading = computed(() => fileItems.value.some((i) => i.status === 'uploading'));

const setItem = (id: string, patch: Partial<FileUploadItem>) => {
  fileItems.value = fileItems.value.map((item) => (item.id === id ? { ...item, ...patch } : item));
};

const onFilesAdd = (items: FileUploadItem[]) => {
  items.forEach(async (item) => {
    if (!item.file) return;
    setItem(item.id, { status: 'uploading' });
    try {
      const saved = await adminApi.uploadFile(item.file);
      uploaded.set(saved.id, saved);
      setItem(item.id, { id: saved.id, status: 'done', file: undefined });
    } catch (error) {
      setItem(item.id, {
        status: 'error',
        error: error instanceof ApiError ? error.message : '파일을 올리지 못했습니다. 삭제 후 다시 첨부하세요.',
      });
    }
  });
};

const uploadImage = (file: File) => adminApi.uploadFile(file);

/** 마지막으로 저장된 상태 — 변경 여부 판단 */
const savedSnapshot = ref('');
const snapshot = () =>
  JSON.stringify({ ...form.value, bodyJson: undefined, attachments: doneIds.value });
const dirty = computed(() => snapshot() !== savedSnapshot.value);

const errors = ref<Record<string, string>>({});
const failure = ref<string | null>(null);
const conflict = ref(false);
const busy = ref<null | 'save' | 'publish' | 'unpublish' | 'trash' | 'restore' | 'preview'>(null);
const trashConfirm = ref(false);

const isNew = computed(() => !props.postId);
const board = computed(() => boards.value.find((b) => b.key === form.value.boardKey));
const categories = computed(() => board.value?.categories ?? []);
const status = computed(() => post.value?.status ?? 'draft');
const isTrashed = computed(() => status.value === 'trashed');
const pageTitle = computed(() => (isNew.value ? '글 작성' : '글 수정'));

const boardOptions = computed(() => [
  { value: '', label: '게시판 선택' },
  ...boards.value.map((b) => ({ value: b.key, label: b.name })),
]);
const categoryOptions = computed(() => [
  { value: '', label: '분류 없음' },
  ...categories.value.map((c) => ({ value: c, label: c })),
]);

const applyPost = (p: AdminPost) => {
  post.value = p;
  form.value = {
    boardKey: p.boardKey,
    category: p.category ?? '',
    title: p.title,
    pinned: p.pinned,
    bodyHtml: p.bodyHtml,
    bodyJson: p.bodyJson,
  };
  p.attachments.forEach((file) => uploaded.set(file.id, file));
  // 업로드 중이거나 오류인 항목은 남겨 두고, 서버에 저장된 첨부로 나머지를 맞춘다
  const pending = fileItems.value.filter((i) => i.status === 'uploading' || i.status === 'error');
  fileItems.value = [...p.attachments.map((f) => ({ id: f.id, name: f.name, size: f.size, status: 'done' as const })), ...pending];
  savedSnapshot.value = snapshot();
};

const editorKey = ref(0);

onMounted(async () => {
  try {
    boards.value = await adminApi.listBoards();
    if (props.postId) {
      applyPost(await adminApi.getPost(Number(props.postId)));
    } else {
      const fromQuery = typeof route.query.board === 'string' ? route.query.board : '';
      form.value.boardKey = boards.value.some((b) => b.key === fromQuery) ? fromQuery : '';
      savedSnapshot.value = snapshot();
    }
  } catch (error) {
    loadError.value =
      error instanceof ApiError && error.status === 404 ? '게시글을 찾을 수 없습니다.' : '게시글을 불러오지 못했습니다.';
  } finally {
    loading.value = false;
  }
});

// ---------------- 검증 · 초점
const FIELD_ORDER = ['boardKey', 'category', 'title', 'body', 'attachments'];
const FIELD_LABEL: Record<string, string> = { boardKey: '게시판', category: '분류', title: '제목', body: '본문', attachments: '첨부파일' };
const editorRef = ref<InstanceType<typeof RichEditor> | null>(null);

const focusField = async (field: string) => {
  await nextTick();
  if (field === 'body') editorRef.value?.focus();
  else if (field === 'attachments') document.querySelector<HTMLElement>('#post-attachments button')?.focus();
  else document.getElementById(`post-${field}`)?.focus();
};

const errorSummaryRef = ref<HTMLElement | null>(null);
const showErrors = async (next: Record<string, string>) => {
  errors.value = next;
  await nextTick();
  errorSummaryRef.value?.focus();
};

const content = (): PostContent => ({
  title: form.value.title.trim(),
  category: form.value.category || undefined,
  pinned: form.value.pinned,
  bodyHtml: form.value.bodyHtml,
  bodyJson: form.value.bodyJson,
  attachments: doneIds.value.map((id) => uploaded.get(id)!).filter(Boolean),
});

// ---------------- 게시 전 본문 검사
/** 검사 결과를 보여 줄지 (검사 버튼·게시 시도 후). 결과는 본문이 바뀌면 바로 다시 계산한다 */
const checkShown = ref(false);
const issues = computed<ContentIssue[]>(() => checkContent(form.value.bodyJson));
const blockingIssues = computed(() => issues.value.filter((i) => i.severity === 'error'));
const checkPanelRef = ref<HTMLElement | null>(null);
const checkStatus = ref('');

const runCheck = async () => {
  checkShown.value = true;
  const errorCount = blockingIssues.value.length;
  const warnCount = issues.value.length - errorCount;
  checkStatus.value = '';
  await nextTick();
  checkStatus.value = issues.value.length
    ? `게시 전 검사: 고칠 항목 ${errorCount}건, 권고 ${warnCount}건`
    : '게시 전 검사: 기계적으로 확인할 수 있는 문제가 없습니다.';
  checkPanelRef.value?.focus();
};

const goIssue = (issue: ContentIssue) => editorRef.value?.focusNode(issue.nodeIndex);

const validate = (mode: 'draft' | 'publish') => {
  const next = validatePost(content(), mode, categories.value);
  if (!form.value.boardKey) next.boardKey = '게시판을 선택하세요.';
  return next;
};

const handleError = async (error: unknown, action: string) => {
  if (error instanceof ApiError && error.status === 409 && !(error instanceof ApiValidationError && Object.keys(error.fieldErrors).length)) {
    conflict.value = true;
    failure.value = error.message;
  } else if (error instanceof ApiValidationError && Object.keys(error.fieldErrors).length) {
    if (error.issues.length) checkShown.value = true;
    await showErrors(error.fieldErrors);
  } else {
    failure.value = `${action}하지 못했습니다. 입력 내용은 그대로 있으니 잠시 후 다시 시도해 주세요.`;
  }
};

// ---------------- 저장 · 게시
/** 저장 (변경이 없으면 건너뛴다). 성공 여부를 돌려준다 */
const save = async (mode: 'draft' | 'publish' = 'draft'): Promise<boolean> => {
  failure.value = null;
  const next = validate(mode);
  if (Object.keys(next).length) {
    await showErrors(next);
    return false;
  }
  errors.value = {};
  if (!dirty.value && post.value) return true;
  try {
    if (!post.value) {
      const created = await adminApi.createPost({ boardKey: form.value.boardKey, ...content() });
      applyPost(created);
      await router.replace(`/posts/${created.id}/edit`);
    } else {
      applyPost(await adminApi.savePost(post.value.id, { ...content(), version: post.value.version }));
    }
    return true;
  } catch (error) {
    await handleError(error, '저장');
    return false;
  }
};

const saveDraft = async () => {
  busy.value = 'save';
  const ok = await save('draft');
  busy.value = null;
  if (ok) flash.show(post.value?.status === 'published' ? '수정 내용을 저장했습니다. 공개본은 아직 바뀌지 않았습니다.' : '초안을 저장했습니다.');
};

const publish = async () => {
  busy.value = 'publish';
  try {
    if (hasBlockingIssues(issues.value)) {
      // 저장은 하지 않는다 — 입력은 그대로 두고 고칠 항목만 알린다
      checkShown.value = true;
      const next = validate('publish');
      next.body = `본문 검사 오류 ${blockingIssues.value.length}건을 고친 뒤 게시하세요.`;
      await showErrors(next);
      return;
    }
    if (!(await save('publish')) || !post.value) return;
    applyPost(await adminApi.publishPost(post.value.id, post.value.version));
    flash.show('게시했습니다. 공개 사이트에 반영되었습니다.');
  } catch (error) {
    await handleError(error, '게시');
  } finally {
    busy.value = null;
  }
};

const runAction = async (kind: 'unpublish' | 'restore', label: string, done: string) => {
  if (!post.value) return;
  busy.value = kind;
  failure.value = null;
  try {
    const p = kind === 'unpublish'
      ? await adminApi.unpublishPost(post.value.id, post.value.version)
      : await adminApi.restorePost(post.value.id, post.value.version);
    applyPost(p);
    flash.show(done);
  } catch (error) {
    await handleError(error, label);
  } finally {
    busy.value = null;
  }
};

const trash = async () => {
  if (!post.value) return;
  busy.value = 'trash';
  try {
    await adminApi.trashPost(post.value.id, post.value.version);
    trashConfirm.value = false;
    savedSnapshot.value = snapshot(); // 이동 확인을 띄우지 않는다
    flash.show(`'${form.value.title}' 글을 휴지통으로 옮겼습니다. 휴지통에서 초안으로 복원할 수 있습니다.`);
    router.push('/posts');
  } catch (error) {
    trashConfirm.value = false;
    await handleError(error, '휴지통으로 이동');
  } finally {
    busy.value = null;
  }
};

const preview = async () => {
  busy.value = 'preview';
  const ok = await save('draft');
  busy.value = null;
  if (ok && post.value) router.push(`/posts/${post.value.id}/preview`);
};

/** 충돌 시 최신 내용 불러오기 — 내 입력은 버린다 (확인 후) */
const reloadLatest = async () => {
  if (!post.value) return;
  if (!window.confirm('최신 내용을 불러오면 지금 입력한 내용은 사라집니다. 계속할까요?')) return;
  applyPost(await adminApi.getPost(post.value.id));
  editorKey.value += 1;
  conflict.value = false;
  failure.value = null;
};

// ---------------- 이탈 확인
const beforeUnload = (event: BeforeUnloadEvent) => {
  if (dirty.value) event.preventDefault();
};
onMounted(() => window.addEventListener('beforeunload', beforeUnload));
onBeforeUnmount(() => window.removeEventListener('beforeunload', beforeUnload));
onBeforeRouteLeave((to) => {
  if (!dirty.value || to.path.endsWith('/preview')) return true;
  return window.confirm('저장하지 않은 변경이 있습니다. 이 화면을 떠날까요?');
});

const fieldStatus = (field: string) => (errors.value[field] ? ('error' as const) : undefined);
const errorList = computed(() => FIELD_ORDER.filter((f) => errors.value[f]));
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">{{ pageTitle }}</h1>
      <p v-if="!loading && !loadError" class="admin-post-state">
        <Badge variant="bg-light" :color="POST_STATUS[status].color">{{ POST_STATUS[status].label }}</Badge>
        <span v-if="dirty" class="admin-post-dirty">저장 전 변경 있음</span>
      </p>
    </div>

    <Spinner v-if="loading" label="게시글을 불러오는 중" />
    <div v-else-if="loadError">
      <p class="admin-alert" role="alert">{{ loadError }}</p>
      <p class="admin-back"><Button href="/posts" variant="secondary" size="medium">게시글 목록으로</Button></p>
    </div>

    <form v-else class="admin-form admin-post-form" novalidate @submit.prevent="saveDraft">
      <div role="status" class="sr-only">{{ checkStatus }}</div>
      <p v-if="post?.hasUnpublishedChanges" class="admin-notice">현재 공개본과 다른 변경이 있습니다. 게시해야 공개 사이트에 반영됩니다.</p>
      <p v-if="isTrashed" class="admin-notice">휴지통에 있는 글입니다. 복원하면 초안으로 돌아가며 자동으로 게시되지 않습니다.</p>

      <div v-if="errorList.length" ref="errorSummaryRef" class="admin-alert" role="alert" tabindex="-1">
        <p><strong>입력 내용을 확인하세요.</strong></p>
        <ul class="admin-error-list">
          <li v-for="field in errorList" :key="field">
            <a :href="`#post-${field}`" @click.prevent="focusField(field)">{{ FIELD_LABEL[field] }}: {{ errors[field] }}</a>
          </li>
          <template v-if="errors.body && checkShown">
            <li v-for="(issue, i) in blockingIssues" :key="`issue-${i}`">
              <a href="#post-body" @click.prevent="goIssue(issue)">본문 – {{ issue.message }}</a>
            </li>
          </template>
        </ul>
      </div>
      <div v-if="failure" class="admin-alert" role="alert">
        <p>{{ failure }}</p>
        <p v-if="conflict" class="admin-conflict-actions">
          <Button size="small" variant="secondary" @click="reloadLatest">최신 내용 불러오기</Button>
        </p>
      </div>

      <FormField
        id="post-boardKey"
        label="게시판"
        required
        :hint="isNew ? undefined : '작성한 글의 게시판은 바꿀 수 없습니다.'"
        :status="fieldStatus('boardKey')"
        :message="errors.boardKey"
      >
        <Select v-model="form.boardKey" :options="boardOptions" :disabled="!isNew || isTrashed" />
      </FormField>

      <FormField
        v-if="categories.length"
        id="post-category"
        label="분류"
        :status="fieldStatus('category')"
        :message="errors.category"
      >
        <Select v-model="form.category" :options="categoryOptions" :disabled="isTrashed" />
      </FormField>

      <FormField
        id="post-title"
        label="제목"
        required
        :hint="`${POST_TITLE_MAX}자 이하`"
        :status="fieldStatus('title')"
        :message="errors.title"
      >
        <Input v-model="form.title" :readonly="isTrashed" />
      </FormField>

      <div class="krds-form-check">
        <input id="post-pinned" v-model="form.pinned" type="checkbox" :disabled="isTrashed" />
        <label for="post-pinned">공지로 목록 맨 위에 고정</label>
      </div>

      <div class="form-group">
        <div class="form-tit">
          <span id="post-body-label">본문 <span class="sr-only">(필수)</span></span>
        </div>
        <div id="post-body" class="form-conts" style="width: 100%">
          <RichEditor
            v-if="!isTrashed"
            ref="editorRef"
            :key="editorKey"
            v-model="form.bodyHtml"
            :initial-json="form.bodyJson"
            labelledby="post-body-label"
            :describedby="errors.body ? 'post-body-error' : 'post-body-hint'"
            :invalid="!!errors.body"
            :upload-image="uploadImage"
            @update:json="form.bodyJson = $event"
          />
          <!-- eslint-disable-next-line vue/no-v-html -- 서버가 허용 태그만 남긴 편집본 -->
          <div v-else class="admin-editor-content admin-readonly-body" v-html="form.bodyHtml"></div>
        </div>
        <p v-if="errors.body" id="post-body-error" class="form-hint-invalid">{{ errors.body }}</p>
        <p v-else id="post-body-hint" class="form-hint">게시할 때 필수입니다. 초안은 본문 없이 저장할 수 있습니다.</p>
      </div>

      <section
        v-if="!isTrashed"
        ref="checkPanelRef"
        class="admin-check"
        aria-labelledby="post-check-title"
        tabindex="-1"
      >
        <div class="admin-check-head">
          <h2 id="post-check-title" class="admin-check-title">게시 전 검사</h2>
          <Button size="small" variant="secondary" @click="runCheck">검사하기</Button>
        </div>
        <p v-if="!checkShown" class="admin-check-desc">
          대체텍스트 누락, 제목 셀 없는 표, 목적을 알 수 없는 링크 문구 등 기계적으로 확인할 수 있는 문제를 찾습니다. 게시할 때도 자동으로 검사합니다.
        </p>
        <template v-else>
          <p v-if="!issues.length" class="admin-check-ok">
            기계적으로 확인할 수 있는 문제가 없습니다. 대체텍스트·링크 문구가 내용에 맞는지는 직접 확인하세요.
          </p>
          <ul v-else class="admin-check-list">
            <li v-for="(issue, i) in issues" :key="`${issue.rule}-${issue.nodeIndex}-${i}`">
              <Badge variant="bg-light" :color="issue.severity === 'error' ? 'danger' : 'warning'" size="small">
                {{ issue.severity === 'error' ? '고칠 항목' : '권고' }}
              </Badge>
              <a href="#post-body" @click.prevent="goIssue(issue)">{{ issue.message }}</a>
            </li>
          </ul>
        </template>
      </section>

      <div id="post-attachments" class="admin-attachments">
        <FileUpload
          v-model="fileItems"
          title="첨부파일"
          title-tag="h2"
          :accept="ATTACH_ACCEPT"
          :max-size="MAX_FILE_SIZE"
          :max-files="MAX_ATTACHMENTS"
          :disabled="isTrashed"
          @add="onFilesAdd"
        >
          <p class="form-hint">이미지(PNG·JPG·WebP)와 문서(PDF·HWP·HWPX·DOCX·XLSX), 파일당 20MB 이하. 게시 전에는 방문자가 내려받을 수 없습니다.</p>
        </FileUpload>
        <p v-if="errors.attachments" class="form-hint-invalid">{{ errors.attachments }}</p>
      </div>

      <div class="admin-post-actions">
        <Button href="/posts" variant="tertiary">목록으로</Button>
        <span class="admin-post-actions-main">
          <template v-if="isTrashed">
            <Button :disabled="!!busy" @click="runAction('restore', '복원', '초안으로 복원했습니다.')">
              {{ busy === 'restore' ? '복원 중…' : '초안으로 복원' }}
            </Button>
          </template>
          <template v-else>
            <Button v-if="post" variant="tertiary" :disabled="!!busy" @click="trashConfirm = true">휴지통</Button>
            <Button
              v-if="status === 'published'"
              variant="tertiary"
              :disabled="!!busy"
              @click="runAction('unpublish', '게시 중단', '게시를 중단했습니다. 공개 사이트에서 보이지 않습니다.')"
            >
              {{ busy === 'unpublish' ? '중단 중…' : '게시 중단' }}
            </Button>
            <Button type="submit" variant="secondary" :disabled="!!busy || uploading">{{ busy === 'save' ? '저장 중…' : '초안 저장' }}</Button>
            <Button variant="secondary" :disabled="!!busy || uploading" @click="preview">{{ busy === 'preview' ? '저장 중…' : '미리보기' }}</Button>
            <Button :disabled="!!busy || uploading" @click="publish">
              {{ busy === 'publish' ? '게시 중…' : status === 'published' ? '변경 내용 게시' : '게시' }}
            </Button>
          </template>
        </span>
      </div>
    </form>

    <Modal v-model:open="trashConfirm" title="휴지통으로 옮길까요?" size="sm">
      <p>'{{ form.title }}' 글이 공개 사이트에서 보이지 않게 됩니다. 휴지통에서 초안으로 복원할 수 있습니다.</p>
      <template #footer="{ close }">
        <Button size="medium" variant="tertiary" @click="close">취소</Button>
        <Button size="medium" :disabled="busy === 'trash'" @click="trash">휴지통으로 옮기기</Button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
.admin-post-form {
  max-width: 96rem;
}
.admin-post-state {
  display: flex;
  align-items: center;
  gap: var(--krds-gap-3);
}
.admin-post-dirty {
  font-size: var(--krds-pc-font-size-body-small);
  color: var(--krds-light-color-text-warning);
}
.admin-notice {
  padding: var(--krds-padding-5) var(--krds-padding-6);
  border-radius: var(--krds-radius-medium2);
  background-color: var(--krds-light-color-surface-warning-subtler);
}
.admin-error-list {
  margin-top: var(--krds-gap-2);
  padding-left: var(--krds-gap-5);
  list-style: disc;
}
.admin-error-list a {
  color: inherit;
  text-decoration: underline;
}
.admin-alert:focus {
  outline: 0.2rem solid var(--krds-light-color-border-danger);
}
.admin-conflict-actions {
  margin-top: var(--krds-gap-3);
}
.admin-post-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--krds-gap-3);
  padding-top: var(--krds-gap-5);
  border-top: 0.1rem solid var(--krds-light-color-divider-gray-light);
}
.admin-post-actions-main {
  display: flex;
  flex-wrap: wrap;
  gap: var(--krds-gap-3);
}
.admin-readonly-body {
  border: 0.1rem solid var(--krds-light-color-divider-gray-light);
  border-radius: var(--krds-radius-medium3);
  background-color: var(--krds-light-color-surface-gray-subtler);
}
.admin-back {
  margin-top: var(--krds-gap-7);
}
.admin-check {
  padding: var(--krds-padding-6);
  border: 0.1rem solid var(--krds-light-color-divider-gray-light);
  border-radius: var(--krds-radius-medium3);
}
.admin-check:focus {
  outline: 0.2rem solid var(--krds-light-color-border-primary);
}
.admin-check-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--krds-gap-3);
  margin-bottom: var(--krds-gap-3);
}
.admin-check-title {
  font-size: var(--krds-pc-font-size-heading-xsmall);
  font-weight: var(--krds-font-weight-bold);
}
.admin-check-desc,
.admin-check-ok {
  color: var(--krds-light-color-text-subtle);
}
.admin-check-list li {
  display: flex;
  align-items: baseline;
  gap: var(--krds-gap-2);
}
.admin-check-list li + li {
  margin-top: var(--krds-gap-2);
}
.admin-check-list a {
  color: inherit;
  text-decoration: underline;
}
</style>
