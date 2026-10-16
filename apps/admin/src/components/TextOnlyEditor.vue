<script setup lang="ts">
/**
 * 텍스트 수정 — SI가 만든 HTML의 구조(태그·클래스·속성)는 잠그고 글자와 이미지 대체텍스트만 고친다.
 * 결정: decisions.md 2026-10-02 · 본문은 HTML이 원본 (운영자는 텍스트 정도를 고친다)
 *
 * - 같은 글자 덩어리 안의 입력·삭제만 허용한다. Enter(새 문단)·서식·덩어리를 넘는 삭제·끌어 놓기는 막는다.
 * - 붙여넣기는 글자만 넣는다(서식·태그 제거).
 * - 이미지는 편집 영역에서 고를 수 없어(키보드 접근 불가) 아래 "이미지 대체텍스트" 목록에서 고친다(소스 미리보기에서는 소스에서).
 * - 한글 조합 입력(IME)은 막을 수 없는 입력이라 그대로 두고, 덩어리를 넘는 조합은 브라우저 동작에 맡긴다 — 실제 기기 확인 필요.
 * - class 없는 표에는 공개 화면처럼 KRDS 틀을 입혀 보인다(텍스트 수정·HTML 소스 미리보기 모두). publicLook은 소스 미리보기로 쓸 때 이미지 목록을 숨긴다.
 *   편집기가 입힌 틀에는 data-ce-added 표시를 해 두고, 내보낼 때 그것만 걷어낸다(소스에 섞이지 않게).
 */
import { nextTick, onMounted, ref, useId, watch } from 'vue';
import { FormField, Input } from '@hanui/vue';
import { sanitizeHtml } from '@hanui-cms/api';
import { parseDocument } from '../composables/htmlBody';
import { contentStyle } from '../composables/contentPolicy';

const props = defineProps<{
  /** 정리된 본문 HTML */
  modelValue: string;
  labelledby: string;
  describedby?: string;
  invalid?: boolean;
  /** 공개 화면 모양으로 보이기 (class 없는 표에 KRDS 틀) */
  publicLook?: boolean;
  /** 도움말 문구 (없으면 기본) */
  hint?: string;
  /** 영역 이름 — labelledby 대신 쓸 때 */
  label?: string;
  /**
   * 지금 원본(정리된 HTML)을 바로 돌려주는 함수 — 다른 편집기(소스)와 함께 쓸 때 준다.
   * 초점이 들어올 때 최신 원본으로 다시 그리고, 내보내기 전에 원본이 그사이 바뀌었으면 반영하지 않는다(덮어쓰기 방지).
   */
  getLatest?: () => string;
}>();
const emit = defineEmits<{ 'update:modelValue': [html: string] }>();

const surfaceRef = ref<HTMLElement | null>(null);
// 한 화면에 텍스트 수정 편집기가 둘(텍스트 수정 탭·소스 미리보기) 있어도 id가 겹치지 않게
const uid = `text-${useId()}`;
const hintId = `${uid}-hint`;
const notice = ref('');
const images = ref<{ index: number; src: string; alt: string }[]>([]);
/** 이 컴포넌트가 내보낸 값 — 다시 들어와도 다시 그리지 않는다(커서 유지) */
let lastEmitted: string | null = null;
/** 마지막으로 그린 원본 — 다른 편집기에서 원본이 바뀌었는지 판단 */
let renderedFrom = '';

/** 이미지 주소의 파일 이름(또는 끝부분) — 대체텍스트 칸 이름에 넣어 어떤 이미지인지 알린다 */
const fileLabel = (src: string) => decodeURIComponent(src.split('/').pop() || src).slice(0, 40) || '주소 없음';

const readImages = () => {
  images.value = Array.from(surfaceRef.value?.querySelectorAll('img') ?? []).map((img, index) => ({
    index,
    src: img.getAttribute('src') ?? '',
    alt: img.getAttribute('alt') ?? '',
  }));
};

/** 공개 화면처럼 class 없는 표를 KRDS 틀로 감싼다 (표시용 — 내보낼 때 걷어냄) */
const decorate = (root: HTMLElement) => {
  root.querySelectorAll('table:not([class])').forEach((table) => {
    const wrap = document.createElement('div');
    wrap.className = 'krds-table-wrap';
    wrap.setAttribute('data-ce-added', 'wrap');
    table.parentNode?.insertBefore(wrap, table);
    wrap.appendChild(table);
    table.className = 'tbl col data';
    table.setAttribute('data-ce-added', 'class');
  });
};
const undecorate = (root: HTMLElement) => {
  root.querySelectorAll('[data-ce-added="class"]').forEach((el) => {
    el.removeAttribute('class');
    el.removeAttribute('data-ce-added');
  });
  root.querySelectorAll('[data-ce-added="wrap"]').forEach((wrap) => {
    while (wrap.firstChild) wrap.parentNode?.insertBefore(wrap.firstChild, wrap);
    wrap.remove();
  });
};

const render = (html: string) => {
  if (!surfaceRef.value) return;
  surfaceRef.value.innerHTML = html;
  renderedFrom = html;
  // 공개 화면처럼 표에 KRDS 틀을 입혀 보인다(텍스트 수정·소스 미리보기 모두) — 내보낼 때(undecorate) 걷어내 저장 HTML은 그대로
  decorate(surfaceRef.value);
  // 편집 영역 안의 링크는 끌리지 않게 (원래 draggable이 있던 링크는 건드리지 않고, 붙인 것만 표시해 내보낼 때 뺀다)
  surfaceRef.value.querySelectorAll('a:not([draggable])').forEach((a) => {
    a.setAttribute('draggable', 'false');
    a.setAttribute('data-ce-nodrag', '');
  });
  readImages();
};

onMounted(() => render(props.modelValue));
// 편집 중(초점 있음)에는 밖에서 들어온 값으로 다시 그리지 않는다 — 커서가 튀지 않게. 초점이 빠질 때 최신 값으로 맞춘다
let pending: string | null = null;
const editing = () => !!surfaceRef.value && surfaceRef.value.contains(document.activeElement);
watch(
  () => props.modelValue,
  (value) => {
    if (value === lastEmitted) {
      // 내가 내보낸 값이 돌아온 것 — 남아 있던 대기 값은 낡았다
      pending = null;
      return;
    }
    if (editing()) pending = value;
    else render(value);
  }
);
/** 다른 편집기(소스)에서 바뀐 원본이 아직 반영되지 않았으면 최신 원본, 아니면 null */
const staleLatest = () => {
  const latest = props.getLatest?.();
  return latest !== undefined && latest !== renderedFrom && latest !== lastEmitted ? latest : null;
};
const refreshIfStale = () => {
  const latest = staleLatest();
  if (latest !== null) render(latest);
  pending = null;
};
/**
 * 마우스: 다시 그려야 하면 브라우저 기본 처리(커서 놓기)를 막고, 다시 그린 뒤 클릭한 좌표에 직접 커서를 놓는다.
 * (기본 처리에 맡기면 클릭한 글자 노드가 사라져 커서가 놓이지 않는다)
 */
const onMouseDown = (event: MouseEvent) => {
  const latest = staleLatest();
  if (latest === null || !surfaceRef.value) return;
  event.preventDefault();
  render(latest);
  pending = null;
  surfaceRef.value.focus({ preventScroll: true });
  const doc = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };
  let range: Range | null = null;
  if (doc.caretPositionFromPoint) {
    const pos = doc.caretPositionFromPoint(event.clientX, event.clientY);
    if (pos) {
      range = document.createRange();
      range.setStart(pos.offsetNode, pos.offset);
    }
  } else range = document.caretRangeFromPoint?.(event.clientX, event.clientY) ?? null;
  if (range && surfaceRef.value.contains(range.startContainer)) {
    range.collapse(true);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }
};
// 키보드로 들어올 때는 focusin에서 다시 그린다
const onFocusIn = () => refreshIfStale();
const onFocusOut = () => {
  if (pending !== null && pending !== lastEmitted) render(pending);
  pending = null;
};

const sync = () => {
  if (!surfaceRef.value) return;
  // 그사이 다른 편집기에서 원본이 바뀌었으면 덮어쓰지 않는다 — 최신으로 다시 그리고 알린다
  if (props.getLatest) {
    const latest = props.getLatest();
    if (latest !== renderedFrom && latest !== lastEmitted) {
      render(latest);
      block('소스가 바뀌어 미리보기를 새로 그렸습니다. 방금 고친 글자는 반영되지 않았으니 다시 고쳐 주세요.');
      return;
    }
  }
  const clone = surfaceRef.value.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('[data-ce-nodrag]').forEach((el) => {
    el.removeAttribute('draggable');
    el.removeAttribute('data-ce-nodrag');
  });
  undecorate(clone);
  // 서버와 같은 정리·직렬화 형태로 내보낸다 — 직렬화 차이를 "원본이 바뀜"으로 오인하지 않게
  lastEmitted = props.getLatest ? sanitizeHtml(clone.innerHTML, parseDocument, { style: contentStyle.value }).html : clone.innerHTML;
  renderedFrom = lastEmitted;
  emit('update:modelValue', lastEmitted);
};

const block = async (message: string) => {
  notice.value = '';
  await nextTick();
  notice.value = message;
};

const ALLOWED = new Set([
  'insertText',
  'insertReplacementText',
  'insertCompositionText',
  'deleteCompositionText',
  'insertFromComposition',
  'deleteContentBackward',
  'deleteContentForward',
  'deleteWordBackward',
  'deleteWordForward',
  'historyUndo',
  'historyRedo',
]);

/** 범위가 한 글자 덩어리(Text 노드) 안에 있는지 */
const withinOneText = (range: StaticRange | Range) =>
  range.startContainer === range.endContainer && range.startContainer.nodeType === Node.TEXT_NODE;

const onBeforeInput = (event: InputEvent) => {
  const type = event.inputType;
  if (type === 'insertFromPaste' || type === 'insertFromDrop' || type === 'insertFromYank') {
    event.preventDefault();
    if (type === 'insertFromPaste') {
      const text = event.dataTransfer?.getData('text/plain') ?? '';
      insertPlain(text.replace(/\s*\n\s*/g, ' '));
    } else block('끌어 놓기는 쓸 수 없습니다. 글자를 직접 입력하세요.');
    return;
  }
  if (!ALLOWED.has(type)) {
    event.preventDefault();
    block(
      type.startsWith('insertParagraph') || type === 'insertLineBreak'
        ? '텍스트 수정에서는 줄·문단을 나눌 수 없습니다. 구조를 바꾸려면 HTML 소스를 쓰세요.'
        : '텍스트 수정에서는 서식·구조를 바꿀 수 없습니다. HTML 소스를 쓰세요.'
    );
    return;
  }
  if (type.startsWith('delete') && !type.includes('Composition')) {
    const ranges = event.getTargetRanges();
    if (ranges.some((r) => !withinOneText(r))) {
      event.preventDefault();
      block('여러 글자 덩어리(문단·셀·링크)에 걸쳐 지울 수 없습니다. 한 덩어리 안에서 지우세요.');
    }
    return;
  }
  // 덩어리를 넘는 선택을 덮어쓰면 구조가 합쳐진다
  const selection = window.getSelection();
  if (type === 'insertText' && selection && selection.rangeCount && !selection.isCollapsed && !withinOneText(selection.getRangeAt(0))) {
    event.preventDefault();
    block('여러 글자 덩어리에 걸친 선택은 덮어쓸 수 없습니다. 한 덩어리 안에서 고치세요.');
  }
};

const insertPlain = (text: string) => {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return;
  const range = selection.getRangeAt(0);
  if (!range.collapsed && !withinOneText(range)) {
    block('여러 글자 덩어리에 걸친 선택에는 붙여 넣을 수 없습니다.');
    return;
  }
  if (range.startContainer.nodeType !== Node.TEXT_NODE) {
    block('글자가 있는 곳에 붙여 넣으세요.');
    return;
  }
  range.deleteContents();
  const node = range.startContainer as Text;
  node.insertData(range.startOffset, text);
  range.setStart(node, range.startOffset + text.length);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
  sync();
};

const onClick = (event: MouseEvent) => {
  // 링크·버튼 동작은 막는다 (편집 중 이동 방지)
  if ((event.target as HTMLElement).closest('a')) event.preventDefault();
};

const setAlt = (index: number, alt: string) => {
  const img = surfaceRef.value?.querySelectorAll('img')[index];
  if (!img) return;
  img.setAttribute('alt', alt);
  images.value[index]!.alt = alt;
  sync();
};

/** 본문 요소 경로 위치로 이동·강조 (이미지는 대체텍스트 칸으로) */
const focusPath = async (path: number[]) => {
  const root = surfaceRef.value;
  if (!root) return;
  const target = path.reduce<Element | null>((el, i) => (el ? (el.children[i] ?? null) : null), root);
  if (!target) return;
  if (target.tagName === 'IMG') {
    const index = Array.from(root.querySelectorAll('img')).indexOf(target as HTMLImageElement);
    await nextTick();
    document.getElementById(`${uid}-alt-${index}`)?.focus();
    return;
  }
  target.scrollIntoView({ block: 'center' });
  target.classList.add('admin-issue-flash');
  setTimeout(() => target.classList.remove('admin-issue-flash'), 1600);
  const range = document.createRange();
  range.selectNodeContents(target);
  range.collapse(true);
  root.focus();
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
};

/** 미리보기 강조용 — 보이는 편집 영역 */
defineExpose({ focus: () => surfaceRef.value?.focus(), focusPath, root: () => surfaceRef.value });
</script>

<template>
  <div class="admin-text-editor">
    <!-- 올린 본문 CSS가 편집 화면 밖을 덮지 못하게 (cms-body-frame) -->
    <div class="cms-body-frame">
    <div
      ref="surfaceRef"
      class="cms-post-body admin-text-surface"
      :class="{ 'is-invalid': invalid, 'is-public': publicLook }"
      contenteditable="true"
      role="textbox"
      aria-multiline="true"
      :aria-labelledby="label ? undefined : labelledby"
      :aria-label="label"
      :aria-describedby="[hintId, describedby].filter(Boolean).join(' ')"
      :aria-invalid="invalid ? 'true' : undefined"
      spellcheck="true"
      @beforeinput="onBeforeInput"
      @input="sync"
      @click="onClick"
      @dragstart.prevent
      @focusout="onFocusOut"
      @focusin="onFocusIn"
      @mousedown="onMouseDown"
    ></div>
    </div>
    <p :id="hintId" class="form-hint">
      {{ hint ?? '글자와 이미지 대체텍스트만 고칠 수 있습니다. 문단·제목·표 같은 구조는 바뀌지 않습니다. 구조를 바꾸려면 HTML 소스를 쓰세요.' }}
    </p>
    <p class="sr-only" aria-live="polite">{{ notice }}</p>
    <p v-if="notice" class="admin-text-notice" aria-hidden="true">{{ notice }}</p>

    <!-- 소스 미리보기(publicLook)에서는 대체텍스트를 소스에서 고친다 — 미리보기를 깔끔하게 둔다 -->
    <fieldset v-if="images.length && !publicLook" class="admin-fieldset admin-text-images">
      <legend>이미지 대체텍스트 ({{ images.length }}개)</legend>
      <ul>
        <li v-for="img in images" :key="img.index">
          <img :src="img.src" alt="" class="admin-text-thumb" />
          <FormField :id="`${uid}-alt-${img.index}`" :label="`이미지 ${img.index + 1} 대체텍스트 (${fileLabel(img.src)})`" hint="꾸밈용 이미지면 비워 둡니다.">
            <Input :model-value="img.alt" @update:model-value="setAlt(img.index, $event)" />
          </FormField>
        </li>
      </ul>
    </fieldset>
  </div>
</template>

<style scoped>
.admin-text-surface {
  min-height: 28rem;
  padding: var(--krds-padding-6);
  border: 0.1rem solid var(--krds-light-color-input-border);
  border-radius: var(--krds-radius-medium3);
  border-bottom-width: 0.1rem;
}
.admin-text-surface.is-public {
  /* 미리보기 칸 안에서는 바깥 점선 테두리만 쓴다 */
  min-height: 12rem;
  padding: 0;
  border: 0;
}
.admin-text-surface:focus {
  outline: 0.2rem solid var(--krds-light-color-border-primary);
  outline-offset: 0.1rem;
}
.admin-text-surface.is-invalid {
  border-color: var(--krds-light-color-border-danger);
}
.admin-text-notice {
  color: var(--krds-light-color-text-warning);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-text-images ul {
  display: flex;
  flex-direction: column;
  gap: var(--krds-gap-3);
}
.admin-text-images li {
  display: flex;
  align-items: flex-start;
  gap: var(--krds-gap-3);
}
.admin-text-images li > :last-child {
  flex: 1;
}
.admin-text-thumb {
  width: 8rem;
  height: 6rem;
  object-fit: contain;
  border: 0.1rem solid var(--krds-light-color-divider-gray-light);
  border-radius: var(--krds-radius-medium2);
  background-color: var(--krds-light-color-surface-gray-subtler);
}
</style>
