<script setup lang="ts">
const layout = useThemeLayout();
// 사이트 본문 CSS — 관리자가 올린 CSS(본문 범위로 바뀐 것). 주소에 버전이 있어 새로 올리면 바로 바뀐다
// tagPriority low: KRDS·views CSS 뒤에 붙어야 같은 선택자 세기에서 원본 디자인이 이긴다 (기본값이면 맨 앞에 붙음)
const info = useSiteInfo();
useHead(() => ({
  link: info.value?.siteCssUrl ? [{ rel: 'stylesheet', href: info.value.siteCssUrl, key: 'site-css', tagPriority: 'low' as const }] : [],
}));
</script>

<template>
  <NuxtLayout :name="layout">
    <NuxtPage />
  </NuxtLayout>
</template>
