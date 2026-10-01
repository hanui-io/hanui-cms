<script setup lang="ts">
/**
 * M08 휴지통 — 휴지통으로 옮긴 글을 보고 초안으로 복원한다.
 * 기준: docs/project-notes/sitemap-and-permissions.md §2·§4 (복원은 초안으로, 자동 재게시 없음 / 영구 삭제 UI는 첫 범위 제외)
 * 게시판·검색어·페이지는 주소(query)에 유지한다. 복원 후에는 같은 자리의 다음 복원 버튼(없으면 목록 제목)으로 초점을 옮긴다.
 */
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Button, FormField, Input, Pagination, Select, Spinner, Table } from '@hanui/vue';
import type { TableColumn, TableRow } from '@hanui/vue';
import { ApiError, type AdminBoard, type AdminPostSummary, type PageResult } from '@hanui-cms/api';
import { adminApi } from '../composables/useAuth';
import { useFlash } from '../composables/useFlash';

const route = useRoute();
const router = useRouter();
const flash = useFlash();

const boards = ref<AdminBoard[]>([]);
const result = ref<PageResult<AdminPostSummary> | null>(null);
const loading = ref(false);
const failed = ref(false);
const failure = ref<string | null>(null);
const restoring = ref<number | null>(null);

const query = computed(() => ({
  board: typeof route.query.board === 'string' ? route.query.board : '',
  q: typeof route.query.q === 'string' ? route.query.q : '',
  page: Math.max(1, Number(route.query.page) || 1),
}));

const form = ref({ board: '', q: '' });
watch(query, (value) => (form.value = { board: value.board, q: value.q }), { immediate: true });

const boardName = (key: string) => boards.value.find((b) => b.key === key)?.name ?? key;
const boardOptions = computed(() => [
  { value: '', label: '전체 게시판' },
  ...boards.value.map((b) => ({ value: b.key, label: b.name })),
]);

const load = async () => {
  loading.value = true;
  failed.value = false;
  try {
    if (!boards.value.length) boards.value = await adminApi.listBoards();
    result.value = await adminApi.listPosts({
      board: query.value.board || undefined,
      status: 'trashed',
      q: query.value.q || undefined,
      page: query.value.page,
      size: 20,
    });
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
};
watch(query, load, { immediate: true });

const toQuery = (next: { board?: string; q?: string; page?: number }) => {
  const merged = { ...query.value, ...next };
  const q: Record<string, string> = {};
  if (merged.board) q.board = merged.board;
  if (merged.q) q.q = merged.q.trim();
  if (merged.page && merged.page > 1) q.page = String(merged.page);
  return q;
};
const search = () => router.push({ query: toQuery({ ...form.value, page: 1 }) });
const goPage = (page: number) => router.push({ query: toQuery({ page }) });

const columns: TableColumn[] = [
  { key: 'board', label: '게시판', width: '12rem' },
  { key: 'title', label: '제목', rowHeader: true },
  { key: 'updatedAt', label: '옮긴 날', width: '14rem' },
  { key: 'updatedBy', label: '옮긴 사람', width: '10rem' },
  { key: 'actions', label: '작업', width: '14rem' },
];
const rows = computed<TableRow[]>(() =>
  (result.value?.items ?? []).map((p) => ({ ...p, board: boardName(p.boardKey), updatedAt: p.updatedAt.slice(0, 10) }))
);

const titleRef = ref<HTMLElement | null>(null);

const restore = async (row: TableRow) => {
  const id = Number(row.id);
  const index = rows.value.findIndex((r) => r.id === id);
  restoring.value = id;
  failure.value = null;
  try {
    await adminApi.restorePost(id, Number(row.version));
    flash.show(`'${row.title}' 글을 초안으로 복원했습니다. 게시하려면 게시글 목록에서 글을 열어 게시하세요.`);
    await load();
    // 목록이 비면 이전 페이지로
    if (result.value && !result.value.items.length && query.value.page > 1) {
      await goPage(query.value.page - 1);
      return;
    }
    await nextTick();
    const buttons = document.querySelectorAll<HTMLButtonElement>('.admin-trash-restore');
    (buttons[Math.min(index, buttons.length - 1)] ?? titleRef.value)?.focus();
  } catch (error) {
    failure.value =
      error instanceof ApiError && error.status === 409
        ? '다른 사용자가 이 글을 먼저 바꿨습니다. 목록을 새로 불러왔으니 다시 확인하세요.'
        : '복원하지 못했습니다. 잠시 후 다시 시도해 주세요.';
    await load();
  } finally {
    restoring.value = null;
  }
};
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 ref="titleRef" class="admin-page-title" tabindex="-1">휴지통</h1>
    </div>
    <p class="admin-trash-desc">
      휴지통의 글은 공개 사이트에 보이지 않습니다. 복원하면 초안으로 돌아가며 자동으로 게시되지 않습니다.
    </p>

    <form class="admin-filter" role="search" @submit.prevent="search">
      <FormField label="게시판" class="admin-filter-select">
        <Select v-model="form.board" :options="boardOptions" size="medium" />
      </FormField>
      <FormField label="제목" class="admin-filter-text">
        <Input v-model="form.q" size="medium" />
      </FormField>
      <Button type="submit" size="medium" variant="secondary">검색</Button>
    </form>

    <div role="status" class="admin-list-status">
      <span v-if="loading && result" class="sr-only">목록을 새로 불러오는 중</span>
    </div>
    <p v-if="failure" class="admin-alert" role="alert">{{ failure }}</p>
    <p v-if="failed" class="admin-alert" role="alert">휴지통 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
    <Spinner v-else-if="!result" label="휴지통 목록을 불러오는 중" />
    <template v-else>
      <p class="admin-total">총 <strong>{{ result.total }}</strong>건</p>
      <Table
        caption="휴지통 목록으로 게시판, 제목, 옮긴 날, 옮긴 사람, 작업(복원)으로 구성되어 있다."
        :columns="columns"
        :rows="rows"
        row-key="id"
        :empty-text="query.q || query.board ? '조건에 맞는 글이 없습니다.' : '휴지통이 비어 있습니다.'"
      >
        <template #cell-actions="{ row }">
          <Button
            class="admin-trash-restore"
            size="small"
            variant="secondary"
            :disabled="restoring !== null"
            @click="restore(row)"
          >
            {{ restoring === row.id ? '복원 중…' : '초안으로 복원' }}<span class="sr-only"> {{ row.title }}</span>
          </Button>
        </template>
      </Table>
      <Pagination
        v-if="result.total > 0"
        :model-value="result.page"
        :total-pages="result.totalPages"
        label="휴지통 목록 페이지 이동"
        @update:model-value="goPage"
      />
    </template>
  </div>
</template>

<style scoped>
.admin-trash-desc {
  margin-bottom: var(--krds-gap-7);
  color: var(--krds-light-color-text-subtle);
}
.admin-total {
  margin-bottom: var(--krds-gap-5);
}
.admin-page-title:focus {
  outline: none;
}
</style>
