package io.hanui.cms.menu.service;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

/** 계약 스키마 (AdminMenu·AdminMenuGroup·AdminMenuItem·MenuTarget·MenuTargetInfo·PublicMenuNode) */
public final class MenuDtos {

    private MenuDtos() {}

    /** board면 key, page면 path */
    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Target(String kind, String key, String path) {
        public static Target board(String key) { return new Target("board", key, null); }
        public static Target page(String path) { return new Target("page", null, path); }
        @com.fasterxml.jackson.annotation.JsonIgnore
        public boolean isBoard() { return "board".equals(kind); }
        /** 대상 키 (board:notices, page:about/overview) */
        public String id() { return isBoard() ? "board:" + key : "page:" + path; }
        /** 공개 주소 */
        public String publicPath() { return isBoard() ? "/board/" + key : "/" + path; }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Item(String id, String label, boolean visible, Target target) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Group(String id, String label, boolean visible, List<Item> items) {}

    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    public record TargetInfo(String label, String path, boolean available, String reason) {}

    public record AdminMenu(List<Group> groups, int version, OffsetDateTime updatedAt, String updatedBy, Map<String, TargetInfo> targets) {}

    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    public record PublicMenuNode(String label, String path, List<PublicMenuNode> children) {}
}
