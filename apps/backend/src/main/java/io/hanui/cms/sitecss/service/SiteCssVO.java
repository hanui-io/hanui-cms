package io.hanui.cms.sitecss.service;

import java.time.OffsetDateTime;

/** site_css_versions 행 */
public class SiteCssVO {

    private int version;
    private String inputJson;
    private String css;
    private int rules;
    private String missingImagesJson;
    private String removedJson;
    private String classesJson;
    private String assetIdsJson;
    private OffsetDateTime updatedAt;
    private String updatedBy;
    private int sourceCount;
    private String sourceNamesJson;

    public String getSourceNamesJson() { return sourceNamesJson; }
    public void setSourceNamesJson(String v) { this.sourceNamesJson = v; }

    public int getVersion() { return version; }
    public void setVersion(int version) { this.version = version; }
    public String getInputJson() { return inputJson; }
    public void setInputJson(String v) { this.inputJson = v; }
    public String getCss() { return css; }
    public void setCss(String css) { this.css = css; }
    public int getRules() { return rules; }
    public void setRules(int rules) { this.rules = rules; }
    public String getMissingImagesJson() { return missingImagesJson; }
    public void setMissingImagesJson(String v) { this.missingImagesJson = v; }
    public String getRemovedJson() { return removedJson; }
    public void setRemovedJson(String v) { this.removedJson = v; }
    public String getClassesJson() { return classesJson; }
    public void setClassesJson(String v) { this.classesJson = v; }
    public String getAssetIdsJson() { return assetIdsJson; }
    public void setAssetIdsJson(String v) { this.assetIdsJson = v; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
    public String getUpdatedBy() { return updatedBy; }
    public void setUpdatedBy(String updatedBy) { this.updatedBy = updatedBy; }
    public int getSourceCount() { return sourceCount; }
    public void setSourceCount(int sourceCount) { this.sourceCount = sourceCount; }
}
