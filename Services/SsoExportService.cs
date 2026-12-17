using ClosedXML.Excel;
using Microsoft.EntityFrameworkCore;
using MiniSSO.Data;
using MiniSSO.Domain;
using PdfSharpCore;
using PdfSharpCore.Drawing;
using PdfSharpCore.Fonts;
using PdfSharpCore.Pdf;

namespace MiniSSO.Services;

public interface ISsoExportService
{
    Task<byte[]> ExportExcelAsync(CancellationToken ct = default);
    Task<byte[]> ExportPdfAsync(CancellationToken ct = default);
    Task<byte[]> ExportScopedExcelAsync(string scope, CancellationToken ct = default);
    Task<byte[]> ExportScopedPdfAsync(string scope, CancellationToken ct = default);
}

internal sealed class DejaVuFontResolver : IFontResolver
{
    private static readonly Lazy<byte[]> RegularBytes = new(() => LoadFont(bold: false));
    private static readonly Lazy<byte[]> BoldBytes = new(() => LoadFont(bold: true));

    public string DefaultFontName => "DejaVu Sans";

    public byte[] GetFont(string faceName) =>
        faceName.EndsWith("#b", StringComparison.Ordinal) ? BoldBytes.Value : RegularBytes.Value;

    public FontResolverInfo ResolveTypeface(string familyName, bool isBold, bool isItalic)
        => new(isBold ? "DejaVuSans#b" : "DejaVuSans#r");

    private static byte[] LoadFont(bool bold)
    {
        var candidates = bold
            ? new[]
            {
                "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
                "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf",
                @"C:\Windows\Fonts\arialbd.ttf",
                @"C:\Windows\Fonts\segoeuib.ttf"
            }
            : new[]
            {
                "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
                "/usr/share/fonts/dejavu/DejaVuSans.ttf",
                @"C:\Windows\Fonts\arial.ttf",
                @"C:\Windows\Fonts\segoeui.ttf"
            };

        foreach (var path in candidates)
        {
            if (File.Exists(path)) return File.ReadAllBytes(path);
        }
        throw new FileNotFoundException("Không tìm thấy font Unicode (DejaVu Sans / Arial) để xuất PDF.");
    }
}

public sealed class SsoExportService(AppDbContext db) : ISsoExportService
{
    private const string FontFamily = "DejaVu Sans";
    private const string TealHex = "#0F766E";
    private const string TealLightHex = "#F0FDFA";
    private const string BorderHex = "#CBD5E1";

    static SsoExportService()
    {
        try
        {
            GlobalFontSettings.FontResolver = new DejaVuFontResolver();
        }
        catch (InvalidOperationException ex)
        {
            // Font resolver already locked by host/platform.
            Console.Error.WriteLine($"[MiniSSO] FontResolver already initialized ({ex.GetType().Name})");
        }
    }

    public async Task<byte[]> ExportScopedExcelAsync(string scope, CancellationToken ct = default)
    {
        var key = (scope ?? "sso").Trim().ToLowerInvariant();
        if (key is "sso" or "all" or "") return await ExportExcelAsync(ct);

        using var wb = new XLWorkbook();
        if (key == "portal")
        {
            var apps = await db.EcosystemApps.AsNoTracking().Where(a => a.IsActive).OrderBy(a => a.SortOrder).ThenBy(a => a.Name).ToListAsync(ct);
            var ws = wb.Worksheets.Add("Cổng 39 Ứng dụng");
            WriteHeaderRow(ws,
                new[] { "STT", "Tên ứng dụng", "Nhóm nghiệp vụ", "Phạm vi", "URL Dịch vụ", "Trạng thái Health", "Mô tả nghiệp vụ" },
                new double[] { 6, 22, 22, 12, 36, 18, 56 });
            for (var i = 0; i < apps.Count; i++)
            {
                var a = apps[i];
                var r = i + 2;
                ws.Cell(r, 1).Value = i + 1;
                ws.Cell(r, 2).Value = a.Name;
                ws.Cell(r, 3).Value = a.CatLabel;
                ws.Cell(r, 4).Value = a.PortalScope;
                ws.Cell(r, 5).Value = a.Url;
                ws.Cell(r, 6).Value = string.IsNullOrWhiteSpace(a.LastHealthStatus) ? "Chưa kiểm tra" : a.LastHealthStatus;
                ws.Cell(r, 7).Value = a.Description;
            }
            StyleDataRows(ws, apps.Count, 7);
        }
        else
        {
            var data = await LoadSnapshotAsync(ct);
            switch (key)
            {
                case "users":
                {
                    var ws = wb.Worksheets.Add("Người dùng SSO");
                    WriteHeaderRow(ws,
                        new[] { "Email (Đã che)", "Họ tên", "Vai trò", "Tenant", "Trạng thái", "Đăng nhập cuối (UTC)", "Ngày tạo (UTC)" },
                        new double[] { 28, 26, 20, 16, 14, 20, 20 });
                    for (var i = 0; i < data.Users.Count; i++)
                    {
                        var u = data.Users[i];
                        var r = i + 2;
                        ws.Cell(r, 1).Value = MaskEmail(u.Email);
                        ws.Cell(r, 2).Value = u.FullName;
                        ws.Cell(r, 3).Value = string.IsNullOrWhiteSpace(u.Roles) ? "—" : u.Roles;
                        ws.Cell(r, 4).Value = string.IsNullOrWhiteSpace(u.Tenant) ? "—" : u.Tenant;
                        ws.Cell(r, 5).Value = u.IsActive ? "Hoạt động" : "Đã khóa";
                        ws.Cell(r, 6).Value = u.LastLoginAt?.ToString("yyyy-MM-dd HH:mm") ?? "Chưa đăng nhập";
                        ws.Cell(r, 7).Value = u.CreatedAt.ToString("yyyy-MM-dd HH:mm");
                    }
                    StyleDataRows(ws, data.Users.Count, 7);
                    break;
                }
                case "clients":
                {
                    var ws = wb.Worksheets.Add("Ứng dụng OIDC");
                    WriteHeaderRow(ws,
                        new[] { "Client ID", "Tên ứng dụng", "Loại Client", "Allowed Grants", "Allowed Scopes", "PKCE", "Trạng thái" },
                        new double[] { 22, 30, 24, 34, 30, 12, 14 });
                    for (var i = 0; i < data.Clients.Count; i++)
                    {
                        var c = data.Clients[i];
                        var r = i + 2;
                        ws.Cell(r, 1).Value = c.ClientId;
                        ws.Cell(r, 2).Value = c.Name;
                        ws.Cell(r, 3).Value = c.IsPublic ? "Public (PKCE)" : "Confidential";
                        ws.Cell(r, 4).Value = c.AllowedGrants;
                        ws.Cell(r, 5).Value = c.AllowedScopes;
                        ws.Cell(r, 6).Value = c.RequirePkce ? "Bắt buộc" : "Tùy chọn";
                        ws.Cell(r, 7).Value = c.IsActive ? "Hoạt động" : "Tạm tắt";
                    }
                    StyleDataRows(ws, data.Clients.Count, 7);
                    break;
                }
                case "licenses":
                {
                    var ws = wb.Worksheets.Add("Bản quyền SaaS");
                    WriteHeaderRow(ws,
                        new[] { "License Key (Đã che)", "Chủ sở hữu", "Gói cước", "Seats tối đa", "Trạng thái", "Ngày hết hạn" },
                        new double[] { 24, 32, 18, 14, 16, 20 });
                    for (var i = 0; i < data.Licenses.Count; i++)
                    {
                        var lic = data.Licenses[i];
                        var r = i + 2;
                        var expired = lic.ExpiresAt.HasValue && lic.ExpiresAt.Value <= DateTime.UtcNow;
                        ws.Cell(r, 1).Value = MaskKey(lic.LicenseKey);
                        ws.Cell(r, 2).Value = lic.OwnerName;
                        ws.Cell(r, 3).Value = lic.PlanName;
                        ws.Cell(r, 4).Value = lic.MaxSeats;
                        ws.Cell(r, 5).Value = !lic.IsActive ? "Đã khóa" : expired ? "Hết hạn" : "Hợp lệ";
                        ws.Cell(r, 6).Value = lic.ExpiresAt?.ToString("yyyy-MM-dd HH:mm") ?? "Vĩnh viễn";
                    }
                    StyleDataRows(ws, data.Licenses.Count, 6);
                    break;
                }
                case "security":
                {
                    var ws = wb.Worksheets.Add("Nhật ký An ninh");
                    WriteHeaderRow(ws,
                        new[] { "Thời gian (UTC)", "Mức độ", "Hành động", "Tác nhân (Đã che)", "Đối tượng", "IP", "Chi tiết" },
                        new double[] { 20, 12, 28, 26, 20, 18, 42 });
                    for (var i = 0; i < data.SecurityLogs.Count; i++)
                    {
                        var s = data.SecurityLogs[i];
                        var r = i + 2;
                        ws.Cell(r, 1).Value = s.CreatedAt.ToString("yyyy-MM-dd HH:mm");
                        ws.Cell(r, 2).Value = s.Severity;
                        ws.Cell(r, 3).Value = s.Action;
                        ws.Cell(r, 4).Value = string.IsNullOrWhiteSpace(s.ActorEmail) ? "—" : MaskEmail(s.ActorEmail);
                        ws.Cell(r, 5).Value = $"{s.TargetType}: {s.TargetId}";
                        ws.Cell(r, 6).Value = string.IsNullOrWhiteSpace(s.IpAddress) ? "—" : s.IpAddress;
                        ws.Cell(r, 7).Value = s.Detail;
                    }
                    StyleDataRows(ws, data.SecurityLogs.Count, 7);
                    break;
                }
                case "consents":
                {
                    var ws = wb.Worksheets.Add("Đồng thuận NĐ 13-2023");
                    WriteHeaderRow(ws,
                        new[] { "Email (Đã che)", "Họ tên", "Mức 1 (Bắt buộc)", "Mức 2 (AI/UI)", "Phiên bản", "Trạng thái", "Thời gian (UTC)" },
                        new double[] { 26, 24, 18, 16, 12, 16, 20 });
                    for (var i = 0; i < data.Consents.Count; i++)
                    {
                        var c = data.Consents[i];
                        var r = i + 2;
                        ws.Cell(r, 1).Value = MaskEmail(c.Email);
                        ws.Cell(r, 2).Value = c.FullName;
                        ws.Cell(r, 3).Value = c.ConsentProfileAndLogin ? "Đồng ý" : "Chưa";
                        ws.Cell(r, 4).Value = c.ConsentPreferencesAndAiHistory ? "Có" : "Không";
                        ws.Cell(r, 5).Value = c.PolicyVersion;
                        ws.Cell(r, 6).Value = c.RevokedAtUtc.HasValue ? "Đã thu hồi" : "Hiệu lực";
                        ws.Cell(r, 7).Value = c.AcceptedAtUtc.ToString("yyyy-MM-dd HH:mm");
                    }
                    StyleDataRows(ws, data.Consents.Count, 7);
                    break;
                }
                default:
                    return await ExportExcelAsync(ct);
            }
        }

        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    public async Task<byte[]> ExportScopedPdfAsync(string scope, CancellationToken ct = default)
    {
        var key = (scope ?? "sso").Trim().ToLowerInvariant();
        if (key is "sso" or "all" or "") return await ExportPdfAsync(ct);

        using var doc = new PdfDocument();
        doc.Info.Author = "MiniSSO Identity Provider";
        var writer = new PdfReportWriter(doc);
        var now = DateTime.UtcNow;

        if (key == "portal")
        {
            var apps = await db.EcosystemApps.AsNoTracking().Where(a => a.IsActive).OrderBy(a => a.SortOrder).ThenBy(a => a.Name).ToListAsync(ct);
            doc.Info.Title = "VinaCore Cloud - Danh mục 39 Ứng dụng Portal";
            writer.DrawHeaderBanner("DANH MỤC 39 ỨNG DỤNG HỆ SINH THÁI VINACORE CLOUD", "Cổng Ứng dụng Tập trung · MiniSSO Identity Provider", now);
            writer.DrawSectionTitle($"Toàn bộ dịch vụ đang công bố ({apps.Count} ứng dụng)");
            writer.DrawTable(
                new[] { "STT", "Tên ứng dụng", "Nhóm nghiệp vụ", "URL Dịch vụ", "Trạng thái" },
                new[] { 30d, 100d, 115d, 200d, 90d },
                apps.Select((a, idx) => new[]
                {
                    (idx + 1).ToString(),
                    a.Name,
                    a.CatLabel,
                    a.Url,
                    string.IsNullOrWhiteSpace(a.LastHealthStatus) ? "Chưa kiểm tra" : a.LastHealthStatus
                }).ToList());
            writer.DrawFooters();
            using var msP = new MemoryStream();
            doc.Save(msP, false);
            return msP.ToArray();
        }

        var data = await LoadSnapshotAsync(ct);
        switch (key)
        {
            case "users":
                doc.Info.Title = "MiniSSO - Danh sách Người dùng Định danh";
                writer.DrawHeaderBanner("DANH SÁCH NGƯỜI DÙNG & TỔ CHỨC ĐỊNH DANH (SSO)", "MiniSSO Identity Provider · Email đã che, không xuất PasswordHash", now);
                writer.DrawTable(
                    new[] { "Email (Đã che)", "Họ tên", "Vai trò", "Tenant", "Trạng thái" },
                    new[] { 150d, 130d, 95d, 80d, 80d },
                    data.Users.Select(u => new[] { MaskEmail(u.Email), u.FullName, string.IsNullOrWhiteSpace(u.Roles) ? "—" : u.Roles, string.IsNullOrWhiteSpace(u.Tenant) ? "—" : u.Tenant, u.IsActive ? "Hoạt động" : "Đã khóa" }).ToList());
                break;
            case "clients":
                doc.Info.Title = "MiniSSO - Danh sách Ứng dụng OAuth2/OIDC";
                writer.DrawHeaderBanner("DANH SÁCH ỨNG DỤNG LIÊN KẾT OAUTH2 / OIDC", "MiniSSO Identity Provider · RS256 & PKCE S256", now);
                writer.DrawTable(
                    new[] { "Client ID", "Tên ứng dụng", "Loại", "Grants", "PKCE", "Trạng thái" },
                    new[] { 90d, 115d, 72d, 150d, 48d, 60d },
                    data.Clients.Select(c => new[] { c.ClientId, c.Name, c.IsPublic ? "Public" : "Confidential", c.AllowedGrants, c.RequirePkce ? "Bắt buộc" : "Tùy chọn", c.IsActive ? "Bật" : "Tắt" }).ToList());
                break;
            case "licenses":
                doc.Info.Title = "MiniSSO - Báo cáo Bản quyền SaaS";
                writer.DrawHeaderBanner("BÁO CÁO BẢN QUYỀN SAAS & GIỚI HẠN SEATS", "MiniSSO License Server", now);
                writer.DrawTable(
                    new[] { "License (Đã che)", "Chủ sở hữu", "Gói cước", "Seats", "Trạng thái", "Hết hạn" },
                    new[] { 95d, 145d, 85d, 45d, 70d, 95d },
                    data.Licenses.Select(lic =>
                    {
                        var expired = lic.ExpiresAt.HasValue && lic.ExpiresAt.Value <= DateTime.UtcNow;
                        return new[] { MaskKey(lic.LicenseKey), lic.OwnerName, lic.PlanName, lic.MaxSeats.ToString(), !lic.IsActive ? "Đã khóa" : expired ? "Hết hạn" : "Hợp lệ", lic.ExpiresAt?.ToString("yyyy-MM-dd HH:mm") ?? "Vĩnh viễn" };
                    }).ToList());
                break;
            case "security":
                doc.Info.Title = "MiniSSO - Nhật ký An ninh & Phiên SSO";
                writer.DrawHeaderBanner("NHẬT KÝ AN NINH & GIÁM SÁT PHIÊN ĐĂNG NHẬP", "MiniSSO Security Audit Trail", now);
                writer.DrawTable(
                    new[] { "Thời gian (UTC)", "Mức độ", "Hành động", "Tác nhân", "Chi tiết" },
                    new[] { 82d, 52d, 115d, 110d, 176d },
                    data.SecurityLogs.Take(40).Select(s => new[] { s.CreatedAt.ToString("yyyy-MM-dd HH:mm"), s.Severity, s.Action, string.IsNullOrWhiteSpace(s.ActorEmail) ? "—" : MaskEmail(s.ActorEmail), s.Detail }).ToList());
                break;
            case "consents":
                doc.Info.Title = "MiniSSO - Sổ cái Đồng thuận NĐ 13/2023";
                writer.DrawHeaderBanner("SỔ CÁI ĐỒNG THUẬN DỮ LIỆU CÁ NHÂN (NĐ 13/2023/NĐ-CP)", "Chính sách v2026.1 · Email đã che PII", now);
                writer.DrawTable(
                    new[] { "Email (Đã che)", "Họ tên", "Mức 1", "Mức 2 AI", "Phiên bản", "Trạng thái", "Thời gian (UTC)" },
                    new[] { 125d, 115d, 48d, 55d, 52d, 60d, 80d },
                    data.Consents.Take(40).Select(c => new[] { MaskEmail(c.Email), c.FullName, c.ConsentProfileAndLogin ? "Có" : "Không", c.ConsentPreferencesAndAiHistory ? "Có" : "Không", c.PolicyVersion, c.RevokedAtUtc.HasValue ? "Thu hồi" : "Hiệu lực", c.AcceptedAtUtc.ToString("yyyy-MM-dd HH:mm") }).ToList());
                break;
            default:
                return await ExportPdfAsync(ct);
        }

        writer.DrawFooters();
        using var ms = new MemoryStream();
        doc.Save(ms, false);
        return ms.ToArray();
    }

    public async Task<byte[]> ExportExcelAsync(CancellationToken ct = default)
    {
        var data = await LoadSnapshotAsync(ct);

        using var wb = new XLWorkbook();

        // Sheet 1: Ứng dụng Liên kết (OAuth Clients - KHÔNG xuất ClientSecretHash)
        var wsClients = wb.Worksheets.Add("Ứng dụng Liên kết");
        WriteHeaderRow(wsClients,
            new[] { "Client ID", "Tên ứng dụng", "Loại Client", "Allowed Grants", "Allowed Scopes", "PKCE", "Trạng thái", "Ngày tạo (UTC)" },
            new double[] { 20, 28, 28, 36, 30, 12, 16, 20 });
        for (var i = 0; i < data.Clients.Count; i++)
        {
            var c = data.Clients[i];
            var row = i + 2;
            wsClients.Cell(row, 1).Value = c.ClientId;
            wsClients.Cell(row, 2).Value = c.Name;
            wsClients.Cell(row, 3).Value = c.IsPublic ? "Public (PKCE)" : "Confidential (Secret đã ẩn)";
            wsClients.Cell(row, 4).Value = c.AllowedGrants;
            wsClients.Cell(row, 5).Value = c.AllowedScopes;
            wsClients.Cell(row, 6).Value = c.RequirePkce ? "Bắt buộc" : "Tùy chọn";
            wsClients.Cell(row, 7).Value = c.IsActive ? "Hoạt động" : "Tạm tắt";
            wsClients.Cell(row, 8).Value = c.CreatedAt.ToString("yyyy-MM-dd HH:mm");
        }
        StyleDataRows(wsClients, data.Clients.Count, 8);

        // Sheet 2: Người dùng đã che thông tin (KHÔNG xuất PasswordHash)
        var wsUsers = wb.Worksheets.Add("Người dùng (Đã che)");
        WriteHeaderRow(wsUsers,
            new[] { "Email (Đã che)", "Họ tên", "Vai trò", "Tenant", "Trạng thái", "Mật khẩu", "Đăng nhập cuối (UTC)", "Ngày tạo (UTC)" },
            new double[] { 28, 26, 20, 16, 14, 18, 20, 20 });
        for (var i = 0; i < data.Users.Count; i++)
        {
            var u = data.Users[i];
            var row = i + 2;
            wsUsers.Cell(row, 1).Value = MaskEmail(u.Email);
            wsUsers.Cell(row, 2).Value = u.FullName;
            wsUsers.Cell(row, 3).Value = string.IsNullOrWhiteSpace(u.Roles) ? "—" : u.Roles;
            wsUsers.Cell(row, 4).Value = string.IsNullOrWhiteSpace(u.Tenant) ? "—" : u.Tenant;
            wsUsers.Cell(row, 5).Value = u.IsActive ? "Hoạt động" : "Đã khóa";
            wsUsers.Cell(row, 6).Value = "PBKDF2 (Đã ẩn)";
            wsUsers.Cell(row, 7).Value = u.LastLoginAt?.ToString("yyyy-MM-dd HH:mm") ?? "Chưa đăng nhập";
            wsUsers.Cell(row, 8).Value = u.CreatedAt.ToString("yyyy-MM-dd HH:mm");
        }
        StyleDataRows(wsUsers, data.Users.Count, 8);

        // Sheet 3: Bản quyền & Tổng hợp Phiên
        var wsLic = wb.Worksheets.Add("Tình trạng Bản quyền");
        WriteHeaderRow(wsLic,
            new[] { "License Key (Đã che)", "Chủ sở hữu", "Gói cước", "Seats tối đa", "Trạng thái", "Ngày tạo (UTC)", "Ngày hết hạn" },
            new double[] { 24, 32, 18, 14, 16, 20, 20 });
        for (var i = 0; i < data.Licenses.Count; i++)
        {
            var lic = data.Licenses[i];
            var row = i + 2;
            var expired = lic.ExpiresAt.HasValue && lic.ExpiresAt.Value <= DateTime.UtcNow;
            wsLic.Cell(row, 1).Value = MaskKey(lic.LicenseKey);
            wsLic.Cell(row, 2).Value = lic.OwnerName;
            wsLic.Cell(row, 3).Value = lic.PlanName;
            wsLic.Cell(row, 4).Value = lic.MaxSeats;
            wsLic.Cell(row, 5).Value = !lic.IsActive ? "Đã khóa" : expired ? "Hết hạn" : "Hợp lệ";
            wsLic.Cell(row, 6).Value = lic.CreatedAt.ToString("yyyy-MM-dd HH:mm");
            wsLic.Cell(row, 7).Value = lic.ExpiresAt?.ToString("yyyy-MM-dd HH:mm") ?? "Vĩnh viễn";
        }
        StyleDataRows(wsLic, data.Licenses.Count, 7);

        // Sheet 4: Nhật ký Kiểm tra Bản quyền (Audit)
        var wsAudit = wb.Worksheets.Add("Audit Bản quyền");
        WriteHeaderRow(wsAudit,
            new[] { "App Slug", "License (Đã che)", "Instance Host", "Remote IP", "Kết quả", "Thông điệp", "Thời gian (UTC)" },
            new double[] { 18, 20, 28, 18, 14, 32, 20 });
        for (var i = 0; i < data.AuditLogs.Count; i++)
        {
            var log = data.AuditLogs[i];
            var row = i + 2;
            wsAudit.Cell(row, 1).Value = log.AppSlug;
            wsAudit.Cell(row, 2).Value = MaskKey(log.LicenseKey);
            wsAudit.Cell(row, 3).Value = log.InstanceHost ?? "—";
            wsAudit.Cell(row, 4).Value = log.RemoteIp ?? "—";
            wsAudit.Cell(row, 5).Value = log.Result ? "Hợp lệ" : "Từ chối";
            wsAudit.Cell(row, 6).Value = log.Message ?? "—";
            wsAudit.Cell(row, 7).Value = log.CheckedAt.ToString("yyyy-MM-dd HH:mm");
        }
        StyleDataRows(wsAudit, data.AuditLogs.Count, 7);

        // Sheet 5: Nhật ký An ninh & Phiên SSO
        var wsSec = wb.Worksheets.Add("Nhật ký An ninh");
        WriteHeaderRow(wsSec,
            new[] { "Thời gian (UTC)", "Mức độ", "Hành động", "Tác nhân (Đã che)", "Đối tượng", "IP", "Chi tiết" },
            new double[] { 20, 12, 28, 26, 20, 18, 42 });
        for (var i = 0; i < data.SecurityLogs.Count; i++)
        {
            var s = data.SecurityLogs[i];
            var row = i + 2;
            wsSec.Cell(row, 1).Value = s.CreatedAt.ToString("yyyy-MM-dd HH:mm");
            wsSec.Cell(row, 2).Value = s.Severity;
            wsSec.Cell(row, 3).Value = s.Action;
            wsSec.Cell(row, 4).Value = string.IsNullOrWhiteSpace(s.ActorEmail) ? "—" : MaskEmail(s.ActorEmail);
            wsSec.Cell(row, 5).Value = $"{s.TargetType}: {s.TargetId}";
            wsSec.Cell(row, 6).Value = string.IsNullOrWhiteSpace(s.IpAddress) ? "—" : s.IpAddress;
            wsSec.Cell(row, 7).Value = s.Detail;
        }
        StyleDataRows(wsSec, data.SecurityLogs.Count, 7);

        // Sheet 6: Đồng thuận Dữ liệu Cá nhân NĐ 13/2023 (Đã che PII)
        var wsConsent = wb.Worksheets.Add("Đồng thuận NĐ 13-2023");
        WriteHeaderRow(wsConsent,
            new[] { "Email (Đã che)", "Họ tên", "Mức 1 (Bắt buộc)", "Mức 2 (AI/UI)", "Phiên bản", "Trạng thái", "IP", "Thời gian (UTC)" },
            new double[] { 26, 24, 18, 16, 12, 16, 16, 20 });
        for (var i = 0; i < data.Consents.Count; i++)
        {
            var c = data.Consents[i];
            var row = i + 2;
            wsConsent.Cell(row, 1).Value = MaskEmail(c.Email);
            wsConsent.Cell(row, 2).Value = c.FullName;
            wsConsent.Cell(row, 3).Value = c.ConsentProfileAndLogin ? "Đồng ý" : "Chưa";
            wsConsent.Cell(row, 4).Value = c.ConsentPreferencesAndAiHistory ? "Có" : "Không";
            wsConsent.Cell(row, 5).Value = c.PolicyVersion;
            wsConsent.Cell(row, 6).Value = c.RevokedAtUtc.HasValue ? "Đã thu hồi" : "Hiệu lực";
            wsConsent.Cell(row, 7).Value = string.IsNullOrWhiteSpace(c.IpAddress) ? "—" : c.IpAddress;
            wsConsent.Cell(row, 8).Value = c.AcceptedAtUtc.ToString("yyyy-MM-dd HH:mm");
        }
        StyleDataRows(wsConsent, data.Consents.Count, 8);

        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    public async Task<byte[]> ExportPdfAsync(CancellationToken ct = default)
    {
        var data = await LoadSnapshotAsync(ct);

        using var doc = new PdfDocument();
        doc.Info.Title = "MiniSSO - Báo cáo Định danh & Bản quyền";
        doc.Info.Author = "MiniSSO Identity Provider";

        var writer = new PdfReportWriter(doc);
        writer.DrawHeaderBanner(
            "BÁO CÁO ĐỊNH DANH SSO, ỨNG DỤNG LIÊN KẾT & BẢN QUYỀN",
            "MiniSSO Identity Provider (OAuth2 / OIDC · RS256) · Dữ liệu nhạy cảm đã được che",
            data.GeneratedAtUtc);

        writer.DrawKpis(new[]
        {
            ("Người dùng", $"{data.Users.Count(u => u.IsActive)} / {data.Users.Count}", "Hoạt động / Tổng"),
            ("Client OAuth", $"{data.Clients.Count(c => c.IsActive)} / {data.Clients.Count}", "Secrets đã ẩn"),
            ("Phiên / Refresh", $"{data.ActiveSessions} / {data.ActiveRefreshTokens}", "Phiên / Token sống"),
            ("Bản quyền", $"{data.Licenses.Count(l => l.IsActive)} / {data.Licenses.Count}", $"{data.AuditLogs.Count} lượt check")
        });

        writer.DrawSectionTitle("1. Danh sách Ứng dụng Liên kết (OAuth2 / OIDC Clients)");
        writer.DrawTable(
            new[] { "Client ID", "Tên ứng dụng", "Loại", "Grants", "PKCE", "Trạng thái" },
            new[] { 85d, 115d, 72d, 155d, 48d, 60d },
            data.Clients.Select(c => new[]
            {
                c.ClientId,
                c.Name,
                c.IsPublic ? "Public" : "Confidential",
                c.AllowedGrants,
                c.RequirePkce ? "Bắt buộc" : "Tùy chọn",
                c.IsActive ? "Bật" : "Tắt"
            }).ToList());

        writer.DrawSectionTitle("2. Danh sách Người dùng Định danh (Email đã che · Không xuất PasswordHash)");
        writer.DrawTable(
            new[] { "Email (Đã che)", "Họ tên", "Vai trò", "Tenant", "Trạng thái" },
            new[] { 145d, 130d, 95d, 85d, 80d },
            data.Users.Select(u => new[]
            {
                MaskEmail(u.Email),
                u.FullName,
                string.IsNullOrWhiteSpace(u.Roles) ? "—" : u.Roles,
                string.IsNullOrWhiteSpace(u.Tenant) ? "—" : u.Tenant,
                u.IsActive ? "Hoạt động" : "Đã khóa"
            }).ToList());

        writer.DrawSectionTitle("3. Tình trạng Bản quyền SaaS");
        writer.DrawTable(
            new[] { "License (Đã che)", "Chủ sở hữu", "Gói cước", "Seats", "Trạng thái", "Hết hạn" },
            new[] { 95d, 145d, 85d, 45d, 70d, 95d },
            data.Licenses.Select(lic =>
            {
                var expired = lic.ExpiresAt.HasValue && lic.ExpiresAt.Value <= DateTime.UtcNow;
                return new[]
                {
                    MaskKey(lic.LicenseKey),
                    lic.OwnerName,
                    lic.PlanName,
                    lic.MaxSeats.ToString(),
                    !lic.IsActive ? "Đã khóa" : expired ? "Hết hạn" : "Hợp lệ",
                    lic.ExpiresAt?.ToString("yyyy-MM-dd HH:mm") ?? "Vĩnh viễn"
                };
            }).ToList());

        writer.DrawSectionTitle("4. Nhật ký Kiểm tra Bản quyền gần nhất");
        writer.DrawTable(
            new[] { "App Slug", "Instance Host", "Kết quả", "Thông điệp", "Thời gian (UTC)" },
            new[] { 75d, 135d, 65d, 165d, 95d },
            data.AuditLogs.Take(20).Select(log => new[]
            {
                log.AppSlug,
                log.InstanceHost ?? "—",
                log.Result ? "Hợp lệ" : "Từ chối",
                log.Message ?? "—",
                log.CheckedAt.ToString("yyyy-MM-dd HH:mm")
            }).ToList(),
            emptyMessage: "Chưa có lượt kiểm tra bản quyền nào được ghi nhận.");

        writer.DrawSectionTitle("5. Nhật ký Đồng thuận Dữ liệu Cá nhân (NĐ 13/2023/NĐ-CP · Email đã che)");
        writer.DrawTable(
            new[] { "Email (Đã che)", "Họ tên", "Mức 1", "Mức 2 AI", "Phiên bản", "Trạng thái", "Thời gian (UTC)" },
            new[] { 125d, 115d, 48d, 55d, 52d, 60d, 80d },
            data.Consents.Take(25).Select(c => new[]
            {
                MaskEmail(c.Email),
                c.FullName,
                c.ConsentProfileAndLogin ? "Có" : "Không",
                c.ConsentPreferencesAndAiHistory ? "Có" : "Không",
                c.PolicyVersion,
                c.RevokedAtUtc.HasValue ? "Thu hồi" : "Hiệu lực",
                c.AcceptedAtUtc.ToString("yyyy-MM-dd HH:mm")
            }).ToList(),
            emptyMessage: "Chưa có bản ghi đồng thuận NĐ 13/2023.");

        writer.DrawFooters();

        using var ms = new MemoryStream();
        doc.Save(ms, false);
        return ms.ToArray();
    }

    private async Task<SsoExportSnapshot> LoadSnapshotAsync(CancellationToken ct)
    {
        var clients = await db.Clients.AsNoTracking()
            .OrderBy(c => c.ClientId)
            .Select(c => new ClientView(
                c.ClientId,
                c.Name,
                c.ClientSecretHash == null,
                c.AllowedGrants,
                c.AllowedScopes,
                c.RequirePkce,
                c.IsActive,
                c.CreatedAt))
            .AsNoTracking()
            .ToListAsync(ct);

        var users = await db.Users.AsNoTracking()
            .OrderBy(u => u.Email)
            .Select(u => new UserView(
                u.Email,
                u.FullName,
                u.Roles,
                u.Tenant,
                u.IsActive,
                u.LastLoginAt,
                u.CreatedAt))
            .AsNoTracking()
            .ToListAsync(ct);

        var licenses = await db.Licenses.AsNoTracking()
            .OrderBy(l => l.CreatedAt)
            .ToListAsync(ct);

        var auditLogs = await db.LicenseCheckLogs.AsNoTracking()
            .OrderByDescending(l => l.CheckedAt)
            .Take(200)
            .ToListAsync(ct);

        var securityLogs = await db.SecurityAuditLogs.AsNoTracking()
            .OrderByDescending(l => l.CreatedAt)
            .Take(200)
            .ToListAsync(ct);

        var consents = await db.UserConsents.AsNoTracking()
            .OrderByDescending(c => c.AcceptedAtUtc)
            .Take(200)
            .ToListAsync(ct);

        var activeRefreshTokens = await db.RefreshTokens.AsNoTracking()
            .CountAsync(t => !t.Revoked && t.ExpiresAt > DateTime.UtcNow, ct);

        var activeSessions = await db.UserSessions.AsNoTracking()
            .CountAsync(s => s.IsActive && s.ExpiresAt > DateTime.UtcNow, ct);

        return new SsoExportSnapshot(clients, users, licenses, auditLogs, securityLogs, consents, activeRefreshTokens, activeSessions, DateTime.UtcNow);
    }

    public static string MaskEmail(string? email)
    {
        if (string.IsNullOrWhiteSpace(email)) return "***";
        var trimmed = email.Trim();
        var at = trimmed.IndexOf('@');
        if (at <= 0) return MaskKey(trimmed);
        var local = trimmed[..at];
        var domain = trimmed[at..];
        var visible = local.Length <= 2 ? local[..1] : local[..2];
        return $"{visible}***{domain}";
    }

    public static string MaskKey(string? key)
    {
        if (string.IsNullOrWhiteSpace(key)) return "****";
        var trimmed = key.Trim();
        if (trimmed.Length <= 8) return new string('*', trimmed.Length);
        return $"{trimmed[..4]}****{trimmed[^4..]}";
    }

    private static void WriteHeaderRow(IXLWorksheet ws, string[] headers, double[] widths)
    {
        for (var i = 0; i < headers.Length; i++)
        {
            var col = i + 1;
            var cell = ws.Cell(1, col);
            cell.Value = headers[i];
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml(TealHex);
            cell.Style.Font.FontColor = XLColor.White;
            cell.Style.Font.Bold = true;
            cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            cell.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
            cell.Style.Border.OutsideBorderColor = XLColor.FromHtml("#0D9488");
            ws.Column(col).Width = widths[i];
        }
        ws.Row(1).Height = 24;
        ws.SheetView.FreezeRows(1);
    }

    private static void StyleDataRows(IXLWorksheet ws, int rowCount, int colCount)
    {
        for (var r = 2; r <= rowCount + 1; r++)
        {
            for (var c = 1; c <= colCount; c++)
            {
                var cell = ws.Cell(r, c);
                cell.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
                cell.Style.Border.OutsideBorderColor = XLColor.FromHtml(BorderHex);
                cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
                if (r % 2 == 1) cell.Style.Fill.BackgroundColor = XLColor.FromHtml(TealLightHex);
            }
        }
    }

    private sealed class PdfReportWriter
    {
        private const double Margin = 30;
        private readonly PdfDocument _doc;
        private readonly XFont _fTitle = new(FontFamily, 11.5, XFontStyle.Bold);
        private readonly XFont _fSection = new(FontFamily, 10, XFontStyle.Bold);
        private readonly XFont _fBody = new(FontFamily, 8, XFontStyle.Regular);
        private readonly XFont _fBold = new(FontFamily, 8, XFontStyle.Bold);
        private readonly XFont _fSmall = new(FontFamily, 7.2, XFontStyle.Regular);
        private readonly XFont _fKpiVal = new(FontFamily, 12, XFontStyle.Bold);

        private readonly XBrush _tealBrush = new XSolidBrush(XColor.FromArgb(0x0F, 0x76, 0x6E));
        private readonly XBrush _inkBrush = new XSolidBrush(XColor.FromArgb(0x0F, 0x17, 0x2A));
        private readonly XBrush _mutedBrush = new XSolidBrush(XColor.FromArgb(0x64, 0x74, 0x8B));
        private readonly XBrush _mintTextBrush = new XSolidBrush(XColor.FromArgb(0xCC, 0xFB, 0xF1));
        private readonly XBrush _cardBgBrush = new XSolidBrush(XColor.FromArgb(0xF8, 0xFA, 0xFC));
        private readonly XBrush _altRowBrush = new XSolidBrush(XColor.FromArgb(0xF0, 0xFD, 0xFA));
        private readonly XPen _borderPen = new(XColor.FromArgb(0xCB, 0xD5, 0xE1), 0.6);

        private PdfPage _page = null!;
        private XGraphics _gfx = null!;
        private double _y;
        private double _contentWidth;

        public PdfReportWriter(PdfDocument doc)
        {
            _doc = doc;
            NewPage();
        }

        private void NewPage()
        {
            _page = _doc.AddPage();
            _page.Size = PageSize.A4;
            _gfx?.Dispose();
            _gfx = XGraphics.FromPdfPage(_page);
            _contentWidth = _page.Width - Margin * 2;
            _y = Margin;
        }

        private void EnsureSpace(double heightNeeded)
        {
            if (_y + heightNeeded > _page.Height - 40)
            {
                NewPage();
            }
        }

        public void DrawHeaderBanner(string title, string subtitle, DateTime generatedAtUtc)
        {
            const double h = 48;
            _gfx.DrawRectangle(_tealBrush, Margin, _y, _contentWidth, h);
            _gfx.DrawString(title, _fTitle, XBrushes.White, new XRect(Margin + 10, _y + 8, _contentWidth - 115, 18), XStringFormats.TopLeft);
            _gfx.DrawString(subtitle, _fSmall, _mintTextBrush, new XRect(Margin + 10, _y + 27, _contentWidth - 115, 14), XStringFormats.TopLeft);
            _gfx.DrawString("Ngày xuất (UTC)", _fSmall, _mintTextBrush, new XRect(Margin + _contentWidth - 110, _y + 9, 100, 12), XStringFormats.TopRight);
            _gfx.DrawString(generatedAtUtc.ToString("dd/MM/yyyy HH:mm"), _fBold, XBrushes.White, new XRect(Margin + _contentWidth - 110, _y + 23, 100, 15), XStringFormats.TopRight);
            _y += h + 12;
        }

        public void DrawKpis((string Label, string Value, string Sub)[] items)
        {
            const double gap = 8;
            const double h = 46;
            EnsureSpace(h + 10);
            var cardW = (_contentWidth - gap * (items.Length - 1)) / items.Length;
            for (var i = 0; i < items.Length; i++)
            {
                var x = Margin + i * (cardW + gap);
                _gfx.DrawRectangle(_borderPen, _cardBgBrush, x, _y, cardW, h);
                _gfx.DrawString(items[i].Label, _fSmall, _mutedBrush, new XRect(x + 8, _y + 5, cardW - 16, 11), XStringFormats.TopLeft);
                _gfx.DrawString(items[i].Value, _fKpiVal, _tealBrush, new XRect(x + 8, _y + 17, cardW - 16, 16), XStringFormats.TopLeft);
                _gfx.DrawString(items[i].Sub, _fSmall, _mutedBrush, new XRect(x + 8, _y + 34, cardW - 16, 10), XStringFormats.TopLeft);
            }
            _y += h + 14;
        }

        public void DrawSectionTitle(string title)
        {
            EnsureSpace(38);
            _gfx.DrawString(title, _fSection, _tealBrush, new XRect(Margin, _y, _contentWidth, 16), XStringFormats.TopLeft);
            _y += 18;
        }

        public void DrawTable(string[] headers, double[] colWidths, List<string[]> rows, string? emptyMessage = null)
        {
            const double rowH = 18;
            EnsureSpace(rowH * 2 + 6);

            void DrawHeader()
            {
                var x = Margin;
                _gfx.DrawRectangle(_tealBrush, Margin, _y, _contentWidth, rowH);
                for (var i = 0; i < headers.Length; i++)
                {
                    var w = colWidths[i];
                    _gfx.DrawString(headers[i], _fBold, XBrushes.White, new XRect(x + 4, _y + 3, w - 8, rowH - 6), XStringFormats.CenterLeft);
                    x += w;
                }
                _y += rowH;
            }

            DrawHeader();

            if (rows.Count == 0)
            {
                _gfx.DrawRectangle(_borderPen, Margin, _y, _contentWidth, rowH);
                _gfx.DrawString(emptyMessage ?? "Không có dữ liệu.", _fBody, _mutedBrush, new XRect(Margin + 6, _y + 3, _contentWidth - 12, rowH - 6), XStringFormats.CenterLeft);
                _y += rowH + 12;
                return;
            }

            for (var r = 0; r < rows.Count; r++)
            {
                if (_y + rowH > _page.Height - 40)
                {
                    NewPage();
                    DrawHeader();
                }

                if (r % 2 == 1)
                    _gfx.DrawRectangle(_altRowBrush, Margin, _y, _contentWidth, rowH);

                var x = Margin;
                for (var c = 0; c < headers.Length; c++)
                {
                    var w = colWidths[c];
                    var val = c < rows[r].Length ? rows[r][c] : "";
                    var clipped = ClipText(val, w - 8);
                    _gfx.DrawString(clipped, _fBody, _inkBrush, new XRect(x + 4, _y + 3, w - 8, rowH - 6), XStringFormats.CenterLeft);
                    x += w;
                }
                _gfx.DrawLine(_borderPen, Margin, _y + rowH, Margin + _contentWidth, _y + rowH);
                _y += rowH;
            }

            _y += 12;
        }

        private string ClipText(string text, double maxWidth)
        {
            if (string.IsNullOrEmpty(text)) return "";
            if (_gfx.MeasureString(text, _fBody).Width <= maxWidth) return text;
            var s = text;
            while (s.Length > 3 && _gfx.MeasureString(s + "…", _fBody).Width > maxWidth)
                s = s[..^1];
            return s + "…";
        }

        public void DrawFooters()
        {
            _gfx?.Dispose();
            var total = _doc.PageCount;
            for (var i = 0; i < total; i++)
            {
                var p = _doc.Pages[i];
                using var fg = XGraphics.FromPdfPage(p);
                fg.DrawString(
                    $"MiniSSO Identity Provider · Báo cáo định danh & bản quyền · Trang {i + 1} / {total}",
                    _fSmall,
                    _mutedBrush,
                    new XRect(Margin, p.Height - 26, p.Width - Margin * 2, 14),
                    XStringFormats.Center);
            }
        }
    }

    private sealed record ClientView(
        string ClientId,
        string Name,
        bool IsPublic,
        string AllowedGrants,
        string AllowedScopes,
        bool RequirePkce,
        bool IsActive,
        DateTime CreatedAt);

    private sealed record UserView(
        string Email,
        string FullName,
        string Roles,
        string? Tenant,
        bool IsActive,
        DateTime? LastLoginAt,
        DateTime CreatedAt);

    private sealed record SsoExportSnapshot(
        List<ClientView> Clients,
        List<UserView> Users,
        List<AppLicense> Licenses,
        List<LicenseCheckLog> AuditLogs,
        List<SecurityAuditLog> SecurityLogs,
        List<UserConsentRecord> Consents,
        int ActiveRefreshTokens,
        int ActiveSessions,
        DateTime GeneratedAtUtc);
}
