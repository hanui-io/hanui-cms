<script setup lang="ts">
/** M11 계정 목록 (기관 관리자) — 아이디·이름·역할·상태·마지막 로그인. 발급·편집으로 이동한다 */
import { computed, onMounted, ref } from 'vue';
import { Badge, Button, Spinner, Table } from '@hanui/vue';
import type { TableColumn, TableRow } from '@hanui/vue';
import type { AdminAccount, AdminRole } from '@hanui-cms/api';
import { ROLE_LABEL, adminApi, useAuth } from '../../composables/useAuth';
import { adminHref } from '../../config';

const auth = useAuth();
const accounts = ref<AdminAccount[] | null>(null);
const failed = ref(false);

onMounted(async () => {
  try {
    accounts.value = await adminApi.listAccounts();
  } catch {
    failed.value = true;
  }
});

const columns: TableColumn[] = [
  { key: 'username', label: '아이디', width: '16rem' },
  { key: 'name', label: '이름', rowHeader: true },
  { key: 'role', label: '역할', width: '14rem' },
  { key: 'status', label: '상태', width: '20rem' },
  { key: 'lastLoginAt', label: '마지막 로그인', width: '14rem' },
];
const rows = computed<TableRow[]>(() =>
  (accounts.value ?? []).map((a) => ({
    ...a,
    role: ROLE_LABEL[a.role as AdminRole],
    lastLoginAt: a.lastLoginAt ? a.lastLoginAt.slice(0, 10) : '없음',
  }))
);
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">계정 목록</h1>
      <Button :href="adminHref('/users/new')" size="medium">계정 발급</Button>
    </div>
    <p class="admin-users-desc">
      관리자 화면을 쓰는 계정입니다. 계정은 삭제하지 않고 비활성화합니다. 기존 비밀번호는 볼 수 없으며, 잊었으면 편집 화면에서 초기화합니다.
    </p>

    <p v-if="failed" class="admin-alert" role="alert">계정 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
    <Spinner v-else-if="!accounts" label="계정 목록을 불러오는 중" />
    <Table
      v-else
      caption="계정 목록으로 아이디, 이름, 역할, 상태, 마지막 로그인으로 구성되어 있다."
      :columns="columns"
      :rows="rows"
      row-key="id"
      empty-text="발급한 계정이 없습니다."
    >
      <template #cell-name="{ row }">
        <a :href="adminHref(`/users/${row.id}`)">{{ row.name }}</a>
        <span v-if="row.id === auth.user.value?.id" class="admin-users-me">(나)</span>
      </template>
      <template #cell-status="{ row }">
        <Badge variant="bg-light" :color="row.active ? 'success' : 'gray'">{{ row.active ? '사용 중' : '사용 중지' }}</Badge>
        <span v-if="row.mustChangePassword" class="admin-users-note">임시 비밀번호 변경 전</span>
      </template>
    </Table>
  </div>
</template>

<style scoped>
.admin-users-desc {
  margin-bottom: var(--krds-gap-7);
  color: var(--krds-light-color-text-subtle);
}
.admin-users-me {
  margin-left: var(--krds-gap-2);
  color: var(--krds-light-color-text-subtle);
}
.admin-users-note {
  display: block;
  margin-top: var(--krds-gap-1);
  font-size: var(--krds-pc-font-size-body-small);
  color: var(--krds-light-color-text-warning);
}
</style>
