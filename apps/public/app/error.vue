<script setup lang="ts">
/** 공통 오류 화면 (P10 — 없는 페이지·서버 오류). 레이아웃(헤더·메뉴)을 유지해 다른 곳으로 이동할 수 있게 한다 */
import type { NuxtError } from '#app';

const props = defineProps<{ error: NuxtError }>();
const is404 = computed(() => props.error.statusCode === 404);
const site = useSite();

const layout = useThemeLayout();
useHead({ title: `${is404.value ? '페이지를 찾을 수 없습니다' : '오류가 발생했습니다'} | ${site.name}` });
</script>

<template>
  <NuxtLayout :name="layout">
    <section class="cms-error">
      <h1 class="cms-page-title">
        {{ is404 ? '페이지를 찾을 수 없습니다' : '오류가 발생했습니다' }}
      </h1>
      <p>
        {{
          is404
            ? '주소가 바뀌었거나 삭제된 페이지입니다. 주소를 확인하거나 아래에서 홈·사이트맵으로 이동하세요.'
            : '잠시 후 다시 시도해 주세요. 문제가 계속되면 기관 대표전화로 문의해 주세요.'
        }}
      </p>
      <p class="cms-error-actions">
        <a href="/" class="krds-btn medium secondary">홈으로</a>
        <a v-if="is404" href="/sitemap" class="krds-btn medium tertiary">사이트맵</a>
      </p>
    </section>
  </NuxtLayout>
</template>

<style scoped>
.cms-error-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--krds-gap-3);
  margin-top: var(--krds-gap-7);
}
</style>
