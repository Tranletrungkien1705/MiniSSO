namespace MiniSSO.Domain;

/// <summary>
/// Bản ghi từ điển đa ngôn ngữ lưu DB dùng chung toàn hệ sinh thái VinaCore (VI / EN / mở rộng).
/// </summary>
public class I18nEntry
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string LangCode { get; set; } = "vi";        // vi, en, zh, ja...
    public string Namespace { get; set; } = "common";   // common, menu, portal, auth, org, consent, settings
    public string Key { get; set; } = "";               // vd: menu.overview
    public string Value { get; set; } = "";
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
    public string? UpdatedBy { get; set; }
}

/// <summary>
/// Cấu hình hệ thống tập trung lưu DB (Thương hiệu, URLs, Chính sách NĐ 13/2023, Ngôn ngữ mặc định).
/// </summary>
public class SystemSetting
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string GroupCode { get; set; } = "branding"; // branding, urls, consent, i18n, security
    public string SettingKey { get; set; } = "";
    public string SettingValue { get; set; } = "";
    public string Description { get; set; } = "";
    public bool IsPublic { get; set; } = true;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
    public string? UpdatedBy { get; set; }
}

/// <summary>
/// Thông báo hệ thống do Admin quản trị trong DB, phát trực tiếp tới chuông 🔔 của 39 ứng dụng.
/// </summary>
public class SystemNotification
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Title { get; set; } = "";
    public string Body { get; set; } = "";
    public string Level { get; set; } = "info";         // info, ok, warn, critical
    public string Href { get; set; } = "/portal";
    public string TargetApps { get; set; } = "*";       // "*" hoặc danh sách slug cách nhau bằng dấu phẩy
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? ExpiresAtUtc { get; set; }
    public string? CreatedBy { get; set; }
}
