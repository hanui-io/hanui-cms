<script setup lang="ts">
/**
 * M05 페이지 편집 — 템플릿이 허용한 칸(제목·템플릿 칸·본문·첨부)만 편집한다. 주소·템플릿·보호 여부는 바꿀 수 없다.
 * 저장·게시·충돌·이탈 확인·게시 전 검사 규칙은 게시글 편집(M04)과 같다.
 * 보호 페이지는 게시 중단·휴지통 버튼을 두지 않고 이유를 안내한다(서버도 거부).
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { Badge, Button, FormField, Input, Modal, Spinner } from '@hanui/vue';
import {
  ApiError,
  ApiValidationError,
  PAGE_TEMPLATES,
  hasBlockingIssues,
  validatePage,
  type AdminPage,
  type ContentIssue,
  type PageContent,
  normalizeBodyForCompare,
} from '@hanui-cms/api';
import { adminApi, useAuth } from '../../composables/useAuth';
import { useFlash } from '../../composables/useFlash';
import { POST_STATUS } from '../../composables/postStatus';
import { useAttachments } from '../../composables/useAttachments';
import ContentEditor from '../../components/ContentEditor.vue';
import { useHtmlBody } from '../../composables/htmlBody';
import AttachmentField from '../../components/AttachmentField.vue';
import ContentCheckPanel from '../../components/ContentCheckPanel.vue';
import BodyImagePanel from '../../components/BodyImagePanel.vue';
import HtmlFileTransfer from '../../components/HtmlFileTransfer.vue';
import { groupIssues } from '../../composables/issueGroups';
import { importExternalImages } from '../../composables/imageImport';
import { applyAutoFix, planAutoFix } from '../../composables/autoFix';
import { adminHref } from '../../config';

const props = defineProps<{ pageId: string }>();
const router = useRouter();
const flash = useFlash();

const page = ref<AdminPage | null>(null);
const loading = ref(true);
const loadError = ref<string | null>(null);

const form = ref({ title: '', fields: {} as Record<string, string>, bodyHtml: '' });
const attachments = useAttachments();
const { items: fileItems, doneIds, uploading } = attachments;
const uploadImage = (file: File) => adminApi.uploadFile(file);

const savedSnapshot = ref('');
/** 비교용 본문 — 태그 사이 공백(코드 정리의 줄 나눔·들여쓰기)은 변경으로 보지 않는다 */
// 화면에 보이는 결과가 같으면 같은 본문 (코드 정리·들여쓰기로 생긴 공백 차이는 변경이 아님 — mock과 같은 규칙)
const normalizeBody = normalizeBodyForCompare;
const { isLoggedIn } = useAuth();
const snapshot = () => JSON.stringify({ ...form.value, bodyHtml: normalizeBody(form.value.bodyHtml), attachments: doneIds.value });
const dirty = computed(() => snapshot() !== savedSnapshot.value);

const errors = ref<Record<string, string>>({});
const failure = ref<string | null>(null);
const conflict = ref(false);
const busy = ref<null | 'save' | 'publish' | 'unpublish' | 'trash' | 'restore' | 'preview'>(null);
const trashConfirm = ref(false);
const editorKey = ref(0);

const template = computed(() => (page.value ? PAGE_TEMPLATES[page.value.template] : null));
const status = computed(() => page.value?.status ?? 'draft');
const isTrashed = computed(() => status.value === 'trashed');

const applyPage = (p: AdminPage) => {
  page.value = p;
  const def = PAGE_TEMPLATES[p.template];
  form.value = {
    title: p.title,
    // 템플릿 칸을 모두 두어 입력 연결을 고정한다
    fields: Object.fromEntries(def.fields.map((f) => [f.key, p.fields[f.key] ?? ''])),
    bodyHtml: p.bodyHtml,
  };
  attachments.syncFromServer(p.attachments);
  savedSnapshot.value = snapshot();
};

onMounted(async () => {
  try {
    applyPage(await adminApi.getPage(Number(props.pageId)));
  } catch (error) {
    loadError.value =
      error instanceof ApiError && error.status === 404 ? '페이지를 찾을 수 없습니다.' : '페이지를 불러오지 못했습니다.';
  } finally {
    loading.value = false;
  }
});

// ---------------- 검증 · 초점
const fieldOrder = computed(() => ['title', ...(template.value?.fields.map((f) => f.key) ?? []), 'body', 'attachments']);
const fieldLabel = (key: string) => {
  if (key === 'title') return '제목';
  if (key === 'body') return template.value?.bodyLabel ?? '본문';
  if (key === 'attachments') return '첨부파일';
  return template.value?.fields.find((f) => f.key === key)?.label ?? key;
};
const editorRef = ref<InstanceType<typeof ContentEditor> | null>(null);

const focusField = async (field: string) => {
  await nextTick();
  if (field === 'body') editorRef.value?.focus();
  else if (field === 'attachments') document.querySelector<HTMLElement>('#post-attachments button')?.focus();
  else document.getElementById(`page-${field}`)?.focus();
};

const errorSummaryRef = ref<HTMLElement | null>(null);
const showErrors = async (next: Record<string, string>) => {
  errors.value = next;
  await nextTick();
  errorSummaryRef.value?.focus();
};

const content = (): PageContent => ({
  title: form.value.title.trim(),
  fields: Object.fromEntries(Object.entries(form.value.fields).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v)),
  bodyHtml: form.value.bodyHtml,
  attachments: attachments.toAttachments(),
});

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

const validate = (mode: 'draft' | 'publish') => (page.value ? validatePage(content(), page.value.template, mode) : {});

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
const save = async (mode: 'draft' | 'publish' = 'draft'): Promise<boolean> => {
  if (!page.value) return false;
  failure.value = null;
  const next = validate(mode);
  if (Object.keys(next).length) {
    await showErrors(next);
    return false;
  }
  errors.value = {};
  if (!dirty.value) return true;
  try {
    applyPage(await adminApi.savePage(page.value.id, { ...content(), version: page.value.version }));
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
  if (ok) flash.show(status.value === 'published' ? '수정 내용을 저장했습니다. 공개 페이지는 아직 바뀌지 않았습니다.' : '저장했습니다.');
};

const publish = async () => {
  busy.value = 'publish';
  bodyAnalysis.flush(); // 입력 직후 눌러도 최신 본문으로 검사
  try {
    if (hasBlockingIssues(issues.value)) {
      checkShown.value = true;
      const next = validate('publish');
      next.body = `본문 검사 오류 ${blockingIssues.value.length}건을 고친 뒤 게시하세요.`;
      await showErrors(next);
      return;
    }
    if (!(await save('publish')) || !page.value) return;
    applyPage(await adminApi.publishPage(page.value.id, page.value.version));
    savedSnapshot.value = snapshot(); // 이동 확인을 띄우지 않는다
    flash.show(`'${form.value.title}' 페이지를 게시했습니다. 공개 사이트에 반영되었습니다.`);
    // 게시가 끝나면 페이지 목록으로 돌아간다 (저장은 화면에 둔다)
    await router.push('/pages');
  } catch (error) {
    await handleError(error, '게시');
  } finally {
    busy.value = null;
  }
};

const runAction = async (kind: 'unpublish' | 'restore', label: string, done: string) => {
  if (!page.value) return;
  busy.value = kind;
  failure.value = null;
  try {
    const p =
      kind === 'unpublish'
        ? await adminApi.unpublishPage(page.value.id, page.value.version)
        : await adminApi.restorePage(page.value.id, page.value.version);
    // 저장하지 않은 편집이 있으면 입력은 그대로 두고 상태·버전만 반영한다 (독립 검토 High 1)
    if (dirty.value) page.value = p;
    else applyPage(p);
    flash.show(dirty.value ? `${done} 저장하지 않은 변경은 화면에 그대로 있습니다.` : done);
  } catch (error) {
    await handleError(error, label);
  } finally {
    busy.value = null;
  }
};

const trash = async () => {
  if (!page.value) return;
  busy.value = 'trash';
  try {
    await adminApi.trashPage(page.value.id, page.value.version);
    trashConfirm.value = false;
    savedSnapshot.value = snapshot();
    flash.show(`'${form.value.title}' 페이지를 휴지통으로 옮겼습니다. 휴지통에서 초안으로 복원할 수 있습니다.`);
    router.push('/pages');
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
  if (ok && page.value) router.push(`/pages/${page.value.id}/preview`);
};

const reloadLatest = async () => {
  if (!page.value) return;
  if (!window.confirm('최신 내용을 불러오면 지금 입력한 내용은 사라집니다. 계속할까요?')) return;
  applyPage(await adminApi.getPage(page.value.id));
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
const errorList = computed(() => fieldOrder.value.filter((f) => errors.value[f]));
const publicHref = computed(() => (page.value ? `/${page.value.path}` : ''));
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">페이지 편집</h1>
      <p v-if="page" class="admin-post-state">
        <Badge variant="bg-light" :color="POST_STATUS[status].color">{{ POST_STATUS[status].label }}</Badge>
        <Badge v-if="page.protected" variant="outline" color="gray">보호</Badge>
        <span v-if="dirty" class="admin-post-dirty">저장 전 변경 있음</span>
      </p>
    </div>

    <Spinner v-if="loading" label="페이지를 불러오는 중" />
    <div v-else-if="loadError || !page || !template">
      <p class="admin-alert" role="alert">{{ loadError }}</p>
      <p class="admin-back"><Button :href="adminHref('/pages')" variant="secondary" size="medium">페이지 목록으로</Button></p>
    </div>

    <form v-else class="admin-form admin-post-form" novalidate @submit.prevent="saveDraft">
      <dl class="admin-page-meta">
        <div><dt>공개 주소</dt><dd>{{ publicHref }}</dd></div>
        <div><dt>구성</dt><dd>{{ template.label }} — {{ template.description }}</dd></div>
      </dl>
      <p v-if="page.hasUnpublishedChanges" class="admin-notice">현재 공개본과 다른 변경이 있습니다. 게시해야 공개 사이트에 반영됩니다.</p>
      <p v-if="page.protected" class="admin-notice admin-notice-info">
        보호 페이지입니다. 게시 중단하거나 휴지통으로 옮길 수 없습니다. 내용이 바뀌면 수정해 다시 게시하세요.
      </p>
      <p v-if="isTrashed" class="admin-notice">휴지통에 있는 페이지입니다. 복원하면 초안으로 돌아가며 자동으로 게시되지 않습니다.</p>

      <div v-if="errorList.length" ref="errorSummaryRef" class="admin-alert" role="alert" tabindex="-1">
        <p><strong>입력 내용을 확인하세요.</strong></p>
        <ul class="admin-error-list">
          <li v-for="field in errorList" :key="field">
            <a :href="`#page-${field}`" @click.prevent="focusField(field)">{{ fieldLabel(field) }}: {{ errors[field] }}</a>
          </li>
          <template v-if="errors.body && checkShown">
            <!-- 같은 종류가 여러 개면 한 줄로 (항목별 목록은 게시 전 검사에서) -->
            <li v-for="(group, i) in blockingGroups" :key="`issue-${i}`">
              <a href="#post-body" @click.prevent="goIssue(group.items[0]!)">{{ template.bodyLabel }} – {{ group.label }}</a>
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

      <FormField id="page-title" label="제목" required hint="공개 페이지의 큰 제목과 문서 제목에 쓰입니다." :status="fieldStatus('title')" :message="errors.title">
        <Input v-model="form.title" :readonly="isTrashed" />
      </FormField>

      <FormField
        v-for="field in template.fields"
        :id="`page-${field.key}`"
        :key="field.key"
        :label="field.label"
        :required="field.required"
        :hint="field.hint"
        :status="fieldStatus(field.key)"
        :message="errors[field.key]"
      >
        <Input
          v-model="form.fields[field.key]"
          :type="field.kind === 'tel' ? 'tel' : field.kind === 'url' ? 'url' : 'text'"
          :readonly="isTrashed"
        />
      </FormField>

      <div class="form-group">
        <div class="form-tit">
          <span id="post-body-label">{{ template.bodyLabel }}<span v-if="template.bodyRequired" class="hanui-required"> (필수)</span></span>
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
        <p v-else id="post-body-hint" class="form-hint">
          {{ template.bodyRequired ? '게시할 때 필수입니다.' : '비워 둘 수 있습니다.' }}
          제목은 3단계(도구 모음의 '본문 제목')부터 씁니다. 1단계는 페이지 제목, 2단계는 사이드 메뉴 제목입니다.
        </p>
      </div>

      <HtmlFileTransfer
        v-if="!isTrashed"
        v-model:html="form.bodyHtml"
        :meta="page ? { kind: 'page', id: page.id, version: page.version } : null" :path="page?.path"
        :dirty="dirty"
        :disabled="!!busy"
      />
      <BodyImagePanel v-if="!isTrashed" v-model:html="form.bodyHtml" :disabled="!!busy" />
      <ContentCheckPanel v-if="!isTrashed" v-model:shown="checkShown" :issues="issues" :import-images="importImages" :fixes="fixPlan" @run="bodyAnalysis.flush()" @go="goIssue" @autofix="runAutoFix" />

      <AttachmentField v-model="fileItems" :disabled="isTrashed" :error="errors.attachments" @add="attachments.onAdd" />

      <div class="admin-post-actions">
        <Button :href="adminHref('/pages')" variant="tertiary">목록으로</Button>
        <span class="admin-post-actions-main">
          <template v-if="isTrashed">
            <Button :disabled="!!busy" @click="runAction('restore', '복원', '초안으로 복원했습니다.')">
              {{ busy === 'restore' ? '복원 중…' : '초안으로 복원' }}
            </Button>
          </template>
          <template v-else>
            <template v-if="!page.protected">
              <Button variant="tertiary" :disabled="!!busy" @click="trashConfirm = true">휴지통</Button>
              <Button
                v-if="status === 'published'"
                variant="tertiary"
                :disabled="!!busy"
                @click="runAction('unpublish', '게시 중단', '게시를 중단했습니다. 공개 사이트에서 보이지 않습니다.')"
              >
                {{ busy === 'unpublish' ? '중단 중…' : '게시 중단' }}
              </Button>
            </template>
            <Button type="submit" variant="secondary" :disabled="!!busy || uploading">{{ busy === 'save' ? '저장 중…' : '저장' }}</Button>
            <Button variant="secondary" :disabled="!!busy || uploading" @click="preview">{{ busy === 'preview' ? '저장 중…' : '미리보기' }}</Button>
            <Button :disabled="!!busy || uploading" @click="publish">
              {{ busy === 'publish' ? '게시 중…' : status === 'published' ? '변경 내용 게시' : '게시' }}
            </Button>
          </template>
        </span>
      </div>
    </form>

    <Modal v-model:open="trashConfirm" title="휴지통으로 옮길까요?" size="sm">
      <p>'{{ form.title }}' 페이지가 공개 사이트에서 보이지 않게 됩니다. 메뉴나 다른 페이지에서 이 주소로 연결했다면 방문자는 "페이지를 찾을 수 없음"을 보게 됩니다. 휴지통에서 초안으로 복원할 수 있습니다.</p>
      <p v-if="dirty" class="admin-modal-warn"><strong>저장하지 않은 변경은 사라집니다.</strong> 남기려면 취소하고 먼저 저장하세요.</p>
      <template #footer="{ close }">
        <Button size="medium" variant="tertiary" @click="close">취소</Button>
        <Button size="medium" :disabled="busy === 'trash'" @click="trash">휴지통으로 옮기기</Button>
      </template>
    </Modal>
  </div>
</template>

<style scoped>
.admin-page-meta {
  display: flex;
  flex-direction: column;
  gap: var(--krds-gap-2);
  color: var(--krds-light-color-text-subtle);
}
.admin-page-meta div {
  display: flex;
  gap: var(--krds-gap-3);
}
.admin-page-meta dt {
  min-width: 7rem;
  font-weight: var(--krds-font-weight-bold);
}
.admin-notice-info {
  background-color: var(--krds-light-color-surface-secondary-subtler);
}
</style>
