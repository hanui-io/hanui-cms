<script setup lang="ts">
/**
 * 게시 전 검사 패널 — 게시글·고정 페이지 편집이 함께 쓴다.
 * 결과(issues)는 부모가 본문이 바뀔 때마다 다시 계산해 넘긴다. 항목을 누르면 go로 편집기 위치 이동을 요청한다.
 * 검사하기를 누르면 패널로 초점을 옮기고 결과 요약을 상태 영역(role=status)으로 알린다.
 * 같은 종류가 여러 개면 한 줄로 묶고 펼치면 항목별로 이동할 수 있다(issueGroups).
 * 업로드하지 않은 외부 이미지가 있으면 "외부 이미지 가져오기"로 한 번에 업로드 파일로 바꾼다(importImages — 부모가 본문을 바꾼다).
 */
import { computed, nextTick, ref } from 'vue';
import { Badge, Button } from '@hanui/vue';
import type { ContentIssue } from '@hanui-cms/api';
import { groupIssues } from '../composables/issueGroups';
import type { ImageImportResult } from '../composables/imageImport';

const props = defineProps<{
  issues: ContentIssue[];
  /** 외부 이미지 가져오기 — 부모가 본문을 바꾸고 결과를 돌려준다 */
  importImages?: (onProgress: (done: number, total: number) => void) => Promise<ImageImportResult>;
}>();
const groups = computed(() => groupIssues(props.issues));
const externalCount = computed(() => props.issues.filter((i) => i.rule === 'image-external').length);

// ---- 외부 이미지 가져오기
const importing = ref(false);
const progress = ref('');
const importResult = ref<ImageImportResult | null>(null);
const resultRef = ref<HTMLElement | null>(null);
const importDetail = computed(() => {
  const r = importResult.value;
  if (!r) return '';
  return [r.failed.length ? `${r.failed.length}개는 가져오지 못했습니다.` : '', r.imported ? '본문 주소를 바꿨으니 저장하세요.' : '']
    .filter(Boolean)
    .map((t) => ` ${t}`)
    .join('');
});
const runImport = async () => {
  if (!props.importImages || importing.value) return;
  importing.value = true;
  importResult.value = null;
  try {
    importResult.value = await props.importImages((done, total) => {
      progress.value = `외부 이미지 가져오는 중 ${done}/${total}`;
    });
  } finally {
    importing.value = false;
    progress.value = '';
  }
  // 결과로 초점을 옮긴다 (버튼이 사라질 수 있다)
  await nextTick();
  resultRef.value?.focus();
};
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
      <p v-if="!issues.length && !importResult" class="admin-check-ok">
        기계적으로 확인할 수 있는 문제가 없습니다. 대체텍스트·링크 문구가 내용에 맞는지는 직접 확인하세요.
      </p>
      <div v-if="importImages && (externalCount || importResult)" class="admin-check-import">
        <Button v-if="externalCount" size="small" variant="primary" :disabled="importing" @click="runImport">
          {{ importing ? progress || '가져오는 중…' : `외부 이미지 ${externalCount}개 가져오기` }}
        </Button>
        <p v-if="externalCount && !importResult" class="admin-check-hint">
          사이트 설정에서 허용한 도메인의 이미지를 내려받아 업로드 파일로 바꿉니다. 대체텍스트는 그대로입니다. 저장해야 반영됩니다.
        </p>
        <div aria-live="polite" class="sr-only">{{ progress }}</div>
        <div v-if="importResult" ref="resultRef" class="admin-check-import-result" tabindex="-1">
          <p><strong>외부 이미지 {{ importResult.imported }}개를 가져왔습니다.</strong>{{ importDetail }}</p>
          <ul v-if="importResult.failed.length" class="admin-check-failed">
            <li v-for="f in importResult.failed" :key="f.src">
              <span class="admin-check-src">{{ f.src }}</span> — {{ f.message }}
            </li>
          </ul>
        </div>
      </div>
      <ul v-if="issues.length" class="admin-check-list">
        <li v-for="(group, gi) in groups" :key="`${group.rule}-${gi}`">
          <Badge variant="bg-light" :color="group.severity === 'error' ? 'danger' : 'warning'" size="small">
            {{ group.severity === 'error' ? '고칠 항목' : '권고' }}
          </Badge>
          <a v-if="!group.grouped" href="#post-body" @click.prevent="emit('go', group.items[0]!)">{{ group.label }}</a>
          <details v-else class="admin-check-group">
            <summary>{{ group.label }}</summary>
            <ol>
              <li v-for="(issue, i) in group.items" :key="`${issue.path.join('.')}-${i}`">
                <a href="#post-body" @click.prevent="emit('go', issue)">{{ issue.message }}</a>
              </li>
            </ol>
          </details>
        </li>
      </ul>
    </template>
  </section>
</template>
