<script setup lang="ts">
/**
 * 공개 게시글 상세 본문 (P06 공지 상세·P07 자료실 상세)
 *
 * 공개 앱 페이지와 관리자 미리보기(M06)가 함께 쓴다 — 미리보기가 공개 화면과 어긋나지 않게 한다.
 * 첨부는 파일명·형식·용량을 제공하고, 목록 복귀 링크는 검색 조건을 유지한 주소를 받는다.
 * 본문 HTML은 서버에서 허용 태그만 남긴 값이어야 한다 (v-html).
 * 기준: docs/project-notes/notice-wireframes.md §4
 */
import { computed } from 'vue';
import { Button, formatFileSize } from '@hanui/vue';
import type { PublicPostDetail } from '@hanui-cms/api';
import { fileTypeLabel, formatDate, toKrdsBody } from './format';

export interface NoticeDetailViewProps {
  post: PublicPostDetail;
  /** 목록으로 돌아갈 주소 (검색어·페이지 유지) */
  listHref: string;
  /** 목록 복귀 버튼 문구 */
  listLabel?: string;
  /** 제목 태그 — 관리자 미리보기처럼 페이지에 다른 h1이 있으면 'h2' */
  titleTag?: 'h1' | 'h2';
}

const props = withDefaults(defineProps<NoticeDetailViewProps>(), {
  listLabel: '목록으로',
  titleTag: 'h1',
});

const body = computed(() => toKrdsBody(props.post.bodyHtml));
</script>

<template>
  <article class="cms-post">
    <header class="cms-post-header">
      <component :is="titleTag" class="cms-page-title">{{ post.title }}</component>
      <p class="cms-post-meta">
        <span v-if="post.category" class="cms-post-category">분류 {{ post.category }}</span>
        등록일 <time :datetime="post.publishedAt">{{ formatDate(post.publishedAt) }}</time>
      </p>
    </header>

    <!-- eslint-disable-next-line vue/no-v-html -- 서버에서 허용 태그만 남긴 본문 -->
    <div class="cms-post-body" v-html="body"></div>

    <section
      v-if="post.attachments.length"
      class="cms-post-files"
      aria-labelledby="cms-post-files-title"
    >
      <h2 id="cms-post-files-title" class="cms-post-files-title">첨부파일</h2>
      <ul>
        <li v-for="file in post.attachments" :key="file.id">
          <a :href="file.url" class="krds-btn medium text" download>
            {{ file.name }} 다운로드
            <i class="svg-icon ico-down" aria-hidden="true"></i>
          </a>
          <span class="cms-post-file-meta">{{ fileTypeLabel(file.name) }} · {{ formatFileSize(file.size) }}</span>
        </li>
      </ul>
    </section>

    <div class="cms-post-actions">
      <Button :href="listHref" variant="secondary" size="medium">{{ listLabel }}</Button>
    </div>
  </article>
</template>
