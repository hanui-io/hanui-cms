<script setup lang="ts">
/**
 * 제한된 편집기 (F08) — Tiptap 기반. v1 1차 A1: 제목(2·3단계)·문단·굵게·목록·링크.
 * 이미지(대체텍스트 필수)·단순 표는 A2에서 추가한다. 코드·인용·가로줄·취소선 등은 허용하지 않는다.
 *
 * 접근성: 본문 영역은 role="textbox" aria-multiline, 레이블·도움말·오류를 외부 요소와 연결한다.
 * 도구 모음은 role="toolbar" + 방향키 이동(roving tabindex), 버튼은 aria-pressed로 현재 서식을 알린다.
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { EditorContent, useEditor } from '@tiptap/vue-3';
import StarterKit from '@tiptap/starter-kit';
import { Button, FormField, Input, Modal } from '@hanui/vue';
import { isAllowedLink } from './link-url';

const props = defineProps<{
  /** 편집기 HTML */
  modelValue: string;
  /** 초기 문서(JSON). 있으면 HTML보다 우선 */
  initialJson?: unknown;
  /** 레이블 요소 id (aria-labelledby) */
  labelledby: string;
  /** 도움말·오류 요소 id (aria-describedby) */
  describedby?: string;
  invalid?: boolean;
}>();

const emit = defineEmits<{
  'update:modelValue': [html: string];
  'update:json': [json: unknown];
}>();

const editor = useEditor({
  content: (props.initialJson as object | null) ?? props.modelValue,
  extensions: [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      code: false,
      codeBlock: false,
      blockquote: false,
      horizontalRule: false,
      strike: false,
      underline: false,
      italic: false,
      link: {
        openOnClick: false,
        autolink: false,
        HTMLAttributes: { rel: 'noopener noreferrer', target: null },
        isAllowedUri: (url) => isAllowedLink(url),
      },
    }),
  ],
  editorProps: {
    attributes: {
      class: 'admin-editor-content',
      role: 'textbox',
      'aria-multiline': 'true',
      'aria-labelledby': props.labelledby,
      ...(props.describedby ? { 'aria-describedby': props.describedby } : {}),
    },
  },
  onUpdate: ({ editor: e }) => {
    emit('update:modelValue', e.isEmpty ? '' : e.getHTML());
    emit('update:json', e.getJSON());
  },
});

// 오류 상태를 본문 영역에 반영
watch(
  () => [props.invalid, editor.value] as const,
  ([invalid, e]) => {
    if (!e) return;
    e.setOptions({
      editorProps: {
        attributes: {
          class: `admin-editor-content${invalid ? ' is-invalid' : ''}`,
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-labelledby': props.labelledby,
          ...(props.describedby ? { 'aria-describedby': props.describedby } : {}),
          ...(invalid ? { 'aria-invalid': 'true' } : {}),
        },
      },
    });
  },
  { immediate: true }
);

onBeforeUnmount(() => editor.value?.destroy());

// ---------------- 도구 모음
type Tool = {
  id: string;
  label: string;
  active: () => boolean;
  run: () => void;
};

const tools = computed<Tool[]>(() => {
  const e = editor.value;
  if (!e) return [];
  return [
    { id: 'h2', label: '본문 제목', active: () => e.isActive('heading', { level: 2 }), run: () => e.chain().focus().toggleHeading({ level: 2 }).run() },
    { id: 'h3', label: '소제목', active: () => e.isActive('heading', { level: 3 }), run: () => e.chain().focus().toggleHeading({ level: 3 }).run() },
    { id: 'bold', label: '굵게', active: () => e.isActive('bold'), run: () => e.chain().focus().toggleBold().run() },
    { id: 'ul', label: '글머리 목록', active: () => e.isActive('bulletList'), run: () => e.chain().focus().toggleBulletList().run() },
    { id: 'ol', label: '번호 목록', active: () => e.isActive('orderedList'), run: () => e.chain().focus().toggleOrderedList().run() },
    { id: 'link', label: '링크', active: () => e.isActive('link'), run: () => openLink() },
  ];
});

const focusIndex = ref(0);
const toolbarRef = ref<HTMLElement | null>(null);

const onToolbarKeydown = (event: KeyboardEvent) => {
  const count = tools.value.length;
  const map: Record<string, number> = {
    ArrowRight: (focusIndex.value + 1) % count,
    ArrowLeft: (focusIndex.value - 1 + count) % count,
    Home: 0,
    End: count - 1,
  };
  if (!(event.key in map)) return;
  event.preventDefault();
  focusIndex.value = map[event.key]!;
  toolbarRef.value?.querySelectorAll<HTMLButtonElement>('button')[focusIndex.value]?.focus();
};

// ---------------- 링크 대화상자
const linkOpen = ref(false);
const linkUrl = ref('');
const linkText = ref('');
const linkErrors = ref<{ url?: string; text?: string }>({});

const openLink = () => {
  const e = editor.value;
  if (!e) return;
  const { from, to } = e.state.selection;
  linkUrl.value = (e.getAttributes('link').href as string | undefined) ?? '';
  linkText.value = e.state.doc.textBetween(from, to, ' ');
  linkErrors.value = {};
  linkOpen.value = true;
};

const applyLink = async () => {
  const e = editor.value;
  if (!e) return;
  linkErrors.value = {};
  if (!isAllowedLink(linkUrl.value)) linkErrors.value.url = 'http:// 또는 https://로 시작하는 주소, 사이트 안 경로(/…), mailto:, tel:만 쓸 수 있습니다.';
  if (!linkText.value.trim()) linkErrors.value.text = '링크로 보일 문구를 입력하세요.';
  if (linkErrors.value.url || linkErrors.value.text) {
    await nextTick();
    document.getElementById(linkErrors.value.url ? 'editor-link-url' : 'editor-link-text')?.focus();
    return;
  }
  const href = linkUrl.value.trim();
  const text = linkText.value.trim();
  const { from, to } = e.state.selection;
  const selected = e.state.doc.textBetween(from, to, ' ');
  if (selected && selected === text) {
    e.chain().focus().extendMarkRange('link').setLink({ href }).run();
  } else {
    e.chain()
      .focus()
      .insertContent({ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] })
      .run();
  }
  linkOpen.value = false;
};

const removeLink = () => {
  editor.value?.chain().focus().extendMarkRange('link').unsetLink().run();
  linkOpen.value = false;
};

defineExpose({
  focus: () => editor.value?.commands.focus(),
});
</script>

<template>
  <div :class="['admin-editor', { 'is-invalid': invalid }]">
    <div
      ref="toolbarRef"
      class="admin-editor-toolbar"
      role="toolbar"
      aria-label="본문 서식"
      @keydown="onToolbarKeydown"
    >
      <button
        v-for="(tool, index) in tools"
        :key="tool.id"
        type="button"
        class="krds-btn small tertiary"
        :aria-pressed="tool.active() ? 'true' : 'false'"
        :tabindex="index === focusIndex ? 0 : -1"
        @click="
          focusIndex = index;
          tool.run();
        "
      >
        {{ tool.label }}
      </button>
    </div>
    <EditorContent :editor="editor" />

    <Modal v-model:open="linkOpen" title="링크 넣기" size="sm">
      <div class="admin-form">
        <FormField
          id="editor-link-url"
          label="링크 주소"
          required
          hint="예: https://www.gov.kr, /board/notices"
          :status="linkErrors.url ? 'error' : undefined"
          :message="linkErrors.url"
        >
          <Input v-model="linkUrl" type="url" />
        </FormField>
        <FormField
          id="editor-link-text"
          label="표시 문구"
          required
          hint="링크 목적을 알 수 있는 문구 (예: 정부24 바로가기)"
          :status="linkErrors.text ? 'error' : undefined"
          :message="linkErrors.text"
        >
          <Input v-model="linkText" />
        </FormField>
      </div>
      <template #footer="{ close }">
        <Button v-if="editor?.isActive('link')" size="medium" variant="tertiary" @click="removeLink">링크 해제</Button>
        <Button size="medium" variant="tertiary" @click="close">취소</Button>
        <Button size="medium" @click="applyLink">적용</Button>
      </template>
    </Modal>
  </div>
</template>
