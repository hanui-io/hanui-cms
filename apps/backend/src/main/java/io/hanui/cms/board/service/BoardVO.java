package io.hanui.cms.board.service;

import java.time.OffsetDateTime;

/** boards 행 */
public class BoardVO {

    private String key;
    private String name;
    private int listSize;
    /**
     * 목록 형태. INSERT가 이 칼럼을 명시하므로 DB의 DEFAULT 'list'는 적용되지 않는다
     * (명시한 NULL은 기본값을 덮는다). 값을 안 넣는 경로가 NOT NULL에 걸리지 않게 여기서 기본값을 둔다.
     */
    private String listType = BoardPolicy.DEFAULT_LIST_TYPE;
    private String categoriesJson;
    private OffsetDateTime createdAt;
    private int postCount;

    public String getKey() { return key; }
    public void setKey(String key) { this.key = key; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public int getListSize() { return listSize; }
    public void setListSize(int listSize) { this.listSize = listSize; }
    public String getListType() { return listType; }
    public void setListType(String listType) { this.listType = listType; }
    public String getCategoriesJson() { return categoriesJson; }
    public void setCategoriesJson(String categoriesJson) { this.categoriesJson = categoriesJson; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public int getPostCount() { return postCount; }
    public void setPostCount(int postCount) { this.postCount = postCount; }
}
