<script setup lang="ts">
/**
 * M03 게시글 목록 — 게시판·상태 필터, 제목 검색, 페이지를 주소(query)에 유지한다.
 * 기준: docs/project-notes/notice-wireframes.md §1
 */
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Badge, Button, FormField, Input, Pagination, Select, Spinner, Table } from '@hanui/vue';
import type { TableColumn, TableRow } from '@hanui/vue';
import { ApiError, type AdminBoard, type AdminPostSummary, type PageResult, type PostStatus } from '@hanui-cms/api';
import { adminApi } from '../../composables/useAuth';
import { POST_STATUS } from '../../composables/postStatus';
import { adminHref } from '../../config';

const route = useRoute();
const router = useRouter();

const boards = ref<AdminBoard[]>([]);
const result = ref<PageResult<AdminPostSummary> | null>(null);
const loading = ref(false);
/** 목록을 못 불러온 이유 — 입력 오류(400)는 서버 안내(예: 검색어 100자), 그 밖은 일반 안내 */
const failed = ref<string | null>(null);

const query = computed(() => ({
  board: typeof route.query.board === 'string' ? route.query.board : '',
  status: (typeof route.query.status === 'string' ? route.query.status : '') as PostStatus | '',
  q: typeof route.query.q === 'string' ? route.query.q : '',
  page: Math.max(1, Number(route.query.page) || 1),
}));

// 검색 폼 입력값 (적용 전)
const form = ref({ board: '', status: '', q: '' });
watch(
  query,
  (value) => {
    form.value = { board: value.board, status: value.status, q: value.q };
  },
  { immediate: true }
);

const boardName = (key: string) => boards.value.find((b) => b.key === key)?.name ?? key;
const boardOptions = computed(() => [
  { value: '', label: '전체 게시판' },
  ...boards.value.map((b) => ({ value: b.key, label: b.name })),
]);
const statusOptions = [
  { value: '', label: '전체 (휴지통 제외)' },
  // 휴지통은 별도 화면(M08)에서 본다
  ...(['draft', 'published', 'unpublished'] as PostStatus[]).map((s) => ({ value: s, label: POST_STATUS[s].label })),
];

const load = async () => {
  loading.value = true;
  failed.value = null;
  try {
    if (!boards.value.length) boards.value = await adminApi.listBoards();
    result.value = await adminApi.listPosts({
      board: query.value.board || undefined,
      status: query.value.status || undefined,
      q: query.value.q || undefined,
      page: query.value.page,
      size: 20,
    });
  } catch (error) {
    failed.value =
      error instanceof ApiError && error.status === 400 ? error.message : '게시글 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
  } finally {
    loading.value = false;
  }
};
watch(query, load, { immediate: true });

const toQuery = (next: Partial<typeof form.value> & { page?: number }) => {
  const merged = { ...query.value, ...next };
  const q: Record<string, string> = {};
  if (merged.board) q.board = merged.board;
  if (merged.status) q.status = merged.status;
  if (merged.q) q.q = merged.q.trim();
  if (merged.page && merged.page > 1) q.page = String(merged.page);
  return q;
};

// 검색 적용 시 첫 페이지로
const search = () => router.push({ query: toQuery({ ...form.value, page: 1 }) });
const goPage = (page: number) => router.push({ query: toQuery({ page }) });

const columns: TableColumn[] = [
  { key: 'board', label: '게시판', width: '12rem' },
  { key: 'title', label: '제목', rowHeader: true },
  { key: 'status', label: '상태', width: '16rem' },
  { key: 'updatedAt', label: '수정일', width: '14rem' },
  { key: 'updatedBy', label: '수정자', width: '10rem' },
];
const rows = computed<TableRow[]>(() =>
  (result.value?.items ?? []).map((p) => ({ ...p, board: boardName(p.boardKey), updatedAt: p.updatedAt.slice(0, 10) }))
);
const newHref = computed(() => adminHref(query.value.board ? `/posts/new?board=${query.value.board}` : '/posts/new'));
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">게시글 목록</h1>
      <Button :href="newHref" size="medium">글 작성</Button>
    </div>

    <form class="admin-filter" role="search" @submit.prevent="search">
      <FormField label="게시판" class="admin-filter-select">
        <Select v-model="form.board" :options="boardOptions" size="medium" />
      </FormField>
      <FormField label="게시 상태" class="admin-filter-select">
        <Select v-model="form.status" :options="statusOptions" size="medium" />
      </FormField>
      <FormField label="제목" class="admin-filter-text">
        <Input v-model="form.q" size="medium" maxlength="100" />
      </FormField>
      <Button type="submit" size="medium" variant="secondary">검색</Button>
    </form>

    <!-- 로딩 중에도 기존 결과를 지우지 않고 상태만 알린다 -->
    <div role="status" class="admin-list-status">
      <span v-if="loading && result" class="sr-only">목록을 새로 불러오는 중</span>
    </div>
    <p v-if="failed" class="admin-alert" role="alert">{{ failed }}</p>
    <Spinner v-else-if="!result" label="게시글 목록을 불러오는 중" />
    <template v-else>
      <p class="admin-total">총 <strong>{{ result.total }}</strong>건</p>
      <Table
        caption="게시글 목록으로 게시판, 제목, 상태, 수정일, 수정자로 구성되어 있다."
        :columns="columns"
        :rows="rows"
        row-key="id"
        :empty-text="query.q || query.status || query.board ? '조건에 맞는 게시글이 없습니다.' : '등록된 게시글이 없습니다.'"
      >
        <template #cell-title="{ row }">
          <Badge v-if="row.pinned" variant="outline" color="primary" size="small">공지</Badge>
          <a :href="adminHref(`/posts/${row.id}/edit`)">{{ row.title }}</a>
        </template>
        <template #cell-status="{ row }">
          <Badge variant="bg-light" :color="POST_STATUS[row.status as PostStatus].color">
            {{ POST_STATUS[row.status as PostStatus].label }}
          </Badge>
          <span v-if="row.hasUnpublishedChanges" class="admin-changed">미게시 변경 있음</span>
        </template>
      </Table>
      <Pagination
        v-if="result.total > 0"
        :model-value="result.page"
        :total-pages="result.totalPages"
        label="게시글 목록 페이지 이동"
        @update:model-value="goPage"
      />
    </template>
  </div>
</template>

<style scoped>
.admin-total {
  margin-bottom: var(--krds-gap-5);
}
.admin-changed {
  display: block;
  margin-top: var(--krds-gap-1);
  font-size: var(--krds-pc-font-size-body-small);
  color: var(--krds-light-color-text-warning);
}
:deep(.krds-badge) + a {
  margin-left: var(--krds-gap-2);
}
</style>
