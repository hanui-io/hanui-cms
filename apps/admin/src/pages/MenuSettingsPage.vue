<script setup lang="ts">
/**
 * M10 메뉴 설정 (기관 관리자) — 분류(1단계)를 추가·삭제하고 이름·순서·표시를 바꾼다(decisions.md 2026-10-06).
 * 분류 안 항목은 이미 있는 게시판·페이지를 연결하거나 뺀다. 외부 링크는 개발 작업이다.
 * 기준: docs/project-notes/sitemap-and-permissions.md (M10), first-delivery.md F10
 *
 * - 순서는 끌어 놓기 대신 위로·아래로 버튼 (키보드만으로 가능). 옮긴 뒤 같은 버튼에 초점을 유지하고 결과를 알린다.
 * - 게시 중이 아닌 페이지·없는 게시판을 가리키는 항목은 방문자에게 자동으로 숨겨진다 — 항목 아래에 이유를 보인다.
 * - "방문자에게 보이는 메뉴"는 저장 전 결과를 미리 보여 준다.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import { Button, FormField, Input, Select, Spinner } from '@hanui/vue';
import {
  ApiError,
  ApiValidationError,
  MENU_GROUPS_MAX,
  MENU_LABEL_MAX,
  validateMenu,
  type AdminMenu,
  type AdminMenuGroup,
  type MenuTarget,
} from '@hanui-cms/api';
import { adminApi } from '../composables/useAuth';
import { useFlash } from '../composables/useFlash';

const flash = useFlash();

const menu = ref<AdminMenu | null>(null);
const groups = ref<AdminMenuGroup[]>([]);
const loading = ref(true);
const loadError = ref<string | null>(null);
const saving = ref(false);
const errors = ref<Record<string, string>>({});
const failure = ref<string | null>(null);
const conflict = ref(false);
const announcement = ref('');

const savedSnapshot = ref('');
const snapshot = () => JSON.stringify(groups.value);
const dirty = computed(() => snapshot() !== savedSnapshot.value);

const apply = (data: AdminMenu) => {
  menu.value = data;
  groups.value = structuredClone(data.groups);
  savedSnapshot.value = snapshot();
};

const load = async () => {
  try {
    apply(await adminApi.getMenu());
    loadError.value = null;
  } catch {
    loadError.value = '메뉴 설정을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
  } finally {
    loading.value = false;
  }
};
onMounted(load);

const announce = async (message: string) => {
  announcement.value = '';
  await nextTick();
  announcement.value = message;
};

// ---------------- 대상
const keyOf = (t: MenuTarget) => (t.kind === 'board' ? `board:${t.key}` : `page:${t.path}`);
const info = (t: MenuTarget) =>
  menu.value?.targets[keyOf(t)] ?? { label: keyOf(t), path: '', available: false, reason: '대상을 찾을 수 없습니다.' };

/** 메뉴에 아직 없는 대상 (항목 추가 목록) */
const unusedTargets = computed(() => {
  const used = new Set(groups.value.flatMap((g) => g.items.map((i) => keyOf(i.target))));
  return Object.entries(menu.value?.targets ?? {}).filter(([key]) => !used.has(key));
});
const addChoice = ref<Record<string, string>>({});
const addOptions = computed(() => [
  { value: '', label: unusedTargets.value.length ? '연결할 게시판·페이지 선택' : '추가할 수 있는 대상이 없습니다' },
  ...unusedTargets.value.map(([key, t]) => ({ value: key, label: `${t.label} (${t.path})` })),
]);

const focusById = async (id: string) => {
  await nextTick();
  document.getElementById(id)?.focus();
};

// ---------------- 순서 · 추가 · 빼기
const moveGroup = async (index: number, delta: -1 | 1) => {
  // 오류는 목록 위치로 붙어 있어 순서가 바뀌면 엉뚱한 칸을 가리킨다 — 지우고 저장할 때 다시 검사 (독립 검토 접근성 Medium 4)
  errors.value = {};
  const list = groups.value;
  const target = index + delta;
  if (target < 0 || target >= list.length) return;
  const [group] = list.splice(index, 1);
  list.splice(target, 0, group!);
  await announce(`'${group!.label}' 분류를 ${target + 1}번째로 옮겼습니다.`);
  const edge = target === 0 || target === list.length - 1;
  await focusById(`menu-group-${edge ? (delta < 0 ? 'down' : 'up') : delta < 0 ? 'up' : 'down'}-${group!.id}`);
};

const moveItem = async (gi: number, index: number, delta: -1 | 1) => {
  // 오류는 목록 위치로 붙어 있어 순서가 바뀌면 엉뚱한 칸을 가리킨다 — 지우고 저장할 때 다시 검사 (독립 검토 접근성 Medium 4)
  errors.value = {};
  const items = groups.value[gi]!.items;
  const target = index + delta;
  if (target < 0 || target >= items.length) return;
  const [item] = items.splice(index, 1);
  items.splice(target, 0, item!);
  await announce(`'${item!.label}' 항목을 ${target + 1}번째로 옮겼습니다.`);
  const edge = target === 0 || target === items.length - 1;
  await focusById(`menu-item-${edge ? (delta < 0 ? 'down' : 'up') : delta < 0 ? 'up' : 'down'}-${item!.id}`);
};

const removeItem = async (gi: number, index: number) => {
  // 오류는 목록 위치로 붙어 있어 순서가 바뀌면 엉뚱한 칸을 가리킨다 — 지우고 저장할 때 다시 검사 (독립 검토 접근성 Medium 4)
  errors.value = {};
  const group = groups.value[gi]!;
  const [item] = group.items.splice(index, 1);
  await announce(`'${item!.label}' 항목을 메뉴에서 뺐습니다. 게시판·페이지는 그대로 있습니다.`);
  const next = group.items[Math.min(index, group.items.length - 1)];
  await focusById(next ? `menu-item-${gi}-${groups.value[gi]!.items.indexOf(next)}` : `menu-add-${group.id}`);
};

let seq = 0;

// ---------------- 분류 추가·삭제
const addGroup = async () => {
  if (groups.value.length >= MENU_GROUPS_MAX) return;
  errors.value = {};
  groups.value.push({ id: `g-new-${Date.now().toString(36)}-${seq++}`, label: '', visible: true, items: [] });
  await announce(`분류 ${groups.value.length}을 추가했습니다. 이름을 입력하고 항목을 연결하세요.`);
  await focusById(`menu-group-${groups.value.length - 1}`);
};
const removeGroup = async (gi: number) => {
  const group = groups.value[gi]!;
  const name = group.label || `분류 ${gi + 1}`;
  if (group.items.length && !window.confirm(`'${name}' 분류와 안의 항목 ${group.items.length}개를 메뉴에서 뺄까요? 게시판·페이지는 지워지지 않습니다.`)) return;
  errors.value = {};
  groups.value.splice(gi, 1);
  await announce(`'${name}' 분류를 뺐습니다. 저장해야 반영됩니다.`);
  const next = groups.value[Math.min(gi, groups.value.length - 1)];
  await focusById(next ? `menu-group-${groups.value.indexOf(next)}` : 'menu-group-add');
};

const addItem = async (gi: number) => {
  const group = groups.value[gi]!;
  const key = addChoice.value[group.id];
  if (!key) {
    await announce('연결할 게시판·페이지를 먼저 선택하세요.');
    await focusById(`menu-add-${group.id}`);
    return;
  }
  const t = menu.value!.targets[key]!;
  const target: MenuTarget = key.startsWith('board:')
    ? { kind: 'board', key: key.slice('board:'.length) }
    : { kind: 'page', path: key.slice('page:'.length) };
  const label = t.label.replace(/^(게시판|페이지): /, '').slice(0, MENU_LABEL_MAX);
  group.items.push({ id: `new-${Date.now().toString(36)}-${seq++}`, label, visible: true, target });
  addChoice.value[group.id] = '';
  await announce(`'${label}' 항목을 '${group.label}' 분류 끝에 추가했습니다.`);
  await focusById(`menu-item-${gi}-${group.items.length - 1}`);
};

// ---------------- 저장
const errorSummaryRef = ref<HTMLElement | null>(null);
const errorEntries = computed(() => Object.entries(errors.value));
const errorLabel = (key: string) => {
  const [, gi, ii] = key.split('-');
  const group = groups.value[Number(gi)];
  if (key === 'groups') return '분류';
  if (key.startsWith('group-')) return `분류 ${Number(gi) + 1}`;
  return `${group?.label || `분류 ${Number(gi) + 1}`} – 항목 ${Number(ii) + 1}`;
};
const inputIdOf = (key: string) => (key === 'groups' ? 'menu-group-add' : `menu-${key}`);

const save = async () => {
  failure.value = null;
  conflict.value = false;
  const next = validateMenu(groups.value);
  if (Object.keys(next).length) {
    errors.value = next;
    await nextTick();
    errorSummaryRef.value?.focus();
    return;
  }
  errors.value = {};
  saving.value = true;
  try {
    apply(await adminApi.saveMenu({ groups: groups.value, version: menu.value!.version }));
    flash.show('메뉴를 저장했습니다. 공개 사이트는 새로 열 때 반영됩니다.');
  } catch (error) {
    if (error instanceof ApiValidationError && Object.keys(error.fieldErrors).length) {
      errors.value = error.fieldErrors;
      await nextTick();
      errorSummaryRef.value?.focus();
    } else if (error instanceof ApiError && error.status === 409) {
      conflict.value = true;
      failure.value = error.message;
    } else {
      failure.value = error instanceof ApiError ? error.message : '저장하지 못했습니다. 바꾼 내용은 그대로 있으니 잠시 후 다시 시도해 주세요.';
    }
  } finally {
    saving.value = false;
  }
};

const reloadLatest = async () => {
  if (dirty.value && !window.confirm('최신 메뉴를 불러오면 지금 바꾼 내용은 사라집니다. 계속할까요?')) return;
  loading.value = true;
  await load();
  conflict.value = false;
  failure.value = null;
  errors.value = {};
};

const revert = async () => {
  if (!menu.value) return;
  groups.value = structuredClone(menu.value.groups);
  errors.value = {};
  await announce('저장된 메뉴로 되돌렸습니다.');
};

// ---------------- 방문자에게 보이는 메뉴 (저장 전 미리보기)
const visitorMenu = computed(() =>
  groups.value
    .filter((g) => g.visible)
    .map((g) => ({ label: g.label, items: g.items.filter((i) => i.visible && info(i.target).available) }))
    .filter((g) => g.items.length)
);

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
      <h1 class="admin-page-title">메뉴 설정</h1>
      <span v-if="dirty" class="admin-post-dirty">저장 전 변경 있음</span>
    </div>
    <p class="admin-menu-desc">
      공개 사이트 주메뉴·전체메뉴·사이트맵에 쓰는 메뉴입니다. 분류(주메뉴 1단계)를 추가·삭제하고 이름·순서·표시를 바꾸며, 이미 있는 게시판·페이지를 항목으로 연결합니다.
      항목이 없는 분류는 방문자에게 보이지 않습니다. 외부 링크는 개발 담당자에게 요청하세요.
    </p>
    <p class="sr-only" aria-live="polite" aria-atomic="true">{{ announcement }}</p>

    <Spinner v-if="loading" label="메뉴 설정을 불러오는 중" />
    <p v-else-if="loadError" class="admin-alert" role="alert">{{ loadError }}</p>

    <div v-else class="admin-menu-layout">
      <form class="admin-form admin-menu-form" novalidate @submit.prevent="save">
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
            <Button size="small" variant="secondary" @click="reloadLatest">최신 메뉴 불러오기</Button>
          </p>
        </div>

        <section
          v-for="(group, gi) in groups"
          :key="group.id"
          class="admin-menu-group"
          :aria-labelledby="`menu-group-title-${group.id}`"
        >
          <div class="admin-menu-group-head">
            <h2 :id="`menu-group-title-${group.id}`" class="admin-menu-group-title">
              분류 {{ gi + 1 }}<span v-if="group.label">: {{ group.label }}</span>
            </h2>
            <span class="admin-menu-order">
              <Button
                :id="`menu-group-up-${group.id}`"
                size="small"
                variant="tertiary"
                :disabled="gi === 0"
                @click="moveGroup(gi, -1)"
              >
                위로<span class="sr-only"> {{ group.label }} 분류</span>
              </Button>
              <Button
                :id="`menu-group-down-${group.id}`"
                size="small"
                variant="tertiary"
                :disabled="gi === groups.length - 1"
                @click="moveGroup(gi, 1)"
              >
                아래로<span class="sr-only"> {{ group.label }} 분류</span>
              </Button>
              <Button size="small" variant="tertiary" @click="removeGroup(gi)">
                분류 빼기<span class="sr-only"> {{ group.label || `분류 ${gi + 1}` }}</span>
              </Button>
            </span>
          </div>

          <div class="admin-menu-row">
            <FormField
              :id="`menu-group-${gi}`"
              label="분류 이름"
              required
              :hint="`${MENU_LABEL_MAX}자 이하`"
              :status="errors[`group-${gi}`] ? 'error' : undefined"
              :message="errors[`group-${gi}`]"
            >
              <Input v-model="group.label" />
            </FormField>
            <div class="krds-form-check admin-menu-visible">
              <input :id="`menu-group-vis-${group.id}`" v-model="group.visible" type="checkbox" />
              <label :for="`menu-group-vis-${group.id}`">표시<span class="sr-only"> ({{ group.label }} 분류)</span></label>
            </div>
          </div>
          <p v-if="!group.visible" class="admin-menu-warn">숨긴 분류입니다. 안의 항목도 방문자에게 보이지 않습니다.</p>

          <ol v-if="group.items.length" class="admin-menu-items">
            <li v-for="(item, ii) in group.items" :key="item.id" class="admin-menu-item">
              <div class="admin-menu-row">
                <FormField
                  :id="`menu-item-${gi}-${ii}`"
                  :label="`항목 ${ii + 1} 이름`"
                  required
                  :hint="`${info(item.target).label} · ${info(item.target).path}${info(item.target).available ? '' : ` — ${info(item.target).reason}`}`"
                  :status="errors[`item-${gi}-${ii}`] ? 'error' : undefined"
                  :message="errors[`item-${gi}-${ii}`]"
                >
                  <Input v-model="item.label" />
                </FormField>
                <div class="krds-form-check admin-menu-visible">
                  <input :id="`menu-item-vis-${item.id}`" v-model="item.visible" type="checkbox" />
                  <label :for="`menu-item-vis-${item.id}`">표시<span class="sr-only"> ({{ item.label }})</span></label>
                </div>
              </div>
              <p v-if="!info(item.target).available" class="admin-menu-warn" aria-hidden="true">방문자에게 숨겨짐: {{ info(item.target).reason }}</p>
              <span class="admin-menu-order">
                <Button :id="`menu-item-up-${item.id}`" size="small" variant="tertiary" :disabled="ii === 0" @click="moveItem(gi, ii, -1)">
                  위로<span class="sr-only"> {{ item.label }}</span>
                </Button>
                <Button
                  :id="`menu-item-down-${item.id}`"
                  size="small"
                  variant="tertiary"
                  :disabled="ii === group.items.length - 1"
                  @click="moveItem(gi, ii, 1)"
                >
                  아래로<span class="sr-only"> {{ item.label }}</span>
                </Button>
                <Button size="small" variant="tertiary" @click="removeItem(gi, ii)">
                  메뉴에서 빼기<span class="sr-only"> {{ item.label }}</span>
                </Button>
              </span>
            </li>
          </ol>
          <p v-else class="admin-menu-warn">항목이 없어 방문자에게 이 분류가 보이지 않습니다.</p>

          <div class="admin-menu-add">
            <FormField :id="`menu-add-${group.id}`" :label="`${group.label || `분류 ${gi + 1}`}에 항목 추가`">
              <Select v-model="addChoice[group.id]" :options="addOptions" size="medium" :disabled="!unusedTargets.length" />
            </FormField>
            <Button size="medium" variant="secondary" :disabled="!unusedTargets.length" @click="addItem(gi)">추가</Button>
          </div>
        </section>

        <div class="admin-menu-add-group">
          <Button id="menu-group-add" size="medium" variant="secondary" :disabled="groups.length >= MENU_GROUPS_MAX" @click="addGroup">분류 추가</Button>
          <span class="admin-menu-group-count">분류 {{ groups.length }}/{{ MENU_GROUPS_MAX }} — 주메뉴 한 줄에 들어가는 수</span>
        </div>

        <div class="admin-post-actions">
          <Button variant="tertiary" :disabled="!dirty || saving" @click="revert">되돌리기</Button>
          <Button type="submit" :disabled="saving">{{ saving ? '저장 중…' : '저장' }}</Button>
        </div>
        <p v-if="menu" class="admin-menu-updated">마지막 저장: {{ menu.updatedAt.slice(0, 10) }} {{ menu.updatedBy }}</p>
      </form>

      <aside class="admin-menu-preview" aria-labelledby="menu-preview-title">
        <h2 id="menu-preview-title" class="admin-menu-preview-title">방문자에게 보이는 메뉴</h2>
        <p class="admin-menu-preview-desc">저장하면 이렇게 보입니다. 숨긴 항목과 게시 중이 아닌 페이지는 빠집니다.</p>
        <ul v-if="visitorMenu.length">
          <li v-for="group in visitorMenu" :key="group.label">
            <strong>{{ group.label }}</strong>
            <ul>
              <li v-for="item in group.items" :key="item.id">{{ item.label }}</li>
            </ul>
          </li>
        </ul>
        <p v-else>보이는 메뉴가 없습니다.</p>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.admin-menu-desc {
  margin-bottom: var(--krds-gap-7);
  color: var(--krds-light-color-text-subtle);
}
.admin-menu-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 28rem;
  gap: var(--krds-gap-9);
  align-items: start;
}
.admin-menu-add-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--krds-gap-3);
}
.admin-menu-group-count {
  color: var(--krds-light-color-text-subtle);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-menu-group {
  padding: var(--krds-padding-6);
  border: 0.1rem solid var(--krds-light-color-divider-gray-light);
  border-radius: var(--krds-radius-medium3);
}
.admin-menu-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--krds-gap-3);
  margin-bottom: var(--krds-gap-3);
}
.admin-menu-group-title {
  font-size: var(--krds-pc-font-size-heading-xsmall);
  font-weight: var(--krds-font-weight-bold);
}
.admin-menu-row {
  display: flex;
  align-items: flex-start;
  gap: var(--krds-gap-5);
}
.admin-menu-row > :first-child {
  flex: 1;
}
.admin-menu-visible {
  margin-top: 3.6rem;
}
.admin-menu-order {
  display: flex;
  flex-wrap: wrap;
  gap: var(--krds-gap-2);
}
.admin-menu-items {
  display: flex;
  flex-direction: column;
  gap: var(--krds-gap-3);
  margin-top: var(--krds-gap-5);
  padding-left: var(--krds-gap-7);
  border-left: 0.2rem solid var(--krds-light-color-divider-gray-light);
}
.admin-menu-item {
  display: flex;
  flex-direction: column;
  gap: var(--krds-gap-2);
  padding-bottom: var(--krds-gap-3);
  border-bottom: 0.1rem dashed var(--krds-light-color-divider-gray-light);
}
.admin-menu-warn {
  color: var(--krds-light-color-text-warning);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-menu-add {
  display: flex;
  align-items: flex-end;
  gap: var(--krds-gap-3);
  margin-top: var(--krds-gap-5);
}
.admin-menu-add > :first-child {
  flex: 1;
}
.admin-menu-updated {
  color: var(--krds-light-color-text-subtle);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-menu-preview {
  position: sticky;
  top: var(--krds-gap-7);
  padding: var(--krds-padding-6);
  border-radius: var(--krds-radius-medium3);
  background-color: var(--krds-light-color-surface-gray-subtler);
}
.admin-menu-preview-title {
  font-size: var(--krds-pc-font-size-heading-xsmall);
  font-weight: var(--krds-font-weight-bold);
  margin-bottom: var(--krds-gap-2);
}
.admin-menu-preview-desc {
  margin-bottom: var(--krds-gap-5);
  color: var(--krds-light-color-text-subtle);
  font-size: var(--krds-pc-font-size-body-small);
}
.admin-menu-preview li + li {
  margin-top: var(--krds-gap-3);
}
.admin-menu-preview ul ul {
  margin-top: var(--krds-gap-2);
  padding-left: var(--krds-gap-5);
  list-style: disc;
}
.admin-menu-preview ul ul li + li {
  margin-top: var(--krds-gap-1);
}
@media (max-width: 1023px) {
  .admin-menu-layout {
    grid-template-columns: 1fr;
  }
  .admin-menu-preview {
    position: static;
  }
}
</style>
