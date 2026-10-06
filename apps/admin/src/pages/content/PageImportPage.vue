<script setup lang="ts">
/**
 * 내용관리 > 사이트 가져오기 (기관 관리자) — decisions.md 2026-10-06 · 사이트 가져오기
 * 퍼블리싱 폴더 하나를 고르면 HTML·이미지를 나누고, HTML마다 본문 영역만 가져와 고정 페이지 초안으로 만든다.
 * ① 폴더(또는 파일) 고르기 ② 묶음(왼쪽 메뉴 제목)별로 주소 앞 경로·메뉴 분류 여부를 정하고 페이지마다 확인·미리보기
 * ③ 가져오기 — 같은 주소 페이지가 있으면 본문 업데이트(컨펌 후 수정본 다시 올리기) ④ 검사 통과한 페이지 한 번에 게시
 */
import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import { Badge, Button, Spinner } from '@hanui/vue';
import { ApiError, MENU_GROUPS_MAX, MENU_LABEL_MAX, checkContent, sanitizeHtml, type AdminMenuGroup } from '@hanui-cms/api';
import { toKrdsBody } from '@hanui-cms/views';
import { adminApi } from '../../composables/useAuth';
import { contentStyle, loadContentPolicy } from '../../composables/contentPolicy';
import { parseBody, parseDocument } from '../../composables/htmlBody';
import { BULK_MAX, CLASS_RENAME, NO_SECTION, checkRows, cleanClasses, collectClasses, groupRows, partitionFiles, rewriteLinks, suggestPrefix, toBulkRow, type BulkRow, type ExistingPage, type PickedEntry } from '../../composables/bulkImport';
import { listBodyImages, matchFiles, replaceSources } from '../../composables/bodyImages';
import { applyAutoFix } from '../../composables/autoFix';
import { themeKeepClasses } from '../../composables/themeContent';

// ---- 기존 페이지 (같은 주소면 업데이트)
const existing = ref<Map<string, ExistingPage> | null>(null);
const loadError = ref(false);
const loadExisting = async () => {
  const [live, trashed] = await Promise.all([adminApi.listPages(), adminApi.listPages({ status: 'trashed' })]);
  existing.value = new Map([...trashed, ...live].map((p) => [p.path, { id: p.id, status: p.status }]));
};
onMounted(async () => {
  void loadContentPolicy();
  try {
    await loadExisting();
  } catch {
    loadError.value = true;
  }
});

// ---- ① 고르기
const rows = ref<BulkRow[]>([]);
const images = ref<PickedEntry[]>([]);
const styleCount = ref(0);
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
const sections = reactive<Record<string, { on: boolean; prefix: string; menu: boolean }>>({});

const onPick = async (event: Event) => {
  const target = event.target as HTMLInputElement;
  const entries = Array.from(target.files ?? []).map((file) => ({ file, path: file.webkitRelativePath || file.name }));
  target.value = '';
  const parts = partitionFiles(entries);
  if (!parts.html.length) return announce('HTML 파일이 없습니다. 퍼블리싱 폴더나 HTML 파일을 고르세요.', true);
  const html = parts.html.slice(0, BULK_MAX);
  rows.value = await Promise.all(html.map(async (e) => toBulkRow(e.file.name, e.path, await e.file.text())));
  images.value = parts.images;
  styleCount.value = parts.styles.length;
  for (const key of Object.keys(sections)) delete sections[key];
  for (const g of groupRows(rows.value)) sections[g.section] = { on: true, prefix: suggestPrefix(g.rows), menu: g.section !== NO_SECTION };
  results.value = [];
  published.value = null;
  await resetClassChoice();
  const skipped = rows.value.filter((r) => !r.include).length;
  await announce(
    `HTML ${rows.value.length}개${parts.html.length > BULK_MAX ? `(${BULK_MAX}개까지)` : ''}·이미지 ${parts.images.length}개를 읽었습니다. ` +
      `묶음 ${groups.value.length}개${skipped ? `, 빼 둔 파일 ${skipped}개` : ''}. 묶음마다 주소 앞 경로를 정하세요.`,
    true
  );
};

// ---- 원본 디자인 클래스 정리 — 지우면 표·제목·목록이 KRDS 기본 모양, 테마가 꾸미는 고유 블록 클래스는 기본으로 남김
const cleanOn = ref(true);
const removeClasses = ref(new Set<string>());
const keepFromTheme = ref(new Set<string>());
const classStats = computed(() => collectClasses(rows.value.filter((r) => r.include).map((r) => r.parsed.html)));
const toggleClass = (name: string, remove: boolean) => {
  const next = new Set(removeClasses.value);
  if (remove) next.add(name);
  else next.delete(name);
  removeClasses.value = next;
};
const resetClassChoice = async () => {
  keepFromTheme.value = await themeKeepClasses();
  removeClasses.value = new Set(classStats.value.map(([c]) => c).filter((c) => !keepFromTheme.value.has(c)));
};
const renameNames = Object.keys(CLASS_RENAME);

// ---- ② 확인
const groups = computed(() => groupRows(rows.value.filter((r) => r.include)));
const excluded = computed(() => rows.value.filter((r) => !r.include));
/** 이번에 가져올 행 — 포함한 파일 중 켜 둔 묶음 */
const active = computed(() => rows.value.filter((r) => r.include && sections[r.section]?.on !== false));
const checks = computed(() => (existing.value ? checkRows(active.value, (s) => sections[s]?.prefix ?? '', existing.value) : new Map()));
const allChecks = computed(() => (existing.value ? checkRows(rows.value, (s) => sections[s]?.prefix ?? '', existing.value) : new Map()));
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
  const html = cleanOn.value ? cleanClasses(row.parsed.html, removeClasses.value).html : row.parsed.html;
  return toKrdsBody(sanitizeHtml(html, parseDocument, { style: contentStyle.value }).html);
};
const setInclude = async (row: BulkRow, on: boolean) => {
  row.include = on;
  sections[row.section] ??= { on: true, prefix: '', menu: row.section !== NO_SECTION };
  await announce(on ? `${row.fileName}을(를) 가져올 목록에 넣었습니다.` : `${row.fileName}을(를) 뺐습니다.`);
};

// ---- ③ 가져오기
/** 가져올 때 자동 고치기 (제목 단계 맞추기·h1→h2·표 scope·새 창 안내·id 정리) — 의미 판단이 필요 없는 것만 */
const autoFix = ref(true);
const running = ref(false);
const progress = ref('');
interface ImportResult {
  title: string;
  path: string;
  mode: 'new' | 'update';
  id?: number;
  version?: number;
  error?: string;
  images: number;
  /** 게시 전 검사의 고칠 항목 수 */
  blocking: number;
  /** 자동 고친 곳 수 */
  fixed: number;
  /** 새 주소로 바꾼 페이지 사이 링크 수 */
  links?: number;
}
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
  results.value = [];
  failedRows.value = [];
  menuNote.value = '';
  published.value = null;
  const uploaded = new Map<string, string>();
  const targets = only ?? groupRows(active.value).flatMap((g) => g.rows);
  // 파일 → 새 주소 (이번에 고른 파일 전체 — 다른 묶음으로 나눠 가져와도 링크가 맞게)
  const pathOfFile = new Map(rows.value.filter((r) => r.include).flatMap((r) => { const c = allChecks.value.get(r); return c && !c.error ? [[r.fileName.toLowerCase(), c.path] as [string, string]] : []; }));
  for (const [i, row] of targets.entries()) {
    const check = (checks.value.get(row) ?? allChecks.value.get(row))!;
    progress.value = `가져오는 중 ${i + 1}/${targets.length}: ${row.title}`;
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
      const links = rewriteLinks(body, pathOfFile);
      body = links.html;
      if (cleanOn.value) body = cleanClasses(body, removeClasses.value).html;
      let fixed = 0;
      if (autoFix.value) {
        const r = applyAutoFix(body);
        body = r.html;
        fixed = r.changes.reduce((n, c) => n + c.count, 0);
      }
      const title = row.title.trim();
      let page;
      if (check.mode === 'update') {
        const current = await adminApi.getPage(existing.value.get(check.path)!.id);
        page = await adminApi.savePage(current.id, { title, bodyHtml: body, attachments: current.attachments, fields: current.fields, version: current.version });
      } else {
        const created = await adminApi.createPage({ path: check.path, title, template: 'basic' });
        page = await adminApi.savePage(created.id, { title, bodyHtml: body, attachments: [], fields: {}, version: created.version });
        existing.value.set(check.path, { id: page.id, status: page.status });
      }
      const blocking = checkContent(parseBody(page.bodyHtml)).filter((x) => x.severity === 'error').length;
      results.value.push({ title: page.title, path: check.path, mode: check.mode, id: page.id, version: page.version, images: linked, blocking, fixed, links: links.count });
    } catch (error) {
      failedRows.value.push(row);
      results.value.push({ title: row.title, path: check.path, mode: check.mode, error: error instanceof ApiError ? error.message : '가져오지 못했습니다.', images: 0, blocking: 0, fixed: 0 });
    }
  }
  progress.value = '메뉴 연결 중…';
  await linkMenu();
  running.value = false;
  progress.value = '';
  await nextTick();
  resultsRef.value?.focus();
};

/** 묶음을 메뉴 분류로 — 같은 이름 분류가 있으면 그 분류에, 없으면 새 분류. 이미 메뉴에 있는 페이지는 두지 않는다 */
const linkMenu = async () => {
  const wanted = groupRows(active.value).filter((g) => g.section !== NO_SECTION && sections[g.section]?.menu);
  if (!wanted.length) return;
  try {
    const menu = await adminApi.getMenu();
    const groupsNext: AdminMenuGroup[] = structuredClone(menu.groups);
    const linkedPaths = new Set(groupsNext.flatMap((g) => g.items.flatMap((i) => (i.target.kind === 'page' ? [i.target.path] : []))));
    let added = 0;
    let seq = 0;
    for (const g of wanted) {
      const pages = g.rows
        .map((r) => results.value.find((x) => x.id && x.path === (checks.value.get(r) ?? allChecks.value.get(r))?.path))
        .filter((x): x is ImportResult => !!x && !linkedPaths.has(x.path));
      if (!pages.length) continue;
      let target = groupsNext.find((mg) => mg.label === g.section);
      if (!target) {
        if (groupsNext.length >= MENU_GROUPS_MAX) {
          menuNote.value = `메뉴 분류가 ${MENU_GROUPS_MAX}개라 "${g.section}" 분류를 만들지 못했습니다. 메뉴설정에서 정리하세요.`;
          continue;
        }
        target = { id: `g-import-${Date.now().toString(36)}-${seq++}`, label: g.section, visible: true, items: [] };
        groupsNext.push(target);
      }
      for (const p of pages) {
        target.items.push({ id: `new-import-${Date.now().toString(36)}-${seq++}`, label: p.title.slice(0, MENU_LABEL_MAX), visible: true, target: { kind: 'page', path: p.path } });
        linkedPaths.add(p.path);
        added++;
      }
    }
    if (added) {
      await adminApi.saveMenu({ groups: groupsNext, version: menu.version });
      menuNote.value ||= `메뉴에 ${added}개 항목을 연결했습니다(초안 페이지는 게시해야 방문자에게 보입니다).`;
    }
  } catch (error) {
    menuNote.value = `메뉴를 연결하지 못했습니다: ${error instanceof ApiError ? error.message : '다시 시도하세요'}. 메뉴설정에서 연결하세요.`;
  }
};

// ---- ④ 한 번에 게시
const okResults = computed(() => results.value.filter((r) => r.id));
const publishable = computed(() => okResults.value.filter((r) => r.blocking === 0));
const publishing = ref(false);
const published = ref<{ ok: number; failed: string[] } | null>(null);
const publishedRef = ref<HTMLElement | null>(null);
const publishAll = async () => {
  if (publishing.value) return;
  publishing.value = true;
  const failed: string[] = [];
  let ok = 0;
  for (const r of publishable.value) {
    try {
      await adminApi.publishPage(r.id!, r.version!);
      ok++;
    } catch (error) {
      failed.push(`${r.title} — ${error instanceof ApiError ? error.message : '게시하지 못했습니다'}`);
    }
  }
  publishing.value = false;
  published.value = { ok, failed };
  await nextTick();
  publishedRef.value?.focus();
};
</script>

<template>
  <div>
    <div class="admin-page-head">
      <h1 class="admin-page-title">사이트 가져오기</h1>
    </div>
    <p class="admin-page-desc">
      퍼블리싱 폴더를 고르면 HTML마다 본문 영역(<code>data-cms-body</code>, 없으면 <code>.contents</code>·<code>main</code> 등)만 가져와 페이지 초안으로 만들고, 이미지도 함께 올립니다.
      같은 주소의 페이지가 있으면 본문을 업데이트합니다. 게시판·예약·회원 같은 기능 화면은 기본으로 빠집니다.
    </p>

    <p v-if="loadError" class="admin-alert" role="alert">페이지 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
    <Spinner v-else-if="!existing" label="페이지 목록을 불러오는 중" />
    <template v-else>
      <!-- ① -->
      <section class="admin-import-step" aria-labelledby="import-step1">
        <h2 id="import-step1" class="admin-import-title">1. 퍼블리싱 폴더 고르기</h2>
        <div class="admin-import-actions">
          <Button size="medium" :disabled="running" @click="folderInput?.click()">폴더 고르기</Button>
          <Button size="medium" variant="secondary" :disabled="running" @click="filesInput?.click()">파일 고르기 (HTML·이미지 여러 개)</Button>
        </div>
        <p class="admin-import-hint">
          폴더 안의 HTML·이미지를 나눠 읽습니다(layout·include 폴더의 조각 파일은 뺌). {{ BULK_MAX }}개까지.
          <template v-if="rows.length">
            읽은 파일: HTML {{ rows.length }}개 · 이미지 {{ images.length }}개<template v-if="styleCount"> · CSS·JS {{ styleCount }}개는 가져오지 않습니다(본문 CSS는 사이트 전용 CSS로)</template>.
          </template>
        </p>
        <input ref="folderInput" type="file" webkitdirectory hidden @change="onPick" />
        <input ref="filesInput" type="file" multiple accept=".html,.htm,.png,.jpg,.jpeg,.webp,.gif" hidden @change="onPick" />
      </section>

      <div ref="statusRef" role="status" class="admin-import-status" tabindex="-1">
        <p v-if="status || progress">{{ progress || status }}</p>
      </div>

      <!-- ② -->
      <section v-if="rows.length" class="admin-import-step" aria-labelledby="import-step2">
        <h2 id="import-step2" class="admin-import-title">2. 묶음·주소 확인</h2>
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
              <div v-if="previewOpen.has(row)" class="cms-post-body admin-import-preview" v-html="previewOf(row)"></div>
            </li>
          </ul>
        </section>

        <section v-if="classStats.length" class="admin-import-group" aria-labelledby="import-classes-title">
          <h3 id="import-classes-title" class="admin-import-group-title">원본 디자인 클래스</h3>
          <span class="krds-form-check">
            <input id="import-clean" v-model="cleanOn" type="checkbox" :disabled="running" />
            <label for="import-clean">가져올 때 원본 클래스 정리 (체크한 클래스를 지워 표·제목·목록을 KRDS 기본 모양으로)</label>
          </span>
          <p class="admin-import-hint">
            체크 해제한 클래스는 남습니다 — KRDS에 대응이 없는 고유 블록(조직도 등)은 남기고 그 CSS는 테마의 본문 블록 CSS에 둡니다.
            <template v-if="keepFromTheme.size"> 테마 CSS가 꾸미는 클래스는 기본으로 남겼습니다.</template>
            숨김 글자 클래스({{ renameNames.join('·') }})는 KRDS sr-only로 바꿉니다. 미리보기에 바로 반영됩니다.
          </p>
          <ul v-if="cleanOn" class="admin-import-classes">
            <li v-for="[name, n] in classStats" :key="name" class="krds-form-check">
              <input
                :id="`import-class-${name}`"
                type="checkbox"
                :checked="removeClasses.has(name)"
                :disabled="running"
                @change="toggleClass(name, ($event.target as HTMLInputElement).checked)"
              />
              <label :for="`import-class-${name}`">
                <code>{{ name }}</code> <span class="admin-import-count">{{ n }}곳</span>
                <Badge v-if="keepFromTheme.has(name)" variant="bg-light" color="primary" size="small">테마 블록</Badge>
                <span class="sr-only">{{ removeClasses.has(name) ? ' 지움' : ' 남김' }}</span>
              </label>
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
          3. 결과 — {{ okResults.length }}개 완료{{ results.length > okResults.length ? `, ${results.length - okResults.length}개 실패` : '' }}
        </h2>
        <p v-if="menuNote" class="admin-import-hint">{{ menuNote }}</p>
        <p v-if="failedRows.length" class="admin-import-actions">
          <Button size="small" variant="secondary" :disabled="running" @click="run([...failedRows])">실패한 {{ failedRows.length }}개만 다시 시도</Button>
        </p>
        <ul class="admin-import-results">
          <li v-for="r in results" :key="r.path">
            <template v-if="r.id">
              <Badge :color="r.blocking ? 'danger' : 'success'" variant="bg-light" size="small">{{ r.blocking ? `고칠 항목 ${r.blocking}` : '검사 통과' }}</Badge>
              <a :href="`/pages/${r.id}/edit`">{{ r.title }}</a>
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
  display: flex;
  flex-wrap: wrap;
  gap: var(--krds-gap-2) var(--krds-gap-5);
  margin-top: var(--krds-gap-3);
}
.admin-import-classes label {
  display: inline-flex;
  align-items: center;
  gap: var(--krds-gap-1);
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
