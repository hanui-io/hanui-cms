<script setup lang="ts">
import { Button } from '@hanui/vue';
import { adminHref } from '../config';
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">권한이 없습니다</h1>
    </div>
    <p>이 메뉴는 기관 관리자만 사용할 수 있습니다. 필요하면 기관 관리자에게 요청하세요.</p>
    <p class="admin-back"><Button :href="adminHref('/')" variant="secondary" size="medium">대시보드로</Button></p>
  </div>
</template>

<style scoped>
.admin-back {
  margin-top: var(--krds-gap-7);
}
</style>
