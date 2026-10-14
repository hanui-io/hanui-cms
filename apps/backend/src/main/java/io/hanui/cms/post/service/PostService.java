package io.hanui.cms.post.service;

import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.post.service.PostDtos.AdminPost;
import io.hanui.cms.post.service.PostDtos.AdminPostSummary;
import io.hanui.cms.post.service.PostDtos.AdminQuery;
import io.hanui.cms.post.service.PostDtos.AdminRecentPost;
import io.hanui.cms.post.service.PostDtos.PageResult;
import io.hanui.cms.post.service.PostDtos.PostInput;
import io.hanui.cms.post.service.PostDtos.PublicPostDetail;
import io.hanui.cms.post.service.PostDtos.PublicPostSummary;
import io.hanui.cms.post.service.PostDtos.PublicQuery;
import java.util.List;

/** 게시글 — 계약 /api/admin/posts* · /api/public/boards/{board}/posts*, 상태 규칙 표 */
public interface PostService {

    PageResult<AdminPostSummary> listPosts(AdminQuery query);

    List<AdminRecentPost> recentPosts();

    AdminPost getPost(long id);

    PublicPostDetail previewPost(long id);

    AdminPost createPost(AdminUserVO me, PostInput input);

    AdminPost savePost(AdminUserVO me, long id, PostInput input);

    /** action: publish·unpublish·trash·restore */
    AdminPost changeStatus(AdminUserVO me, long id, String action, Integer version);

    PageResult<PublicPostSummary> listPublic(String board, PublicQuery query);

    PublicPostDetail getPublic(String board, long id);
}
