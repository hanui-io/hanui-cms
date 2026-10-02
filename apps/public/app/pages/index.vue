<script setup lang="ts">
/** P01 홈 — 최근 공지 (F02). 기관 소개·주요 서비스 링크는 관리 콘텐츠가 생기면 추가 */
import { formatDate } from '@hanui-cms/views';

const site = useSite();
setPageTitle('홈');
useHead({ title: site.name });

const api = usePublicApi();
// 공개 목록 1쪽은 상단고정 글을 맨 위에 따로 붙인다(number 0) — 홈 "최근 공지"는 최신순만 보여 중복을 뺀다
const { data: recent, error } = await useAsyncData('home-recent-notices', async () => {
  const result = await api.listPosts('notices', { size: 5 });
  return { ...result, items: result.items.filter((post) => post.number !== 0) };
});
</script>

<template>
  <section class="cms-home">
    <h1 class="cms-page-title">{{ site.name }}</h1>
    <h2 class="cms-home-title">최근 공지</h2>
    <p v-if="error">공지사항을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
    <ul v-else-if="recent?.items.length" class="cms-home-list">
      <li v-for="post in recent.items" :key="post.id">
        <NuxtLink :to="`/board/notices/${post.id}`">{{ post.title }}</NuxtLink>
        <span class="cms-home-date">{{ formatDate(post.publishedAt) }}</span>
      </li>
    </ul>
    <p v-else>등록된 공지사항이 없습니다.</p>
    <NuxtLink to="/board/notices" class="krds-btn medium text">
      공지사항 더보기 <i class="svg-icon ico-angle right" aria-hidden="true"></i>
    </NuxtLink>
  </section>
</template>

<style scoped>
.cms-home-title {
  font-size: var(--krds-pc-font-size-heading-medium);
  font-weight: var(--krds-font-weight-bold);
  margin-bottom: var(--krds-gap-5);
}
.cms-home-list {
  margin-bottom: var(--krds-gap-5);
}
.cms-home-list li {
  display: flex;
  justify-content: space-between;
  gap: var(--krds-gap-5);
  padding: var(--krds-gap-4) 0;
  border-bottom: 0.1rem solid var(--krds-light-color-divider-gray-light);
}
.cms-home-date {
  color: var(--krds-light-color-text-subtle);
  white-space: nowrap;
}
</style>
