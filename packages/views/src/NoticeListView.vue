<script setup lang="ts">
/**
 * 공개 게시판 목록 본문 (P05 공지 목록·P07 자료실 목록)
 *
 * 공개 앱 페이지와 관리자 미리보기가 함께 쓴다. 데이터와 링크 생성만 받고 라우팅·데이터 조회는 하지 않는다.
 * 검색은 GET 폼, 페이지 이동은 실제 링크(?page=N) — JS 없이도 동작하고 SSR·검색엔진 수집에 맞다.
 * 기준: docs/project-notes/notice-wireframes.md §3
 */
import { computed } from 'vue';
import { Badge, Button, CardList, FormField, Input, Pagination, Select, Table } from '@hanui/vue';
import type { CardListItem, TableColumn, TableRow } from '@hanui/vue';
import type { BoardListType, PageResult, PublicPostSummary } from '@hanui-cms/api';
import { formatDate } from './format';

export interface NoticeListViewProps {
  /** 게시판 이름 (h1) */
  title: string;
  result: PageResult<PublicPostSummary>;
  /** 현재 검색어 */
  query?: string;
  /** 게시판 분류 (없으면 분류 선택·열을 숨긴다) */
  categories?: string[];
  /** 현재 분류 */
  category?: string;
  /**
   * 목록 형태 (게시판 설정 AdminBoard.listType).
   * list는 표, gallery는 썸네일 카드 — 검색·건수·쪽수는 둘이 같으므로 목록 부분만 갈라진다.
   */
  listType?: BoardListType;
  /** 검색 폼 action (현재 목록 경로) */
  searchAction: string;
  detailHref: (id: number) => string;
  pageHref: (page: number) => string;
}

const props = withDefaults(defineProps<NoticeListViewProps>(), {
  query: '',
  categories: () => [],
  category: '',
  listType: 'list',
});

const isGallery = computed(() => props.listType === 'gallery');

const hasCategories = computed(() => props.categories.length > 0);
const categoryOptions = computed(() => [
  { value: '', label: '전체' },
  ...props.categories.map((c) => ({ value: c, label: c })),
]);

const columns = computed<TableColumn[]>(() => [
  { key: 'number', label: '번호', width: '8rem' },
  ...(hasCategories.value ? [{ key: 'category', label: '분류', width: '10rem' }] : []),
  { key: 'title', label: '제목' },
  { key: 'publishedAt', label: '등록일', width: '14rem' },
]);

const rows = computed<TableRow[]>(() =>
  props.result.items.map((item) => ({ ...item, publishedAt: formatDate(item.publishedAt) }))
);

/**
 * 갤러리 카드 — 카드 하나가 글 하나이고, 카드 전체가 제목을 이름으로 갖는 하나의 링크다.
 * 썸네일은 그래서 장식이며(CardList가 alt=""로 둔다) 이미지 첨부가 없는 글은 빈 자리를 남긴다.
 * 상단고정 글은 맨 위와 원래 자리에 모두 나오므로 표와 같은 방식으로 key를 만든다(번호-id).
 */
const cards = computed<CardListItem[]>(() =>
  props.result.items.map((item) => ({
    key: `${item.number}-${item.id}`,
    title: item.title,
    href: props.detailHref(item.id),
    thumbSrc: item.thumbUrl,
    badge: item.pinned && item.number === 0 ? '공지' : item.category,
    badgeColor: item.pinned && item.number === 0 ? 'primary' : 'secondary',
    meta: [{ key: '등록일', value: formatDate(item.publishedAt) }],
    tags: item.hasAttachment ? ['첨부파일 있음'] : undefined,
  }))
);

const caption = computed(
  () =>
    `${props.title} 목록으로 번호, ${hasCategories.value ? '분류, ' : ''}제목, 등록일로 구성되어 있다.`
);

/** 검색 조건 설명 ("채용" 분류 · "안내" 검색 결과) */
const conditionText = computed(() =>
  [props.category && `"${props.category}" 분류`, props.query && `"${props.query}" 검색`]
    .filter(Boolean)
    .join(' · ')
);

const emptyText = computed(() =>
  conditionText.value ? `${conditionText.value} 결과가 없습니다.` : '등록된 게시글이 없습니다.'
);
</script>

<template>
  <section class="cms-board">
    <h1 class="cms-page-title">{{ title }}</h1>

    <form class="cms-board-search" method="get" :action="searchAction" role="search">
      <FormField v-if="hasCategories" label="분류" class="cms-board-search-category">
        <Select name="category" :model-value="category" :options="categoryOptions" size="medium" />
      </FormField>
      <FormField label="제목 검색" class="cms-board-search-field">
        <Input name="q" :model-value="query" size="medium" maxlength="100" />
      </FormField>
      <Button type="submit" size="medium" variant="secondary">검색</Button>
    </form>

    <p class="cms-board-total">
      <template v-if="conditionText">{{ conditionText }} 결과 </template>총
      <strong>{{ result.total }}</strong>건
    </p>

    <CardList
      v-if="isGallery"
      :items="cards"
      :label="`${title} 목록`"
      :empty-text="emptyText"
    />

    <!-- 상단고정 글은 맨 위와 원래 자리에 두 번 나오므로 번호와 함께 key를 만든다 -->
    <Table
      v-else
      :caption="caption"
      :columns="columns"
      :rows="rows"
      :row-key="(row) => `${row.number}-${row.id}`"
      :empty-text="emptyText"
    >
      <template #cell-number="{ row }">
        <Badge v-if="row.pinned && row.number === 0" variant="bg" color="primary" size="small">공지</Badge>
        <template v-else>{{ row.number }}</template>
      </template>
      <template #cell-title="{ row }">
        <a :href="detailHref(row.id as number)">{{ row.title }}</a>
        <span v-if="row.hasAttachment" class="cms-board-attach">첨부파일 있음</span>
      </template>
    </Table>

    <Pagination
      v-if="result.total > 0"
      :model-value="result.page"
      :total-pages="result.totalPages"
      :get-href="pageHref"
      :label="`${title} 페이지 이동`"
    />
  </section>
</template>
