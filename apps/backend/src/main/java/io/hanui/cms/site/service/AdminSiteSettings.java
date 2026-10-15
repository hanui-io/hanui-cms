package io.hanui.cms.site.service;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.hanui.cms.file.service.Attachment;
import java.time.OffsetDateTime;
import java.util.List;

/** 관리자 사이트 설정 (계약 AdminSiteSettings) — 칸은 모두 보낸다(빈 글자 포함), 로고는 없으면 null */
public record AdminSiteSettings(String name, @JsonInclude(JsonInclude.Include.ALWAYS) Attachment logo, String address, String phone,
                                String hours, String fax, String copyright, String identifier, List<SettingsPolicy.Sns> sns,
                                String contentStyle, List<String> imageImportDomains, int passwordMaxAgeDays, String passwordExpiryAction,
                                int version, OffsetDateTime updatedAt, String updatedBy) {}
