package io.hanui.cms.board.service;

import java.time.OffsetDateTime;

/** boards 행 */
public class BoardVO {

    private String key;
    private String name;
    private int listSize;
    private String listType;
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
