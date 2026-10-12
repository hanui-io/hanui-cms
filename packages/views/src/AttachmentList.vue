<script setup lang="ts">
/**
 * 첨부파일 목록 — 게시글 상세·고정 페이지가 함께 쓴다.
 * 파일명·형식·용량을 함께 보여 내려받기 전에 무엇인지 알 수 있게 한다.
 */
import { formatFileSize } from '@hanui/vue';
import type { Attachment } from '@hanui-cms/api';
import { fileTypeLabel } from './format';

defineProps<{ files: Attachment[] }>();
</script>

<template>
  <section v-if="files.length" class="cms-post-files" aria-labelledby="cms-post-files-title">
    <h3 id="cms-post-files-title" class="cms-post-files-title">첨부파일</h3>
    <ul>
      <li v-for="file in files" :key="file.id">
        <a :href="file.url" class="krds-btn medium text" download>
          {{ file.name }} 다운로드
          <i class="svg-icon ico-down" aria-hidden="true"></i>
        </a>
        <span class="cms-post-file-meta">{{ fileTypeLabel(file.name) }} · {{ formatFileSize(file.size) }}</span>
      </li>
    </ul>
  </section>
</template>
