<script setup lang="ts">
/**
 * M06 미리보기 — 저장된 편집본을 공개 화면과 같은 컴포넌트(NoticeDetailView)로 보여준다.
 * 로그인한 편집 권한자만 볼 수 있다(관리자 앱·API 인증).
 */
import { onMounted, ref } from 'vue';
import { Button, Spinner } from '@hanui/vue';
import { NoticeDetailView } from '@hanui-cms/views';
import type { PublicPostDetail } from '@hanui-cms/api';
import { adminApi } from '../../composables/useAuth';
import { adminHref } from '../../config';

const props = defineProps<{ postId: string }>();
const post = ref<PublicPostDetail | null>(null);
const failed = ref(false);

onMounted(async () => {
  try {
    post.value = await adminApi.previewPost(Number(props.postId));
  } catch {
    failed.value = true;
  }
});
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">미리보기</h1>
      <Button :href="adminHref(`/posts/${postId}/edit`)" variant="secondary" size="medium">편집으로 돌아가기</Button>
    </div>
    <p class="admin-preview-note">공개되기 전 편집본입니다. 실제 공개 화면의 본문 영역과 같은 모양으로 보입니다.</p>
    <p v-if="failed" class="admin-alert" role="alert">미리보기를 불러오지 못했습니다.</p>
    <Spinner v-else-if="!post" label="미리보기를 불러오는 중" />
    <section v-else class="admin-preview" aria-label="공개 화면 미리보기">
      <NoticeDetailView :post="post" :list-href="adminHref(`/posts/${postId}/edit`)" list-label="편집으로 돌아가기" title-tag="h2" />
    </section>
  </div>
</template>

<style scoped>
.admin-preview-note {
  margin-bottom: var(--krds-gap-7);
  color: var(--krds-light-color-text-subtle);
}
.admin-preview {
  padding: var(--krds-gap-9);
  border: 0.2rem dashed var(--krds-light-color-border-gray);
  border-radius: var(--krds-radius-large1);
}
</style>
