import type { PostStatus } from '@hanui-cms/api';

/** 게시 상태 표시 — 색만으로 전달하지 않도록 항상 문구와 함께 쓴다 */
export const POST_STATUS: Record<PostStatus, { label: string; color: 'success' | 'gray' | 'danger' | 'warning' }> = {
  draft: { label: '초안', color: 'gray' },
  published: { label: '게시 중', color: 'success' },
  unpublished: { label: '게시 중단', color: 'warning' },
  trashed: { label: '휴지통', color: 'danger' },
};
