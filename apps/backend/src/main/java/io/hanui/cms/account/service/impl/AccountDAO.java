package io.hanui.cms.account.service.impl;

import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.account.service.LoginAttemptVO;
import java.util.List;
import java.util.Map;
import org.egovframe.rte.psl.dataaccess.EgovAbstractMapper;
import org.springframework.stereotype.Repository;

/** 계정·로그인 실패 DAO (mapper/account/AccountMapper.xml) */
@Repository("accountDAO")
public class AccountDAO extends EgovAbstractMapper {

    public AdminUserVO selectById(long id) { return selectOne("account.selectById", id); }
    public AdminUserVO selectByUsername(String username) { return selectOne("account.selectByUsername", username); }
    public List<AdminUserVO> selectAll() { return selectList("account.selectAll"); }
    public int countActiveAdminsExcept(long id) { return selectOne("account.countActiveAdminsExcept", id); }
    public int countAll() { return selectOne("account.countAll"); }
    public void insertUser(AdminUserVO user) { insert("account.insertUser", user); }
    public int updateProfile(Map<String, Object> params) { return update("account.updateProfile", params); }
    public int updatePassword(Map<String, Object> params) { return update("account.updatePassword", params); }
    public void updateLastLogin(long id) { update("account.updateLastLogin", id); }

    public LoginAttemptVO selectAttempt(String username) { return selectOne("account.selectAttempt", username); }
    public void upsertAttempt(LoginAttemptVO attempt) { insert("account.upsertAttempt", attempt); }
    public void deleteAttempt(String username) { delete("account.deleteAttempt", username); }
    public void deleteStaleAttempts(int minutes) { delete("account.deleteStaleAttempts", minutes); }
}
