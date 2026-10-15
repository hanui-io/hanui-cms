<script setup lang="ts">
/**
 * 환경설정 > 본문 CSS (기관 관리자) — 지금 본문 CSS 보기·파일 빼기·비우기·되돌리기. 올리기는 내용관리 > 파일 올리기(한 곳).
 * 모든 선택자를 본문(.cms-post-body) 안으로 가두므로 헤더·주메뉴·사이드 메뉴·푸터(KRDS 틀)는 바뀌지 않는다.
 * 이전 버전 10개를 남겨 되돌릴 수 있다. 기준: docs/publishing-guide.md §5
 */
import { onMounted, ref } from 'vue';
import { Button, Spinner } from '@hanui/vue';
import { ApiError, type AdminSiteCss } from '@hanui-cms/api';
import { adminApi } from '../composables/useAuth';
import { applySiteCssLink } from '../composables/siteCssLink';
import { useFlash } from '../composables/useFlash';
import { PUBLIC_SITE, adminHref } from '../config';

const flash = useFlash();
const state = ref<AdminSiteCss | null>(null);
const loadError = ref('');
const failure = ref('');
const busy = ref(false);

const load = async () => {
  try {
    state.value = await adminApi.getSiteCss();
    loadError.value = '';
  } catch {
    loadError.value = '본문 CSS 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
  }
};
onMounted(load);

const formatTime = (iso: string) => new Date(iso).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });

// ---- 되돌리기·비우기
const run = async (action: () => Promise<AdminSiteCss>, done: string) => {
  failure.value = '';
  busy.value = true;
  try {
    state.value = await action();
    applySiteCssLink(state.value.url);
    flash.show(done);
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) await load();
    failure.value = error instanceof ApiError ? error.message : '바꾸지 못했습니다. 잠시 후 다시 시도해 주세요.';
  } finally {
    busy.value = false;
  }
};
const restore = (target: number) => {
  if (!state.value || !window.confirm(`v${target}의 본문 CSS로 되돌릴까요? 지금 것은 이전 버전에 남습니다.`)) return;
  void run(() => adminApi.restoreSiteCss(target, state.value!.version), `v${target}의 본문 CSS로 되돌렸습니다.`);
};
/** 파일 하나 빼기 — 나머지는 그대로, 그 파일만 쓰던 이미지 짝은 서버가 정리 */
const removeFile = (name: string) => {
  if (!state.value || !window.confirm(`${name}을(를) 본문 CSS에서 뺄까요? 이전 버전에서 되돌릴 수 있습니다.`)) return;
  const { remBase, textBase, wrapper, files, assets } = state.value;
  void run(
    () => adminApi.saveSiteCss({ sources: files.filter((f) => f.name !== name), remBase, textBase, wrapper, assets, version: state.value!.version }),
    `${name}을(를) 뺐습니다.`
  );
};
const clear = () => {
  if (!state.value || !window.confirm('본문 CSS를 비울까요? 본문이 KRDS 기본 모양으로 보입니다. 이전 버전에서 되돌릴 수 있습니다.')) return;
  const { remBase, wrapper } = state.value;
  void run(() => adminApi.saveSiteCss({ sources: [], remBase, wrapper, assets: {}, version: state.value!.version }), '본문 CSS를 비웠습니다.');
};
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">본문 CSS</h1>
    </div>
    <p class="admin-page-desc">
      퍼블리싱 원본 CSS를 올리면 공개 사이트와 관리자 미리보기의 <strong>본문</strong>에 바로 적용됩니다(빌드·배포 필요 없음).
      모든 선택자를 본문 안으로 가두므로 헤더·주메뉴·사이드 메뉴·푸터의 KRDS 틀은 바뀌지 않습니다. rem은 px로, 이미지 경로는 함께 올린 이미지로 바꿉니다.
    </p>

    <Spinner v-if="!state && !loadError" label="본문 CSS 정보를 불러오는 중" />
    <p v-else-if="loadError" class="admin-alert" role="alert">{{ loadError }}</p>
    <template v-else-if="state">
      <p v-if="failure" class="admin-alert" role="alert">{{ failure }}</p>

      <section class="admin-css-section" aria-labelledby="css-current">
        <h2 id="css-current" class="admin-css-title">지금 본문 CSS</h2>
        <template v-if="state.sources.length">
          <dl class="admin-css-meta">
            <div>
              <dt>파일</dt>
              <dd>
                <ul class="admin-css-files">
                  <li v-for="f in state.sources" :key="f">
                    <code>{{ f }}</code>
                    <Button size="small" variant="tertiary" :disabled="busy" @click="removeFile(f)">빼기<span class="sr-only"> {{ f }}</span></Button>
                  </li>
                </ul>
              </dd>
            </div>
            <div><dt>규칙</dt><dd>{{ state.rules }}개 (rem 기준 {{ state.remBase }}px<template v-if="state.textBase && state.textBase !== state.remBase"> → 본문 글자 {{ state.textBase }}px</template><template v-if="state.wrapper">, 감싸개 <code>{{ state.wrapper }}</code></template>)</dd></div>
            <div><dt>올린 사람</dt><dd>{{ state.updatedBy }} · {{ formatTime(state.updatedAt) }} (v{{ state.version }})</dd></div>
          </dl>
          <p v-if="state.missingImages.length" class="admin-css-warn">
            짝을 찾지 못한 이미지 {{ state.missingImages.length }}개: <code>{{ state.missingImages.join(', ') }}</code> — 이미지 폴더까지 들어 있는 폴더로 다시 올리세요.
          </p>
          <div class="admin-css-actions">
            <a :href="state.url" target="_blank" rel="noopener noreferrer" class="admin-css-link">변환된 CSS 보기<span class="sr-only"> (새 창)</span></a>
            <a :href="PUBLIC_SITE" target="_blank" rel="noopener noreferrer" class="admin-css-link">공개 사이트 열기<span class="sr-only"> (새 창)</span></a>
            <Button size="small" variant="tertiary" :disabled="busy" @click="clear">비우기</Button>
          </div>
        </template>
        <p v-else class="admin-css-empty">올린 본문 CSS가 없습니다. 본문은 KRDS 기본 모양으로 보입니다.</p>
      </section>

      <section class="admin-css-section" aria-labelledby="css-upload">
        <h2 id="css-upload" class="admin-css-title">올리기·바꾸기</h2>
        <p class="admin-css-hint">
          CSS도 HTML·이미지와 같이 <strong>내용관리 &gt; 파일 올리기</strong>에서 올립니다. 고친 CSS 파일만 골라도 같은 이름 파일만 바뀌고 나머지는 그대로입니다.
          터미널: <code>pnpm cms:upload &lt;폴더&gt;</code>
        </p>
        <div class="admin-css-actions">
          <Button :href="adminHref('/pages/import')" size="medium">파일 올리기로 가기</Button>
        </div>
      </section>

      <section v-if="state.history.length" class="admin-css-section" aria-labelledby="css-history">
        <h2 id="css-history" class="admin-css-title">이전 버전</h2>
        <ul class="admin-css-history">
          <li v-for="item in state.history" :key="item.version">
            <span>
              <strong>v{{ item.version }}</strong> · {{ item.sources.length ? item.sources.join(', ') : '(비어 있음)' }} · 규칙 {{ item.rules }}개 ·
              {{ item.updatedBy }} · {{ formatTime(item.updatedAt) }}
            </span>
            <Button size="small" variant="secondary" :disabled="busy" @click="restore(item.version)">
              되돌리기<span class="sr-only"> v{{ item.version }}</span>
            </Button>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>

<style scoped>
.admin-page-desc {
  margin-bottom: var(--krds-gap-7);
  color: var(--krds-light-color-text-subtle);
}
.admin-css-section {
  margin-bottom: var(--krds-gap-7);
  padding: var(--krds-padding-6);
  border: 0.1rem solid var(--krds-light-color-divider-gray-light);
  border-radius: var(--krds-radius-medium3);
}
.admin-css-title {
  margin-bottom: var(--krds-gap-3);
  font-size: var(--krds-pc-font-size-heading-xsmall);
  font-weight: var(--krds-font-weight-bold);
}
.admin-css-meta div {
  display: flex;
  gap: var(--krds-gap-3);
  margin-bottom: var(--krds-gap-1);
}
.admin-css-meta dt {
  min-width: 7rem;
  font-weight: var(--krds-font-weight-bold);
}
.admin-css-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--krds-gap-3);
  margin-top: var(--krds-gap-3);
}
.admin-css-link {
  color: var(--krds-light-color-text-primary);
  text-decoration: underline;
}
.admin-css-hint,
.admin-css-empty {
  color: var(--krds-light-color-text-subtle);
}
.admin-css-warn {
  margin-top: var(--krds-gap-2);
  color: var(--krds-light-color-text-danger);
}
.admin-css-status {
  margin: var(--krds-gap-3) 0;
  font-weight: var(--krds-font-weight-bold);
}
.admin-css-files li {
  display: flex;
  align-items: center;
  gap: var(--krds-gap-2);
}
.admin-css-history li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--krds-gap-3);
  padding: var(--krds-gap-2) 0;
  border-bottom: 0.1rem solid var(--krds-light-color-divider-gray-light);
}
</style>
