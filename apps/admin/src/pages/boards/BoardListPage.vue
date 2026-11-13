<script setup lang="ts">
/** 게시판관리 > 게시판 목록 (그누보드 게시판관리 대응, v1 1차) */
import { computed, onMounted, ref } from 'vue';
import { Button, Spinner, Table } from '@hanui/vue';
import type { TableColumn, TableRow } from '@hanui/vue';
import type { AdminBoard } from '@hanui-cms/api';
import { adminApi, useAuth } from '../../composables/useAuth';
import { adminHref, publicHref } from '../../config';

const auth = useAuth();
const isAdmin = computed(() => auth.hasRole(['admin']));
const boards = ref<AdminBoard[] | null>(null);
const failed = ref(false);

const columns = computed<TableColumn[]>(() => [
  { key: 'name', label: '게시판 이름', rowHeader: true },
  { key: 'key', label: '게시판 주소', width: '22rem' },
  { key: 'listSize', label: '목록 수', width: '9rem' },
  { key: 'listType', label: '목록 형태', width: '10rem' },
  { key: 'categories', label: '분류' },
  { key: 'postCount', label: '글 수', width: '9rem' },
  ...(isAdmin.value ? [{ key: 'actions', label: '관리', width: '10rem' }] : []),
]);

const rows = computed<TableRow[]>(() => (boards.value ?? []).map((b) => ({ ...b })));

onMounted(async () => {
  try {
    boards.value = await adminApi.listBoards();
  } catch {
    failed.value = true;
  }
});
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">게시판 목록</h1>
      <Button v-if="isAdmin" :href="adminHref('/boards/new')" size="medium">게시판 추가</Button>
    </div>

    <p v-if="failed" class="admin-alert" role="alert">게시판 목록을 불러오지 못했습니다. 새로고침해 주세요.</p>
    <Spinner v-else-if="!boards" label="게시판 목록을 불러오는 중" />
    <Table
      v-else
      caption="게시판 목록으로 게시판 이름, 주소, 목록 수, 목록 형태, 분류, 글 수로 구성되어 있다."
      :columns="columns"
      :rows="rows"
      row-key="key"
      empty-text="등록된 게시판이 없습니다."
    >
      <template #cell-key="{ value }">
        <a :href="publicHref(`/board/${value}`)" target="_blank" rel="noopener noreferrer">/board/{{ value }}<span class="sr-only">(새 창)</span></a>
      </template>
      <template #cell-listSize="{ value }">{{ value }}개</template>
      <template #cell-listType="{ value }">{{ value === 'gallery' ? '갤러리' : '일반 목록' }}</template>
      <template #cell-categories="{ value }">
        {{ (value as string[]).length ? (value as string[]).join(', ') : '없음' }}
      </template>
      <template #cell-postCount="{ value }">{{ value }}건</template>
      <template #cell-actions="{ row }">
        <Button :href="adminHref(`/boards/${row.key}/edit`)" size="small" variant="secondary">
          수정<span class="sr-only"> ({{ row.name }})</span>
        </Button>
      </template>
    </Table>
  </div>
</template>
