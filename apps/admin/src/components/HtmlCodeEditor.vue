<script setup lang="ts">
/**
 * HTML 코드 편집기 — CodeMirror 6. VS Code처럼 구문 색·줄 번호·현재 줄·태그 자동 닫기·짝 맞춤·접기·찾기(Ctrl/Cmd+F)·되돌리기.
 * HTML 소스 탭을 열 때만 불러온다(ContentEditor에서 비동기 컴포넌트) — 다른 편집 방식 사용자는 내려받지 않는다.
 *
 * 접근성
 * - Tab은 들여쓰기(VS Code와 같음). 편집기 밖으로 나가려면 Esc 다음 Tab (CodeMirror 기본 동작 — 키보드 갇힘 방지). 도움말로 알린다.
 * - 레이블·도움말·오류 상태는 편집 영역(contenteditable)에 aria로 연결한다.
 * - 밝은·어두운 테마 모두 코드 글자색 대비 4.5:1 이상 (아래 색 주석). 관리자 화면은 어두운 테마를 쓴다(사용자 결정).
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { basicSetup } from 'codemirror';
import { EditorView, keymap } from '@codemirror/view';
import { Compartment, EditorState } from '@codemirror/state';
import { indentWithTab } from '@codemirror/commands';
import { html } from '@codemirror/lang-html';
import { HighlightStyle, syntaxHighlighting, indentUnit } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';

export type CodeTheme = 'light' | 'dark';

const props = defineProps<{
  modelValue: string;
  labelledby: string;
  describedby?: string;
  invalid?: boolean;
  readonly?: boolean;
  theme: CodeTheme;
  /** 붙여 넣은 뒤 문서 전체를 정리하는 함수 (없으면 정리하지 않음) */
  format?: (code: string) => string;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

// ---- 색 (대비: 배경 기준)
// 밝은: 배경 #ffffff — 태그 #0b5cad(6.6:1) · 속성 #7a3e9d(6.9) · 값 #a3330d(6.5) · 주석 #5f6b7a(5.3) · 괄호 #4b5563(7.6) · 글자 #1e2124(16)
// 어두운: 배경 #1e1e1e — 태그 #569cd6(5.65) · 속성 #9cdcfe(11.2) · 값 #ce9178(6.31) · 주석 #7fb069(6.6, 현재 줄 #2a2d2e 위 5.5) · 괄호 #9a9a9a(6.2) · 글자 #d4d4d4(11.3)
// (실측 — 독립 검토가 이전 주석의 값이 과장됐다고 지적해 다시 계산)
const lightHighlight = HighlightStyle.define([
  { tag: t.tagName, color: '#0b5cad' },
  { tag: t.attributeName, color: '#7a3e9d' },
  { tag: [t.attributeValue, t.string], color: '#a3330d' },
  { tag: t.comment, color: '#5f6b7a', fontStyle: 'italic' },
  { tag: [t.angleBracket, t.definitionOperator], color: '#4b5563' },
  { tag: t.character, color: '#00668f' },
  { tag: t.invalid, color: '#b3261e', textDecoration: 'underline wavy' },
]);
const darkHighlight = HighlightStyle.define([
  { tag: t.tagName, color: '#569cd6' },
  { tag: t.attributeName, color: '#9cdcfe' },
  { tag: [t.attributeValue, t.string], color: '#ce9178' },
  { tag: t.comment, color: '#7fb069', fontStyle: 'italic' },
  { tag: [t.angleBracket, t.definitionOperator], color: '#9a9a9a' },
  { tag: t.character, color: '#4ec9b0' },
  { tag: t.invalid, color: '#f48771', textDecoration: 'underline wavy' },
]);

const base = EditorView.theme({
  '&': { fontSize: '1.45rem', minHeight: '42rem', maxHeight: '75vh', borderRadius: '0.6rem' },
  '.cm-scroller': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', lineHeight: '1.65', overflow: 'auto' },
  '.cm-content': { padding: '1.2rem 0', minHeight: '42rem' },
  '&.cm-focused': { outline: '0.2rem solid var(--krds-light-color-border-primary)', outlineOffset: '0.1rem' },
});
const lightTheme = EditorView.theme(
  {
    '&': { backgroundColor: '#ffffff', color: '#1e2124', border: '0.1rem solid var(--krds-light-color-border-gray)' },
    '.cm-gutters': { backgroundColor: '#f5f6f8', color: '#5f6b7a', borderRight: '0.1rem solid #e1e4e8' },
    '.cm-activeLine': { backgroundColor: '#f0f4fa' },
    '.cm-activeLineGutter': { backgroundColor: '#e3eaf5', color: '#1e2124' },
    '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: '#cfe0f7 !important' },
    '.cm-cursor': { borderLeftColor: '#1e2124' },
    '.cm-matchingBracket': { backgroundColor: '#dbe7d2', outline: '0.1rem solid #9cb98a' },
  },
  { dark: false }
);
const darkTheme = EditorView.theme(
  {
    '&': { backgroundColor: '#1e1e1e', color: '#d4d4d4', border: '0.1rem solid #3c3c3c' },
    '.cm-gutters': { backgroundColor: '#1e1e1e', color: '#8a8a8a', borderRight: '0.1rem solid #333' },
    '.cm-activeLine': { backgroundColor: '#2a2d2e' },
    '.cm-activeLineGutter': { backgroundColor: '#2a2d2e', color: '#c6c6c6' },
    '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: '#264f78 !important' },
    '.cm-cursor': { borderLeftColor: '#aeafad' },
    '.cm-matchingBracket': { backgroundColor: '#3a3d41', outline: '0.1rem solid #888' },
    '.cm-tooltip': { backgroundColor: '#252526', color: '#d4d4d4', border: '0.1rem solid #454545' },
    '.cm-panels': { backgroundColor: '#252526', color: '#d4d4d4' },
  },
  { dark: true }
);

const themeOf = (theme: CodeTheme) =>
  theme === 'dark' ? [darkTheme, syntaxHighlighting(darkHighlight)] : [lightTheme, syntaxHighlighting(lightHighlight)];
const ariaOf = () =>
  EditorView.contentAttributes.of({
    'aria-labelledby': props.labelledby,
    ...(props.describedby ? { 'aria-describedby': props.describedby } : {}),
    ...(props.invalid ? { 'aria-invalid': 'true' } : {}),
  });

const hostRef = ref<HTMLElement | null>(null);
let view: EditorView | null = null;
const themeSlot = new Compartment();
const ariaSlot = new Compartment();
const readonlySlot = new Compartment();
/** 이 편집기가 내보낸 값 — 다시 들어와도 문서를 갈아끼우지 않는다 */
let lastEmitted: string | null = null;

onMounted(() => {
  view = new EditorView({
    parent: hostRef.value!,
    state: EditorState.create({
      doc: props.modelValue,
      extensions: [
        basicSetup,
        html({ autoCloseTags: true }),
        indentUnit.of('  '),
        keymap.of([indentWithTab]),
        EditorView.lineWrapping,
        base,
        themeSlot.of(themeOf(props.theme)),
        ariaSlot.of(ariaOf()),
        readonlySlot.of(EditorState.readOnly.of(!!props.readonly)),
        EditorView.updateListener.of((update) => {
          if (!update.docChanged) return;
          // 붙여 넣기 직후 전체 코드 정리 (입력 중에는 정리하지 않는다 — 커서가 튀지 않게)
          if (props.format && update.transactions.some((tr) => tr.isUserEvent('input.paste'))) {
            const current = update.state.doc.toString();
            const formatted = props.format(current);
            if (formatted !== current) {
              queueMicrotask(() => view?.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: formatted } }));
              return;
            }
          }
          lastEmitted = update.state.doc.toString();
          emit('update:modelValue', lastEmitted);
        }),
      ],
    }),
  });
});

onBeforeUnmount(() => view?.destroy());

watch(
  () => props.modelValue,
  (value) => {
    if (!view || value === lastEmitted || value === view.state.doc.toString()) return;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
  }
);
watch(() => props.theme, (theme) => view?.dispatch({ effects: themeSlot.reconfigure(themeOf(theme)) }));
watch(
  () => [props.labelledby, props.describedby, props.invalid],
  () => view?.dispatch({ effects: ariaSlot.reconfigure(ariaOf()) })
);
watch(() => props.readonly, (ro) => view?.dispatch({ effects: readonlySlot.reconfigure(EditorState.readOnly.of(!!ro)) }));

defineExpose({
  focus: () => view?.focus(),
  /** 범위를 선택하고 보이게 스크롤 (검사 항목 이동) */
  select: (from: number, to: number) => {
    if (!view) return;
    const len = view.state.doc.length;
    view.dispatch({ selection: { anchor: Math.min(from, len), head: Math.min(to, len) }, scrollIntoView: true });
    view.focus();
  },
});
</script>

<template>
  <div ref="hostRef" class="admin-code-editor" :class="{ 'is-invalid': invalid }"></div>
</template>

<style scoped>
.admin-code-editor.is-invalid :deep(.cm-editor) {
  border-color: var(--krds-light-color-border-danger) !important;
}
</style>
