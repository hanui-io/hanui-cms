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
