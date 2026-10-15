<script setup lang="ts">
/** M05 페이지 미리보기 — 저장된 편집본을 공개 화면과 같은 컴포넌트(PageView)로 보여 준다 */
import { onMounted, ref } from 'vue';
import { Button, Spinner } from '@hanui/vue';
import { PageView } from '@hanui-cms/views';
import type { PublicPage } from '@hanui-cms/api';
import { adminApi } from '../../composables/useAuth';
import { adminHref } from '../../config';

const props = defineProps<{ pageId: string }>();
const page = ref<PublicPage | null>(null);
const failed = ref(false);

onMounted(async () => {
  try {
    page.value = await adminApi.previewPage(Number(props.pageId));
  } catch {
    failed.value = true;
  }
});
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">미리보기</h1>
      <Button :href="adminHref(`/pages/${pageId}/edit`)" variant="secondary" size="medium">편집으로 돌아가기</Button>
    </div>
    <p class="admin-preview-note">
      공개되기 전 편집본입니다. 실제 공개 화면의 본문 영역과 같은 모양으로 보입니다. 하위 사업 목록은 지금 게시 중인 페이지 기준입니다.
    </p>
    <p v-if="failed" class="admin-alert" role="alert">미리보기를 불러오지 못했습니다.</p>
    <Spinner v-else-if="!page" label="미리보기를 불러오는 중" />
    <section v-else class="admin-preview" aria-label="공개 화면 미리보기">
      <PageView :page="page" title-tag="h2" :link-children="false" />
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
