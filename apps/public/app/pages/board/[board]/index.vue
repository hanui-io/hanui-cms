<script setup lang="ts">
/** P05 공지 목록·검색 / P07 자료실 목록 — 본문은 @hanui-cms/views NoticeListView (관리자 미리보기와 공유) */
import { NoticeListView } from '@hanui-cms/views';

const board = useBoard();
const route = useRoute();
const api = usePublicApi();

const q = computed(() => (typeof route.query.q === 'string' ? route.query.q.trim() : ''));
// 게시판에 없는 분류는 무시한다
const category = computed(() =>
  typeof route.query.category === 'string' && board.categories.includes(route.query.category)
    ? route.query.category
    : ''
);
const page = computed(() => Math.max(1, Number(route.query.page) || 1));
// 검색어는 100자까지(계약) — 넘으면 서버에 묻지 않고 바로 알린다(주소를 직접 고친 경우 등)
const QUERY_MAX = 100;
const queryTooLong = computed(() => q.value.length > QUERY_MAX);

setPageTitle(board.name);

const { data, error } = await useAsyncData(
  () => `board-${board.key}-${category.value}-${q.value}-${page.value}`,
  () =>
    queryTooLong.value
      ? Promise.resolve({ items: [], page: 1, size: board.listSize, total: 0, totalPages: 1 })
      : api.listPosts(board.key, {
          q: q.value || undefined,
          category: category.value || undefined,
          page: page.value,
          size: board.listSize,
        }),
  { watch: [q, category, page] }
);

const withQuery = (extra: Record<string, string | number>) => {
  const params = new URLSearchParams();
  if (category.value) params.set('category', category.value);
  if (q.value) params.set('q', q.value);
  Object.entries(extra).forEach(([k, v]) => params.set(k, String(v)));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
};

// 상세에서 목록으로 돌아올 때 검색어·페이지를 유지하도록 상세 링크에 담아 보낸다
const detailHref = (id: number) =>
  `${board.basePath}/${id}${withQuery(page.value > 1 ? { page: page.value } : {})}`;
const pageHref = (p: number) => `${board.basePath}${withQuery(p > 1 ? { page: p } : {})}`;
</script>

<template>
  <div>
    <p v-if="queryTooLong" role="alert">검색어는 {{ QUERY_MAX }}자 이하로 입력하세요.</p>
    <p v-if="error" role="alert">게시글 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
    <NoticeListView
      v-else-if="data"
      :title="board.name"
      :result="data"
      :query="q"
      :categories="board.categories"
      :category="category"
      :list-type="board.listType"
      :search-action="board.basePath"
      :detail-href="detailHref"
      :page-href="pageHref"
    />
  </div>
</template>
