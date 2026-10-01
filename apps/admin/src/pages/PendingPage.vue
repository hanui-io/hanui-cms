<script setup lang="ts">
/** 아직 만들지 않은 메뉴 — v1 1차에서 차례로 구현한다 (docs/project-notes/v1-roadmap.md) */
import { useRoute } from 'vue-router';

const route = useRoute();
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">{{ route.meta.title }}</h1>
    </div>
    <p>이 메뉴는 준비 중입니다. v1 1차 범위에서 차례로 구현합니다.</p>
  </div>
</template>
