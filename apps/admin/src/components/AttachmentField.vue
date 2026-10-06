<script setup lang="ts">
/** 첨부파일 칸 — 허용 형식·용량·개수는 파일 정책(file-policy)을 따른다. 오류 요약에서 #post-attachments로 이동한다 */
import { FileUpload, type FileUploadItem } from '@hanui/vue';
import { MAX_FILE_SIZE, acceptOf } from '@hanui-cms/api';

defineProps<{
  disabled?: boolean;
  /** 서버가 돌려준 첨부 오류 */
  error?: string;
}>();
const items = defineModel<FileUploadItem[]>({ required: true });
const emit = defineEmits<{ add: [items: FileUploadItem[]] }>();

const MAX_ATTACHMENTS = 10;
const ACCEPT = acceptOf('image', 'document');
</script>

<template>
  <div id="post-attachments" class="admin-attachments">
    <FileUpload
      v-model="items"
      title="첨부파일"
      title-tag="h2"
      :accept="ACCEPT"
      :max-size="MAX_FILE_SIZE"
      :max-files="MAX_ATTACHMENTS"
      :disabled="disabled"
      @add="emit('add', $event)"
    >
      <p class="form-hint">이미지(PNG·JPG·WebP·GIF)와 문서(PDF·HWP·HWPX·DOCX·XLSX), 파일당 20MB 이하. 게시 전에는 방문자가 내려받을 수 없습니다.</p>
    </FileUpload>
    <p v-if="error" id="post-attachments-error" class="form-hint-invalid" role="alert">{{ error }}</p>
  </div>
</template>
