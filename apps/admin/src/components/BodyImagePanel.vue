<script setup lang="ts">
/**
 * 본문 이미지 — 게시글·고정 페이지 편집이 함께 쓴다 (decisions.md 2026-10-06 · 본문 이미지 목록·폴더째 올리기).
 * - 구축(개발자): HTML을 붙여 넣은 뒤 이미지 여러 장·폴더를 올리면 파일 이름(과 폴더 이름)으로 짝을 맞춰 주소를 바꾼다.
 *   올리기 전에 무엇을 어디에 연결하는지 보여 주고 "적용"해야 올린다. 짝이 없거나 모호한 파일은 올리지 않는다.
 * - 운영(직원): 목록에서 한 장씩 [교체]하고(같은 주소 모두) 대체텍스트를 고친다.
 * 예전 파일은 지우지 않는다 — 어디서도 안 쓰이면 방문자에게 열리지 않는다(서버 규칙).
 */
import { computed, nextTick, ref, watch } from 'vue';
import { Badge, Button } from '@hanui/vue';
import { ApiError, acceptOf, checkFile } from '@hanui-cms/api';
import { adminApi } from '../composables/useAuth';
import { listBodyImages, matchFiles, replaceSources, setImageAlt, type MatchPlan, type PickedFile } from '../composables/bodyImages';

const props = defineProps<{ html: string; disabled?: boolean }>();
const emit = defineEmits<{ 'update:html': [html: string] }>();

const ACCEPT = acceptOf('image');
const images = computed(() => listBodyImages(props.html));
const status = ref('');
const statusRef = ref<HTMLElement | null>(null);

// ---- 업로드한 이미지의 원래 파일 이름 (주소에는 id만 있다)
const names = ref(new Map<string, string>());
watch(
  () => images.value.map((i) => i.fileId).filter((id): id is string => !!id && !names.value.has(id)),
  async (missing) => {
    if (!missing.length) return;
    try {
      const files = await adminApi.getFiles([...new Set(missing)]);
      const next = new Map(names.value);
      files.forEach((f) => next.set(f.id, f.name));
      names.value = next;
    } catch {
      /* 이름 없이 보인다 */
    }
  },
  { immediate: true }
);
const nameOf = (img: { src: string; fileId: string | null }) =>
  img.fileId ? (names.value.get(img.fileId) ?? '업로드한 파일') : decodeSafe(img.src.split(/[?#]/)[0]!.split('/').pop() || img.src);
const decodeSafe = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
const nameOfSrc = (src: string) => decodeSafe(src.split(/[?#]/)[0]!.split('/').pop() || src);
const sameCount = (src: string) => images.value.filter((i) => i.src === src).length;

const announce = async (text: string) => {
  status.value = '';
  await nextTick();
  status.value = text;
};

const upload = async (file: File) => {
  const error = checkFile(file.name, file.size, ['image']);
  if (error) throw new ApiError(400, error);
  return adminApi.uploadFile(file);
};
const messageOf = (error: unknown) => (error instanceof ApiError ? error.message : '올리지 못했습니다.');

// ---- 대체텍스트
const onAlt = (index: number, value: string) => emit('update:html', setImageAlt(props.html, index, value));

// ---- 한 장 교체 (같은 주소 모두)
const busyIndex = ref<number | null>(null);
const replaceInput = ref<HTMLInputElement | null>(null);
let replaceTarget: { index: number; src: string } | null = null;
const pickReplace = (index: number, src: string) => {
  replaceTarget = { index, src };
  replaceInput.value!.value = '';
  replaceInput.value!.click();
};
const onReplaceFile = async (event: Event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  const target = replaceTarget;
  if (!file || !target) return;
  busyIndex.value = target.index;
  try {
    const uploaded = await upload(file);
    names.value = new Map(names.value).set(uploaded.id, uploaded.name);
    const n = sameCount(target.src);
    emit('update:html', replaceSources(props.html, new Map([[target.src, uploaded.url]])));
    await announce(`이미지 ${target.index + 1}을 ${uploaded.name}(으)로 바꿨습니다${n > 1 ? ` (같은 이미지 ${n}곳 모두)` : ''}. 저장해야 반영됩니다.`);
  } catch (error) {
    await announce(`이미지 ${target.index + 1}을 바꾸지 못했습니다: ${messageOf(error)}`);
  } finally {
    busyIndex.value = null;
  }
};

// ---- 여러 장·폴더째 올리기: 짝 맞추기 → 확인 → 적용
const filesInput = ref<HTMLInputElement | null>(null);
const folderInput = ref<HTMLInputElement | null>(null);
const plan = ref<MatchPlan | null>(null);
const planRef = ref<HTMLElement | null>(null);
const applying = ref(false);
const progress = ref('');

const onPicked = async (event: Event) => {
  const list = Array.from((event.target as HTMLInputElement).files ?? []).filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f.name));
  (event.target as HTMLInputElement).value = '';
  if (!list.length) {
    await announce('올릴 이미지(PNG·JPG·WebP·GIF)가 없습니다.');
    return;
  }
  const picked: PickedFile[] = list.map((file) => ({ file, path: file.webkitRelativePath || file.name }));
  plan.value = matchFiles(images.value, picked, names.value);
  await nextTick();
  planRef.value?.focus();
};
const onDrop = (event: DragEvent) => {
  if (props.disabled || !event.dataTransfer?.files.length) return;
  void onPicked({ target: { files: event.dataTransfer.files, value: '' } } as unknown as Event);
};

const applyPlan = async () => {
  if (!plan.value || applying.value) return;
  applying.value = true;
  const map = new Map<string, string>();
  const failed: string[] = [];
  const { matches } = plan.value;
  for (const [i, m] of matches.entries()) {
    progress.value = `이미지 올리는 중 ${i + 1}/${matches.length}`;
    try {
      const uploaded = await upload(m.picked.file);
      names.value = new Map(names.value).set(uploaded.id, uploaded.name);
      m.srcs.forEach((src) => map.set(src, uploaded.url));
    } catch (error) {
      failed.push(`${m.picked.path} — ${messageOf(error)}`);
    }
  }
  emit('update:html', replaceSources(props.html, map));
  applying.value = false;
  progress.value = '';
  plan.value = null;
  const done = matches.length - failed.length;
  await announce(
    `이미지 ${done}개를 올려 본문에 연결했습니다.${failed.length ? ` ${failed.length}개는 실패: ${failed.join(', ')}` : ''}${done ? ' 저장해야 반영됩니다.' : ''}`
  );
  statusRef.value?.focus();
};
const cancelPlan = async () => {
  plan.value = null;
  await announce('이미지 올리기를 취소했습니다.');
  statusRef.value?.focus();
};
</script>

<template>
  <section class="admin-images" aria-labelledby="body-images-title" @dragover.prevent @drop.prevent="onDrop">
    <div class="admin-images-head">
      <h2 id="body-images-title" class="admin-images-title">본문 이미지 ({{ images.length }})</h2>
      <div class="admin-images-actions">
        <Button size="small" variant="secondary" :disabled="disabled || applying" @click="filesInput?.click()">이미지 여러 장 올리기</Button>
        <Button size="small" variant="secondary" :disabled="disabled || applying" @click="folderInput?.click()">이미지 폴더 올리기</Button>
      </div>
    </div>
    <p class="admin-images-desc">
      HTML을 붙여 넣은 뒤 이미지 파일·폴더를 올리면 파일 이름으로 본문 이미지와 짝을 맞춥니다(폴더째 올리면 폴더 이름까지 비교). 이 영역에 끌어다 놓아도 됩니다.
      한 장만 바꾸려면 목록에서 [교체]를 누르세요.
    </p>
    <input ref="filesInput" type="file" multiple :accept="ACCEPT" hidden @change="onPicked" />
    <input ref="folderInput" type="file" webkitdirectory hidden @change="onPicked" />
    <input ref="replaceInput" type="file" :accept="ACCEPT" hidden @change="onReplaceFile" />

    <div ref="statusRef" role="status" class="admin-images-status" tabindex="-1">
      <p v-if="status || progress">{{ progress || status }}</p>
    </div>

    <!-- 올리기 전 확인 -->
    <div v-if="plan" ref="planRef" class="admin-images-plan" tabindex="-1" aria-labelledby="body-images-plan-title">
      <h3 id="body-images-plan-title" class="admin-images-subtitle">올리기 전 확인</h3>
      <p v-if="!plan.matches.length">본문 이미지와 짝이 맞는 파일이 없습니다. 파일 이름이 본문 주소의 파일 이름과 같은지 확인하세요.</p>
      <ul v-else class="admin-images-plan-list">
        <li v-for="m in plan.matches" :key="m.picked.path">
          <Badge variant="bg-light" :color="m.kind === 'replace' ? 'warning' : 'primary'" size="small">{{ m.kind === 'replace' ? '교체' : '새로 연결' }}</Badge>
          <span class="admin-images-path">{{ m.picked.path }}</span>
          <span>→ 본문 {{ m.places }}곳<template v-if="m.extDiff"> (확장자 다름: {{ m.srcs.map(nameOfSrc).join(', ') }})</template></span>
        </li>
      </ul>
      <template v-if="plan.ambiguous.length">
        <p class="admin-images-warn">이름이 같은 파일이 여럿이라 정하지 못한 이미지 {{ plan.ambiguous.length }}개 (폴더째 올리거나 목록에서 한 장씩 교체):</p>
        <ul class="admin-images-plain">
          <li v-for="a in plan.ambiguous" :key="a.src"><span class="admin-images-path">{{ a.src }}</span> — {{ a.files.join(', ') }}</li>
        </ul>
      </template>
      <template v-if="plan.unmatched.length">
        <p>본문에 없는 파일 {{ plan.unmatched.length }}개는 올리지 않습니다:</p>
        <ul class="admin-images-plain">
          <li v-for="u in plan.unmatched" :key="u.path"><span class="admin-images-path">{{ u.path }}</span></li>
        </ul>
      </template>
      <div class="admin-images-plan-actions">
        <Button size="small" variant="tertiary" :disabled="applying" @click="cancelPlan">취소</Button>
        <Button size="small" :disabled="applying || !plan.matches.length" @click="applyPlan">
          {{ applying ? progress || '올리는 중…' : `${plan.matches.length}개 올리고 연결` }}
        </Button>
      </div>
    </div>

    <p v-if="!images.length" class="admin-images-desc">본문에 이미지가 없습니다.</p>
    <ol v-else class="admin-images-list">
      <li v-for="img in images" :key="img.index" class="admin-images-row">
        <span class="admin-images-thumb">
          <img v-if="img.fileId" :src="img.src" alt="" />
          <Badge v-else variant="bg-light" color="danger" size="small">올리지 않음</Badge>
        </span>
        <span class="admin-images-name">
          <span class="admin-images-path">{{ nameOf(img) }}</span>
          <span v-if="!img.fileId" class="admin-images-src">{{ img.src || '(주소 없음)' }}</span>
        </span>
        <label class="admin-images-alt">
          <span class="sr-only">이미지 {{ img.index + 1 }} ({{ nameOf(img) }}) </span>대체텍스트
          <input
            class="krds-input small"
            :value="img.alt ?? ''"
            :placeholder="img.alt === null ? 'alt 없음 — 꾸밈용이면 비워 두고 저장 전 검사 확인' : ''"
            :disabled="disabled"
            @change="onAlt(img.index, ($event.target as HTMLInputElement).value)"
          />
        </label>
        <Button size="small" variant="tertiary" :disabled="disabled || busyIndex !== null || applying" @click="pickReplace(img.index, img.src)">
          {{ busyIndex === img.index ? '올리는 중…' : '교체' }}<span class="sr-only"> 이미지 {{ img.index + 1 }}</span>
        </Button>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.admin-images {
  padding: var(--krds-padding-6);
  border: 0.1rem solid var(--krds-light-color-divider-gray-light);
  border-radius: var(--krds-radius-medium3);
}
.admin-images-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--krds-gap-3);
  margin-bottom: var(--krds-gap-3);
}
.admin-images-title {
  font-size: var(--krds-pc-font-size-heading-xsmall);
  font-weight: var(--krds-font-weight-bold);
}
.admin-images-subtitle {
  margin-bottom: var(--krds-gap-2);
  font-weight: var(--krds-font-weight-bold);
}
.admin-images-actions,
.admin-images-plan-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--krds-gap-2);
}
.admin-images-plan-actions {
  justify-content: flex-end;
  margin-top: var(--krds-gap-4);
}
.admin-images-desc {
  color: var(--krds-light-color-text-subtle);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-images-status p {
  margin-top: var(--krds-gap-3);
  font-weight: var(--krds-font-weight-bold);
}
.admin-images-status:focus,
.admin-images-plan:focus {
  outline: 0.2rem solid var(--krds-light-color-border-primary);
  outline-offset: 0.2rem;
}
.admin-images-plan {
  margin-top: var(--krds-gap-4);
  padding: var(--krds-padding-5);
  border-radius: var(--krds-radius-medium2);
  background-color: var(--krds-light-color-surface-gray-subtler);
}
.admin-images-plan-list li,
.admin-images-plain li {
  margin-top: var(--krds-gap-2);
}
.admin-images-plan-list li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--krds-gap-2);
}
.admin-images-plain {
  padding-left: var(--krds-padding-6);
  list-style: disc;
}
.admin-images-warn {
  margin-top: var(--krds-gap-3);
  color: var(--krds-light-color-text-warning);
}
.admin-images-list {
  margin-top: var(--krds-gap-4);
}
.admin-images-row {
  display: grid;
  grid-template-columns: 6.4rem minmax(0, 1fr) minmax(0, 1.4fr) auto;
  align-items: center;
  gap: var(--krds-gap-3);
  padding: var(--krds-padding-3) 0;
  border-top: 0.1rem solid var(--krds-light-color-divider-gray-light);
}
.admin-images-thumb img {
  display: block;
  width: 6.4rem;
  height: 4.8rem;
  object-fit: cover;
  border-radius: var(--krds-radius-small2, 0.4rem);
  background-color: var(--krds-light-color-surface-gray-subtler);
}
.admin-images-name {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.admin-images-path,
.admin-images-src {
  overflow-wrap: anywhere;
}
.admin-images-src {
  color: var(--krds-light-color-text-subtle);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-images-alt {
  display: flex;
  flex-direction: column;
  gap: var(--krds-gap-1);
  font-size: var(--krds-pc-font-size-body-small);
}
@media (max-width: 767px) {
  .admin-images-row {
    grid-template-columns: 6.4rem minmax(0, 1fr);
  }
}
</style>
