<script setup lang="ts">
/**
 * M05 페이지 목록 — 고정 페이지. 기관 관리자는 페이지를 추가할 수 있다(일반 페이지, 주소는 만든 뒤 바꾸지 않음).
 * 보호 페이지는 게시 중단·휴지통이 막혀 있음을 목록에서도 알린다 (sitemap-and-permissions.md §3).
 */
import { computed, onMounted, ref } from 'vue';
import { Badge, Button, FormField, Input, Select, Spinner, Table } from '@hanui/vue';
import type { TableColumn, TableRow } from '@hanui/vue';
import { PAGE_TEMPLATES, type AdminPageSummary, type PostStatus } from '@hanui-cms/api';
import { adminApi, useAuth } from '../../composables/useAuth';
import { POST_STATUS } from '../../composables/postStatus';
import { groupPages, type PageGroup } from '../../composables/pageGroups';
import { adminHref } from '../../config';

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

// ---- 검색·상태 필터
const q = ref('');
const statusFilter = ref<PostStatus | ''>('');
const statusOptions = [
  { value: '', label: '전체 상태' },
  ...(['published', 'draft', 'unpublished'] as PostStatus[]).map((s) => ({ value: s, label: POST_STATUS[s].label })),
];
const filtering = computed(() => !!q.value.trim() || !!statusFilter.value);

// ---- 메뉴 분류별 묶음 (접기·펴기 상태는 분류마다 기억, 검색 중에는 모두 펼침)
const groups = computed(() => groupPages(pages.value ?? [], { q: q.value, status: statusFilter.value }));
const total = computed(() => groups.value.reduce((n, g) => n + g.rows.length, 0));
const closed = ref(new Set<string>());
const isOpen = (key: string) => filtering.value || !closed.value.has(key);
const onToggle = (key: string, event: Event) => {
  if (filtering.value) return;
  const open = (event.target as HTMLDetailsElement).open;
  const next = new Set(closed.value);
  if (open) next.delete(key);
  else next.add(key);
  closed.value = next;
};
const rowsOf = (group: PageGroup): TableRow[] =>
  group.rows.map(({ page: p, depth, parentTitle }) => ({
    ...p,
    template: PAGE_TEMPLATES[p.template].label,
    updatedAt: p.updatedAt.slice(0, 10),
    // 검색 중에는 상위 행이 빠질 수 있어 들여쓰기 대신 "상위 ›"를 보인다
    depth: filtering.value ? 0 : depth,
    parentTitle,
    showParent: filtering.value && !!parentTitle,
  }));
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">페이지 목록</h1>
      <span v-if="isAdmin" class="admin-page-head-actions">
        <Button :href="adminHref('/pages/import')" size="medium" variant="secondary">파일 올리기</Button>
        <Button :href="adminHref('/pages/new')" size="medium">페이지 추가</Button>
      </span>
    </div>
    <p class="admin-page-desc">
      고정 페이지의 내용을 편집합니다. 공개 사이트 메뉴 분류대로 묶어 보이며, 메뉴에 연결하지 않은 페이지는 맨 아래에 모입니다.
      기관 관리자는 페이지를 추가할 수 있고, 메뉴에 보이게 하려면 메뉴설정에서 연결합니다.
      주소는 만든 뒤 바꿀 수 없습니다. <strong>보호</strong> 표시가 있는 페이지는 게시 중단하거나 휴지통으로 옮길 수 없습니다.
    </p>

    <p v-if="failed" class="admin-alert" role="alert">페이지 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
    <Spinner v-else-if="!pages" label="페이지 목록을 불러오는 중" />
    <template v-else>
      <div class="admin-page-filter" role="search" aria-label="페이지 찾기">
        <FormField id="page-q" label="제목·주소">
          <Input v-model="q" type="search" size="medium" placeholder="예: 서울색, about" />
        </FormField>
        <FormField id="page-status" label="상태">
          <Select v-model="statusFilter" :options="statusOptions" size="medium" />
        </FormField>
      </div>
      <p class="admin-page-count" role="status">
        <template v-if="filtering">찾은 페이지 {{ total }}개</template>
        <template v-else>페이지 {{ total }}개 · 메뉴 분류 {{ groups.length }}개 묶음</template>
      </p>
      <p v-if="!groups.length" class="admin-page-empty">{{ filtering ? '조건에 맞는 페이지가 없습니다.' : '페이지가 없습니다.' }}</p>

      <details
        v-for="group in groups"
        :key="group.key"
        class="admin-page-group"
        :open="isOpen(group.key)"
        @toggle="onToggle(group.key, $event)"
      >
        <summary class="admin-page-group-title">
          {{ group.label }} <span class="admin-page-group-count">({{ group.rows.length }})</span>
        </summary>
        <Table
          :caption="`${group.label} 페이지 목록으로 페이지, 공개 주소, 구성, 상태, 수정일로 구성되어 있다. 하위 페이지는 상위 페이지 바로 아래에 있다.`"
          :columns="columns"
          :rows="rowsOf(group)"
          row-key="id"
          empty-text="페이지가 없습니다."
        >
          <template #cell-title="{ row }">
            <span :class="['admin-page-name', `depth-${row.depth}`]">
              <span v-if="row.depth" class="admin-page-branch" aria-hidden="true">└</span>
              <span v-if="row.showParent" class="admin-page-parent">{{ row.parentTitle }} <span aria-hidden="true">›</span><span class="sr-only">의 하위 페이지:</span></span>
              <span v-else-if="row.parentTitle" class="sr-only">{{ row.parentTitle }}의 하위 페이지: </span>
              <a :href="adminHref(`/pages/${row.id}/edit`)">{{ row.title }}</a>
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
      </details>
    </template>
  </div>
</template>

<style scoped>
.admin-page-desc {
  margin-bottom: var(--krds-gap-7);
  color: var(--krds-light-color-text-subtle);
}
.admin-page-head-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--krds-gap-2);
}
.admin-page-filter {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--krds-gap-3);
  margin-bottom: var(--krds-gap-3);
}
.admin-page-filter > :first-child {
  flex: 1 1 28rem;
  max-width: 48rem;
}
.admin-page-filter > :nth-child(2) {
  flex: 0 1 20rem;
  width: auto;
}
.admin-page-count {
  margin-bottom: var(--krds-gap-5);
  color: var(--krds-light-color-text-subtle);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-page-group {
  margin-bottom: var(--krds-gap-5);
}
.admin-page-group-title {
  padding: var(--krds-padding-3) 0;
  cursor: pointer;
  font-size: var(--krds-pc-font-size-heading-xsmall);
  font-weight: var(--krds-font-weight-bold);
}
.admin-page-group-count {
  color: var(--krds-light-color-text-subtle);
  font-weight: normal;
}
.admin-page-name {
  display: inline-flex;
  align-items: center;
  gap: var(--krds-gap-2);
}
.admin-page-name.depth-1 {
  padding-left: var(--krds-gap-3);
}
.admin-page-name.depth-2 {
  padding-left: var(--krds-gap-8);
}
.admin-page-parent {
  color: var(--krds-light-color-text-subtle);
}
.admin-page-branch {
  color: var(--krds-light-color-text-subtle);
}
.admin-changed {
  display: block;
  margin-top: var(--krds-gap-1);
  font-size: var(--krds-pc-font-size-body-small);
  color: var(--krds-light-color-text-warning);
}
</style>
