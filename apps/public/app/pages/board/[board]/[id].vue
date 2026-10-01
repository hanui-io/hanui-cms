<script setup lang="ts">
/**
 * P06 공지 상세 / P07 자료실 상세 — 본문은 @hanui-cms/views NoticeDetailView (관리자 미리보기 M06과 공유)
 * 게시판·글은 라우트 미들웨어(board.global)가 렌더링 전에 받아 둔다 (없는 게시판·글·오류는 미들웨어에서 404/500).
 */
import { NoticeDetailView } from '@hanui-cms/views';

const board = useBoard();
const route = useRoute();
const site = useSite();
const config = useRuntimeConfig();

const id = Number(route.params.id);
const post = usePostDetail(board.key, id);

// 목록 복귀 시 검색어·페이지 유지
const listHref = computed(() => {
  const params = new URLSearchParams();
  if (typeof route.query.category === 'string' && route.query.category) params.set('category', route.query.category);
  if (typeof route.query.q === 'string' && route.query.q) params.set('q', route.query.q);
  if (typeof route.query.page === 'string' && route.query.page) params.set('page', route.query.page);
  const qs = params.toString();
  return `${board.basePath}${qs ? `?${qs}` : ''}`;
});

if (post.value) {
  setPageTitle(post.value.title);
  // 링크 미리보기(카카오톡 등)·검색엔진용 — SSR로 서버 HTML에 들어간다
  const description = post.value.bodyHtml
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  useSeoMeta({
    description,
    ogType: 'article',
    ogTitle: post.value.title,
    ogDescription: description,
    ogSiteName: site.name,
    ogUrl: `${config.public.siteUrl}${board.basePath}/${id}`,
  });
}
</script>

<template>
  <NoticeDetailView v-if="post" :post="post" :list-href="listHref" />
</template>
