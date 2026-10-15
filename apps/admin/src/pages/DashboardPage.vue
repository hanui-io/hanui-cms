<script setup lang="ts">
/** M02 시작 화면 — 최근 수정 글과 작업 바로가기 */
import { computed, onMounted, ref } from 'vue';
import { Badge, Button, Spinner, Table } from '@hanui/vue';
import type { TableColumn, TableRow } from '@hanui/vue';
import type { AdminRecentPost } from '@hanui-cms/api';
import { adminApi, useAuth } from '../composables/useAuth';
import { adminHref } from '../config';

const auth = useAuth();
/** 직전 접속 (공공 점검 항목 — 본인이 모르는 접속을 알아차리게) */
const previousLogin = computed(() => auth.user.value?.previousLogin ?? null);
const formatLogin = (iso: string) => new Date(iso).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });
const recent = ref<AdminRecentPost[] | null>(null);
const failed = ref(false);

const STATUS: Record<AdminRecentPost['status'], { label: string; color: 'success' | 'gray' | 'danger' }> = {
  published: { label: '게시 중', color: 'success' },
  draft: { label: '초안', color: 'gray' },
  unpublished: { label: '게시 중단', color: 'danger' },
};

const columns: TableColumn[] = [
  { key: 'boardName', label: '게시판', width: '14rem' },
  { key: 'title', label: '제목', rowHeader: true },
  { key: 'status', label: '상태', width: '12rem' },
  { key: 'updatedAt', label: '수정일', width: '14rem' },
];

const rows = computed<TableRow[]>(() =>
  (recent.value ?? []).map((p) => ({ ...p, updatedAt: p.updatedAt.slice(0, 10) }))
);

onMounted(async () => {
  try {
    recent.value = await adminApi.recentPosts();
  } catch {
    failed.value = true;
  }
});
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">대시보드</h1>
    </div>
    <p class="admin-welcome">{{ auth.user.value?.name }}님, 반갑습니다.</p>
    <p v-if="previousLogin" class="admin-previous-login">
      직전 접속: <time :datetime="previousLogin.at">{{ formatLogin(previousLogin.at) }}</time><template v-if="previousLogin.ip"> ({{ previousLogin.ip }})</template>
      — 본인이 아니면 비밀번호를 바꾸고 기관 관리자에게 알리세요.
    </p>

    <section class="admin-dash-section" aria-labelledby="dash-recent">
      <h2 id="dash-recent" class="admin-section-title">최근 수정한 글</h2>
      <p v-if="failed" class="admin-alert" role="alert">최근 글을 불러오지 못했습니다. 새로고침해 주세요.</p>
      <Spinner v-else-if="!recent" label="최근 글을 불러오는 중" />
      <Table v-else caption="최근 수정한 글 목록으로 게시판, 제목, 상태, 수정일로 구성되어 있다." :columns="columns" :rows="rows" row-key="id">
        <template #cell-status="{ row }">
          <Badge variant="bg-light" :color="STATUS[row.status as AdminRecentPost['status']].color">
            {{ STATUS[row.status as AdminRecentPost['status']].label }}
          </Badge>
        </template>
      </Table>
    </section>

    <section class="admin-dash-section" aria-labelledby="dash-shortcut">
      <h2 id="dash-shortcut" class="admin-section-title">바로가기</h2>
      <div class="admin-form-actions">
        <Button :href="adminHref('/posts')" variant="secondary" size="medium">게시글관리</Button>
        <Button :href="adminHref('/boards')" variant="secondary" size="medium">게시판 목록</Button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.admin-welcome {
  margin-bottom: var(--krds-gap-3);
}
.admin-previous-login {
  margin-bottom: var(--krds-gap-9);
  color: var(--krds-light-color-text-subtle);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-welcome:not(:has(+ .admin-previous-login)) {
  margin-bottom: var(--krds-gap-9);
}
.admin-dash-section + .admin-dash-section {
  margin-top: var(--krds-gap-10);
}
</style>
