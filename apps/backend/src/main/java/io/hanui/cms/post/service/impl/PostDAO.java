package io.hanui.cms.post.service.impl;

import io.hanui.cms.post.service.PostVO;
import java.util.List;
import java.util.Map;
import org.egovframe.rte.psl.dataaccess.EgovAbstractMapper;
import org.springframework.stereotype.Repository;

/** 게시글 DAO (mapper/post/PostMapper.xml) */
@Repository("postDAO")
public class PostDAO extends EgovAbstractMapper {

    public PostVO selectById(long id) { return selectOne("post.selectById", id); }
    public int insertPost(PostVO post) { return insert("post.insertPost", post); }
    public int updateDraft(PostVO post) { return update("post.updateDraft", post); }
    public int publish(Map<String, Object> params) { return update("post.publish", params); }
    public int updateStatus(Map<String, Object> params) { return update("post.updateStatus", params); }
    public long countAdmin(Map<String, Object> params) { return selectOne("post.countAdmin", params); }
    public List<PostVO> selectAdmin(Map<String, Object> params) { return selectList("post.selectAdmin", params); }
    public List<PostVO> selectRecent() { return selectList("post.selectRecent"); }
    public long countPublic(Map<String, Object> params) { return selectOne("post.countPublic", params); }
    public List<PostVO> selectPublic(Map<String, Object> params) { return selectList("post.selectPublic", params); }
    public List<PostVO> selectPinnedPublic(String board) { return selectList("post.selectPinnedPublic", board); }
    public PostVO selectPublicOne(Map<String, Object> params) { return selectOne("post.selectPublicOne", params); }
}
