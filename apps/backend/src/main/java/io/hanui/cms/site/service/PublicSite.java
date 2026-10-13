package io.hanui.cms.site.service;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;

/**
 * 공개 기관 정보 (계약 PublicSite) — 머리글·바닥글. 값이 없는 선택 칸은 빼고 보낸다(계약 "빈 값").
 */
@JsonInclude(JsonInclude.Include.NON_ABSENT)
public record PublicSite(
    String name,
    String logoSrc,
    String address,
    List<Contact> contacts,
    String copyright,
    String identifier,
    List<Sns> sns,
    String siteCssUrl
) {

    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    public record Contact(String title, String note) {}

    public record Sns(String label, String href, String icon) {}
}
