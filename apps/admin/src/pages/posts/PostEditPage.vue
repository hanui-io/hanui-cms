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
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Badge, Button, FormField, Input, Modal, Select, Spinner } from '@hanui/vue';
import {
  ApiError,
  ApiValidationError,
  POST_TITLE_MAX,
  hasBlockingIssues,
  validatePost,
  type AdminBoard,
  type AdminPost,
  type ContentIssue,
  type PostContent,
  normalizeBodyForCompare,
} from '@hanui-cms/api';
import { adminApi, useAuth } from '../../composables/useAuth';
import { useFlash } from '../../composables/useFlash';
import { POST_STATUS } from '../../composables/postStatus';
import ContentEditor from '../../components/ContentEditor.vue';
import { useHtmlBody } from '../../composables/htmlBody';
import AttachmentField from '../../components/AttachmentField.vue';
import ContentCheckPanel from '../../components/ContentCheckPanel.vue';
import BodyImagePanel from '../../components/BodyImagePanel.vue';
import HtmlFileTransfer from '../../components/HtmlFileTransfer.vue';
import { groupIssues } from '../../composables/issueGroups';
import { importExternalImages } from '../../composables/imageImport';
import { applyAutoFix, planAutoFix } from '../../composables/autoFix';
import { useAttachments } from '../../composables/useAttachments';
import { adminHref } from '../../config';

const props = defineProps<{ postId?: string }>();
const route = useRoute();
const router = useRouter();
const flash = useFlash();

const boards = ref<AdminBoard[]>([]);
const post = ref<AdminPost | null>(null);
const loading = ref(true);
const loadError = ref<string | null>(null);

const form = ref({ boardKey: '', category: '', title: '', pinned: false, bodyHtml: '' });

// ---------------- 첨부
const attachments = useAttachments();
const { items: fileItems, doneIds, uploading } = attachments;

const uploadImage = (file: File) => adminApi.uploadFile(file);

/** 마지막으로 저장된 상태 — 변경 여부 판단 */
const savedSnapshot = ref('');
/** 비교용 본문 — 태그 사이 공백(코드 정리의 줄 나눔·들여쓰기)은 변경으로 보지 않는다 */
// 화면에 보이는 결과가 같으면 같은 본문 (코드 정리·들여쓰기로 생긴 공백 차이는 변경이 아님 — mock과 같은 규칙)
const normalizeBody = normalizeBodyForCompare;
const { isLoggedIn } = useAuth();
const snapshot = () =>
  JSON.stringify({ ...form.value, bodyHtml: normalizeBody(form.value.bodyHtml), attachments: doneIds.value });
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
// 게시판을 바꾸면 그 게시판에 없는 분류는 비운다 (숨은 칸에 오류가 남지 않게 — 독립 검토 Low 2)
watch(categories, (list) => {
  if (form.value.category && !list.includes(form.value.category)) form.value.category = '';
});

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
  };
  attachments.syncFromServer(p.attachments);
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
const editorRef = ref<InstanceType<typeof ContentEditor> | null>(null);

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
  attachments: attachments.toAttachments(),
});

// ---------------- 게시 전 본문 검사
/** 검사 결과를 보여 줄지 (검사 버튼·게시 시도 후). 결과는 본문이 바뀌면 바로 다시 계산한다 */
const checkShown = ref(false);
const bodyAnalysis = useHtmlBody(computed(() => form.value.bodyHtml));
const issues = computed<ContentIssue[]>(() => bodyAnalysis.issues.value);
const blockingIssues = computed(() => issues.value.filter((i) => i.severity === 'error'));
const blockingGroups = computed(() => groupIssues(blockingIssues.value));
// 자동 고치기 — 검사 패널이 열려 있을 때만 계산한다
const fixPlan = computed(() => (checkShown.value ? planAutoFix(form.value.bodyHtml) : []));
const runAutoFix = () => {
  form.value.bodyHtml = applyAutoFix(form.value.bodyHtml).html;
  bodyAnalysis.flush();
};
// 외부 이미지 가져오기 — 본문 주소를 바꾸고 바로 다시 검사한다
const importImages = async (onProgress: (done: number, total: number) => void) => {
  const result = await importExternalImages(form.value.bodyHtml, onProgress);
  form.value.bodyHtml = result.html;
  bodyAnalysis.flush();
  return result;
};
const goIssue = (issue: ContentIssue) => editorRef.value?.focusIssue(issue);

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
  bodyAnalysis.flush(); // 입력 직후 눌러도 최신 본문으로 검사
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
    savedSnapshot.value = snapshot(); // 이동 확인을 띄우지 않는다
    flash.show(`'${form.value.title}' 글을 게시했습니다. 공개 사이트에 반영되었습니다.`);
    // 게시가 끝나면 그 게시판 목록으로 돌아간다 (초안 저장은 계속 쓰는 경우가 많아 화면에 둔다)
    await router.push({ path: '/posts', query: { board: form.value.boardKey } });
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
    // 저장하지 않은 편집이 있으면 입력은 그대로 두고 상태·버전만 반영한다 (독립 검토 High 1)
    if (dirty.value) post.value = p;
    else applyPost(p);
    flash.show(dirty.value ? `${done} 저장하지 않은 변경은 화면에 그대로 있습니다.` : done);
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
// 이탈 확인: 화면에 붙은 라우터 가드 — onBeforeRouteLeave는 처음 레코드(/new)에만 걸려
// 첫 저장 뒤 주소가 /:id/edit로 바뀌면 동작하지 않는다(독립 검토 Medium 2)
let removeLeaveGuard: (() => void) | null = null;
onMounted(() => {
  removeLeaveGuard = router.beforeEach((to, from) => {
    // 세션이 끝나 로그인으로 보내는 이동은 묻지 않는다(어차피 저장할 수 없음)
    if (!isLoggedIn.value || to.path === from.path || !dirty.value || to.path.endsWith('/preview')) return true;
    return window.confirm('저장하지 않은 변경이 있습니다. 이 화면을 떠날까요?');
  });
});
onBeforeUnmount(() => removeLeaveGuard?.());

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
      <p class="admin-back"><Button :href="adminHref('/posts')" variant="secondary" size="medium">게시글 목록으로</Button></p>
    </div>

    <form v-else class="admin-form admin-post-form" novalidate @submit.prevent="saveDraft">
      <p v-if="post?.hasUnpublishedChanges" class="admin-notice">현재 공개본과 다른 변경이 있습니다. 게시해야 공개 사이트에 반영됩니다.</p>
      <p v-if="isTrashed" class="admin-notice">휴지통에 있는 글입니다. 복원하면 초안으로 돌아가며 자동으로 게시되지 않습니다.</p>

      <div v-if="errorList.length" ref="errorSummaryRef" class="admin-alert" role="alert" tabindex="-1">
        <p><strong>입력 내용을 확인하세요.</strong></p>
        <ul class="admin-error-list">
          <li v-for="field in errorList" :key="field">
            <a :href="`#post-${field}`" @click.prevent="focusField(field)">{{ FIELD_LABEL[field] }}: {{ errors[field] }}</a>
          </li>
          <template v-if="errors.body && checkShown">
            <!-- 같은 종류가 여러 개면 한 줄로 (항목별 목록은 게시 전 검사에서) -->
            <li v-for="(group, i) in blockingGroups" :key="`issue-${i}`">
              <a href="#post-body" @click.prevent="goIssue(group.items[0]!)">본문 – {{ group.label }}</a>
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
          <span id="post-body-label">본문<span class="hanui-required"> (필수)</span></span>
        </div>
        <div id="post-body" class="form-conts" style="width: 100%">
          <ContentEditor
            v-if="!isTrashed"
            ref="editorRef"
            :key="editorKey"
            v-model="form.bodyHtml"
            :analysis="bodyAnalysis"
            labelledby="post-body-label"
            :describedby="errors.body ? 'post-body-error' : 'post-body-hint'"
            :invalid="!!errors.body"
            :upload-image="uploadImage"
          />
          <!-- eslint-disable-next-line vue/no-v-html -- 서버가 허용 태그만 남긴 편집본 -->
          <div v-else class="admin-editor-content admin-readonly-body" v-html="form.bodyHtml"></div>
        </div>
        <p v-if="errors.body" id="post-body-error" class="form-hint-invalid">{{ errors.body }}</p>
        <p v-else id="post-body-hint" class="form-hint">게시할 때 필수입니다. 초안은 본문 없이 저장할 수 있습니다.</p>
      </div>

      <HtmlFileTransfer
        v-if="!isTrashed"
        v-model:html="form.bodyHtml"
        :meta="post ? { kind: 'post', id: post.id, version: post.version } : null"
        :dirty="dirty"
        :disabled="!!busy"
      />
      <BodyImagePanel v-if="!isTrashed" v-model:html="form.bodyHtml" :disabled="!!busy" />
      <ContentCheckPanel v-if="!isTrashed" v-model:shown="checkShown" :issues="issues" :import-images="importImages" :fixes="fixPlan" @run="bodyAnalysis.flush()" @go="goIssue" @autofix="runAutoFix" />

      <AttachmentField v-model="fileItems" :disabled="isTrashed" :error="errors.attachments" @add="attachments.onAdd" />

      <div class="admin-post-actions">
        <Button :href="adminHref('/posts')" variant="tertiary">목록으로</Button>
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
      <p v-if="dirty" class="admin-modal-warn"><strong>저장하지 않은 변경은 사라집니다.</strong> 남기려면 취소하고 먼저 저장하세요.</p>
      <template #footer="{ close }">
        <Button size="medium" variant="tertiary" @click="close">취소</Button>
        <Button size="medium" :disabled="busy === 'trash'" @click="trash">휴지통으로 옮기기</Button>
      </template>
    </Modal>
  </div>
</template>
