<script setup lang="ts">
/**
 * 본문 편집 — HTML이 원본이다 (decisions.md 2026-10-02). 편집 방식 셋 + 좌우 분할 실시간 미리보기.
 *
 * - 간편 편집: 제한 편집기(Tiptap). SI 구조(class·div 등)가 있으면 구조가 사라지므로 쓸 수 없게 하고 이유를 보인다.
 * - HTML 소스: 코드 편집기(CodeMirror, 탭을 열 때만 불러옴, 어두운 테마) — 구문 색·줄 번호·자동 닫기·찾기.
 *   탭을 열 때와 붙여 넣을 때 자동으로 코드 정리(블록 줄 나눔·들여쓰기, 화면 모양은 같다).
 * - 텍스트 수정: 구조는 잠그고 글자·대체텍스트만 고친다(운영자용).
 * - 미리보기: 서버와 같은 허용 목록으로 정리한 결과를 공개 본문과 같은 모양(.cms-post-body)으로 보인다.
 *   배치: 나란히 / 편집만 / 미리보기만 — 좁은 화면(1023px 이하)에서는 나란히 대신 위아래로 쌓인다.
 * - 저장하면 지워질 HTML(script·on* 속성, 기관 설정에 따른 style 등)이 있으면 목록으로 알린다.
 */
import { computed, defineAsyncComponent, nextTick, onMounted, ref, toRef, watch } from 'vue';
import { Button, Spinner } from '@hanui/vue';
import { describeReport, elementAtPath, hasChanges, type ContentIssue } from '@hanui-cms/api';
import { toKrdsBody } from '@hanui-cms/views';
import RichEditor from './RichEditor.vue';
import TextOnlyEditor from './TextOnlyEditor.vue';
import { parseDocument, useHtmlBody } from '../composables/htmlBody';
import { contentStyle, loadContentPolicy } from '../composables/contentPolicy';
import { formatHtml } from '../composables/formatHtml';
import HtmlSourceTextarea from './HtmlSourceTextarea.vue';

// 코드 편집기는 HTML 소스 탭을 열 때만 내려받는다
// 불러오지 못하면(네트워크·배포 직후 캐시) 기본 입력칸으로 대신해 편집이 막히지 않게 한다
// (errorComponent는 부모 props를 받지 못하므로, 실패하면 loader가 대체 입력칸 컴포넌트를 돌려준다)
const HtmlCodeEditor = defineAsyncComponent(() =>
  import('./HtmlCodeEditor.vue').then(
    (m) => m.default,
    () => HtmlSourceTextarea
  )
);

type Mode = 'simple' | 'source' | 'text';
type Layout = 'split' | 'edit' | 'preview';

const props = defineProps<{
  modelValue: string;
  /** 본문 레이블 요소 id */
  labelledby: string;
  describedby?: string;
  invalid?: boolean;
  uploadImage: (file: File) => Promise<{ url: string }>;
  readonly?: boolean;
  /** 부모가 같은 본문으로 계산한 결과 (없으면 여기서 계산) */
  analysis?: ReturnType<typeof useHtmlBody>;
}>();
const emit = defineEmits<{ 'update:modelValue': [html: string] }>();

const html = computed({
  get: () => props.modelValue,
  set: (value: string) => emit('update:modelValue', value),
});
const body = props.analysis ?? useHtmlBody(toRef(props, 'modelValue'));
// 기관의 style 정책을 받아 서버와 같게 미리 정리한다
onMounted(() => void loadContentPolicy());
// 처음 방식을 정하기 전에 지연 없이 지금 본문으로 계산한다 (250ms 동안 간편 편집으로 잘못 열리지 않게 — 독립 검토 Medium 5)
body.flush();
const canSimple = computed(() => body.blockers.value.length === 0);

// 처음 방식: 단순한 글이면 간편 편집, SI 구조가 있으면 텍스트 수정(운영자가 구조를 실수로 깨지 않게)
const mode = ref<Mode>(canSimple.value ? 'simple' : 'text');
const layout = ref<Layout>('split');
const MODES: Mode[] = ['simple', 'source', 'text'];
const MODE_LABEL: Record<Mode, string> = { simple: '간편 편집', source: 'HTML 소스', text: '텍스트 수정' };

// ---------------- 탭 키보드 (WAI-ARIA 탭: 방향키·Home·End로 이동, Enter·Space로 선택 — 편집기가 바뀌므로 수동 선택)
const focusedTab = ref<Mode>(mode.value);
watch(mode, (m) => (focusedTab.value = m));
const tabRefs = ref<HTMLButtonElement[]>([]);
const onTabKeydown = (event: KeyboardEvent) => {
  const index = MODES.indexOf(focusedTab.value);
  const next: Record<string, number> = {
    ArrowRight: (index + 1) % MODES.length,
    ArrowLeft: (index - 1 + MODES.length) % MODES.length,
    Home: 0,
    End: MODES.length - 1,
  };
  if (!(event.key in next)) return;
  event.preventDefault();
  focusedTab.value = MODES[next[event.key]!]!;
  tabRefs.value[next[event.key]!]?.focus();
};
const LAYOUT_LABEL: Record<Layout, string> = { split: '나란히', edit: '편집만', preview: '미리보기만' };

/** 다른 방식으로 바꿀 때 지금 입력을 바로 반영한다 */
const switchMode = async (next: Mode) => {
  if (props.readonly || (next === 'simple' && !canSimple.value) || next === mode.value) return;
  body.flush();
  // 한 줄로 붙은 HTML(서버 저장 결과 등)은 읽기 쉽게 정리해서 연다
  if (next === 'source' && html.value) formatCode();
  mode.value = next;
  if (layout.value === 'preview') layout.value = 'split';
  // 탭에 초점을 둔다 (편집기로 자동 이동하면 탭을 둘러보는 키보드 사용자가 길을 잃는다)
};

// 간편 편집 중 SI 구조가 생기는 일은 없지만, 외부에서 값이 바뀌면(최신 내용 불러오기 등) 다시 판단한다
watch(canSimple, (ok) => {
  if (!ok && mode.value === 'simple') mode.value = 'text';
});

// ---------------- 코드 정리 (소스 탭을 열 때·붙여 넣을 때 자동 — 사용자 결정)
function formatCode() {
  const formatted = formatHtml(html.value, parseDocument);
  if (formatted !== html.value) html.value = formatted;
}

/** 기다리지 않고 지금 원본을 정리한 값 (미리보기 편집기가 덮어쓰기를 막는 데 쓴다) */
const latestSanitized = () => {
  body.flush();
  return body.sanitized.value.html;
};

const report = computed(() => body.sanitized.value.report);
const reportLines = computed(() => (hasChanges(report.value) ? describeReport(report.value) : []));
const previewHtml = computed(() => toKrdsBody(body.sanitized.value.html));
const showEditor = computed(() => mode.value === 'text' || layout.value !== 'preview');
const showPreview = computed(() => mode.value !== 'text' && layout.value !== 'edit');

// ---------------- 이동·초점
const richRef = ref<InstanceType<typeof RichEditor> | null>(null);
const textRef = ref<InstanceType<typeof TextOnlyEditor> | null>(null);
const sourceRef = ref<{ focus: () => void; select: (from: number, to: number) => void } | null>(null);
const previewRef = ref<HTMLElement | null>(null);
const previewEditRef = ref<InstanceType<typeof TextOnlyEditor> | null>(null);

const focus = () => {
  if (mode.value === 'simple') richRef.value?.focus();
  else if (mode.value === 'text') textRef.value?.focus();
  else sourceRef.value?.focus();
};

/** 소스에서 문제 요소 찾기 — 정리된 여는 태그 그대로, 없으면 주요 속성 값으로 */
const findInSource = (snippet: string) => {
  const source = html.value;
  const exact = source.indexOf(snippet);
  if (exact >= 0) return { start: exact, end: exact + snippet.length };
  const tag = /^<([a-z0-9]+)/i.exec(snippet)?.[1] ?? '';
  const attr = /(?:src|href|id)="([^"]+)"/.exec(snippet)?.[1];
  const needle = attr ?? `<${tag}`;
  const at = source.indexOf(needle);
  return at >= 0 ? { start: at, end: at + needle.length } : null;
};

const flashPreview = (path: number[]) => {
  const root = previewRef.value;
  const plain = root?.querySelector<HTMLElement>('.admin-preview-root');
  const visible = previewEditRef.value?.root() ?? root?.querySelector<HTMLElement>('.admin-ce-preview-body');
  const source = plain ? elementAtPath(plain, path) : null;
  if (!source || !visible || !plain) return;
  // 보이는 미리보기는 표를 KRDS 틀로 감싸 경로가 달라지므로, 같은 태그 중 몇 번째인지로 찾는다
  const tag = source.tagName.toLowerCase();
  const index = Array.from(plain.querySelectorAll(tag)).indexOf(source);
  const target = visible.querySelectorAll<HTMLElement>(tag)[index];
  if (!target) return;
  target.scrollIntoView({ block: 'center' });
  target.classList.add('admin-issue-flash');
  setTimeout(() => target.classList.remove('admin-issue-flash'), 1600);
};

const focusIssue = async (issue: ContentIssue) => {
  if (layout.value === 'preview') layout.value = 'split';
  await nextTick();
  if (mode.value === 'simple') richRef.value?.focusPath(issue.path);
  else if (mode.value === 'text') textRef.value?.focusPath(issue.path);
  else if (sourceRef.value) {
    const found = findInSource(issue.snippet);
    if (found) sourceRef.value.select(found.start, found.end);
    else sourceRef.value.focus();
  }
  flashPreview(issue.path);
};

defineExpose({ focus, focusIssue, flush: body.flush });
</script>

<template>
  <div class="admin-content-editor">
    <div class="admin-ce-controls">
      <!-- KRDS 탭(.krds-tab-area .tab.line). 원본은 role=tab을 li에 두고 그 안의 button에 초점이 가므로, 역할과 초점이 같은 button에 두도록 보완 -->
      <div class="krds-tab-area admin-ce-tabs">
        <div class="tab line">
          <ul role="tablist" aria-label="편집 방식" @keydown="onTabKeydown">
            <li v-for="m in MODES" :key="m" role="presentation" :class="{ active: mode === m }">
              <button
                :id="`ce-tab-${m}`"
                ref="tabRefs"
                type="button"
                class="btn-tab"
                role="tab"
                :aria-selected="mode === m ? 'true' : 'false'"
                aria-controls="ce-panel"
                :tabindex="focusedTab === m ? 0 : -1"
                :aria-disabled="readonly || (m === 'simple' && !canSimple) ? 'true' : undefined"
                :aria-describedby="m === 'simple' && !canSimple ? 'ce-simple-blocked' : undefined"
                @click="switchMode(m)"
                @focus="focusedTab = m"
              >
                {{ MODE_LABEL[m] }}
              </button>
            </li>
          </ul>
        </div>
      </div>
      <fieldset v-if="mode !== 'text'" class="admin-ce-group admin-ce-layout">
        <legend class="sr-only">미리보기 배치</legend>
        <span class="admin-ce-group-label" aria-hidden="true">보기</span>
        <label v-for="l in (['split', 'edit', 'preview'] as Layout[])" :key="l" class="admin-ce-option" :class="{ 'is-on': layout === l }">
          <input v-model="layout" type="radio" name="ce-layout" :value="l" />
          {{ LAYOUT_LABEL[l] }}
        </label>
      </fieldset>
    </div>
    <p v-if="!canSimple" id="ce-simple-blocked" class="admin-ce-note">
      이 본문에는 간편 편집기가 다루지 못하는 구조({{ body.blockers.value.slice(0, 4).join(', ') }}{{ body.blockers.value.length > 4 ? ' 등' : '' }})가 있어
      간편 편집을 쓸 수 없습니다(열면 구조가 사라집니다). HTML 소스나 텍스트 수정을 쓰세요.
    </p>

    <div id="ce-panel" role="tabpanel" :aria-labelledby="`ce-tab-${mode}`" :class="['admin-ce-panes', `is-${mode === 'text' ? 'edit' : layout}`]">
      <div v-if="showEditor" class="admin-ce-edit">
        <RichEditor
          v-if="mode === 'simple'"
          ref="richRef"
          v-model="html"
          :labelledby="labelledby"
          :describedby="describedby"
          :invalid="invalid"
          :upload-image="uploadImage"
        />
        <div v-else-if="mode === 'source'" class="admin-source">
          <Suspense>
            <HtmlCodeEditor
              ref="sourceRef"
              v-model="html"
              theme="dark"
              :format="(code: string) => formatHtml(code, parseDocument)"
              :readonly="readonly"
              :labelledby="labelledby"
              :describedby="['ce-source-hint', describedby].filter(Boolean).join(' ')"
              :invalid="invalid"
            />
            <template #fallback><Spinner label="코드 편집기를 불러오는 중" /></template>
          </Suspense>
          <p id="ce-source-hint" class="form-hint">
            HTML을 직접 쓰거나 붙여 넣습니다(붙여 넣으면 줄 나눔·들여쓰기로 자동 정리). Tab은 들여쓰기, 편집기 밖으로 나가려면 Esc 다음 Tab을 누르세요. 찾기는 Ctrl(⌘)+F.
            <template v-if="contentStyle === 'limited'">
              모양은 KRDS 클래스를 먼저 쓰고, style 속성은 너비·정렬·여백·테두리·색 등만 남습니다(화면 덮기·숨기기·외부 주소는 저장할 때 지워짐).
            </template>
            <template v-else>KRDS 클래스로 모양을 정하고 style 속성은 쓰지 않습니다(저장할 때 지워짐 — 기관 설정).</template>
            이미지는 파일을 올린 뒤 그 주소를 씁니다.
          </p>
        </div>
        <!-- 텍스트 수정도 정리된 HTML만 그린다 (원본을 innerHTML로 넣지 않음 — 독립 검토 보안).
             이 탭에서는 원본을 이 편집기만 바꾸므로 getLatest(입력마다 정리 다시 실행)는 넘기지 않는다 -->
        <TextOnlyEditor
          v-else
          ref="textRef"
          :model-value="body.sanitized.value.html"
          :labelledby="labelledby"
          :describedby="describedby"
          :invalid="invalid"
          @update:model-value="html = $event"
        />
      </div>

      <!-- 따로 스크롤되는 영역 — 키보드로도 초점을 받아 스크롤할 수 있게 tabindex -->
      <section v-if="showPreview" ref="previewRef" class="admin-ce-preview" tabindex="0" aria-label="본문 미리보기 (공개 화면 모양)">
        <!-- 영역 이름은 aria-label로 화면낭독기에 알린다(보이는 제목은 두지 않음 — 점선 테두리·보기 전환으로 구분) -->
        <!-- 경로(path) 찾기용 정리 원본(숨김)과 보이는 미리보기 -->
        <div class="admin-preview-root" hidden v-html="body.sanitized.value.html"></div>
        <!-- HTML 소스 탭: 미리보기에서 글자를 고치면 소스에 반영 (텍스트 수정과 같은 편집기·같은 제한) -->
        <TextOnlyEditor
          v-if="mode === 'source' && previewHtml"
          ref="previewEditRef"
          :model-value="body.sanitized.value.html"
          :get-latest="latestSanitized"
          public-look
          label="본문 미리보기 — 글자를 고치면 HTML 소스에 반영됩니다"
          :labelledby="labelledby"
          hint="미리보기에서 글자를 고치면 HTML 소스에 반영됩니다(대체텍스트는 소스에서). 구조는 소스에서 바꿉니다. 저장하면 지워질 HTML(이벤트 속성, 허용하지 않는 style 등)은 이때 함께 빠집니다."
          @update:model-value="html = $event"
        />
        <!-- eslint-disable-next-line vue/no-v-html -- 허용 목록으로 정리한 HTML -->
        <div v-else-if="previewHtml" class="cms-body-frame"><div class="cms-post-body admin-ce-preview-body" v-html="previewHtml"></div></div>
        <p v-else class="admin-ce-empty">본문을 쓰면 여기에 공개 화면 모양으로 보입니다.</p>
      </section>
    </div>

    <div v-if="reportLines.length" class="admin-ce-report">
      <p><strong>저장하면 지워지는 HTML이 있습니다.</strong> 허용하지 않는 요소·속성은 서버가 지웁니다.</p>
      <ul>
        <li v-for="line in reportLines" :key="line">{{ line }}</li>
      </ul>
      <p v-if="mode === 'source'">
        <Button size="small" variant="secondary" @click="html = formatHtml(body.sanitized.value.html, parseDocument)">지금 정리된 HTML로 바꾸기</Button>
      </p>
    </div>
  </div>
</template>

<style scoped>
.admin-content-editor {
  display: flex;
  flex-direction: column;
  gap: var(--krds-gap-3);
}
.admin-ce-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--krds-gap-5);
}
.admin-ce-tabs {
  /* KRDS 탭 영역은 기본 100% 폭 — 내용 폭만 쓰고 오른쪽에 보기 전환을 둔다 */
  width: auto;
  flex: 0 1 auto;
}
.admin-ce-tabs .btn-tab[aria-disabled='true'] {
  color: var(--krds-tab--button-color-text-disabled);
  cursor: not-allowed;
}
.admin-ce-layout {
  padding-bottom: var(--krds-gap-2);
}
.admin-ce-group {
  /* KRDS 기본 fieldset은 min-width: 100% */
  width: auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: var(--krds-gap-2);
}
.admin-ce-group-label {
  margin-right: var(--krds-gap-1);
  font-size: var(--krds-pc-font-size-body-small);
  color: var(--krds-light-color-text-subtle);
}
.admin-ce-option {
  display: inline-flex;
  align-items: center;
  gap: var(--krds-gap-1);
  padding: var(--krds-padding-2) var(--krds-padding-4);
  border: 0.1rem solid var(--krds-light-color-input-border);
  border-radius: var(--krds-radius-medium2);
  cursor: pointer;
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-ce-option.is-on {
  border-color: var(--krds-light-color-border-primary);
  background-color: var(--krds-light-color-action-secondary-selected);
  font-weight: var(--krds-font-weight-bold);
}
.admin-ce-option.is-disabled {
  cursor: not-allowed;
  color: var(--krds-light-color-text-disabled, var(--krds-light-color-text-subtle));
}
.admin-ce-option:focus-within {
  outline: 0.2rem solid var(--krds-light-color-border-primary);
  outline-offset: 0.1rem;
}
.admin-ce-note {
  padding: var(--krds-padding-4) var(--krds-padding-5);
  border-radius: var(--krds-radius-medium2);
  background-color: var(--krds-light-color-surface-secondary-subtler);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-ce-panes {
  display: grid;
  gap: var(--krds-gap-5);
  align-items: start;
}
.admin-ce-panes.is-split {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}
.admin-ce-panes.is-edit,
.admin-ce-panes.is-preview {
  grid-template-columns: minmax(0, 1fr);
}
.admin-ce-preview {
  position: sticky;
  top: var(--krds-gap-5);
  max-height: 80vh;
  height: 100%;
  overflow: auto;
  padding: var(--krds-padding-6);
  border: 0.2rem dashed var(--krds-light-color-input-border);
  border-radius: var(--krds-radius-medium3);
}
.admin-ce-preview-body {
  border-bottom: 0;
}
.admin-ce-empty {
  color: var(--krds-light-color-text-subtle);
}
.admin-ce-report {
  padding: var(--krds-padding-5) var(--krds-padding-6);
  border-radius: var(--krds-radius-medium2);
  background-color: var(--krds-light-color-surface-warning-subtler);
}
.admin-ce-report ul {
  margin: var(--krds-gap-2) 0;
  padding-left: var(--krds-gap-5);
  list-style: disc;
}
@media (max-width: 1023px) {
  .admin-ce-panes.is-split {
    grid-template-columns: minmax(0, 1fr);
  }
  .admin-ce-preview {
    position: static;
    max-height: none;
  }
}
</style>
