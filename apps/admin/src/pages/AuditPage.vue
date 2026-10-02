<script setup lang="ts">
/**
 * M12 변경 기록 (기관 관리자, 조회 전용) — 누가·언제·무엇을·어떻게 했는지. 고치거나 지울 수 없다.
 * 기준: docs/project-notes/first-delivery.md F11, sitemap-and-permissions.md M12
 * 분류·수행자·결과·기간은 주소(query)에 유지한다. 시각은 한국 시간으로 보인다.
 */
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Badge, Button, FormField, Input, Pagination, Select, Spinner, Table } from '@hanui/vue';
import type { TableColumn, TableRow } from '@hanui/vue';
import {
  AUDIT_ACTIONS,
  AUDIT_CATEGORIES,
  type AuditCategory,
  type AuditEvent,
  type PageResult,
} from '@hanui-cms/api';
import { adminApi } from '../composables/useAuth';

const route = useRoute();
const router = useRouter();

const result = ref<PageResult<AuditEvent> | null>(null);
const loading = ref(false);
const failed = ref(false);

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const query = computed(() => ({
  category: str(route.query.category) as AuditCategory | '',
  actor: str(route.query.actor),
  result: str(route.query.result) as AuditEvent['result'] | '',
  from: str(route.query.from),
  to: str(route.query.to),
  page: Math.max(1, Number(route.query.page) || 1),
}));

const form = ref({ category: '', actor: '', result: '', from: '', to: '' });
watch(
  query,
  (v) => (form.value = { category: v.category, actor: v.actor, result: v.result, from: v.from, to: v.to }),
  { immediate: true }
);

const categoryOptions = [
  { value: '', label: '전체' },
  ...(Object.entries(AUDIT_CATEGORIES) as [AuditCategory, string][]).map(([value, label]) => ({ value, label })),
];
const resultOptions = [
  { value: '', label: '전체' },
  { value: 'success', label: '성공' },
  { value: 'failure', label: '실패' },
  { value: 'denied', label: '거부' },
];
const RESULT_BADGE: Record<AuditEvent['result'], { label: string; color: 'success' | 'warning' | 'danger' }> = {
  success: { label: '성공', color: 'success' },
  failure: { label: '실패', color: 'warning' },
  denied: { label: '거부', color: 'danger' },
};

const load = async () => {
  loading.value = true;
  failed.value = false;
  try {
    result.value = await adminApi.listAudit({
      category: query.value.category || undefined,
      actor: query.value.actor || undefined,
      result: query.value.result || undefined,
      from: query.value.from || undefined,
      to: query.value.to || undefined,
      page: query.value.page,
      size: 30,
    });
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
};
watch(query, load, { immediate: true });

const dateError = ref<string | null>(null);
const toQuery = (next: Partial<typeof form.value> & { page?: number }) => {
  const merged = { ...query.value, ...next };
  const q: Record<string, string> = {};
  (['category', 'actor', 'result', 'from', 'to'] as const).forEach((key) => {
    const value = String(merged[key] ?? '').trim();
    if (value) q[key] = value;
  });
  if (merged.page && merged.page > 1) q.page = String(merged.page);
  return q;
};
const search = () => {
  dateError.value = form.value.from && form.value.to && form.value.from > form.value.to ? '시작일이 종료일보다 늦습니다.' : null;
  if (dateError.value) {
    document.getElementById('audit-from')?.focus();
    return;
  }
  router.push({ query: toQuery({ ...form.value, page: 1 }) });
};
const reset = () => {
  dateError.value = null;
  router.push({ query: {} });
};
const goPage = (page: number) => router.push({ query: toQuery({ page }) });

const formatAt = (iso: string) => {
  const parts = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')}`;
};

const columns: TableColumn[] = [
  { key: 'at', label: '시각', width: '17rem' },
  { key: 'actor', label: '수행자', width: '14rem' },
  { key: 'action', label: '행동', rowHeader: true, width: '18rem' },
  { key: 'target', label: '대상' },
  { key: 'result', label: '결과', width: '8rem' },
];
const rows = computed<TableRow[]>(() =>
  (result.value?.items ?? []).map((e) => ({
    id: e.id,
    at: formatAt(e.at),
    actor: e.actor ? (e.actor.name ? `${e.actor.name} (${e.actor.username})` : `${e.actor.username} (입력한 아이디)`) : '알 수 없음',
    action: AUDIT_ACTIONS[e.action]?.label ?? e.action,
    target: e.target?.label ?? '',
    detail: e.detail ?? '',
    result: e.result,
  }))
);
const filtered = computed(() => Object.values(toQuery({})).some(Boolean));
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">변경 기록</h1>
    </div>
    <p class="admin-audit-desc">
      로그인, 계정·권한 변경, 콘텐츠 게시·수정·휴지통·복원, 설정 변경, 권한 없는 요청을 기록합니다. 비밀번호와 인증 정보는 기록하지 않으며, 기록은 고치거나 지울 수 없습니다.
    </p>

    <form class="admin-filter admin-audit-filter" role="search" aria-label="변경 기록 찾기" @submit.prevent="search">
      <FormField label="분류" class="admin-filter-select">
        <Select v-model="form.category" :options="categoryOptions" size="medium" />
      </FormField>
      <FormField label="수행자 (아이디 또는 이름)" class="admin-filter-text">
        <Input v-model="form.actor" size="medium" />
      </FormField>
      <FormField label="결과" class="admin-filter-select">
        <Select v-model="form.result" :options="resultOptions" size="medium" />
      </FormField>
      <FormField
        id="audit-from"
        label="시작일"
        :status="dateError ? 'error' : undefined"
        :message="dateError ?? undefined"
        class="admin-filter-date"
      >
        <!-- 라이브러리에 날짜 선택(KRDS date picker)이 아직 없어 기본 날짜 입력을 KRDS 입력 모양으로 쓴다 -->
        <input
          id="audit-from"
          v-model="form.from"
          type="date"
          class="krds-input medium"
          :aria-invalid="dateError ? 'true' : undefined"
          :aria-describedby="dateError ? 'audit-from-message' : undefined"
        />
      </FormField>
      <FormField id="audit-to" label="종료일" class="admin-filter-date">
        <input id="audit-to" v-model="form.to" type="date" class="krds-input medium" />
      </FormField>
      <span class="admin-audit-buttons">
        <Button type="submit" size="medium" variant="secondary">검색</Button>
        <Button v-if="filtered" size="medium" variant="tertiary" @click="reset">조건 지우기</Button>
      </span>
    </form>

    <div role="status" class="admin-list-status">
      <span v-if="loading && result" class="sr-only">기록을 새로 불러오는 중</span>
    </div>
    <p v-if="failed" class="admin-alert" role="alert">변경 기록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
    <Spinner v-else-if="!result" label="변경 기록을 불러오는 중" />
    <template v-else>
      <p class="admin-total">총 <strong>{{ result.total }}</strong>건 (최신순)</p>
      <Table
        caption="변경 기록 목록으로 시각, 수행자, 행동, 대상, 결과로 구성되어 있다."
        :columns="columns"
        :rows="rows"
        row-key="id"
        :empty-text="filtered ? '조건에 맞는 기록이 없습니다.' : '기록이 없습니다.'"
      >
        <template #cell-target="{ row }">
          <span>{{ row.target || '—' }}</span>
          <span v-if="row.detail" class="admin-audit-detail">{{ row.detail }}</span>
        </template>
        <template #cell-result="{ row }">
          <Badge variant="bg-light" :color="RESULT_BADGE[row.result as AuditEvent['result']].color" size="small">
            {{ RESULT_BADGE[row.result as AuditEvent['result']].label }}
          </Badge>
        </template>
      </Table>
      <Pagination
        v-if="result.total > 0"
        :model-value="result.page"
        :total-pages="result.totalPages"
        label="변경 기록 페이지 이동"
        @update:model-value="goPage"
      />
    </template>
  </div>
</template>

<style scoped>
.admin-audit-desc {
  margin-bottom: var(--krds-gap-7);
  color: var(--krds-light-color-text-subtle);
}
.admin-audit-filter {
  flex-wrap: wrap;
  /* 날짜 오류 문구가 생겨도 입력칸 줄이 흔들리지 않게 위쪽에 맞춘다 */
  align-items: flex-start;
}
.admin-filter-date {
  width: 17rem;
}
.admin-audit-buttons {
  display: flex;
  gap: var(--krds-gap-2);
  /* 레이블 높이만큼 내려 입력칸과 같은 줄에 둔다 */
  margin-top: 3.35rem;
}
.admin-total {
  margin-bottom: var(--krds-gap-5);
}
.admin-audit-detail {
  display: block;
  margin-top: var(--krds-gap-1);
  font-size: var(--krds-pc-font-size-body-small);
  color: var(--krds-light-color-text-subtle);
}
</style>
