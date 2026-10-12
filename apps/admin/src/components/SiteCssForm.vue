<script setup lang="ts">
/**
 * 원본 CSS 올리기 폼 — 내용관리 > 파일 올리기의 CSS 단계.
 * 고른 CSS 중 본문에 쓸 것을 고르고 rem 기준·본문 감싸개를 확인한 뒤 올린다. 같은 이름 CSS만 바꾸고 나머지는 그대로 둔다.
 * 변환 결과(규칙 수·빠진 이미지·뺀 것)를 올리기 전에 보여 준다. 저장할 때 서버가 같은 규칙으로 다시 바꾼다.
 */
import { computed, ref, watch } from 'vue';
import { Button, FormField, Input } from '@hanui/vue';
import { ApiError, type AdminSiteCss } from '@hanui-cms/api';
import { SITE_CSS_MAX_BYTES, SITE_CSS_MAX_FILES, SITE_CSS_REM_RANGE, SITE_CSS_TEXT_BASE, SITE_CSS_WRAPPER_PATTERN, type SiteCssSource } from '@hanui-cms/api/site-css';
import { adminApi } from '../composables/useAuth';
import { guessOptions, mergeSources, pickCssFiles, previewSiteCss, readSources, saveSiteCss, type CssPick } from '../composables/siteCss';
import { applySiteCssLink } from '../composables/siteCssLink';
import type { SiteImage } from '@hanui-cms/api';

const props = defineProps<{
  /** 고른 파일 전체 (폴더째 골랐으면 상대 경로) */
  entries: { file: File; path: string }[];
  /** 입력 id 앞부분 (한 화면에 둘 이상일 때 겹치지 않게) */
  idPrefix?: string;
  /** 사이트에 이미 있는 이미지 (파일 이름 → 파일) — 같은 이름이면 새로 올리지 않는다 */
  siteImages: Map<string, SiteImage[]>;
}>();
const emit = defineEmits<{ saved: [result: AdminSiteCss, failedImages: string[]] }>();

const id = (name: string) => `${props.idPrefix ?? 'site-css'}-${name}`;
// 올릴 수 있는 이미지 형식만 (svg는 파일 규칙상 올리지 않음 → 빠진 이미지로 알림)
const IMAGE_EXT = /\.(png|jpe?g|gif|webp)$/i;

const current = ref<AdminSiteCss | null>(null);
const currentReady = adminApi
  .getSiteCss()
  .then((c) => (current.value = c))
  .catch(() => null);

const picks = ref<CssPick[]>([]);
const images = computed(() => props.entries.filter((e) => IMAGE_EXT.test(e.path)).map((e) => e.file));
const sources = ref<SiteCssSource[]>([]);
const remText = ref('16');
/** 바꿀 본문 글자 크기 — 오래된 원본(15px 등)을 KRDS 본문 17px로 키운다 */
const textText = ref(String(SITE_CSS_TEXT_BASE));
const wrapper = ref('');
const guessedRem = ref<number | null>(null);
const busy = ref(false);
const progress = ref('');
const failure = ref('');

const refreshSources = async () => {
  sources.value = await readSources(picks.value);
};
let pickToken = 0;
watch(
  () => props.entries,
  async (entries) => {
    // 빨리 다시 고르면 앞서 읽던 결과가 뒤늦게 덮어쓰지 않게
    const token = ++pickToken;
    picks.value = pickCssFiles(entries);
    const all = await readSources(picks.value.map((p) => ({ ...p, on: true })));
    await currentReady;
    if (token !== pickToken) return;
    await refreshSources();
    // 추정은 끈 CSS까지 본다 — rem 기준(html 글자 크기)은 보통 reset·common CSS에 있다
    const guess = guessOptions(all);
    guessedRem.value = guess.remBase;
    // 못 찾으면 지금 본문 CSS의 값(일부 파일만 다시 올리는 경우)
    const base = current.value?.sources.length ? current.value : null;
    remText.value = String(guess.remBase ?? base?.remBase ?? 16);
    textText.value = String(base?.textBase ?? SITE_CSS_TEXT_BASE);
    wrapper.value = guess.wrapper || base?.wrapper || '';
    failure.value = '';
  },
  { immediate: true }
);
const toggle = async (pick: CssPick, on: boolean) => {
  pick.on = on;
  await refreshSources();
};

const remBase = computed(() => Number(remText.value));
const remError = computed(() =>
  remBase.value >= SITE_CSS_REM_RANGE[0] && remBase.value <= SITE_CSS_REM_RANGE[1] ? '' : `${SITE_CSS_REM_RANGE[0]}~${SITE_CSS_REM_RANGE[1]} 사이 숫자로 넣으세요.`
);
const textBase = computed(() => Number(textText.value));
const textError = computed(() =>
  textBase.value >= SITE_CSS_REM_RANGE[0] && textBase.value <= SITE_CSS_REM_RANGE[1] ? '' : `${SITE_CSS_REM_RANGE[0]}~${SITE_CSS_REM_RANGE[1]} 사이 숫자로 넣으세요.`
);
const wrapperError = computed(() => (!wrapper.value.trim() || SITE_CSS_WRAPPER_PATTERN.test(wrapper.value.trim()) ? '' : '.contents나 #content처럼 클래스·id 하나로 넣으세요.'));
/** 지금 본문 CSS와 합친 결과 — 같은 이름은 바꾸고 나머지는 그대로 */
const merged = computed(() => mergeSources(current.value?.files ?? [], sources.value));
const bytes = computed(() => merged.value.sources.reduce((n, s) => n + new Blob([s.css]).size, 0));
const sizeError = computed(() => {
  const names = sources.value.map((s) => s.name);
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice) return `이름이 같은 CSS(${twice})가 둘 이상 켜져 있습니다. 하나만 켜세요.`;
  if (merged.value.sources.length > SITE_CSS_MAX_FILES) return `CSS는 ${SITE_CSS_MAX_FILES}개까지 올릴 수 있습니다.`;
  if (bytes.value > SITE_CSS_MAX_BYTES) return 'CSS 합계가 1MB를 넘습니다. 본문에 쓰는 CSS만 켜세요.';
  return '';
});
const imageNames = computed(() => [...images.value.map((f) => f.name), ...Object.keys(current.value?.assets ?? {}), ...props.siteImages.keys()]);
const preview = computed(() =>
  remError.value || textError.value || !sources.value.length ? null : previewSiteCss(merged.value.sources, remBase.value, wrapper.value.trim(), imageNames.value, textBase.value)
);
const canSave = computed(() => !!preview.value && !remError.value && !textError.value && !wrapperError.value && !sizeError.value && !!current.value && !busy.value);

const save = async () => {
  if (!canSave.value || !current.value) return;
  busy.value = true;
  failure.value = '';
  try {
    // 이미지를 올리기 전에 다른 관리자가 먼저 바꿨는지 확인 (헛된 업로드를 막는다)
    const latest = await adminApi.getSiteCss();
    if (latest.version !== current.value.version) {
      current.value = latest;
      failure.value = '다른 관리자가 먼저 본문 CSS를 바꿨습니다. 지금 본문 CSS를 확인한 뒤 다시 등록하세요.';
      return;
    }
    const { saved, failed } = await saveSiteCss(
      adminApi,
      { current: latest, picked: sources.value, remBase: remBase.value, textBase: textBase.value, wrapper: wrapper.value.trim(), images: images.value, siteImages: props.siteImages },
      (text) => (progress.value = text)
    );
    applySiteCssLink(saved.url);
    current.value = saved;
    emit('saved', saved, failed);
  } catch (error) {
    failure.value = error instanceof ApiError ? error.message : 'CSS를 올리지 못했습니다. 잠시 후 다시 시도해 주세요.';
    if (error instanceof ApiError && error.status === 409) current.value = await adminApi.getSiteCss().catch(() => current.value);
  } finally {
    busy.value = false;
    progress.value = '';
  }
};
</script>

<template>
  <div class="site-css-form">
    <fieldset class="site-css-files">
      <legend class="site-css-label">본문에 쓸 CSS</legend>
      <p class="site-css-hint">이름순으로 합칩니다(앞 번호로 순서 지정). 초기화(reset)·첫 화면(main)·헤더·푸터·외부 라이브러리 CSS는 기본으로 껐습니다 — 틀은 KRDS가 그립니다.</p>
      <ul>
        <li v-for="pick in picks" :key="pick.path" class="krds-form-check">
          <input :id="id(`file-${pick.path}`)" type="checkbox" :checked="pick.on" :disabled="busy" @change="toggle(pick, ($event.target as HTMLInputElement).checked)" />
          <label :for="id(`file-${pick.path}`)"><code>{{ pick.path }}</code></label>
        </li>
      </ul>
    </fieldset>

    <div class="site-css-options">
      <FormField
        :id="id('rem')"
        label="원본 rem 기준(px)"
        :hint="guessedRem ? `원본 CSS의 html 글자 크기에서 찾았습니다(${guessedRem}px).` : '원본 html 글자 크기를 찾지 못했습니다. 원본 사이트의 html font-size를 넣으세요(모르면 16).'"
        :status="remError ? 'error' : undefined"
        :message="remError"
      >
        <Input v-model="remText" inputmode="decimal" :disabled="busy" />
      </FormField>
      <FormField
        :id="id('text')"
        label="바꿀 본문 글자 크기(px)"
        :hint="`원본 ${remBase || '?'}px 글자를 이 크기로 키웁니다(rem·글자 크기 px를 같은 비율로). KRDS 본문은 ${SITE_CSS_TEXT_BASE}px. 원본 크기 그대로 두려면 원본 rem 기준과 같은 값을 넣으세요.`"
        :status="textError ? 'error' : undefined"
        :message="textError"
      >
        <Input v-model="textText" inputmode="decimal" :disabled="busy" />
      </FormField>
      <FormField
        :id="id('wrapper')"
        label="원본 본문 감싸개"
        hint="원본에서 본문을 감싼 요소(예: .contents). 파일 올리기가 가져오는 본문 영역과 같은 것. 없으면 비웁니다."
        :status="wrapperError ? 'error' : undefined"
        :message="wrapperError"
      >
        <Input v-model="wrapper" :disabled="busy" />
      </FormField>
    </div>

    <div v-if="preview" class="site-css-preview" aria-live="polite">
      <p>
        <template v-if="current?.sources.length">
        바꿈 {{ merged.replaced.length ? merged.replaced.join(', ') : '없음' }} · 새로 {{ merged.added.length ? merged.added.join(', ') : '없음' }} · 그대로
        {{ merged.kept.length ? merged.kept.join(', ') : '없음' }}<br />
      </template>
      합친 규칙 <strong>{{ preview.rules }}개</strong>를 본문 범위로 바꿉니다 · rem→px {{ preview.rem }}곳<template v-if="preview.scaled"> · 글자 크기 px 키움 {{ preview.scaled }}곳</template> · CSS 이미지 {{ preview.images.length - preview.missingImages.length }}/{{ preview.images.length }}개 짝 맞음
      </p>
      <p v-if="preview.missingImages.length" class="site-css-warn">
        고른 파일에 없는 이미지 {{ preview.missingImages.length }}개 — 이 이미지를 쓰는 배경은 빠집니다. 이미지 폴더까지 들어 있는 상위 폴더를 고르세요:
        <code>{{ preview.missingImages.slice(0, 8).join(', ') }}</code><template v-if="preview.missingImages.length > 8"> 외 {{ preview.missingImages.length - 8 }}개</template>
      </p>
      <p v-if="preview.removed.length" class="site-css-hint">뺀 것: {{ preview.removed.join(', ') }} (외부 주소 이미지·글꼴·스크립트 실행 속성은 쓰지 않습니다)</p>
    </div>
    <p v-else-if="!sources.length" class="site-css-hint">켠 CSS가 없습니다.</p>
    <p v-if="sizeError" class="admin-alert" role="alert">{{ sizeError }}</p>
    <p v-if="current?.sources.length" class="site-css-hint">
      같은 이름 CSS만 바꾸고 나머지는 그대로 둡니다. 파일을 빼거나 이전 버전으로 되돌리려면 환경설정 &gt; 본문 CSS.
    </p>
    <p v-if="failure" class="admin-alert" role="alert">{{ failure }}</p>

    <div class="site-css-actions">
      <Button size="medium" :disabled="!canSave" @click="save">{{ busy ? progress || '올리는 중…' : '본문 CSS로 등록' }}</Button>
    </div>
  </div>
</template>

<style scoped>
.site-css-form {
  display: flex;
  flex-direction: column;
  gap: var(--krds-gap-4);
}
.site-css-files {
  border: 0;
  margin: 0;
  padding: 0;
}
.site-css-files ul {
  display: flex;
  flex-wrap: wrap;
  gap: var(--krds-gap-2) var(--krds-gap-5);
  margin-top: var(--krds-gap-2);
}
.site-css-label {
  font-weight: var(--krds-font-weight-bold);
}
.site-css-options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(24rem, 1fr));
  gap: var(--krds-gap-4);
}
.site-css-preview {
  padding: var(--krds-padding-4);
  border-radius: var(--krds-radius-medium1);
  background: var(--krds-light-color-surface-gray-subtler);
}
.site-css-hint {
  color: var(--krds-light-color-text-subtle);
  font-size: var(--krds-pc-font-size-body-small);
}
.site-css-warn {
  margin-top: var(--krds-gap-2);
  color: var(--krds-light-color-text-danger, #bd2c0f);
}
.site-css-actions {
  display: flex;
  justify-content: flex-end;
}
</style>
