package io.hanui.cms.account;

import static org.assertj.core.api.Assertions.assertThat;

import io.hanui.cms.account.service.AccountPolicy;
import org.junit.jupiter.api.Test;

/** packages/api/src/account-policy.ts와 같은 결과인지 — 같은 예로 확인 */
class AccountPolicyTest {

    @Test
    void 비밀번호_규칙() {
        assertThat(AccountPolicy.checkPassword("", null, null)).isEqualTo("새 비밀번호를 입력하세요.");
        assertThat(AccountPolicy.checkPassword("abc def12!", null, null)).isEqualTo("비밀번호에 공백을 쓸 수 없습니다.");
        assertThat(AccountPolicy.checkPassword("abcdefgh1", null, null)).contains("2종류 이상 10자 이상");
        assertThat(AccountPolicy.checkPassword("abcdefgh12", null, null)).isNull();
        assertThat(AccountPolicy.checkPassword("abcd12!@", null, null)).isNull();
        assertThat(AccountPolicy.checkPassword("admin1234!", "admin", null)).isEqualTo("비밀번호에 아이디를 넣을 수 없습니다.");
        assertThat(AccountPolicy.checkPassword("Same1234!x", "user", "Same1234!x")).isEqualTo("현재 비밀번호와 다른 비밀번호를 입력하세요.");
        assertThat(AccountPolicy.checkPassword("a1!".repeat(22), null, null)).contains("64자");
    }

    @Test
    void 계정_입력_검증() {
        assertThat(AccountPolicy.validateAccount("Ab", "", "boss", true)).containsKeys("username", "name", "role");
        assertThat(AccountPolicy.validateAccount("staff01", "직원", "editor", true)).isEmpty();
        assertThat(AccountPolicy.validateAccount(null, "가".repeat(21), "admin", false)).containsOnlyKeys("name");
    }

    @Test
    void 임시_비밀번호는_규칙을_만족하고_헷갈리는_글자가_없다() {
        for (int i = 0; i < 50; i++) {
            String temp = AccountPolicy.temporaryPassword();
            assertThat(AccountPolicy.checkPassword(temp, null, null)).isNull();
            assertThat(temp).doesNotContainPattern("[0Ol1]");
        }
    }
}
