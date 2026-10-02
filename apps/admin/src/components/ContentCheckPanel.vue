<script setup lang="ts">
/**
 * 게시 전 검사 패널 — 게시글·고정 페이지 편집이 함께 쓴다.
 * 결과(issues)는 부모가 본문이 바뀔 때마다 다시 계산해 넘긴다. 항목을 누르면 go로 편집기 위치 이동을 요청한다.
 * 검사하기를 누르면 패널로 초점을 옮기고 결과 요약을 상태 영역(role=status)으로 알린다.
 */
import { nextTick, ref } from 'vue';
import { Badge, Button } from '@hanui/vue';
import type { ContentIssue } from '@hanui-cms/api';

const props = defineProps<{ issues: ContentIssue[] }>();
const shown = defineModel<boolean>('shown', { required: true });
const emit = defineEmits<{ go: [issue: ContentIssue]; run: [] }>();

const panelRef = ref<HTMLElement | null>(null);
const status = ref('');

const run = async () => {
  emit('run'); // 부모가 최신 본문으로 다시 계산
  shown.value = true;
  status.value = '';
  await nextTick(); // 부모가 넘긴 결과가 갱신된 뒤에 센다 (이전 건수를 알리지 않게)
  const errorCount = props.issues.filter((i) => i.severity === 'error').length;
  status.value = props.issues.length
    ? `게시 전 검사: 고칠 항목 ${errorCount}건, 권고 ${props.issues.length - errorCount}건`
    : '게시 전 검사: 기계적으로 확인할 수 있는 문제가 없습니다.';
  panelRef.value?.focus();
};
</script>

<template>
  <section ref="panelRef" class="admin-check" aria-labelledby="post-check-title" tabindex="-1">
    <div role="status" class="sr-only">{{ status }}</div>
    <div class="admin-check-head">
      <h2 id="post-check-title" class="admin-check-title">게시 전 검사</h2>
      <Button size="small" variant="secondary" @click="run">검사하기</Button>
    </div>
    <p v-if="!shown" class="admin-check-desc">
      대체텍스트 누락, 제목 셀 없는 표, 제목 단계 건너뜀, 목적을 알 수 없는 링크 문구, 중복 id 등 기계적으로 확인할 수 있는 문제를 찾습니다. 게시할 때도 자동으로 검사합니다.
    </p>
    <template v-else>
      <p v-if="!issues.length" class="admin-check-ok">
        기계적으로 확인할 수 있는 문제가 없습니다. 대체텍스트·링크 문구가 내용에 맞는지는 직접 확인하세요.
      </p>
      <ul v-else class="admin-check-list">
        <li v-for="(issue, i) in issues" :key="`${issue.rule}-${issue.path.join('.')}-${i}`">
          <Badge variant="bg-light" :color="issue.severity === 'error' ? 'danger' : 'warning'" size="small">
            {{ issue.severity === 'error' ? '고칠 항목' : '권고' }}
          </Badge>
          <a href="#post-body" @click.prevent="emit('go', issue)">{{ issue.message }}</a>
        </li>
      </ul>
    </template>
  </section>
</template>
