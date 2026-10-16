<script setup lang="ts">
/**
 * 내용관리 > 파일 올리기 (기관 관리자) — decisions.md 2026-10-06 · 사이트 가져오기, 2026-10-12 · 올리는 곳 하나로
 * 퍼블리싱 폴더(또는 고친 파일만)를 고르면 HTML·CSS·이미지를 나눠 처리한다. 터미널 `pnpm cms:upload`도 같은 처리(siteUpload.ts)를 쓴다.
 * ① 고르기 ② 이미지: 같은 이름 이미지 내용 바꾸기(주소 그대로라 쓰는 곳 모두 반영) ③ 본문 CSS: 같은 이름 파일만 바꾸기
 * ④ HTML: 묶음별 주소 앞 경로·메뉴 분류, 같은 주소면 본문 업데이트 ⑤ 검사 통과 페이지 한 번에 게시
 */
import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import { Badge, Button, Select, Spinner } from '@hanui/vue';
import { sanitizeHtml, type AdminSiteCss, type SiteImage } from '@hanui-cms/api';
import { toKrdsBody } from '@hanui-cms/views';
import { adminApi } from '../../composables/useAuth';
import { contentStyle, loadContentPolicy } from '../../composables/contentPolicy';
import { parseDocument } from '../../composables/dom';
import {
  CLASS_CONVERT_LABEL,
  CLASS_RENAME,
  NO_SECTION,
  BULK_MAX,
  classTags,
  cleanClasses,
  collectClasses,
  convertClasses,
  defaultRemoveClasses,
  groupRows,
  type BulkRow,
  type ClassConvert,
  type ExistingPage,
  type PickedEntry,
} from '../../composables/bulkImport';
import {
  checkTargets,
  defaultSections,
  importPages,
  indexSiteImages,
  linkMenu,
  loadExistingPages,
  planImageReplace,
  publishPassed,
  readPicked,
  replaceImages,
  type ImageReplace,
  type ImportResult,
  type SectionSetting,
} from '../../composables/siteUpload';
import { themeKeepClasses } from '../../composables/siteCssProduct';
import SiteCssForm from '../../components/SiteCssForm.vue';
import { adminHref } from '../../config';


// ---- 기존 페이지 (같은 주소면 업데이트)·사이트 이미지 (같은 이름이면 바꾸기)
const existing = ref<Map<string, ExistingPage> | null>(null);
const siteImages = ref(new Map<string, SiteImage[]>());
const loadError = ref(false);
const loadSiteImages = async () => {
  siteImages.value = indexSiteImages(await adminApi.listSiteImages());
};
onMounted(async () => {
  void loadContentPolicy();
  try {
    [existing.value] = await Promise.all([loadExistingPages(adminApi), loadSiteImages()]);
  } catch {
    loadError.value = true;
  }
});

// ---- ① 고르기
const rows = ref<BulkRow[]>([]);
const images = ref<PickedEntry[]>([]);
const cssEntries = ref<PickedEntry[]>([]);
const folderInput = ref<HTMLInputElement | null>(null);
const filesInput = ref<HTMLInputElement | null>(null);
const status = ref('');
const statusRef = ref<HTMLElement | null>(null);
const announce = async (text: string, focus = false) => {
  status.value = '';
  await nextTick();
  status.value = text;
  if (focus) statusRef.value?.focus();
};

/** 묶음별 설정 — 이번에 가져올지, 주소 앞 경로, 메뉴 분류로 만들기 (많으면 묶음별로 나눠 가져온다) */
const sections = reactive<Record<string, SectionSetting>>({});
const picked = ref(false);

const onPick = async (event: Event) => {
  const target = event.target as HTMLInputElement;
  const entries = Array.from(target.files ?? []).map((file) => ({ file, path: file.webkitRelativePath || file.name }));
  target.value = '';
  await announce('파일을 읽는 중…');
  const set = await readPicked(entries);
  if (!set.rows.length && !set.css.length && !set.images.length) return announce('올릴 파일이 없습니다. HTML·CSS·이미지가 든 폴더나 파일을 고르세요.', true);
  await loadSiteImages().catch(() => undefined);
  rows.value = set.rows;
  images.value = set.images;
  cssEntries.value = set.css.length ? [...set.css, ...set.images] : [];
  cssSaved.value = null;
  imagePlan.value = planImageReplace(set.images, siteImages.value);
  imageSkip.value = new Set();
  imageDone.value = null;
  for (const key of Object.keys(sections)) delete sections[key];
  Object.assign(sections, defaultSections(set.rows));
  results.value = [];
  published.value = null;
  picked.value = true;
  await resetClassChoice();
  const skipped = rows.value.filter((r) => !r.include).length;
  await announce(
    `읽었습니다 — HTML ${set.rows.length}개${set.htmlOver ? `(${BULK_MAX}개까지)` : ''}, CSS ${set.css.length}개, 이미지 ${set.images.length}개` +
      `${imagePlan.value.replace.length ? `(사이트에 같은 이름 ${imagePlan.value.replace.length}개)` : ''}` +
      `${skipped ? `, 빼 둔 HTML ${skipped}개` : ''}. 아래 단계를 위에서부터 진행하세요.`,
    true
  );
};

// ---- ② 이미지 바꾸기 — 같은 이름 이미지의 내용만 바꾼다(주소 그대로)
const imagePlan = ref<{ replace: ImageReplace[]; fresh: PickedEntry[] }>({ replace: [], fresh: [] });
const imageSkip = ref(new Set<string>());
const imageBusy = ref(false);
const imageDone = ref<{ replaced: number; failed: string[] } | null>(null);
const toggleImage = (name: string, on: boolean) => {
  const next = new Set(imageSkip.value);
  if (on) next.delete(name);
  else next.add(name);
  imageSkip.value = next;
};
const usesOf = (plan: ImageReplace) => [...new Set(plan.targets.flatMap((t) => t.usedBy.map((u) => u.label)))];
const runImages = async () => {
  imageBusy.value = true;
  const chosen = imagePlan.value.replace.filter((p) => !imageSkip.value.has(p.picked.file.name));
  imageDone.value = await replaceImages(adminApi, chosen, (t) => (status.value = t));
  imageBusy.value = false;
  await announce(`이미지 ${chosen.length}개를 바꿨습니다(쓰는 곳 모두 반영, 공개 화면은 1분 안에 바뀜).${imageDone.value.failed.length ? ` 실패 ${imageDone.value.failed.length}개.` : ''}`, true);
};

// ---- ③ 본문 CSS
const cssSaved = ref<AdminSiteCss | null>(null);

// ---- 원본 디자인 클래스 정리 (decisions.md 2026-10-12 · 가져오기 기본은 제목·목록·표 = KRDS)
// 남김(본문 CSS가 꾸미는 고유 블록) · 지움(표·제목·목록이 KRDS 기본 모양) · KRDS로 바꿈(제목처럼 꾸민 글자 → 제목, 목록 → 구역)
// 기본: 제목·표에만 붙은 클래스는 지움, 그 밖은 본문 CSS가 꾸미면 남김
const cleanOn = ref(true);
const removeClasses = ref(new Set<string>());
const convertMap = ref(new Map<string, ClassConvert>());
const keepFromTheme = ref(new Set<string>());
const includedHtml = computed(() => rows.value.filter((r) => r.include).map((r) => r.parsed.html));
const classStats = computed(() => collectClasses(includedHtml.value));
const tagsOfClass = computed(() => classTags(includedHtml.value));
type ClassChoice = 'keep' | 'remove' | ClassConvert;
const classOptions = [
  { value: 'keep', label: '남김 (원본 모양)' },
  { value: 'remove', label: '지움 (KRDS 기본 모양)' },
  ...Object.entries(CLASS_CONVERT_LABEL).map(([value, label]) => ({ value, label })),
];
const choiceOf = (name: string): ClassChoice => convertMap.value.get(name) ?? (removeClasses.value.has(name) ? 'remove' : 'keep');
const setChoice = (name: string, choice: string) => {
  const remove = new Set(removeClasses.value);
  const convert = new Map(convertMap.value);
  remove.delete(name);
  convert.delete(name);
  if (choice === 'remove') remove.add(name);
  else if (choice !== 'keep') {
    convert.set(name, choice as ClassConvert);
    remove.add(name); // 바꾼 뒤 남은 같은 클래스(목록 아닌 요소 등)도 지운다
  }
  removeClasses.value = remove;
  convertMap.value = convert;
};
const resetClassChoice = async () => {
  keepFromTheme.value = await themeKeepClasses();
  removeClasses.value = defaultRemoveClasses(classStats.value.map(([c]) => c), tagsOfClass.value, keepFromTheme.value);
  convertMap.value = new Map();
};
/** 원본 클래스 정리 — KRDS로 바꾸기 → 지우기 (미리보기·가져오기 같은 규칙) */
const cleanBody = (html: string) => cleanClasses(convertClasses(html, convertMap.value).html, removeClasses.value).html;
const renameNames = Object.keys(CLASS_RENAME);
/** 본문 CSS를 등록하면 그 CSS가 꾸미는 클래스를 다시 "남김"으로 */
const onCssSaved = async (saved: AdminSiteCss, failed: string[]) => {
  cssSaved.value = saved;
  await loadSiteImages().catch(() => undefined);
  await resetClassChoice();
  await announce(
    `본문 CSS를 등록했습니다(규칙 ${saved.rules}개). 이 CSS가 꾸미는 원본 클래스는 남기도록 다시 골랐습니다.` + (failed.length ? ` 올리지 못한 이미지 ${failed.length}개.` : ''),
    true
  );
};

// ---- ④ HTML 확인
const groups = computed(() => groupRows(rows.value.filter((r) => r.include)));
const excluded = computed(() => rows.value.filter((r) => !r.include));
/** 이번에 가져올 행 — 포함한 파일 중 켜 둔 묶음 */
const active = computed(() => rows.value.filter((r) => r.include && sections[r.section]?.on !== false));
const checks = computed(() => (existing.value ? checkTargets({ sections, existing: existing.value }, active.value) : new Map()));
const allChecks = computed(() => (existing.value ? checkTargets({ sections, existing: existing.value }, rows.value) : new Map()));
const counts = computed(() => {
  const list = [...checks.value.values()];
  return { total: list.length, update: list.filter((c) => c.mode === 'update').length, errors: list.filter((c) => c.error).length };
});
const previewOpen = ref(new Set<BulkRow>());
const togglePreview = (row: BulkRow) => {
  const next = new Set(previewOpen.value);
  if (next.has(row)) next.delete(row);
  else next.add(row);
  previewOpen.value = next;
};
/** 미리보기 — 서버와 같은 규칙으로 정리한 본문 (이미지는 아직 올리지 않아 비어 보일 수 있음) */
const previewOf = (row: BulkRow) => {
  const html = cleanOn.value ? cleanBody(row.parsed.html) : row.parsed.html;
  return toKrdsBody(sanitizeHtml(html, parseDocument, { style: contentStyle.value }).html);
};
const setInclude = async (row: BulkRow, on: boolean) => {
  row.include = on;
  sections[row.section] ??= { on: true, prefix: '', menu: row.section !== NO_SECTION };
  await announce(on ? `${row.fileName}을(를) 가져올 목록에 넣었습니다.` : `${row.fileName}을(를) 뺐습니다.`);
};

// ---- 가져오기
/** 가져올 때 자동 고치기 (제목 단계 맞추기·h1→h2·표 scope·새 창 안내·id 정리) — 의미 판단이 필요 없는 것만 */
const autoFix = ref(true);
const running = ref(false);
const progress = ref('');
const results = ref<ImportResult[]>([]);
/** 실패한 행 — "실패한 것만 다시 시도" */
const failedRows = ref<BulkRow[]>([]);
const menuNote = ref('');
const resultsRef = ref<HTMLElement | null>(null);

const run = async (only?: BulkRow[]) => {
  if (!existing.value || running.value) return;
  if (!only && counts.value.errors) {
    const first = [...checks.value.entries()].find(([, c]) => c.error)![0] as BulkRow;
    await announce(`주소를 확인할 페이지가 ${counts.value.errors}개 있습니다.`);
    document.getElementById(`import-tail-${rows.value.indexOf(first)}`)?.focus();
    return;
  }
  running.value = true;
  menuNote.value = '';
  published.value = null;
  const targets = only ?? groupRows(active.value).flatMap((g) => g.rows);
  const options = {
    rows: rows.value,
    targets,
    sections,
    images: images.value,
    existing: existing.value,
    removeClasses: cleanOn.value ? removeClasses.value : null,
    convertClasses: convertMap.value,
    autoFix: autoFix.value,
    siteImages: siteImages.value,
  };
  const outcome = await importPages(adminApi, options, (t) => (progress.value = t));
  // 다시 시도면 같은 주소 결과를 바꿔 끼운다
  results.value = only ? [...results.value.filter((r) => !outcome.results.some((x) => x.path === r.path)), ...outcome.results] : outcome.results;
  failedRows.value = outcome.failedRows;
  progress.value = '메뉴 연결 중…';
  menuNote.value = await linkMenu(adminApi, options, targets, results.value, (r) => allChecks.value.get(r)?.path);
  running.value = false;
  progress.value = '';
  await nextTick();
  resultsRef.value?.focus();
};

// ---- ⑤ 한 번에 게시
const okResults = computed(() => results.value.filter((r) => r.id));
const publishable = computed(() => okResults.value.filter((r) => r.blocking === 0));
const publishing = ref(false);
const published = ref<{ ok: number; failed: string[] } | null>(null);
const publishedRef = ref<HTMLElement | null>(null);
const publishAll = async () => {
  if (publishing.value) return;
  publishing.value = true;
  published.value = await publishPassed(adminApi, results.value);
  publishing.value = false;
  await nextTick();
  publishedRef.value?.focus();
};

const TERMINAL_EXAMPLE = 'pnpm cms:upload ~/github/2000n-site';
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">파일 올리기</h1>
    </div>
    <p class="admin-page-desc">
      HTML·CSS·이미지를 모두 여기서 올립니다. 처음에는 퍼블리싱 폴더째, 고칠 때는 <strong>고친 파일만</strong> 골라도 됩니다 —
      이미지는 같은 이름 이미지를 바꾸고(쓰는 곳 모두 반영), CSS는 같은 이름 파일만 바꾸고, HTML은 같은 주소 페이지의 본문을 업데이트합니다.
    </p>
    <div class="admin-import-terminal">
      <p><strong>터미널로도 올릴 수 있습니다</strong> (같은 규칙 · 개발자·퍼블리셔용, CMS 저장소 폴더에서):</p>
      <!-- 긴 명령은 가로로 스크롤된다 — 키보드로도 스크롤할 수 있게 -->
      <pre tabindex="0" role="region" aria-label="터미널 명령 예"><code>{{ TERMINAL_EXAMPLE }}</code></pre>
      <p class="admin-import-hint">
        관리자 아이디·비밀번호를 물어봅니다. <code>--publish</code> 검사 통과 페이지 게시 · <code>--no-menu</code> 메뉴 연결 안 함 ·
        <code>--dry-run</code> 올리지 않고 무엇을 할지만 보기 · <code>--help</code> 모든 옵션.
      </p>
    </div>

    <p v-if="loadError" class="admin-alert" role="alert">페이지·이미지 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
    <Spinner v-else-if="!existing" label="페이지 목록을 불러오는 중" />
    <template v-else>
      <!-- ① -->
      <section class="admin-import-step" aria-labelledby="import-step1">
        <h2 id="import-step1" class="admin-import-title">1. 파일 고르기</h2>
        <div class="admin-import-actions">
          <Button size="medium" :disabled="running" @click="folderInput?.click()">폴더 고르기</Button>
          <Button size="medium" variant="secondary" :disabled="running" @click="filesInput?.click()">파일 고르기 (HTML·CSS·이미지 여러 개)</Button>
        </div>
        <p class="admin-import-hint">
          폴더 안의 HTML·CSS·이미지를 나눠 읽습니다(layout·include 폴더의 조각 파일은 뺌). HTML은 {{ BULK_MAX }}개까지. 이미지 파일 이름은 사이트 전체에서 겹치지 않게 씁니다.
        </p>
        <input ref="folderInput" type="file" webkitdirectory hidden @change="onPick" />
        <input ref="filesInput" type="file" multiple accept=".html,.htm,.css,.png,.jpg,.jpeg,.webp,.gif" hidden @change="onPick" />
      </section>

      <div ref="statusRef" role="status" class="admin-import-status" tabindex="-1">
        <p v-if="status || progress">{{ progress || status }}</p>
      </div>

      <!-- ② 같은 이름 이미지 바꾸기 -->
      <section v-if="picked && imagePlan.replace.length" class="admin-import-step" aria-labelledby="import-images">
        <h2 id="import-images" class="admin-import-title">이미지 바꾸기 — 사이트에 같은 이름 이미지 {{ imagePlan.replace.length }}개</h2>
        <p class="admin-import-hint">주소는 그대로 두고 내용만 바꿉니다. 이 이미지를 쓰는 모든 페이지·본문 CSS에 바로 반영됩니다(공개 화면은 1분 안에). 바꾸지 않을 이미지는 체크를 끄세요.</p>
        <p v-if="imageDone" class="admin-import-done">
          바꿈 — {{ imageDone.replaced }}개<template v-if="imageDone.failed.length">, 실패: {{ imageDone.failed.join(' / ') }}</template>
        </p>
        <template v-else>
          <ul class="admin-import-images">
            <li v-for="plan in imagePlan.replace" :key="plan.picked.path" class="krds-form-check">
              <input
                :id="`import-image-${plan.picked.path}`"
                type="checkbox"
                :checked="!imageSkip.has(plan.picked.file.name)"
                :disabled="imageBusy"
                @change="toggleImage(plan.picked.file.name, ($event.target as HTMLInputElement).checked)"
              />
              <label :for="`import-image-${plan.picked.path}`">
                <code>{{ plan.picked.file.name }}</code> <span class="admin-import-count">쓰는 곳: {{ usesOf(plan).join(', ') }}</span>
              </label>
            </li>
          </ul>
          <div class="admin-import-actions admin-import-run">
            <Button size="medium" :disabled="imageBusy || imageSkip.size === imagePlan.replace.length" @click="runImages">
              {{ imageBusy ? '바꾸는 중…' : `이미지 ${imagePlan.replace.length - imageSkip.size}개 바꾸기` }}
            </Button>
          </div>
        </template>
        <p v-if="imagePlan.fresh.length" class="admin-import-hint">
          새 이미지 {{ imagePlan.fresh.length }}개는 아래 HTML·CSS가 쓰면 그때 함께 올라갑니다.
        </p>
      </section>

      <!-- ③ 본문 CSS (그래야 원본 클래스가 남는다 — HTML보다 먼저) -->
      <section v-if="picked && cssEntries.length" class="admin-import-step" aria-labelledby="import-css">
        <h2 id="import-css" class="admin-import-title">본문 CSS</h2>
        <p class="admin-import-hint">
          HTML을 가져오기 <strong>전에</strong> 등록하세요 — 등록한 CSS가 꾸미는 원본 클래스는 아래 "원본 디자인 클래스"에서 자동으로 남습니다.
          본문에만 적용되고 헤더·메뉴·푸터의 KRDS 틀은 바뀌지 않습니다. 원본 디자인 없이 KRDS 기본 모양으로 가져오려면 건너뛰세요.
        </p>
        <p v-if="cssSaved" class="admin-import-done">
          등록함 — <code>{{ cssSaved.sources.join(', ') }}</code>, 규칙 {{ cssSaved.rules }}개. 빼기·되돌리기는 환경설정 &gt; 본문 CSS.
        </p>
        <SiteCssForm v-else :entries="cssEntries" :site-images="siteImages" id-prefix="import-css" @saved="onCssSaved" />
      </section>

      <p v-if="picked && !rows.length" class="admin-import-hint">고른 파일에 HTML이 없습니다 — 이미지·CSS만 바꿀 때는 위 단계만 하면 됩니다.</p>

      <!-- ② -->
      <section v-if="rows.length" class="admin-import-step" aria-labelledby="import-step2">
        <h2 id="import-step2" class="admin-import-title">HTML 페이지 — 묶음·주소 확인</h2>
        <p class="admin-import-hint">
          묶음은 HTML의 왼쪽 메뉴 제목(없으면 현재 위치)으로 정했습니다. 묶음마다 주소 앞 경로를 한 번 정하고, 페이지마다 뒷부분을 확인하세요(하위 폴더에 있으면 폴더·파일 이름이 주소가 됩니다).
          페이지가 많으면 묶음 체크를 끄고 <strong>묶음별로 나눠 가져오세요</strong> — 같은 주소는 다시 가져와도 본문만 업데이트됩니다.
        </p>

        <section
          v-for="(group, gi) in groups"
          :key="group.section"
          class="admin-import-group"
          :class="{ 'is-off': sections[group.section]?.on === false }"
          :aria-labelledby="`import-group-${gi}`"
        >
          <div class="admin-import-group-head">
            <span class="krds-form-check admin-import-group-on">
              <input :id="`import-on-${gi}`" v-model="sections[group.section]!.on" type="checkbox" :disabled="running" />
              <label :for="`import-on-${gi}`">
                <span :id="`import-group-${gi}`" class="admin-import-group-title">{{ group.section }}</span>
                <span class="admin-import-count">({{ group.rows.length }})</span><span class="sr-only"> 묶음 이번에 가져오기</span>
              </label>
            </span>
            <label class="admin-import-prefix">
              주소 앞 경로<span class="sr-only"> ({{ group.section }})</span>
              <input v-model="sections[group.section]!.prefix" class="krds-input small" placeholder="예: center" spellcheck="false" :disabled="running" />
            </label>
            <span v-if="group.section !== NO_SECTION" class="krds-form-check">
              <input :id="`import-menu-${gi}`" v-model="sections[group.section]!.menu" type="checkbox" :disabled="running" />
              <label :for="`import-menu-${gi}`">메뉴 분류 "{{ group.section }}"로 연결</label>
            </span>
          </div>
          <ul class="admin-import-rows">
            <li v-for="row in group.rows" :key="row.filePath" class="admin-import-row">
              <div class="admin-import-row-main">
                <span class="admin-import-file">
                  {{ row.filePath }}
                  <Badge :color="allChecks.get(row)?.mode === 'update' ? 'warning' : 'primary'" variant="bg-light" size="small">
                    {{ allChecks.get(row)?.mode === 'update' ? '업데이트' : '새 페이지' }}
                  </Badge>
                </span>
                <label class="admin-import-field">
                  제목<span class="sr-only"> ({{ row.fileName }})</span>
                  <input v-model="row.title" class="krds-input small" :disabled="running" />
                </label>
                <label class="admin-import-field">
                  주소<span class="sr-only"> ({{ row.fileName }})</span>
                  <span class="admin-import-path-input">
                    <span class="admin-import-prefix-view" aria-hidden="true">/{{ sections[row.section]?.prefix ? `${sections[row.section]!.prefix.replace(/^\/+|\/+$/g, '')}/` : '' }}</span>
                    <input
                      :id="`import-tail-${rows.indexOf(row)}`"
                      v-model="row.tail"
                      class="krds-input small"
                      :class="{ 'is-error': allChecks.get(row)?.error }"
                      :aria-invalid="allChecks.get(row)?.error ? 'true' : undefined"
                      :aria-describedby="`import-path-note-${rows.indexOf(row)}`"
                      spellcheck="false"
                      :disabled="running"
                    />
                  </span>
                </label>
                <span class="admin-import-row-actions">
                  <Button size="small" variant="tertiary" :aria-expanded="previewOpen.has(row)" @click="togglePreview(row)">
                    미리보기<span class="sr-only"> {{ row.title }}</span>
                  </Button>
                  <Button size="small" variant="tertiary" :disabled="running" @click="setInclude(row, false)">
                    빼기<span class="sr-only"> {{ row.title }}</span>
                  </Button>
                </span>
              </div>
              <p :id="`import-path-note-${rows.indexOf(row)}`" :class="allChecks.get(row)?.error ? 'form-hint-invalid' : 'admin-import-hint'">
                {{ allChecks.get(row)?.error ?? `공개 주소 /${allChecks.get(row)?.path}${allChecks.get(row)?.mode === 'update' ? ' — 이 주소의 페이지 본문을 바꿉니다(초안)' : ''}` }}
              </p>
              <p v-for="n in row.notes" :key="n" class="admin-import-note">{{ n }}</p>
              <!-- eslint-disable-next-line vue/no-v-html -- 서버와 같은 허용 목록으로 정리한 본문 -->
              <div v-if="previewOpen.has(row)" class="cms-body-frame"><div class="cms-post-body admin-import-preview" v-html="previewOf(row)"></div></div>
            </li>
          </ul>
        </section>

        <section v-if="classStats.length" class="admin-import-group" aria-labelledby="import-classes-title">
          <h3 id="import-classes-title" class="admin-import-group-title">원본 디자인 클래스</h3>
          <span class="krds-form-check">
            <input id="import-clean" v-model="cleanOn" type="checkbox" :disabled="running" />
            <label for="import-clean">가져올 때 원본 클래스 정리 (제목·목록·표를 KRDS 모양으로)</label>
          </span>
          <p class="admin-import-hint">
            클래스마다 고릅니다 — <strong>지움</strong>: 표·제목·목록이 KRDS 기본 모양 ·
            <strong>KRDS로 바꿈</strong>: 제목처럼 꾸민 글자를 KRDS 제목으로, 목록을 구역(항목 첫 글자 = 제목)으로 ·
            <strong>남김</strong>: KRDS에 대응이 없는 고유 블록(조직도 등). 그 CSS는 본문 CSS(환경설정 &gt; 본문 CSS)에 둡니다.
            기본으로 제목·표에만 붙은 클래스는 지우고<template v-if="keepFromTheme.size">, 본문 CSS가 꾸미는 그 밖의 클래스는 남겼습니다</template>.
            숨김 글자 클래스({{ renameNames.join('·') }})는 KRDS sr-only로 바꿉니다. 미리보기에 바로 반영됩니다.
          </p>
          <ul v-if="cleanOn" class="admin-import-classes">
            <li v-for="[name, n] in classStats" :key="name" class="admin-import-class">
              <label :for="`import-class-${name}`">
                <code>{{ name }}</code>
                <span class="admin-import-count">{{ [...(tagsOfClass.get(name) ?? [])].join('·') }} {{ n }}곳</span>
                <Badge v-if="keepFromTheme.has(name)" variant="bg-light" color="primary" size="small">본문 CSS</Badge>
              </label>
              <Select
                :id="`import-class-${name}`"
                :model-value="choiceOf(name)"
                :options="classOptions"
                size="small"
                :disabled="running"
                @update:model-value="setChoice(name, $event)"
              />
            </li>
          </ul>
        </section>

        <details v-if="excluded.length" class="admin-import-excluded">
          <summary>빼 둔 파일 {{ excluded.length }}개 — 첫 화면·기능 화면·본문 영역 없음</summary>
          <ul>
            <li v-for="row in excluded" :key="row.filePath">
              <strong>{{ row.filePath }}</strong> ({{ row.title }})
              <Button size="small" variant="tertiary" :disabled="running" @click="setInclude(row, true)">
                넣기<span class="sr-only"> {{ row.fileName }}</span>
              </Button>
              <p v-for="n in row.notes" :key="n" class="admin-import-note">{{ n }}</p>
            </li>
          </ul>
        </details>

        <div class="admin-import-actions admin-import-run">
          <span class="krds-form-check admin-import-autofix">
            <input id="import-autofix" v-model="autoFix" type="checkbox" :disabled="running" />
            <label for="import-autofix">가져올 때 자동 고치기 (제목 단계 맞추기·표 scope·새 창 안내·id 정리)</label>
          </span>
          <span class="admin-import-hint">새 페이지 {{ counts.total - counts.update }}개 · 업데이트 {{ counts.update }}개<template v-if="counts.errors"> · 주소 확인 {{ counts.errors }}개</template></span>
          <Button size="medium" :disabled="running || !counts.total" @click="run()">
            {{ running ? '가져오는 중…' : `${counts.total}개 가져오기 (초안)` }}
          </Button>
        </div>
      </section>

      <!-- ③ ④ -->
      <section v-if="results.length" ref="resultsRef" class="admin-import-step" tabindex="-1" aria-labelledby="import-step3">
        <h2 id="import-step3" class="admin-import-title">
          결과 — {{ okResults.length }}개 완료{{ results.length > okResults.length ? `, ${results.length - okResults.length}개 실패` : '' }}
        </h2>
        <p v-if="menuNote" class="admin-import-hint">{{ menuNote }}</p>
        <p v-if="failedRows.length" class="admin-import-actions">
          <Button size="small" variant="secondary" :disabled="running" @click="run([...failedRows])">실패한 {{ failedRows.length }}개만 다시 시도</Button>
        </p>
        <ul class="admin-import-results">
          <li v-for="r in results" :key="r.path">
            <template v-if="r.id">
              <Badge :color="r.blocking ? 'danger' : 'success'" variant="bg-light" size="small">{{ r.blocking ? `고칠 항목 ${r.blocking}` : '검사 통과' }}</Badge>
              <a :href="adminHref(`/pages/${r.id}/edit`)">{{ r.title }}</a>
              <span class="admin-import-path">/{{ r.path }} · {{ r.mode === 'update' ? '업데이트' : '새 페이지' }}<template v-if="r.images"> · 이미지 {{ r.images }}곳</template><template v-if="r.fixed"> · 자동 고침 {{ r.fixed }}곳</template><template v-if="r.links"> · 링크 {{ r.links }}개 새 주소로</template></span>
            </template>
            <template v-else>
              <strong>{{ r.title }}</strong> <span class="admin-import-path">/{{ r.path }}</span> — <span class="admin-import-error">{{ r.error }}</span>
            </template>
          </li>
        </ul>
        <div v-if="okResults.length" class="admin-import-actions admin-import-run">
          <span class="admin-import-hint">고칠 항목이 있는 페이지는 열어서 고친 뒤 게시하세요(게시 전 검사·자동 고치기).</span>
          <Button size="medium" :disabled="publishing || !publishable.length || !!published" @click="publishAll">
            {{ publishing ? '게시 중…' : `검사 통과 ${publishable.length}개 한 번에 게시` }}
          </Button>
        </div>
        <div v-if="published" ref="publishedRef" class="admin-import-published" tabindex="-1" role="status">
          <p><strong>{{ published.ok }}개를 게시했습니다.</strong><template v-if="published.failed.length"> {{ published.failed.length }}개는 실패:</template></p>
          <ul v-if="published.failed.length">
            <li v-for="f in published.failed" :key="f">{{ f }}</li>
          </ul>
        </div>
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
.admin-import-status:focus,
.admin-import-published:focus {
  outline: 0.2rem solid var(--krds-light-color-border-primary);
  outline-offset: 0.2rem;
}
.admin-import-title {
  margin-bottom: var(--krds-gap-3);
  font-size: var(--krds-pc-font-size-heading-xsmall);
  font-weight: var(--krds-font-weight-bold);
}
/* 버튼 글자가 길어도 좁은 화면에서 줄바꿈 (가로 넘침 방지) */
.admin-import-actions :deep(.krds-btn) {
  max-width: 100%;
  height: auto;
  white-space: normal;
  text-align: left;
}
.admin-import-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--krds-gap-2);
}
.admin-import-run {
  justify-content: flex-end;
}
.admin-import-autofix {
  margin-right: auto;
  margin-top: var(--krds-gap-5);
}
.admin-import-terminal {
  margin-bottom: var(--krds-gap-7);
  padding: var(--krds-padding-5);
  border-radius: var(--krds-radius-medium3);
  background: var(--krds-light-color-surface-gray-subtler);
}
.admin-import-terminal pre {
  margin: var(--krds-gap-2) 0;
  padding: var(--krds-padding-3) var(--krds-padding-4);
  border-radius: var(--krds-radius-medium1);
  background: var(--krds-light-color-surface-inverse-static);
  color: var(--krds-light-color-text-inverse-static);
  overflow-x: auto;
}
.admin-import-images {
  display: flex;
  flex-direction: column;
  gap: var(--krds-gap-2);
  margin: var(--krds-gap-3) 0;
}
.admin-import-done {
  font-weight: var(--krds-font-weight-bold);
}
.admin-import-hint {
  margin-top: var(--krds-gap-1);
  color: var(--krds-light-color-text-subtle);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-import-status p {
  margin-bottom: var(--krds-gap-5);
  font-weight: var(--krds-font-weight-bold);
}
.admin-import-group {
  margin-top: var(--krds-gap-5);
  padding-top: var(--krds-gap-5);
  border-top: 0.1rem solid var(--krds-light-color-divider-gray-light);
}
.admin-import-group.is-off .admin-import-rows {
  opacity: 0.55;
}
.admin-import-group-on label {
  display: inline-flex;
  align-items: baseline;
  gap: var(--krds-gap-1);
}
.admin-import-group-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--krds-gap-5);
  margin-bottom: var(--krds-gap-3);
}
.admin-import-group-title {
  font-weight: var(--krds-font-weight-bold);
  font-size: var(--krds-pc-font-size-body-large, 1.9rem);
}
.admin-import-count {
  color: var(--krds-light-color-text-subtle);
  font-weight: normal;
}
.admin-import-prefix,
.admin-import-field {
  display: flex;
  flex-direction: column;
  gap: var(--krds-gap-1);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-import-rows {
  display: flex;
  flex-direction: column;
}
.admin-import-row {
  padding: var(--krds-padding-3) 0;
  border-bottom: 0.1rem solid var(--krds-light-color-divider-gray-light);
}
.admin-import-row-main {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr) minmax(0, 1.4fr) auto;
  align-items: end;
  gap: var(--krds-gap-3);
}
.admin-import-file {
  align-self: center;
  overflow-wrap: anywhere;
}
.admin-import-path-input {
  display: flex;
  align-items: center;
  gap: var(--krds-gap-1);
}
.admin-import-prefix-view {
  color: var(--krds-light-color-text-subtle);
  white-space: nowrap;
}
.admin-import-row-actions {
  display: flex;
  gap: var(--krds-gap-1);
}
.admin-import-note {
  color: var(--krds-light-color-text-warning);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-import-preview {
  max-height: 32rem;
  margin-top: var(--krds-gap-3);
  padding: var(--krds-padding-5);
  overflow: auto;
  border: 0.1rem dashed var(--krds-light-color-divider-gray-light);
  border-radius: var(--krds-radius-medium2);
}
.admin-import-classes {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(36rem, 1fr));
  gap: var(--krds-gap-3) var(--krds-gap-7);
  margin-top: var(--krds-gap-3);
}
.admin-import-class {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--krds-gap-3);
}
.admin-import-classes label {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--krds-gap-1);
}
.admin-import-class .krds-form-select {
  flex: 0 0 20rem;
}
.admin-import-excluded {
  margin-top: var(--krds-gap-5);
}
.admin-import-excluded summary {
  cursor: pointer;
  font-weight: var(--krds-font-weight-bold);
}
.admin-import-excluded li {
  margin-top: var(--krds-gap-3);
}
.admin-import-results li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--krds-gap-2);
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
.admin-import-published {
  margin-top: var(--krds-gap-3);
}
@media (max-width: 1023px) {
  .admin-import-row-main {
    grid-template-columns: 1fr;
  }
}
</style>
