<script setup lang="ts">
/**
 * 코드 편집기(CodeMirror)를 불러오지 못했을 때 쓰는 기본 입력칸 — 네트워크·배포 직후 캐시 문제로 편집이 막히지 않게 한다.
 * HtmlCodeEditor와 같은 사용법(v-model, focus, select). Tab은 칸 밖으로 나간다.
 */
import { ref } from 'vue';

defineProps<{ modelValue: string; labelledby: string; describedby?: string; invalid?: boolean; readonly?: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();
const el = ref<HTMLTextAreaElement | null>(null);

defineExpose({
  focus: () => el.value?.focus(),
  select: (from: number, to: number) => {
    if (!el.value) return;
    el.value.focus();
    el.value.setSelectionRange(from, to);
  },
});
</script>

<template>
  <div>
    <p class="admin-source-fallback" role="status">코드 편집기를 불러오지 못해 기본 입력칸을 씁니다. 새로고침하면 다시 불러옵니다.</p>
    <textarea
      ref="el"
      class="admin-source-textarea"
      :class="{ 'is-invalid': invalid }"
      :value="modelValue"
      spellcheck="false"
      autocapitalize="off"
      autocomplete="off"
      :readonly="readonly"
      :aria-labelledby="labelledby"
      :aria-describedby="describedby"
      :aria-invalid="invalid ? 'true' : undefined"
      @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
    ></textarea>
  </div>
</template>

<style scoped>
.admin-source-fallback {
  margin-bottom: var(--krds-gap-2);
  color: var(--krds-light-color-text-warning);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-source-textarea {
  display: block;
  width: 100%;
  min-height: 42rem;
  padding: var(--krds-padding-5);
  border: 0.1rem solid var(--krds-light-color-input-border);
  border-radius: var(--krds-radius-medium3);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 1.4rem;
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.admin-source-textarea:focus {
  outline: 0.2rem solid var(--krds-light-color-border-primary);
}
.admin-source-textarea.is-invalid {
  border-color: var(--krds-light-color-border-danger);
}
</style>
