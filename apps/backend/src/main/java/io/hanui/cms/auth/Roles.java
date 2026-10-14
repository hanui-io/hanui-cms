package io.hanui.cms.auth;

import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.common.ApiException;
import org.springframework.http.HttpStatus;

/** 역할 확인 — 화면 숨김과 별개로 요청마다 (계약 "권한"). 거부는 403 + 변경 기록(access.denied) */
public final class Roles {

    private Roles() {}

    public static void requireAdmin(AdminUserVO me, String message) {
        if (me == null || !"admin".equals(me.getRole())) throw new ApiException(HttpStatus.FORBIDDEN, message);
    }
}
