package io.hanui.cms.site.service;

/** site_settings 한 행 (sns·imageImportDomains는 JSON 글자 그대로) */
public class SiteSettingsVO {

    private String name;
    private String logoFileId;
    private String address;
    private String phone;
    private String hours;
    private String fax;
    private String copyright;
    private String identifier;
    private String snsJson;
    private String contentStyle;
    private String importDomainsJson;
    private int passwordMaxAgeDays;
    private String passwordExpiryAction;
    private int version;
    private java.time.OffsetDateTime updatedAt;
    private String updatedBy;

    public String getContentStyle() { return contentStyle; }
    public void setContentStyle(String v) { this.contentStyle = v; }
    public String getImportDomainsJson() { return importDomainsJson; }
    public void setImportDomainsJson(String v) { this.importDomainsJson = v; }
    public int getPasswordMaxAgeDays() { return passwordMaxAgeDays; }
    public void setPasswordMaxAgeDays(int v) { this.passwordMaxAgeDays = v; }
    public String getPasswordExpiryAction() { return passwordExpiryAction; }
    public void setPasswordExpiryAction(String v) { this.passwordExpiryAction = v; }
    public int getVersion() { return version; }
    public void setVersion(int v) { this.version = v; }
    public java.time.OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(java.time.OffsetDateTime v) { this.updatedAt = v; }
    public String getUpdatedBy() { return updatedBy; }
    public void setUpdatedBy(String v) { this.updatedBy = v; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getLogoFileId() { return logoFileId; }
    public void setLogoFileId(String logoFileId) { this.logoFileId = logoFileId; }
    public String getAddress() { return address; }
    public void setAddress(String address) { this.address = address; }
    public String getPhone() { return phone; }
    public void setPhone(String phone) { this.phone = phone; }
    public String getHours() { return hours; }
    public void setHours(String hours) { this.hours = hours; }
    public String getFax() { return fax; }
    public void setFax(String fax) { this.fax = fax; }
    public String getCopyright() { return copyright; }
    public void setCopyright(String copyright) { this.copyright = copyright; }
    public String getIdentifier() { return identifier; }
    public void setIdentifier(String identifier) { this.identifier = identifier; }
    public String getSnsJson() { return snsJson; }
    public void setSnsJson(String snsJson) { this.snsJson = snsJson; }
}
