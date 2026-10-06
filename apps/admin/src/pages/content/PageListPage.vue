<script setup lang="ts">
/**
 * M05 페이지 목록 — 고정 페이지. 기관 관리자는 페이지를 추가할 수 있다(일반 페이지, 주소는 만든 뒤 바꾸지 않음).
 * 보호 페이지는 게시 중단·휴지통이 막혀 있음을 목록에서도 알린다 (sitemap-and-permissions.md §3).
 */
import { computed, onMounted, ref } from 'vue';
import { Badge, Button, Spinner, Table } from '@hanui/vue';
import type { TableColumn, TableRow } from '@hanui/vue';
import { PAGE_TEMPLATES, type AdminPageSummary, type PostStatus } from '@hanui-cms/api';
import { adminApi, useAuth } from '../../composables/useAuth';
import { POST_STATUS } from '../../composables/postStatus';

const isAdmin = computed(() => useAuth().hasRole(['admin']));

const pages = ref<AdminPageSummary[] | null>(null);
const failed = ref(false);

onMounted(async () => {
  try {
    pages.value = await adminApi.listPages();
  } catch {
    failed.value = true;
  }
});

const columns: TableColumn[] = [
  { key: 'title', label: '페이지', rowHeader: true },
  { key: 'path', label: '공개 주소', width: '20rem' },
  { key: 'template', label: '구성', width: '12rem' },
  { key: 'status', label: '상태', width: '16rem' },
  { key: 'updatedAt', label: '수정일', width: '14rem' },
];
const rows = computed<TableRow[]>(() =>
  (pages.value ?? []).map((p) => ({
    ...p,
    template: PAGE_TEMPLATES[p.template].label,
    updatedAt: p.updatedAt.slice(0, 10),
    depth: p.path.split('/').length - 1,
  }))
);
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">페이지 목록</h1>
      <Button v-if="isAdmin" href="/pages/new" size="medium">페이지 추가</Button>
    </div>
    <p class="admin-page-desc">
      납품 때 구성한 페이지의 내용을 편집합니다. 페이지 추가·주소 변경·배치 변경은 개발 작업으로 요청하세요.
      <strong>보호</strong> 표시가 있는 페이지는 게시 중단하거나 휴지통으로 옮길 수 없습니다.
    </p>

    <p v-if="failed" class="admin-alert" role="alert">페이지 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
    <Spinner v-else-if="!pages" label="페이지 목록을 불러오는 중" />
    <Table
      v-else
      caption="페이지 목록으로 페이지, 공개 주소, 구성, 상태, 수정일로 구성되어 있다."
      :columns="columns"
      :rows="rows"
      row-key="id"
      empty-text="구성된 페이지가 없습니다."
    >
      <template #cell-title="{ row }">
        <span :class="['admin-page-name', `depth-${row.depth}`]">
          <a :href="`/pages/${row.id}/edit`">{{ row.title }}</a>
          <Badge v-if="row.protected" variant="outline" color="gray" size="small">보호</Badge>
        </span>
      </template>
      <template #cell-path="{ row }">/{{ row.path }}</template>
      <template #cell-status="{ row }">
        <Badge variant="bg-light" :color="POST_STATUS[row.status as PostStatus].color">
          {{ POST_STATUS[row.status as PostStatus].label }}
        </Badge>
        <span v-if="row.hasUnpublishedChanges" class="admin-changed">미게시 변경 있음</span>
      </template>
    </Table>
  </div>
</template>

<style scoped>
.admin-page-desc {
  margin-bottom: var(--krds-gap-7);
  color: var(--krds-light-color-text-subtle);
}
.admin-page-name {
  display: inline-flex;
  align-items: center;
  gap: var(--krds-gap-2);
}
.admin-page-name.depth-1 {
  padding-left: var(--krds-gap-5);
}
.admin-page-name.depth-2 {
  padding-left: var(--krds-gap-9);
}
.admin-changed {
  display: block;
  margin-top: var(--krds-gap-1);
  font-size: var(--krds-pc-font-size-body-small);
  color: var(--krds-light-color-text-warning);
}
</style>
