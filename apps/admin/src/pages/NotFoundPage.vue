<script setup lang="ts">
import { Button } from '@hanui/vue';
import { adminHref } from '../config';
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">페이지를 찾을 수 없습니다</h1>
    </div>
    <p>주소가 바뀌었거나 없는 화면입니다.</p>
    <p class="admin-back"><Button :href="adminHref('/')" variant="secondary" size="medium">대시보드로</Button></p>
  </div>
</template>

<style scoped>
.admin-back {
  margin-top: var(--krds-gap-7);
}
</style>
