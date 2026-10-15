package io.hanui.cms.account;

import static org.assertj.core.api.Assertions.assertThat;

import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.account.service.impl.AccountDAO;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

/** 임시 비밀번호 사용 기한 — 발급·초기화는 72시간, 첫 관리자(설치 때 만든 계정)는 기한 없음 */
@SpringBootTest
@org.springframework.context.annotation.Import(io.hanui.cms.CleanDatabaseConfig.class)
@ActiveProfiles("test")
class TempPasswordExpiryTest {

    @Autowired
    AccountDAO accountDAO;

    private AdminUserVO insert(int tempHours) {
        AdminUserVO u = new AdminUserVO();
        u.setUsername("t" + UUID.randomUUID().toString().replace("-", "").substring(0, 12));
        u.setName("기한 시험");
        u.setRole("editor");
        u.setActive(true);
        u.setMustChangePassword(true);
        u.setPasswordHash("x");
        u.setTempHours(tempHours);
        accountDAO.insertUser(u);
        return accountDAO.selectByUsername(u.getUsername());
    }

    @Test
    void 발급한_임시_비밀번호는_사용_기한이_있다() {
        assertThat(insert(72).getTempPasswordExpiresAt()).isNotNull();
    }

    @Test
    void 첫_관리자처럼_기한_0이면_변경은_강제하되_기한은_없다() {
        AdminUserVO u = insert(0);
        assertThat(u.isMustChangePassword()).isTrue();
        assertThat(u.getTempPasswordExpiresAt()).isNull();
    }
}
