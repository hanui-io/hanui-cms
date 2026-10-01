import { computed, ref } from 'vue';
import type { FileUploadItem } from '@hanui/vue';
import { ApiError, type Attachment } from '@hanui-cms/api';
import { adminApi } from './useAuth';

/**
 * 첨부파일 상태 — 게시글·고정 페이지 편집이 함께 쓴다.
 * 고르는 즉시 업로드하고, 저장할 때는 업로드가 끝난 항목만 보낸다(toAttachments).
 * 업로드 중에는 저장·게시를 막는다(uploading).
 */
export const useAttachments = () => {
  const items = ref<FileUploadItem[]>([]);
  /** 업로드가 끝난 첨부 (id → 서버 항목) */
  const uploaded = new Map<string, Attachment>();

  const doneIds = computed(() => items.value.filter((i) => i.status === 'done').map((i) => i.id));
  const uploading = computed(() => items.value.some((i) => i.status === 'uploading'));

  const setItem = (id: string, patch: Partial<FileUploadItem>) => {
    items.value = items.value.map((item) => (item.id === id ? { ...item, ...patch } : item));
  };

  const onAdd = (added: FileUploadItem[]) => {
    added.forEach(async (item) => {
      if (!item.file) return;
      setItem(item.id, { status: 'uploading' });
      try {
        const saved = await adminApi.uploadFile(item.file);
        uploaded.set(saved.id, saved);
        setItem(item.id, { id: saved.id, status: 'done', file: undefined });
      } catch (error) {
        setItem(item.id, {
          status: 'error',
          error: error instanceof ApiError ? error.message : '파일을 올리지 못했습니다. 삭제 후 다시 첨부하세요.',
        });
      }
    });
  };

  /** 서버에 저장된 첨부로 맞춘다 — 업로드 중이거나 오류인 항목은 남겨 둔다 */
  const syncFromServer = (files: Attachment[]) => {
    files.forEach((file) => uploaded.set(file.id, file));
    const pending = items.value.filter((i) => i.status === 'uploading' || i.status === 'error');
    items.value = [...files.map((f) => ({ id: f.id, name: f.name, size: f.size, status: 'done' as const })), ...pending];
  };

  const toAttachments = () => doneIds.value.map((id) => uploaded.get(id)).filter((f): f is Attachment => !!f);

  return { items, doneIds, uploading, onAdd, syncFromServer, toAttachments };
};
