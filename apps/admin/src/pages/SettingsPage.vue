<script setup lang="ts">
/**
 * M09 사이트 설정 (기관 관리자) — 기관명·로고·연락처·푸터 문구·SNS. 공개 사이트 헤더·푸터에 반영된다.
 * 기준: docs/project-notes/sitemap-and-permissions.md (M09), first-delivery.md F10
 *
 * - 로고는 고르는 즉시 업로드하고 저장해야 공개 사이트에 반영된다. 대체텍스트는 기관명을 쓴다.
 * - 푸터 바로가기·정책 링크(개인정보처리방침 강조)는 납품 구성 값이라 여기서 바꾸지 않는다.
 * - 오시는 길 페이지의 주소·대표전화와 다르면 알린다 (막지는 않는다).
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import { Button, FormField, Input, Select, Spinner, Textarea } from '@hanui/vue';
import {
  ApiError,
  ApiValidationError,
  SNS_KINDS,
  SNS_MAX,
  STYLE_MODES,
  acceptOf,
  checkFile,
  validateSettings,
  type AdminSiteSettings,
  type SiteSettingsInput,
  type SnsKind,
} from '@hanui-cms/api';
import { contentStyle } from '../composables/contentPolicy';
import { adminApi } from '../composables/useAuth';
import { useFlash } from '../composables/useFlash';
import { adminHref } from '../config';

const flash = useFlash();

const settings = ref<AdminSiteSettings | null>(null);
const form = ref<SiteSettingsInput | null>(null);
const loading = ref(true);
const loadError = ref<string | null>(null);
const saving = ref(false);
const errors = ref<Record<string, string>>({});
const failure = ref<string | null>(null);
const conflict = ref(false);
const announcement = ref('');
const location = ref<{ address: string; phone: string; id: number } | null>(null);

const savedSnapshot = ref('');
const snapshot = () => JSON.stringify(form.value);
const dirty = computed(() => snapshot() !== savedSnapshot.value);

const toInput = (s: AdminSiteSettings): SiteSettingsInput => ({
  name: s.name,
  logo: s.logo,
  address: s.address,
  phone: s.phone,
  hours: s.hours,
  fax: s.fax,
  copyright: s.copyright,
  identifier: s.identifier,
  sns: s.sns.map((x) => ({ ...x })),
  contentStyle: s.contentStyle,
  imageImportDomains: [...s.imageImportDomains],
  passwordMaxAgeDays: s.passwordMaxAgeDays ?? 90,
  passwordExpiryAction: s.passwordExpiryAction ?? 'notice',
});

// 가져오기 허용 도메인 — 한 줄에 하나. 입력 중인 글자(빈 줄 등)는 그대로 두고 저장 값만 정리한다
// (https://·경로를 붙여 넣어도 도메인만 남긴다)
const domainsText = ref('');
const toDomains = (text: string) =>
  text
    .split(/[\n,]/)
    .map((line) => line.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
    .filter(Boolean);
watch(domainsText, (text) => {
  if (form.value) form.value.imageImportDomains = toDomains(text);
});

const apply = (s: AdminSiteSettings) => {
  settings.value = s;
  form.value = toInput(s);
  domainsText.value = s.imageImportDomains.join('\n');
  savedSnapshot.value = snapshot();
};

const load = async () => {
  try {
    apply(await adminApi.getSettings());
    loadError.value = null;
  } catch {
    loadError.value = '사이트 설정을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
  } finally {
    loading.value = false;
  }
  // 오시는 길 페이지와 비교 (없거나 못 불러와도 설정 화면은 쓸 수 있다)
  try {
    const summary = (await adminApi.listPages()).find((p) => p.path === 'about/location');
    if (summary) {
      const page = await adminApi.getPage(summary.id);
      location.value = { id: page.id, address: page.fields.address ?? '', phone: page.fields.phone ?? '' };
    }
  } catch {
    location.value = null;
  }
};
onMounted(load);

const locationMismatch = computed(() => {
  if (!location.value || !form.value) return [];
  const diff: string[] = [];
  if (location.value.address && location.value.address !== form.value.address.trim()) diff.push('주소');
  if (location.value.phone && location.value.phone !== form.value.phone.trim()) diff.push('대표전화');
  return diff;
});

const announce = async (message: string) => {
  announcement.value = '';
  await nextTick();
  announcement.value = message;
};
const focusById = async (id: string) => {
  await nextTick();
  document.getElementById(id)?.focus();
};

// ---------------- 로고
const LOGO_ACCEPT = acceptOf('image');
const logoInputRef = ref<HTMLInputElement | null>(null);
const logoBusy = ref(false);

const onLogoFile = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file || !form.value) return;
  const error = checkFile(file.name, file.size, ['image']);
  if (error) {
    errors.value = { ...errors.value, logo: error };
    await focusById('settings-logo');
    return;
  }
  logoBusy.value = true;
  const { logo: _removed, ...rest } = errors.value;
  errors.value = rest;
  try {
    form.value.logo = await adminApi.uploadFile(file);
    await announce('로고를 올렸습니다. 저장하면 공개 사이트에 반영됩니다.');
  } catch (e) {
    errors.value = { ...errors.value, logo: e instanceof ApiError ? e.message : '로고를 올리지 못했습니다. 다시 시도해 주세요.' };
    await focusById('settings-logo');
  } finally {
    logoBusy.value = false;
  }
};

const removeLogo = async () => {
  if (!form.value) return;
  form.value.logo = null;
  await announce('로고를 뺐습니다. 저장하면 기본 로고로 돌아갑니다.');
  await focusById('settings-logo');
};

// ---------------- SNS
// ---------------- 계정 보안 (비밀번호 변경 주기)
const PASSWORD_AGE_OPTIONS = [
  { value: '0', label: '주기 없음' },
  { value: '30', label: '30일' },
  { value: '60', label: '60일' },
  { value: '90', label: '90일 (권장)' },
  { value: '180', label: '180일' },
];
const passwordAgeText = computed({
  get: () => String(form.value?.passwordMaxAgeDays ?? 90),
  set: (value: string) => {
    if (form.value) form.value.passwordMaxAgeDays = Number(value);
  },
});
const snsOptions = (Object.entries(SNS_KINDS) as [SnsKind, string][]).map(([value, label]) => ({ value, label }));
const addSns = async () => {
  if (!form.value || form.value.sns.length >= SNS_MAX) return;
  form.value.sns.push({ kind: 'youtube', url: 'https://' });
  await focusById(`settings-sns-kind-${form.value.sns.length - 1}`);
};
const removeSns = async (index: number) => {
  if (!form.value) return;
  const [removed] = form.value.sns.splice(index, 1);
  await announce(`${SNS_KINDS[removed!.kind]} 링크를 뺐습니다.`);
  const next = Math.min(index, form.value.sns.length - 1);
  await focusById(next >= 0 ? `settings-sns-kind-${next}` : 'settings-sns-add');
};

// ---------------- 저장
const FIELD_LABEL: Record<string, string> = {
  name: '기관명',
  logo: '로고',
  address: '주소',
  phone: '대표전화',
  hours: '운영시간 안내',
  fax: '팩스',
  copyright: '저작권 문구',
  identifier: '운영기관 식별 문구',
  sns: 'SNS',
  contentStyle: '본문 style 정책',
  passwordMaxAgeDays: '비밀번호 변경 주기',
  passwordExpiryAction: '주기가 지나면',
  imageImportDomains: '외부 이미지 가져오기 도메인',
};
const errorSummaryRef = ref<HTMLElement | null>(null);
const errorEntries = computed(() => Object.entries(errors.value));
const errorLabel = (key: string) => (key.startsWith('sns-') ? `SNS ${Number(key.slice(4)) + 1}` : (FIELD_LABEL[key] ?? key));
const inputIdOf = (key: string) => (key.startsWith('sns-') ? `settings-sns-url-${key.slice(4)}` : `settings-${key}`);

const showErrors = async (next: Record<string, string>) => {
  errors.value = next;
  await nextTick();
  errorSummaryRef.value?.focus();
};

const save = async () => {
  if (!form.value || !settings.value) return;
  failure.value = null;
  conflict.value = false;
  const next = validateSettings(form.value);
  if (Object.keys(next).length) return showErrors(next);
  errors.value = {};
  saving.value = true;
  try {
    apply(await adminApi.saveSettings({ ...form.value, version: settings.value.version }));
    contentStyle.value = form.value.contentStyle; // 열려 있는 편집 화면의 미리 정리에도 바로 반영
    flash.show('사이트 설정을 저장했습니다. 공개 사이트는 새로 열 때 반영됩니다.');
  } catch (error) {
    if (error instanceof ApiValidationError && Object.keys(error.fieldErrors).length) await showErrors(error.fieldErrors);
    else if (error instanceof ApiError && error.status === 409) {
      conflict.value = true;
      failure.value = error.message;
    } else failure.value = '저장하지 못했습니다. 입력 내용은 그대로 있으니 잠시 후 다시 시도해 주세요.';
  } finally {
    saving.value = false;
  }
};

const reloadLatest = async () => {
  if (dirty.value && !window.confirm('최신 설정을 불러오면 지금 입력한 내용은 사라집니다. 계속할까요?')) return;
  loading.value = true;
  await load();
  conflict.value = false;
  failure.value = null;
  errors.value = {};
};

const fieldStatus = (key: string) => (errors.value[key] ? ('error' as const) : undefined);

// ---------------- 이탈 확인
const beforeUnload = (event: BeforeUnloadEvent) => {
  if (dirty.value) event.preventDefault();
};
onMounted(() => window.addEventListener('beforeunload', beforeUnload));
onBeforeUnmount(() => window.removeEventListener('beforeunload', beforeUnload));
onBeforeRouteLeave(() => !dirty.value || window.confirm('저장하지 않은 변경이 있습니다. 이 화면을 떠날까요?'));
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">사이트 설정</h1>
      <span v-if="dirty" class="admin-post-dirty">저장 전 변경 있음</span>
    </div>
    <p class="admin-settings-desc">
      공개 사이트 머리글(로고)과 바닥글(주소·연락처·저작권·SNS)에 쓰는 기관 정보입니다. 바닥글의 바로가기·정책 링크는 납품 구성 값이라 개발 담당자에게 요청하세요.
    </p>
    <p class="sr-only" aria-live="polite" aria-atomic="true">{{ announcement }}</p>

    <Spinner v-if="loading" label="사이트 설정을 불러오는 중" />
    <p v-else-if="loadError || !form" class="admin-alert" role="alert">{{ loadError }}</p>

    <form v-else class="admin-form admin-post-form" novalidate @submit.prevent="save">
      <div v-if="errorEntries.length" ref="errorSummaryRef" class="admin-alert" role="alert" tabindex="-1">
        <p><strong>입력 내용을 확인하세요.</strong></p>
        <ul class="admin-error-list">
          <li v-for="[key, message] in errorEntries" :key="key">
            <a :href="`#${inputIdOf(key)}`" @click.prevent="focusById(inputIdOf(key))">{{ errorLabel(key) }}: {{ message }}</a>
          </li>
        </ul>
      </div>
      <div v-if="failure" class="admin-alert" role="alert">
        <p>{{ failure }}</p>
        <p v-if="conflict" class="admin-conflict-actions">
          <Button size="small" variant="secondary" @click="reloadLatest">최신 설정 불러오기</Button>
        </p>
      </div>

      <section class="admin-settings-section" aria-labelledby="settings-org-title">
        <h2 id="settings-org-title" class="admin-settings-title">기관 정보</h2>
        <FormField
          id="settings-name"
          label="기관명"
          required
          hint="로고의 대체텍스트와 문서 제목에 쓰입니다. 로고 이미지에 글자가 있으면 그 글자와 같게 씁니다."
          :status="fieldStatus('name')"
          :message="errors.name"
        >
          <Input v-model="form.name" />
        </FormField>

        <div class="form-group">
          <div class="form-tit"><span id="settings-logo-label">로고</span></div>
          <div class="form-conts admin-logo">
            <div class="admin-logo-preview">
              <img v-if="form.logo" :src="form.logo.url" :alt="`${form.name} (로고 미리보기)`" />
              <span v-else>기본 로고(KRDS)를 씁니다.</span>
            </div>
            <input
              id="settings-logo"
              ref="logoInputRef"
              type="file"
              class="admin-file-input"
              :accept="LOGO_ACCEPT"
              aria-labelledby="settings-logo-label"
              :aria-describedby="errors.logo ? 'settings-logo-hint settings-logo-error' : 'settings-logo-hint'"
              :aria-invalid="errors.logo ? 'true' : undefined"
              :disabled="logoBusy"
              @change="onLogoFile"
            />
            <Button v-if="form.logo" size="small" variant="tertiary" @click="removeLogo">로고 빼기 (기본 로고 사용)</Button>
          </div>
          <p id="settings-logo-hint" class="form-hint">PNG·JPG·WebP·GIF, 20MB 이하. 가로로 긴 이미지(높이 40px 안팎)를 권장합니다. {{ logoBusy ? '올리는 중…' : '' }}</p>
          <p v-if="errors.logo" id="settings-logo-error" class="form-hint-invalid">{{ errors.logo }}</p>
        </div>

        <FormField
          id="settings-identifier"
          label="운영기관 식별 문구"
          hint="예: 이 누리집은 ○○부 누리집입니다. 비우면 표시하지 않습니다."
          :status="fieldStatus('identifier')"
          :message="errors.identifier"
        >
          <Input v-model="form.identifier" />
        </FormField>
      </section>

      <section class="admin-settings-section" aria-labelledby="settings-contact-title">
        <h2 id="settings-contact-title" class="admin-settings-title">주소·연락처</h2>
        <p v-if="locationMismatch.length" class="admin-notice">
          오시는 길 페이지의 {{ locationMismatch.join('·') }}와 다릅니다. 둘 다 맞는지 확인하세요.
          <a :href="adminHref(`/pages/${location?.id}/edit`)">오시는 길 페이지 편집</a>
        </p>
        <FormField id="settings-address" label="주소" required :status="fieldStatus('address')" :message="errors.address">
          <Input v-model="form.address" />
        </FormField>
        <FormField
          id="settings-phone"
          label="대표전화"
          required
          hint="예: 000-0000-0000"
          :status="fieldStatus('phone')"
          :message="errors.phone"
        >
          <Input v-model="form.phone" type="tel" />
        </FormField>
        <FormField
          id="settings-hours"
          label="운영시간 안내"
          hint="대표전화 옆에 표시합니다. 예: 평일 09시~18시"
          :status="fieldStatus('hours')"
          :message="errors.hours"
        >
          <Input v-model="form.hours" />
        </FormField>
        <FormField id="settings-fax" label="팩스" hint="비우면 표시하지 않습니다." :status="fieldStatus('fax')" :message="errors.fax">
          <Input v-model="form.fax" type="tel" />
        </FormField>
      </section>

      <section class="admin-settings-section" aria-labelledby="settings-footer-title">
        <h2 id="settings-footer-title" class="admin-settings-title">바닥글</h2>
        <FormField id="settings-copyright" label="저작권 문구" required :status="fieldStatus('copyright')" :message="errors.copyright">
          <Input v-model="form.copyright" />
        </FormField>

        <fieldset class="admin-fieldset">
          <legend>SNS 링크 ({{ form.sns.length }}/{{ SNS_MAX }})</legend>
          <p class="form-hint">바닥글에 아이콘 링크로 표시하며 새 창으로 열립니다.</p>
          <p v-if="errors.sns" class="form-hint-invalid">{{ errors.sns }}</p>
          <ul v-if="form.sns.length" class="admin-sns-list">
            <li v-for="(sns, i) in form.sns" :key="i" class="admin-sns-row">
              <FormField :id="`settings-sns-kind-${i}`" :label="`SNS ${i + 1} 종류`">
                <Select v-model="sns.kind" :options="snsOptions" size="medium" />
              </FormField>
              <FormField
                :id="`settings-sns-url-${i}`"
                :label="`SNS ${i + 1} 주소`"
                :status="fieldStatus(`sns-${i}`)"
                :message="errors[`sns-${i}`]"
              >
                <Input v-model="sns.url" type="url" size="medium" />
              </FormField>
              <Button size="medium" variant="tertiary" @click="removeSns(i)">
                빼기<span class="sr-only"> SNS {{ i + 1 }} {{ SNS_KINDS[sns.kind] }}</span>
              </Button>
            </li>
          </ul>
          <Button id="settings-sns-add" size="small" variant="secondary" :disabled="form.sns.length >= SNS_MAX" @click="addSns">
            SNS 추가
          </Button>
        </fieldset>
      </section>

      <section class="admin-settings-section" aria-labelledby="settings-security-title">
        <h2 id="settings-security-title" class="admin-settings-title">계정 보안</h2>
        <FormField
          id="settings-passwordMaxAgeDays"
          label="비밀번호 변경 주기"
          hint="관리자·담당자가 이 기간마다 비밀번호를 바꾸게 합니다. 기관 보안 지침을 따르세요."
          :status="fieldStatus('passwordMaxAgeDays')"
          :message="errors.passwordMaxAgeDays"
        >
          <Select v-model="passwordAgeText" :options="PASSWORD_AGE_OPTIONS" />
        </FormField>
        <fieldset
          v-if="form.passwordMaxAgeDays"
          id="settings-passwordExpiryAction"
          class="admin-fieldset"
          tabindex="-1"
          aria-describedby="settings-passwordExpiryAction-hint"
        >
          <legend>주기가 지나면</legend>
          <div class="krds-form-check">
            <input id="settings-expiry-notice" v-model="form.passwordExpiryAction" type="radio" name="password-expiry" value="notice" />
            <label for="settings-expiry-notice">안내만 (관리 화면 위에 변경 권고)</label>
          </div>
          <div class="krds-form-check">
            <input id="settings-expiry-force" v-model="form.passwordExpiryAction" type="radio" name="password-expiry" value="force" />
            <label for="settings-expiry-force">바꿀 때까지 다른 기능 막기</label>
          </div>
          <p id="settings-passwordExpiryAction-hint" class="form-hint">
            함께 적용되는 규칙: 새로 로그인하면 같은 계정의 다른 곳 로그인은 끊기고, 90일 동안 접속하지 않은 계정은 사용 중지되며, 임시 비밀번호는 72시간 안에 바꿔야 합니다.
          </p>
        </fieldset>
      </section>

      <section class="admin-settings-section" aria-labelledby="settings-content-title">
        <h2 id="settings-content-title" class="admin-settings-title">본문 HTML</h2>
        <fieldset
          id="settings-contentStyle"
          class="admin-fieldset"
          tabindex="-1"
          :aria-describedby="errors.contentStyle ? 'settings-contentStyle-error' : 'settings-contentStyle-hint'"
        >
          <legend>인라인 style 속성</legend>
          <div v-for="(label, mode) in STYLE_MODES" :key="mode" class="krds-form-check">
            <input :id="`settings-content-style-${mode}`" v-model="form.contentStyle" type="radio" name="content-style" :value="mode" />
            <label :for="`settings-content-style-${mode}`">{{ label }}</label>
          </div>
          <p v-if="errors.contentStyle" id="settings-contentStyle-error" class="form-hint-invalid">{{ errors.contentStyle }}</p>
          <p v-else id="settings-contentStyle-hint" class="form-hint">
            기존 누리집에서 옮긴 HTML의 표 너비·정렬 등을 살리려면 "일부 허용"을 씁니다. 화면 덮기·숨기기·외부 주소는 어느 쪽이든 지웁니다.
            바꾸면 이미 저장된 글·페이지는 다음에 저장할 때 새 규칙으로 정리됩니다.
          </p>
        </fieldset>
        <FormField
          id="settings-imageImportDomains"
          label="외부 이미지 가져오기 허용 도메인"
          hint="기존 누리집 HTML의 외부 이미지를 업로드 파일로 가져올 때 쓸 도메인. 한 줄에 하나, 하위 도메인 포함 (예: seoul.go.kr). 비우면 가져오기를 쓸 수 없습니다."
          :status="fieldStatus('imageImportDomains')"
          :message="errors.imageImportDomains"
        >
          <Textarea v-model="domainsText" />
        </FormField>
      </section>

      <div class="admin-post-actions">
        <span></span>
        <Button type="submit" :disabled="saving || logoBusy">{{ saving ? '저장 중…' : '저장' }}</Button>
      </div>
      <p v-if="settings" class="admin-settings-updated">마지막 저장: {{ settings.updatedAt.slice(0, 10) }} {{ settings.updatedBy }}</p>
    </form>
  </div>
</template>

<style scoped>
.admin-settings-desc {
  margin-bottom: var(--krds-gap-7);
  color: var(--krds-light-color-text-subtle);
}
.admin-settings-section {
  display: flex;
  flex-direction: column;
  gap: var(--krds-gap-5);
  padding: var(--krds-padding-6);
  border: 0.1rem solid var(--krds-light-color-divider-gray-light);
  border-radius: var(--krds-radius-medium3);
}
.admin-settings-title {
  font-size: var(--krds-pc-font-size-heading-xsmall);
  font-weight: var(--krds-font-weight-bold);
}
.admin-logo {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--krds-gap-3);
}
.admin-logo-preview {
  display: flex;
  align-items: center;
  min-height: 6rem;
  padding: var(--krds-padding-4) var(--krds-padding-5);
  border: 0.1rem dashed var(--krds-light-color-border-gray);
  border-radius: var(--krds-radius-medium2);
  color: var(--krds-light-color-text-subtle);
}
.admin-logo-preview img {
  max-height: 4.8rem;
  width: auto;
}
.admin-sns-list {
  display: flex;
  flex-direction: column;
  gap: var(--krds-gap-3);
  margin: var(--krds-gap-3) 0;
}
.admin-sns-row {
  display: grid;
  grid-template-columns: 16rem minmax(0, 1fr) auto;
  align-items: end;
  gap: var(--krds-gap-3);
}
.admin-settings-updated {
  color: var(--krds-light-color-text-subtle);
  font-size: var(--krds-pc-font-size-body-small);
}
</style>
