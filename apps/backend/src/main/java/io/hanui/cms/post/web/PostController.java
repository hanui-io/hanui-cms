package io.hanui.cms.post.web;

import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.common.Texts;
import io.hanui.cms.post.service.PostDtos.AdminPost;
import io.hanui.cms.post.service.PostDtos.AdminPostSummary;
import io.hanui.cms.post.service.PostDtos.AdminQuery;
import io.hanui.cms.post.service.PostDtos.AdminRecentPost;
import io.hanui.cms.post.service.PostDtos.PageResult;
import io.hanui.cms.post.service.PostDtos.PostInput;
import io.hanui.cms.post.service.PostDtos.PublicPostDetail;
import io.hanui.cms.post.service.PostDtos.PublicPostSummary;
import io.hanui.cms.post.service.PostDtos.PublicQuery;
import io.hanui.cms.post.service.PostDtos.VersionInput;
import io.hanui.cms.post.service.PostService;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 게시글 — 관리자(모든 역할: 콘텐츠 담당자·기관 관리자)와 공개(게시본만) */
@RestController
public class PostController {

    private final PostService postService;

    public PostController(PostService postService) {
        this.postService = postService;
    }

    @GetMapping("/api/admin/posts")
    public PageResult<AdminPostSummary> list(@RequestParam(required = false) String board, @RequestParam(required = false) String status,
                                             @RequestParam(required = false) String q, @RequestParam(required = false) String page,
                                             @RequestParam(required = false) String size) {
        // page·size가 숫자가 아니면 기본값 (mock과 같음)
        return postService.listPosts(new AdminQuery(board, status, q, Texts.intOr(page, 1), Texts.intOr(size, 20)));
    }

    @GetMapping("/api/admin/posts/recent")
    public List<AdminRecentPost> recent() {
        return postService.recentPosts();
    }

    @PostMapping("/api/admin/posts")
    @ResponseStatus(HttpStatus.CREATED)
    public AdminPost create(@AuthenticationPrincipal AdminUserVO me, @RequestBody PostInput body) {
        return postService.createPost(me, body);
    }

    @GetMapping("/api/admin/posts/{id:\\d+}")
    public AdminPost get(@PathVariable long id) {
        return postService.getPost(id);
    }

    @PutMapping("/api/admin/posts/{id:\\d+}")
    public AdminPost save(@AuthenticationPrincipal AdminUserVO me, @PathVariable long id, @RequestBody PostInput body) {
        return postService.savePost(me, id, body);
    }

    @GetMapping("/api/admin/posts/{id:\\d+}/preview")
    public PublicPostDetail preview(@PathVariable long id) {
        return postService.previewPost(id);
    }

    @PostMapping("/api/admin/posts/{id:\\d+}/{action:publish|unpublish|trash|restore}")
    public AdminPost changeStatus(@AuthenticationPrincipal AdminUserVO me, @PathVariable long id, @PathVariable String action,
                                  @RequestBody(required = false) VersionInput body) {
        return postService.changeStatus(me, id, action, body == null ? null : body.version());
    }

    @GetMapping("/api/public/boards/{board}/posts")
    public PageResult<PublicPostSummary> listPublic(@PathVariable String board, @RequestParam(required = false) String q,
                                                    @RequestParam(required = false) String category,
                                                    @RequestParam(required = false) String page, @RequestParam(required = false) String size) {
        int n = Texts.intOr(size, 0);
        return postService.listPublic(board, new PublicQuery(q, category, Texts.intOr(page, 1), n == 0 ? null : n));
    }

    @GetMapping("/api/public/boards/{board}/posts/{id:\\d+}")
    public PublicPostDetail getPublic(@PathVariable String board, @PathVariable long id) {
        return postService.getPublic(board, id);
    }
}
