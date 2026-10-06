<script setup lang="ts">
/**
 * 내용관리 > HTML 일괄 가져오기 (기관 관리자) — 퍼블리싱 결과 HTML 여러 개를 고정 페이지 초안으로 만든다.
 * 파일마다 본문 영역만 가져오고(data-cms-body → .contents·main 등, docs/publishing-guide.md), 제목·주소를 제안한다.
 * 가져오기 전에 표에서 제목·주소·포함 여부를 고친다. 입력 요소가 많은 화면(게시판·예약·회원)은 기본으로 빠진다.
 * 이미지 폴더를 함께 고르면 페이지마다 파일 이름으로 짝을 맞춰 올린다(같은 파일은 한 번만 올림).
 * 만든 페이지는 초안이다 — 확인한 뒤 게시하고 메뉴설정에서 연결한다.
 */
import { computed, nextTick, onMounted, ref } from 'vue';
import { Badge, Button, FormField, Input, Spinner } from '@hanui/vue';
import { ApiError, normalizePagePath } from '@hanui-cms/api';
import { adminApi } from '../../composables/useAuth';
import { parseHtmlFile } from '../../composables/htmlFile';
import { BULK_MAX, suggestPath, toBulkRow, validateBulkRows, type BulkRow } from '../../composables/bulkImport';
import { listBodyImages, matchFiles, replaceSources, type PickedFile } from '../../composables/bodyImages';

const existing = ref<Set<string> | null>(null);
const loadError = ref(false);
onMounted(async () => {
  try {
    existing.value = new Set((await adminApi.listPages()).map((p) => p.path));
  } catch {
    loadError.value = true;
  }
});

const rows = ref<BulkRow[]>([]);
const images = ref<PickedFile[]>([]);
const prefix = ref('');
const errors = ref<Record<number, string>>({});
const status = ref('');
const statusRef = ref<HTMLElement | null>(null);
const htmlInput = ref<HTMLInputElement | null>(null);
const htmlFolderInput = ref<HTMLInputElement | null>(null);
const imageFolderInput = ref<HTMLInputElement | null>(null);

const announce = async (text: string, focus = false) => {
  status.value = '';
  await nextTick();
  status.value = text;
  if (focus) statusRef.value?.focus();
};

const onHtml = async (event: Event) => {
  const target = event.target as HTMLInputElement;
  const files = Array.from(target.files ?? []).filter((f) => /\.html?$/i.test(f.name));
  target.value = '';
  if (!files.length) return announce('HTML 파일이 없습니다.', true);
  const picked = files.slice(0, BULK_MAX).sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name));
  rows.value = await Promise.all(
    picked.map(async (f) => toBulkRow(f.name, f.webkitRelativePath || f.name, parseHtmlFile(await f.text()), prefix.value))
  );
  results.value = [];
  errors.value = {};
  const skipped = rows.value.filter((r) => !r.include).length;
  await announce(
    `HTML 파일 ${rows.value.length}개를 읽었습니다${files.length > BULK_MAX ? `(${BULK_MAX}개까지)` : ''}. ` +
      `${skipped ? `${skipped}개는 기능 화면이거나 본문 영역을 못 찾아 빼 두었습니다. ` : ''}제목·주소를 확인하세요.`,
    true
  );
};

const onImages = async (event: Event) => {
  const target = event.target as HTMLInputElement;
  images.value = Array.from(target.files ?? [])
    .filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f.name))
    .map((file) => ({ file, path: file.webkitRelativePath || file.name }));
  target.value = '';
  await announce(`이미지 ${images.value.length}개를 골랐습니다. 가져올 때 페이지마다 파일 이름으로 짝을 맞춥니다.`);
};

const applyPrefix = async () => {
  rows.value.forEach((r) => (r.path = suggestPath(r.fileName, prefix.value)));
  errors.value = {};
  await announce(`모든 주소를 "${normalizePagePath(prefix.value) || '(앞 경로 없음)'}" 기준으로 다시 정했습니다.`);
};

const included = computed(() => rows.value.filter((r) => r.include));

// ---- 가져오기
const running = ref(false);
const progress = ref('');
const results = ref<{ title: string; path: string; id?: number; error?: string; images?: number }[]>([]);
const resultsRef = ref<HTMLElement | null>(null);

const run = async () => {
  if (!existing.value || running.value) return;
  errors.value = validateBulkRows(rows.value, existing.value);
  if (Object.keys(errors.value).length) {
    const first = Number(Object.keys(errors.value)[0]);
    await announce(`주소·제목을 확인할 파일이 ${Object.keys(errors.value).length}개 있습니다.`);
    document.getElementById(`import-path-${first}`)?.focus();
    return;
  }
  running.value = true;
  results.value = [];
  const uploaded = new Map<string, string>();
  const targets = included.value;
  for (const [i, row] of targets.entries()) {
    progress.value = `가져오는 중 ${i + 1}/${targets.length}: ${row.title}`;
    const path = normalizePagePath(row.path);
    try {
      // 이미지: 페이지 본문의 주소와 파일 이름으로 짝을 맞춰 올린다 (같은 파일은 한 번만)
      let body = row.parsed.html;
      let linked = 0;
      if (images.value.length) {
        const plan = matchFiles(listBodyImages(body), images.value, new Map());
        const map = new Map<string, string>();
        for (const m of plan.matches) {
          let url = uploaded.get(m.picked.path);
          if (!url) {
            url = (await adminApi.uploadFile(m.picked.file)).url;
            uploaded.set(m.picked.path, url);
          }
          m.srcs.forEach((src) => map.set(src, url!));
          linked += m.places;
        }
        body = replaceSources(body, map);
      }
      const page = await adminApi.createPage({ path, title: row.title.trim(), template: 'basic' });
      await adminApi.savePage(page.id, { title: page.title, bodyHtml: body, attachments: [], fields: {}, version: page.version });
      existing.value.add(path);
      row.include = false; // 다시 누르면 중복으로 만들지 않게
      results.value.push({ title: page.title, path, id: page.id, images: linked });
    } catch (error) {
      results.value.push({ title: row.title, path, error: error instanceof ApiError ? error.message : '가져오지 못했습니다.' });
    }
  }
  running.value = false;
  progress.value = '';
  await nextTick();
  resultsRef.value?.focus();
};
const okCount = computed(() => results.value.filter((r) => r.id).length);
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">HTML 일괄 가져오기</h1>
    </div>
    <p class="admin-page-desc">
      퍼블리싱한 HTML 파일 여러 개를 고정 페이지 초안으로 만듭니다. 파일마다 본문 영역(<code>data-cms-body</code>, 없으면 <code>.contents</code>·<code>main</code> 등)만 가져오고
      헤더·메뉴·푸터는 뺍니다. 게시판·예약·회원 같은 기능 화면은 게시판관리 등 CMS 기능으로 만드세요.
    </p>

    <p v-if="loadError" class="admin-alert" role="alert">페이지 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
    <Spinner v-else-if="!existing" label="페이지 목록을 불러오는 중" />
    <template v-else>
      <section class="admin-import-step" aria-labelledby="import-step1">
        <h2 id="import-step1" class="admin-import-title">1. 파일 고르기</h2>
        <div class="admin-import-actions">
          <Button size="medium" :disabled="running" @click="htmlInput?.click()">HTML 파일 고르기</Button>
          <Button size="medium" variant="secondary" :disabled="running" @click="htmlFolderInput?.click()">HTML 폴더 고르기</Button>
          <Button size="medium" variant="secondary" :disabled="running" @click="imageFolderInput?.click()">이미지 폴더 고르기 (선택)</Button>
        </div>
        <p class="admin-import-hint">
          {{ BULK_MAX }}개까지. 이미지 폴더를 고르면 페이지 본문의 이미지 주소와 파일 이름으로 짝을 맞춰 함께 올립니다.
          <template v-if="images.length"> 고른 이미지 {{ images.length }}개.</template>
        </p>
        <input ref="htmlInput" type="file" multiple accept=".html,.htm,text/html" hidden @change="onHtml" />
        <input ref="htmlFolderInput" type="file" webkitdirectory hidden @change="onHtml" />
        <input ref="imageFolderInput" type="file" webkitdirectory hidden @change="onImages" />
      </section>

      <div ref="statusRef" role="status" class="admin-import-status" tabindex="-1">
        <p v-if="status || progress">{{ progress || status }}</p>
      </div>

      <section v-if="rows.length" class="admin-import-step" aria-labelledby="import-step2">
        <h2 id="import-step2" class="admin-import-title">2. 제목·주소 확인</h2>
        <div class="admin-import-prefix">
          <FormField id="import-prefix" label="주소 앞 경로 (모든 파일)" hint="예: center → center/s101. 비우면 파일 이름만.">
            <Input v-model="prefix" size="medium" autocomplete="off" />
          </FormField>
          <Button size="medium" variant="secondary" :disabled="running" @click="applyPrefix">모든 주소에 적용</Button>
        </div>

        <table class="admin-import-table">
          <caption class="sr-only">가져올 HTML 파일 목록으로 포함 여부, 파일, 제목, 주소로 구성되어 있다.</caption>
          <thead>
            <tr>
              <th scope="col">포함</th>
              <th scope="col">파일</th>
              <th scope="col">제목</th>
              <th scope="col">주소</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, i) in rows" :key="row.filePath" :class="{ 'is-off': !row.include }">
              <td>
                <span class="krds-form-check">
                  <input :id="`import-on-${i}`" v-model="row.include" type="checkbox" :disabled="running" />
                  <label :for="`import-on-${i}`"><span class="sr-only">{{ row.fileName }} 포함</span></label>
                </span>
              </td>
              <th scope="row" class="admin-import-file">
                {{ row.filePath }}
                <Badge v-if="row.parsed.region !== 'body'" variant="bg-light" color="gray" size="small">{{ row.parsed.region }}</Badge>
                <ul v-if="row.notes.length" class="admin-import-notes">
                  <li v-for="n in row.notes" :key="n">{{ n }}</li>
                </ul>
              </th>
              <td>
                <label :for="`import-title-${i}`" class="sr-only">{{ row.fileName }} 제목</label>
                <input :id="`import-title-${i}`" v-model="row.title" class="krds-input small" :disabled="running || !row.include" />
              </td>
              <td>
                <label :for="`import-path-${i}`" class="sr-only">{{ row.fileName }} 주소</label>
                <input
                  :id="`import-path-${i}`"
                  v-model="row.path"
                  class="krds-input small"
                  :class="{ 'is-error': errors[i] }"
                  :aria-invalid="errors[i] ? 'true' : undefined"
                  :aria-describedby="errors[i] ? `import-path-err-${i}` : undefined"
                  :disabled="running || !row.include"
                  spellcheck="false"
                />
                <p v-if="errors[i]" :id="`import-path-err-${i}`" class="form-hint-invalid">{{ errors[i] }}</p>
              </td>
            </tr>
          </tbody>
        </table>

        <div class="admin-import-actions admin-import-run">
          <Button size="medium" :disabled="running || !included.length" @click="run">
            {{ running ? '가져오는 중…' : `${included.length}개 페이지로 가져오기 (초안)` }}
          </Button>
        </div>
      </section>

      <section v-if="results.length" ref="resultsRef" class="admin-import-step" tabindex="-1" aria-labelledby="import-step3">
        <h2 id="import-step3" class="admin-import-title">3. 결과 — {{ okCount }}개 만듦{{ results.length > okCount ? `, ${results.length - okCount}개 실패` : '' }}</h2>
        <p class="admin-import-hint">만든 페이지는 초안입니다. 열어서 확인한 뒤 게시하고, 메뉴설정에서 메뉴에 연결하세요.</p>
        <ul class="admin-import-results">
          <li v-for="r in results" :key="r.path">
            <template v-if="r.id">
              <a :href="`/pages/${r.id}/edit`">{{ r.title }}</a> <span class="admin-import-path">/{{ r.path }}</span>
              <span v-if="r.images" class="admin-import-path"> · 이미지 {{ r.images }}곳 연결</span>
            </template>
            <template v-else>
              <strong>{{ r.title }}</strong> <span class="admin-import-path">/{{ r.path }}</span> — <span class="admin-import-error">{{ r.error }}</span>
            </template>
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
.admin-import-step {
  margin-bottom: var(--krds-gap-7);
  padding: var(--krds-padding-6);
  border: 0.1rem solid var(--krds-light-color-divider-gray-light);
  border-radius: var(--krds-radius-medium3);
}
.admin-import-step:focus,
.admin-import-status:focus {
  outline: 0.2rem solid var(--krds-light-color-border-primary);
  outline-offset: 0.2rem;
}
.admin-import-title {
  margin-bottom: var(--krds-gap-3);
  font-size: var(--krds-pc-font-size-heading-xsmall);
  font-weight: var(--krds-font-weight-bold);
}
.admin-import-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--krds-gap-2);
}
.admin-import-run {
  justify-content: flex-end;
  margin-top: var(--krds-gap-5);
}
.admin-import-hint {
  margin-top: var(--krds-gap-2);
  color: var(--krds-light-color-text-subtle);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-import-status p {
  margin-bottom: var(--krds-gap-5);
  font-weight: var(--krds-font-weight-bold);
}
.admin-import-prefix {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--krds-gap-3);
  margin-bottom: var(--krds-gap-5);
}
.admin-import-prefix > :first-child {
  flex: 0 1 32rem;
}
.admin-import-table {
  width: 100%;
  border-collapse: collapse;
}
.admin-import-table th,
.admin-import-table td {
  padding: var(--krds-padding-3);
  border-bottom: 0.1rem solid var(--krds-light-color-divider-gray-light);
  text-align: left;
  vertical-align: top;
}
.admin-import-table thead th {
  background-color: var(--krds-light-color-surface-gray-subtler);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-import-table tbody th {
  font-weight: normal;
}
.admin-import-table input.krds-input {
  width: 100%;
}
.admin-import-table tr.is-off .admin-import-file {
  color: var(--krds-light-color-text-subtle);
}
.admin-import-file {
  overflow-wrap: anywhere;
}
.admin-import-notes {
  margin-top: var(--krds-gap-1);
  padding-left: var(--krds-padding-5);
  list-style: disc;
  color: var(--krds-light-color-text-warning);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-import-results li + li {
  margin-top: var(--krds-gap-2);
}
.admin-import-path {
  color: var(--krds-light-color-text-subtle);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-import-error {
  color: var(--krds-light-color-text-danger);
}
</style>
