<script setup lang="ts">
/**
 * M08 휴지통 — 휴지통으로 옮긴 글·페이지를 보고 초안으로 복원한다. 종류(게시글·페이지)를 골라 본다.
 * 기준: docs/project-notes/sitemap-and-permissions.md §2·§4 (복원은 초안으로, 자동 재게시 없음 / 영구 삭제 UI는 첫 범위 제외)
 * 게시판·검색어·페이지는 주소(query)에 유지한다. 복원 후에는 같은 자리의 다음 복원 버튼(없으면 목록 제목)으로 초점을 옮긴다.
 */
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Button, FormField, Input, Pagination, Select, Spinner, Table } from '@hanui/vue';
import type { TableColumn, TableRow } from '@hanui/vue';
import { ApiError, type AdminBoard, type AdminPageSummary, type AdminPostSummary, type PageResult } from '@hanui-cms/api';
import { adminApi } from '../composables/useAuth';
import { useFlash } from '../composables/useFlash';

const route = useRoute();
const router = useRouter();
const flash = useFlash();

const boards = ref<AdminBoard[]>([]);
const result = ref<PageResult<AdminPostSummary> | null>(null);
const trashedPages = ref<AdminPageSummary[] | null>(null);
const loading = ref(false);
const failed = ref(false);
const failure = ref<string | null>(null);
const restoring = ref<number | null>(null);

const query = computed(() => ({
  kind: (route.query.kind === 'page' ? 'page' : 'post') as 'post' | 'page',
  board: typeof route.query.board === 'string' ? route.query.board : '',
  q: typeof route.query.q === 'string' ? route.query.q : '',
  page: Math.max(1, Number(route.query.page) || 1),
}));

const form = ref({ kind: 'post', board: '', q: '' });
watch(query, (value) => (form.value = { kind: value.kind, board: value.board, q: value.q }), { immediate: true });
const kindOptions = [
  { value: 'post', label: '게시글' },
  { value: 'page', label: '페이지' },
];

const boardName = (key: string) => boards.value.find((b) => b.key === key)?.name ?? key;
const boardOptions = computed(() => [
  { value: '', label: '전체 게시판' },
  ...boards.value.map((b) => ({ value: b.key, label: b.name })),
]);

const load = async () => {
  loading.value = true;
  failed.value = false;
  try {
    if (query.value.kind === 'page') {
      const list = await adminApi.listPages({ status: 'trashed' });
      trashedPages.value = query.value.q ? list.filter((p) => p.title.includes(query.value.q)) : list;
      return;
    }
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

const toQuery = (next: { kind?: string; board?: string; q?: string; page?: number }) => {
  const merged = { ...query.value, ...next };
  const q: Record<string, string> = {};
  if (merged.kind === 'page') q.kind = 'page';
  if (merged.board && merged.kind !== 'page') q.board = merged.board;
  if (merged.q) q.q = merged.q.trim();
  if (merged.page && merged.page > 1 && merged.kind !== 'page') q.page = String(merged.page);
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
const pageColumns: TableColumn[] = [
  { key: 'path', label: '공개 주소', width: '16rem' },
  { key: 'title', label: '페이지', rowHeader: true },
  { key: 'updatedAt', label: '옮긴 날', width: '14rem' },
  { key: 'updatedBy', label: '옮긴 사람', width: '10rem' },
  { key: 'actions', label: '작업', width: '14rem' },
];
const rows = computed<TableRow[]>(() =>
  query.value.kind === 'page'
    ? (trashedPages.value ?? []).map((p) => ({ ...p, path: `/${p.path}`, updatedAt: p.updatedAt.slice(0, 10) }))
    : (result.value?.items ?? []).map((p) => ({ ...p, board: boardName(p.boardKey), updatedAt: p.updatedAt.slice(0, 10) }))
);
const loaded = computed(() => (query.value.kind === 'page' ? trashedPages.value : result.value) !== null);
const total = computed(() => (query.value.kind === 'page' ? (trashedPages.value?.length ?? 0) : (result.value?.total ?? 0)));

const titleRef = ref<HTMLElement | null>(null);
const failureRef = ref<HTMLElement | null>(null);

const restore = async (row: TableRow) => {
  const id = Number(row.id);
  const index = rows.value.findIndex((r) => r.id === id);
  restoring.value = id;
  failure.value = null;
  try {
    if (query.value.kind === 'page') {
      await adminApi.restorePage(id, Number(row.version));
      flash.show(`'${row.title}' 페이지를 초안으로 복원했습니다. 게시하려면 페이지 목록에서 열어 게시하세요.`);
    } else {
      await adminApi.restorePost(id, Number(row.version));
      flash.show(`'${row.title}' 글을 초안으로 복원했습니다. 게시하려면 게시글 목록에서 글을 열어 게시하세요.`);
    }
    await load();
    // 목록이 비면 이전 페이지로
    if (query.value.kind === 'post' && result.value && !result.value.items.length && query.value.page > 1) {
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
    // 누른 버튼이 처리 중 비활성으로 초점을 잃었으므로 안내로 옮긴다
    await nextTick();
    failureRef.value?.focus();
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
      휴지통의 글·페이지는 공개 사이트에 보이지 않습니다. 복원하면 초안으로 돌아가며 자동으로 게시되지 않습니다.
    </p>

    <form class="admin-filter" role="search" @submit.prevent="search">
      <FormField label="종류" class="admin-filter-select">
        <Select v-model="form.kind" :options="kindOptions" size="medium" />
      </FormField>
      <FormField v-if="form.kind === 'post'" label="게시판" class="admin-filter-select">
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
    <p v-if="failure" ref="failureRef" class="admin-alert" role="alert" tabindex="-1">{{ failure }}</p>
    <p v-if="failed" class="admin-alert" role="alert">휴지통 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
    <Spinner v-else-if="!loaded" label="휴지통 목록을 불러오는 중" />
    <template v-else>
      <p class="admin-total">총 <strong>{{ total }}</strong>건</p>
      <Table
        :caption="
          query.kind === 'page'
            ? '휴지통의 페이지 목록으로 공개 주소, 페이지, 옮긴 날, 옮긴 사람, 작업(복원)으로 구성되어 있다.'
            : '휴지통의 게시글 목록으로 게시판, 제목, 옮긴 날, 옮긴 사람, 작업(복원)으로 구성되어 있다.'
        "
        :columns="query.kind === 'page' ? pageColumns : columns"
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
        v-if="query.kind === 'post' && result && result.total > 0"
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
