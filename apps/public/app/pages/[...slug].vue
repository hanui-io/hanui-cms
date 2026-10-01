<script setup lang="ts">
/**
 * P02~P04·P08 고정 페이지 — 본문은 @hanui-cms/views PageView (관리자 미리보기와 공유)
 * 페이지는 라우트 미들웨어(page.global)가 렌더링 전에 받아 둔다 (없거나 게시 중이 아니면 404).
 */
import { PageView } from '@hanui-cms/views';

const route = useRoute();
const site = useSite();
const config = useRuntimeConfig();

const path = route.path.replace(/^\/+|\/+$/g, '');
const page = useStaticPage(path);

if (page.value) {
  setPageTitle(page.value.title);
  const description = page.value.bodyHtml
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  useSeoMeta({
    description,
    ogType: 'website',
    ogTitle: page.value.title,
    ogDescription: description,
    ogSiteName: site.name,
    ogUrl: `${config.public.siteUrl}/${path}`,
  });
}
</script>

<template>
  <PageView v-if="page" :page="page" />
</template>
