<script setup lang="ts">
/**
 * 본문 HTML 파일 내려받기·올리기 — 게시글·고정 페이지 편집이 함께 쓴다.
 * 개발자가 IDE에서 본문을 고칠 때 쓴다. 원본은 DB 하나라, 올릴 때 그사이 다른 사람이 저장했는지·다른 페이지 파일인지·
 * 저장하지 않은 변경이 있는지 알리고 확인을 받은 뒤 본문을 바꾼다. 바꾼 뒤에는 평소처럼 저장해야 반영된다.
 */
import { nextTick, ref } from 'vue';
import { Button } from '@hanui/vue';
import { HTML_FILE_MAX, htmlFileName, parseHtmlFile, toHtmlFile, uploadWarnings, type HtmlFileMeta, type ParsedHtmlFile } from '../composables/htmlFile';

const props = defineProps<{
  html: string;
  meta: HtmlFileMeta | null;
  /** 페이지 주소 (파일 이름용) */
  path?: string;
  dirty: boolean;
  disabled?: boolean;
}>();
const emit = defineEmits<{ 'update:html': [html: string] }>();

const input = ref<HTMLInputElement | null>(null);
const status = ref('');
const statusRef = ref<HTMLElement | null>(null);
const pending = ref<{ file: ParsedHtmlFile; name: string; warnings: string[] } | null>(null);
const confirmRef = ref<HTMLElement | null>(null);

const announce = async (text: string, focus = false) => {
  status.value = '';
  await nextTick();
  status.value = text;
  if (focus) statusRef.value?.focus();
};

const download = () => {
  if (!props.meta) return;
  const blob = new Blob([toHtmlFile(props.html, props.meta)], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = htmlFileName(props.meta, props.path);
  a.click();
  URL.revokeObjectURL(url);
  void announce(`${a.download} 파일을 내려받았습니다. 첫 줄의 hanui-cms 주석은 지우지 마세요.`);
};

const apply = async (file: ParsedHtmlFile, name: string) => {
  emit('update:html', file.html);
  pending.value = null;
  const notes = [
    file.region !== 'body' ? `${file.region === '[data-cms-body]' ? '본문 영역 표시(data-cms-body)' : `"${file.region}" 영역`}만 가져왔습니다(헤더·메뉴·푸터 제외).` : '',
    file.hadHeadStyles ? '<head>의 CSS는 쓰지 않습니다(사이트 전용 CSS에 넣으세요).' : '',
    file.title ? `파일의 제목 표시: "${file.title}"(제목 칸은 바꾸지 않았습니다).` : '',
  ].filter(Boolean);
  await announce(`${name} 파일로 본문을 바꿨습니다. ${notes.join(' ')} 확인한 뒤 저장하세요.`, true);
};

const onFile = async (event: Event) => {
  const target = event.target as HTMLInputElement;
  const f = target.files?.[0];
  target.value = '';
  if (!f || !props.meta) return;
  if (!/\.html?$/i.test(f.name)) return announce('.html 파일만 올릴 수 있습니다.', true);
  if (f.size > HTML_FILE_MAX) return announce('HTML 파일은 2MB 이하만 올릴 수 있습니다.', true);
  const file = parseHtmlFile(await f.text());
  const warnings = uploadWarnings(file, props.meta, props.dirty);
  if (!warnings.length) return apply(file, f.name);
  status.value = '';
  pending.value = { file, name: f.name, warnings };
  await nextTick();
  confirmRef.value?.focus();
};

const cancel = async () => {
  pending.value = null;
  await announce('HTML 파일 올리기를 취소했습니다.', true);
};
</script>

<template>
  <div class="admin-htmlfile">
    <div class="admin-htmlfile-row">
      <span class="admin-htmlfile-label">HTML 파일</span>
      <Button size="small" variant="tertiary" :disabled="!meta || disabled" @click="download">내려받기</Button>
      <Button size="small" variant="tertiary" :disabled="!meta || disabled" @click="input?.click()">올리기</Button>
      <span class="admin-htmlfile-hint">IDE에서 고칠 때 — 내려받아 고친 뒤 올리고 저장합니다.{{ meta ? '' : ' (처음 저장한 뒤 쓸 수 있습니다)' }}</span>
    </div>
    <input ref="input" type="file" accept=".html,.htm,text/html" hidden @change="onFile" />
    <div v-if="pending" ref="confirmRef" class="admin-htmlfile-confirm" tabindex="-1" role="group" aria-labelledby="htmlfile-confirm-title">
      <p id="htmlfile-confirm-title"><strong>{{ pending.name }} 파일을 올리기 전에 확인하세요.</strong></p>
      <ul>
        <li v-for="w in pending.warnings" :key="w">{{ w }}</li>
      </ul>
      <div class="admin-htmlfile-actions">
        <Button size="small" variant="tertiary" @click="cancel">취소</Button>
        <Button size="small" @click="apply(pending.file, pending.name)">그래도 올리기</Button>
      </div>
    </div>
    <div ref="statusRef" role="status" class="admin-htmlfile-status" tabindex="-1">
      <p v-if="status">{{ status }}</p>
    </div>
  </div>
</template>

<style scoped>
.admin-htmlfile-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--krds-gap-2);
}
.admin-htmlfile-label {
  font-weight: var(--krds-font-weight-bold);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-htmlfile-hint {
  color: var(--krds-light-color-text-subtle);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-htmlfile-confirm {
  margin-top: var(--krds-gap-3);
  padding: var(--krds-padding-5);
  border: 0.1rem solid var(--krds-light-color-border-warning);
  border-radius: var(--krds-radius-medium2);
  background-color: var(--krds-light-color-surface-warning-subtler);
}
.admin-htmlfile-confirm ul {
  margin-top: var(--krds-gap-2);
  padding-left: var(--krds-padding-6);
  list-style: disc;
}
.admin-htmlfile-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--krds-gap-2);
  margin-top: var(--krds-gap-3);
}
.admin-htmlfile-status p {
  margin-top: var(--krds-gap-2);
  font-size: var(--krds-pc-font-size-body-small);
  font-weight: var(--krds-font-weight-bold);
}
.admin-htmlfile-confirm:focus,
.admin-htmlfile-status:focus {
  outline: 0.2rem solid var(--krds-light-color-border-primary);
  outline-offset: 0.2rem;
}
</style>
