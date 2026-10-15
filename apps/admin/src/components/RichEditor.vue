<script setup lang="ts">
/**
 * 간편 편집기 — Tiptap 기반. 입력·출력은 HTML(본문 원본, decisions.md 2026-10-02).
 * SI 구조(class·div 등)가 있는 HTML은 이 편집기로 열지 않는다(구조가 사라짐) — ContentEditor가 막는다.
 * 제한된 편집기 (F08) — 제목(2·3단계)·문단·굵게·목록·링크·이미지(대체텍스트 필수)·단순 표(제목 셀).
 * 코드·인용·가로줄·취소선·임의 HTML은 허용하지 않는다. 붙여넣은 내용도 허용한 형식만 남는다(편집기 스키마).
 *
 * 접근성: 본문 영역은 role="textbox" aria-multiline, 레이블·도움말·오류를 외부 요소와 연결한다.
 * 도구 모음은 role="toolbar" + 방향키 이동(roving tabindex), 버튼은 aria-pressed로 현재 서식을 알린다.
 * 표 안에서 Tab은 다음 셀로 가고 마지막 셀에서는 편집기 밖으로 나간다. Esc는 언제든 도구 모음으로 초점을 옮긴다(키보드 갇힘 방지).
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { EditorContent, useEditor } from '@tiptap/vue-3';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { NodeSelection, Selection } from '@tiptap/pm/state';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Button, FormField, Input, Modal, Select } from '@hanui/vue';
import { acceptOf, checkContent, checkFile } from '@hanui-cms/api';
import { isAllowedLink } from './link-url';
import { parseBody } from '../composables/htmlBody';

const props = defineProps<{
  /** 편집기 HTML */
  modelValue: string;
  /** 레이블 요소 id (aria-labelledby) */
  labelledby: string;
  /** 도움말·오류 요소 id (aria-describedby) */
  describedby?: string;
  invalid?: boolean;
  /** 이미지 업로드 — 업로드한 파일 주소를 돌려준다 */
  uploadImage: (file: File) => Promise<{ url: string }>;
}>();

const emit = defineEmits<{
  'update:modelValue': [html: string];
}>();

const toolbarRef = ref<HTMLElement | null>(null);

const focusToolbar = () => {
  toolbarRef.value?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus();
  return true;
};

// 표: Tab은 다음 셀(마지막 셀이면 false → 브라우저 기본 동작으로 편집기를 벗어난다). 마지막 셀에서 행을 자동 추가하지 않는다.
const SimpleTable = Table.configure({ resizable: false }).extend({
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Tab: () => this.editor.commands.goToNextCell(),
      'Shift-Tab': () => this.editor.commands.goToPreviousCell(),
    };
  },
});

const editor = useEditor({
  content: props.modelValue,
  extensions: [
    StarterKit.configure({
      // 본문은 h3부터(BODY_HEADING_TOP) — h2는 예전 본문을 열 때 문단으로 바뀌지 않게만 읽는다(게시 전 검사·자동 고치기가 h3로 맞춤)
      heading: { levels: [2, 3, 4] },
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
    Image.configure({ inline: false, allowBase64: false }),
    SimpleTable,
    TableRow,
    TableHeader,
    TableCell,
  ],
  editorProps: {
    attributes: {
      class: 'admin-editor-content',
      role: 'textbox',
      'aria-multiline': 'true',
      'aria-labelledby': props.labelledby,
      ...(props.describedby ? { 'aria-describedby': props.describedby } : {}),
    },
    handleKeyDown: (_view, event) => (event.key === 'Escape' ? focusToolbar() : false),
  },
  onUpdate: ({ editor: e }) => {
    lastEmitted = e.isEmpty ? '' : e.getHTML();
    emit('update:modelValue', lastEmitted);
  },
});

// 밖에서 값이 바뀌면(서버 응답·최신 내용 불러오기 등) 편집기도 맞춘다 — 화면과 데이터가 어긋나지 않게 (독립 검토 High 1)
let lastEmitted: string | null = null;
watch(
  () => props.modelValue,
  (value) => {
    const e = editor.value;
    if (!e || value === lastEmitted) return;
    if (value !== (e.isEmpty ? '' : e.getHTML())) e.commands.setContent(value, { emitUpdate: false });
  }
);

// 오류 상태·설명 연결을 본문 영역에 반영
watch(
  () => [props.invalid, props.describedby, editor.value] as const,
  ([invalid, describedby, e]) => {
    if (!e) return;
    e.setOptions({
      editorProps: {
        ...e.options.editorProps,
        attributes: {
          class: `admin-editor-content${invalid ? ' is-invalid' : ''}`,
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-labelledby': props.labelledby,
          'aria-describedby': ['editor-keyboard-hint', describedby].filter(Boolean).join(' '),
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
  /** 켜고 끄는 서식이면 현재 상태 (aria-pressed). 대화상자·동작 버튼은 없음 */
  active?: () => boolean;
  run: () => void;
};

/** 커서가 있는 표 노드 */
const currentTable = (): PMNode | null => {
  const e = editor.value;
  if (!e) return null;
  const { $from } = e.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === 'table') return $from.node(depth);
  }
  return null;
};
const headerRowOn = () => {
  const row = currentTable()?.firstChild;
  return !!row && row.childCount > 0 && Array.from({ length: row.childCount }, (_, i) => row.child(i)).every((c) => c.type.name === 'tableHeader');
};
const headerColumnOn = () => {
  const table = currentTable();
  if (!table) return false;
  return Array.from({ length: table.childCount }, (_, i) => table.child(i).firstChild).every((c) => c?.type.name === 'tableHeader');
};

const tools = computed<Tool[]>(() => {
  const e = editor.value;
  if (!e) return [];
  return [
    { id: 'h3', label: '본문 제목', active: () => e.isActive('heading', { level: 3 }), run: () => e.chain().focus().toggleHeading({ level: 3 }).run() },
    { id: 'h4', label: '소제목', active: () => e.isActive('heading', { level: 4 }), run: () => e.chain().focus().toggleHeading({ level: 4 }).run() },
    { id: 'bold', label: '굵게', active: () => e.isActive('bold'), run: () => e.chain().focus().toggleBold().run() },
    { id: 'ul', label: '글머리 목록', active: () => e.isActive('bulletList'), run: () => e.chain().focus().toggleBulletList().run() },
    { id: 'ol', label: '번호 목록', active: () => e.isActive('orderedList'), run: () => e.chain().focus().toggleOrderedList().run() },
    { id: 'link', label: '링크', run: () => openLink() },
    { id: 'image', label: '이미지', run: () => openImage() },
    { id: 'table', label: '표', run: () => openTable() },
  ];
});

const inTable = ref(false);
const imageSelected = ref(false);
const tableTools = computed<Tool[]>(() => {
  const e = editor.value;
  if (!e) return [];
  return [
    { id: 'row-add', label: '아래에 행 추가', run: () => e.chain().focus().addRowAfter().run() },
    { id: 'col-add', label: '오른쪽에 열 추가', run: () => e.chain().focus().addColumnAfter().run() },
    { id: 'row-del', label: '행 삭제', run: () => e.chain().focus().deleteRow().run() },
    { id: 'col-del', label: '열 삭제', run: () => e.chain().focus().deleteColumn().run() },
    { id: 'head-row', label: '첫 행 제목 셀', active: headerRowOn, run: () => e.chain().focus().toggleHeaderRow().run() },
    { id: 'head-col', label: '첫 열 제목 셀', active: headerColumnOn, run: () => e.chain().focus().toggleHeaderColumn().run() },
    { id: 'table-del', label: '표 삭제', run: () => e.chain().focus().deleteTable().run() },
  ];
});

// 선택이 바뀔 때 표 도구 표시 여부와 버튼 상태를 다시 계산한다
const tick = ref(0);
watch(
  editor,
  (e) => {
    e?.on('transaction', () => {
      inTable.value = e.isActive('table');
      imageSelected.value = e.isActive('image');
      tick.value += 1;
    });
  },
  { immediate: true }
);
/** 편집기(본문·도구 모음) 안에 초점이 있을 때만 현재 서식을 눌린 상태로 보인다 — 밖에 있으면 커서 위치 서식이 오해를 준다 */
const hasFocus = ref(false);
const rootRef = ref<HTMLElement | null>(null);
const onFocusOut = (event: FocusEvent) => {
  if (!rootRef.value?.contains(event.relatedTarget as Node | null)) hasFocus.value = false;
};
const pressed = (tool: Tool) => {
  void tick.value;
  if (!tool.active) return undefined;
  return hasFocus.value && tool.active() ? 'true' : 'false';
};

const focusIndex = ref<Record<string, number>>({ main: 0, table: 0 });

const onToolbarKeydown = (event: KeyboardEvent, name: 'main' | 'table') => {
  const buttons = Array.from((event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('button'));
  const count = buttons.length;
  const current = focusIndex.value[name] ?? 0;
  const map: Record<string, number> = {
    ArrowRight: (current + 1) % count,
    ArrowLeft: (current - 1 + count) % count,
    Home: 0,
    End: count - 1,
  };
  if (!(event.key in map)) return;
  event.preventDefault();
  focusIndex.value[name] = map[event.key]!;
  buttons[map[event.key]!]?.focus();
};

const runTool = (tool: Tool, index: number, name: 'main' | 'table') => {
  focusIndex.value[name] = index;
  tool.run();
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

// ---------------- 이미지 대화상자 — 새 이미지(업로드 + 대체텍스트) 또는 선택한 이미지의 대체텍스트 수정
const imageOpen = ref(false);
const imageEditing = ref(false);
const imageFile = ref<File | null>(null);
const imageAlt = ref('');
const imageErrors = ref<{ file?: string; alt?: string }>({});
const imageBusy = ref(false);
const imageInputRef = ref<HTMLInputElement | null>(null);
const IMAGE_ACCEPT = acceptOf('image');

const openImage = () => {
  const e = editor.value;
  if (!e) return;
  imageEditing.value = e.isActive('image');
  imageAlt.value = imageEditing.value ? String(e.getAttributes('image').alt ?? '') : '';
  imageFile.value = null;
  // 대화상자 DOM이 유지되므로 이전에 고른 파일이 남지 않게 비운다 (같은 파일을 다시 골라도 change가 일어나도록)
  if (imageInputRef.value) imageInputRef.value.value = '';
  imageErrors.value = {};
  imageOpen.value = true;
};

const onImageFile = (event: Event) => {
  imageFile.value = (event.target as HTMLInputElement).files?.[0] ?? null;
  imageErrors.value.file = undefined;
};

/** 대체텍스트 검사 — 게시 전 검사와 같은 규칙(content-check)을 쓴다 */
const altError = (alt: string) => {
  const body = parseBody('');
  const img = body.ownerDocument.createElement('img');
  img.setAttribute('src', '/files/x');
  img.setAttribute('alt', alt);
  body.appendChild(img);
  if (!alt.trim()) return '대체텍스트를 입력하세요. 이미지가 전달하는 내용을 짧게 씁니다.';
  const issue = checkContent(body).find((i) => i.severity === 'error');
  return issue ? issue.message.replace(/^이미지 \d+: /, '') : undefined;
};

const applyImage = async () => {
  const e = editor.value;
  if (!e) return;
  const alt = imageAlt.value.trim();
  imageErrors.value = {
    file: imageEditing.value
      ? undefined
      : imageFile.value
        ? (checkFile(imageFile.value.name, imageFile.value.size, ['image']) ?? undefined)
        : '이미지 파일을 선택하세요.',
    alt: altError(alt),
  };
  if (imageErrors.value.file || imageErrors.value.alt) {
    await nextTick();
    if (imageErrors.value.file) imageInputRef.value?.focus();
    else document.getElementById('editor-image-alt')?.focus();
    return;
  }
  if (imageEditing.value) {
    e.chain().focus().updateAttributes('image', { alt }).run();
    imageOpen.value = false;
    return;
  }
  imageBusy.value = true;
  try {
    const { url } = await props.uploadImage(imageFile.value!);
    e.chain().focus().setImage({ src: url, alt }).run();
    imageOpen.value = false;
  } catch (error) {
    imageErrors.value.file = error instanceof Error && error.message ? error.message : '이미지를 올리지 못했습니다. 다시 시도해 주세요.';
    await nextTick();
    imageInputRef.value?.focus();
  } finally {
    imageBusy.value = false;
  }
};

// ---------------- 표 대화상자
const tableOpen = ref(false);
const tableRows = ref('3');
const tableCols = ref('3');
const tableHeader = ref<'row' | 'column' | 'both'>('row');
const ROW_OPTIONS = Array.from({ length: 9 }, (_, i) => ({ value: String(i + 2), label: `${i + 2}행` }));
const COL_OPTIONS = Array.from({ length: 5 }, (_, i) => ({ value: String(i + 2), label: `${i + 2}열` }));

const openTable = () => {
  tableRows.value = '3';
  tableCols.value = '3';
  tableHeader.value = 'row';
  tableOpen.value = true;
};

const applyTable = () => {
  const e = editor.value;
  if (!e) return;
  const header = tableHeader.value;
  let chain = e.chain().focus().insertTable({
    rows: Number(tableRows.value),
    cols: Number(tableCols.value),
    withHeaderRow: header !== 'column',
  });
  if (header !== 'row') chain = chain.toggleHeaderColumn();
  chain.run();
  tableOpen.value = false;
};

// ---------------- 외부에서 쓰는 기능
/** 본문 요소 경로(content-check의 path) 위치로 커서를 옮긴다 — 편집기 DOM은 HTML 구조와 같다 */
const focusPath = (path: number[]) => {
  const e = editor.value;
  if (!e) return;
  const target = path.reduce<Element | null>((el, i) => (el ? (el.children[i] ?? null) : null), e.view.dom);
  if (!target) {
    e.commands.focus();
    return;
  }
  const pos = e.view.posAtDOM(target, 0);
  e.chain()
    .focus()
    .command(({ tr }) => {
      const resolved = tr.doc.resolve(Math.min(pos, tr.doc.content.size));
      const node = tr.doc.nodeAt(Math.max(0, pos - 1));
      if (node?.isAtom) tr.setSelection(NodeSelection.create(tr.doc, pos - 1));
      else tr.setSelection(Selection.near(resolved));
      return true;
    })
    .scrollIntoView()
    .run();
};

defineExpose({
  focus: () => editor.value?.commands.focus(),
  focusPath,
});
</script>

<template>
  <div ref="rootRef" :class="['admin-editor', { 'is-invalid': invalid }]" @focusin="hasFocus = true" @focusout="onFocusOut">
    <div
      ref="toolbarRef"
      class="admin-editor-toolbar"
      role="toolbar"
      aria-label="본문 서식"
      @keydown="onToolbarKeydown($event, 'main')"
    >
      <button
        v-for="(tool, index) in tools"
        :key="tool.id"
        type="button"
        class="krds-btn small tertiary"
        :aria-pressed="pressed(tool)"
        :aria-haspopup="tool.active ? undefined : 'dialog'"
        :tabindex="index === focusIndex.main ? 0 : -1"
        @click="runTool(tool, index, 'main')"
      >
        {{ tool.id === 'image' && imageSelected ? '이미지 대체텍스트' : tool.label }}
      </button>
    </div>
    <div
      v-if="inTable"
      class="admin-editor-toolbar admin-editor-toolbar-table"
      role="toolbar"
      aria-label="표 편집"
      @keydown="onToolbarKeydown($event, 'table')"
    >
      <button
        v-for="(tool, index) in tableTools"
        :key="tool.id"
        type="button"
        class="krds-btn small tertiary"
        :aria-pressed="pressed(tool)"
        :tabindex="index === focusIndex.table ? 0 : -1"
        @click="runTool(tool, index, 'table')"
      >
        {{ tool.label }}
      </button>
    </div>
    <EditorContent :editor="editor" />
    <p id="editor-keyboard-hint" class="sr-only">
      표 안에서 Tab 키는 다음 셀로, 목록 안에서는 들여쓰기로 동작합니다. Esc 키를 누르면 서식 도구 모음으로 이동합니다.
    </p>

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

    <Modal v-model:open="imageOpen" :title="imageEditing ? '이미지 대체텍스트 수정' : '이미지 넣기'" size="sm">
      <div class="admin-form">
        <FormField
          v-if="!imageEditing"
          id="editor-image-file"
          label="이미지 파일"
          required
          hint="PNG, JPG, WebP, GIF · 20MB 이하"
          :status="imageErrors.file ? 'error' : undefined"
          :message="imageErrors.file"
        >
          <input
            id="editor-image-file"
            ref="imageInputRef"
            type="file"
            class="admin-file-input"
            :accept="IMAGE_ACCEPT"
            :aria-describedby="imageErrors.file ? 'editor-image-file-hint editor-image-file-message' : 'editor-image-file-hint'"
            :aria-invalid="imageErrors.file ? 'true' : undefined"
            @change="onImageFile"
          />
        </FormField>
        <FormField
          id="editor-image-alt"
          label="대체텍스트"
          required
          hint="이미지가 전달하는 내용을 짧게 씁니다. 글자가 들어간 이미지(포스터 등)는 그 내용을 본문에도 씁니다."
          :status="imageErrors.alt ? 'error' : undefined"
          :message="imageErrors.alt"
        >
          <Input v-model="imageAlt" />
        </FormField>
      </div>
      <template #footer="{ close }">
        <Button size="medium" variant="tertiary" @click="close">취소</Button>
        <Button size="medium" :disabled="imageBusy" @click="applyImage">
          {{ imageBusy ? '올리는 중…' : imageEditing ? '적용' : '넣기' }}
        </Button>
      </template>
    </Modal>

    <Modal v-model:open="tableOpen" title="표 넣기" size="sm">
      <div class="admin-form">
        <FormField id="editor-table-rows" label="행 수 (제목 행 포함)">
          <Select v-model="tableRows" :options="ROW_OPTIONS" />
        </FormField>
        <FormField id="editor-table-cols" label="열 수">
          <Select v-model="tableCols" :options="COL_OPTIONS" />
        </FormField>
        <fieldset class="admin-fieldset">
          <legend>제목 셀</legend>
          <div class="krds-form-check">
            <input id="editor-table-head-row" v-model="tableHeader" type="radio" name="editor-table-head" value="row" />
            <label for="editor-table-head-row">첫 행 (열마다 제목)</label>
          </div>
          <div class="krds-form-check">
            <input id="editor-table-head-col" v-model="tableHeader" type="radio" name="editor-table-head" value="column" />
            <label for="editor-table-head-col">첫 열 (행마다 제목)</label>
          </div>
          <div class="krds-form-check">
            <input id="editor-table-head-both" v-model="tableHeader" type="radio" name="editor-table-head" value="both" />
            <label for="editor-table-head-both">첫 행과 첫 열</label>
          </div>
        </fieldset>
        <p class="form-hint">복잡한 표(셀 합치기 등)는 쓰지 않습니다. 내용이 많으면 표를 나누거나 첨부파일로 제공하세요.</p>
      </div>
      <template #footer="{ close }">
        <Button size="medium" variant="tertiary" @click="close">취소</Button>
        <Button size="medium" @click="applyTable">넣기</Button>
      </template>
    </Modal>
  </div>
</template>
