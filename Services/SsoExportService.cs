using ClosedXML.Excel;
using Microsoft.EntityFrameworkCore;
using MiniSSO.Data;
using MiniSSO.Domain;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace MiniSSO.Services;

public interface ISsoExportService
{
    Task<byte[]> ExportExcelAsync(CancellationToken ct = default);
    Task<byte[]> ExportPdfAsync(CancellationToken ct = default);
}

public sealed class SsoExportService(AppDbContext db) : ISsoExportService
{
    private static readonly string PdfFont = OperatingSystem.IsLinux() ? "DejaVu Sans" : "Arial";
    private const string TealHex = "#0F766E";
    private const string TealLightHex = "#F0FDFA";
    private const string BorderHex = "#CBD5E1";

    static SsoExportService()
    {
        QuestPDF.Settings.License = LicenseType.Community;
    }

    public async Task<byte[]> ExportExcelAsync(CancellationToken ct = default)
    {
        var data = await LoadSnapshotAsync(ct);

        using var wb = new XLWorkbook();

        // Sheet 1: Ứng dụng Liên kết (OAuth Clients - KHÔNG xuất ClientSecretHash)
        var wsClients = wb.Worksheets.Add("Ứng dụng Liên kết");
        WriteHeaderRow(wsClients,
            new[] { "Client ID", "Tên ứng dụng", "Loại Client", "Allowed Grants", "Allowed Scopes", "PKCE", "Trạng thái", "Ngày tạo (UTC)" },
            new double[] { 20, 28, 26, 36, 30, 12, 16, 20 });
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
            new[] { "Email (Đã che)", "Họ tên", "Vai trò", "Tenant", "Trạng thái", "Mật khẩu", "Ngày tạo (UTC)" },
            new double[] { 28, 26, 22, 18, 16, 22, 20 });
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
            wsUsers.Cell(row, 7).Value = u.CreatedAt.ToString("yyyy-MM-dd HH:mm");
        }
        StyleDataRows(wsUsers, data.Users.Count, 7);

        // Sheet 3: Bản quyền & Tổng hợp Phiên
        var wsLic = wb.Worksheets.Add("Tình trạng Bản quyền");
        WriteHeaderRow(wsLic,
            new[] { "License Key (Đã che)", "Chủ sở hữu", "Trạng thái", "Ngày tạo (UTC)", "Ngày hết hạn" },
            new double[] { 24, 34, 18, 20, 20 });
        for (var i = 0; i < data.Licenses.Count; i++)
        {
            var lic = data.Licenses[i];
            var row = i + 2;
            var expired = lic.ExpiresAt.HasValue && lic.ExpiresAt.Value <= DateTime.UtcNow;
            wsLic.Cell(row, 1).Value = MaskKey(lic.LicenseKey);
            wsLic.Cell(row, 2).Value = lic.OwnerName;
            wsLic.Cell(row, 3).Value = !lic.IsActive ? "Đã khóa" : expired ? "Hết hạn" : "Hợp lệ";
            wsLic.Cell(row, 4).Value = lic.CreatedAt.ToString("yyyy-MM-dd HH:mm");
            wsLic.Cell(row, 5).Value = lic.ExpiresAt?.ToString("yyyy-MM-dd HH:mm") ?? "Vĩnh viễn";
        }
        StyleDataRows(wsLic, data.Licenses.Count, 5);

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

        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    public async Task<byte[]> ExportPdfAsync(CancellationToken ct = default)
    {
        var data = await LoadSnapshotAsync(ct);

        var doc = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(24);
                page.DefaultTextStyle(x => x.FontFamily(PdfFont).FontSize(9).FontColor("#0F172A"));

                page.Header().Background(TealHex).Padding(12).Row(row =>
                {
                    row.RelativeItem().Column(left =>
                    {
                        left.Item().Text("BÁO CÁO ĐỊNH DANH SSO, ỨNG DỤNG LIÊN KẾT & TÌNH TRẠNG BẢN QUYỀN")
                            .FontSize(12.5f).Bold().FontColor(Colors.White);
                        left.Item().PaddingTop(2)
                            .Text("MiniSSO Identity Provider (OAuth2 / OIDC · RSA-256) · Dữ liệu nhạy cảm đã được che")
                            .FontSize(8.5f).FontColor("#CCFBF1");
                    });
                    row.ConstantItem(120).AlignRight().AlignMiddle().Column(right =>
                    {
                        right.Item().AlignRight().Text("Ngày xuất (UTC)").FontSize(7.5f).FontColor("#CCFBF1");
                        right.Item().AlignRight().Text(data.GeneratedAtUtc.ToString("dd/MM/yyyy HH:mm"))
                            .FontSize(9).Bold().FontColor(Colors.White);
                    });
                });

                page.Content().PaddingVertical(10).Column(col =>
                {
                    col.Spacing(10);

                    col.Item().Row(row =>
                    {
                        row.Spacing(8);
                        KpiCard(row.RelativeItem(), "Người dùng", $"{data.Users.Count(u => u.IsActive)} / {data.Users.Count}", "Hoạt động / Tổng số");
                        KpiCard(row.RelativeItem(), "Ứng dụng OAuth", $"{data.Clients.Count(c => c.IsActive)} / {data.Clients.Count}", "Secrets đã ẩn");
                        KpiCard(row.RelativeItem(), "Refresh Token", data.ActiveRefreshTokens.ToString("N0"), "Phiên đang hiệu lực");
                        KpiCard(row.RelativeItem(), "Bản quyền", $"{data.Licenses.Count(l => l.IsActive)} / {data.Licenses.Count}", $"{data.AuditLogs.Count} lượt audit gần đây");
                    });

                    col.Item().Text("1. Danh sách Ứng dụng Liên kết (OAuth2 / OIDC Clients)").FontSize(11).Bold().FontColor(TealHex);
                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(c =>
                        {
                            c.RelativeColumn(1.4f);
                            c.RelativeColumn(1.8f);
                            c.RelativeColumn(1.5f);
                            c.RelativeColumn(2.2f);
                            c.ConstantColumn(45);
                            c.ConstantColumn(55);
                        });
                        PdfTableHeader(table, new[] { "Client ID", "Tên ứng dụng", "Loại Client", "Grants", "PKCE", "Trạng thái" });
                        foreach (var c in data.Clients)
                        {
                            PdfCell(table, c.ClientId);
                            PdfCell(table, c.Name);
                            PdfCell(table, c.IsPublic ? "Public" : "Confidential");
                            PdfCell(table, c.AllowedGrants);
                            PdfCell(table, c.RequirePkce ? "Có" : "Không");
                            PdfCell(table, c.IsActive ? "Bật" : "Tắt");
                        }
                    });

                    col.Item().Text("2. Danh sách Người dùng Định danh (Email đã che · Không xuất PasswordHash)").FontSize(11).Bold().FontColor(TealHex);
                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(c =>
                        {
                            c.RelativeColumn(2.1f);
                            c.RelativeColumn(1.8f);
                            c.RelativeColumn(1.3f);
                            c.RelativeColumn(1.1f);
                            c.ConstantColumn(60);
                        });
                        PdfTableHeader(table, new[] { "Email (Đã che)", "Họ tên", "Vai trò", "Tenant", "Trạng thái" });
                        foreach (var u in data.Users)
                        {
                            PdfCell(table, MaskEmail(u.Email));
                            PdfCell(table, u.FullName);
                            PdfCell(table, string.IsNullOrWhiteSpace(u.Roles) ? "—" : u.Roles);
                            PdfCell(table, string.IsNullOrWhiteSpace(u.Tenant) ? "—" : u.Tenant);
                            PdfCell(table, u.IsActive ? "Hoạt động" : "Đã khóa");
                        }
                    });

                    col.Item().Text("3. Tình trạng Bản quyền & Nhật ký Audit gần nhất").FontSize(11).Bold().FontColor(TealHex);
                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(c =>
                        {
                            c.RelativeColumn(1.4f);
                            c.RelativeColumn(2.0f);
                            c.ConstantColumn(70);
                            c.ConstantColumn(110);
                        });
                        PdfTableHeader(table, new[] { "License (Đã che)", "Chủ sở hữu", "Trạng thái", "Hết hạn" });
                        foreach (var lic in data.Licenses)
                        {
                            var expired = lic.ExpiresAt.HasValue && lic.ExpiresAt.Value <= DateTime.UtcNow;
                            PdfCell(table, MaskKey(lic.LicenseKey));
                            PdfCell(table, lic.OwnerName);
                            PdfCell(table, !lic.IsActive ? "Đã khóa" : expired ? "Hết hạn" : "Hợp lệ");
                            PdfCell(table, lic.ExpiresAt?.ToString("yyyy-MM-dd HH:mm") ?? "Vĩnh viễn");
                        }
                    });

                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(c =>
                        {
                            c.RelativeColumn(1.1f);
                            c.RelativeColumn(1.8f);
                            c.ConstantColumn(65);
                            c.RelativeColumn(1.6f);
                            c.ConstantColumn(95);
                        });
                        PdfTableHeader(table, new[] { "App Slug", "Instance Host", "Kết quả", "Thông điệp", "Thời gian (UTC)" });
                        if (data.AuditLogs.Count == 0)
                        {
                            table.Cell().ColumnSpan(5).BorderBottom(0.5f).BorderColor(BorderHex).Padding(6)
                                .Text("Chưa có lượt kiểm tra bản quyền nào được ghi nhận.").FontColor("#64748B");
                        }
                        else
                        {
                            foreach (var log in data.AuditLogs.Take(15))
                            {
                                PdfCell(table, log.AppSlug);
                                PdfCell(table, log.InstanceHost ?? "—");
                                PdfCell(table, log.Result ? "Hợp lệ" : "Từ chối");
                                PdfCell(table, log.Message ?? "—");
                                PdfCell(table, log.CheckedAt.ToString("yyyy-MM-dd HH:mm"));
                            }
                        }
                    });
                });

                page.Footer().AlignCenter().Text(txt =>
                {
                    txt.Span("MiniSSO Identity Provider · Báo cáo định danh & bản quyền · Trang ").FontSize(8).FontColor("#64748B");
                    txt.CurrentPageNumber().FontSize(8).FontColor("#64748B");
                    txt.Span(" / ").FontSize(8).FontColor("#64748B");
                    txt.TotalPages().FontSize(8).FontColor("#64748B");
                });
            });
        });

        return doc.GeneratePdf();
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
            .ToListAsync(ct);

        var users = await db.Users.AsNoTracking()
            .OrderBy(u => u.Email)
            .Select(u => new UserView(
                u.Email,
                u.FullName,
                u.Roles,
                u.Tenant,
                u.IsActive,
                u.CreatedAt))
            .ToListAsync(ct);

        var licenses = await db.Licenses.AsNoTracking()
            .OrderBy(l => l.CreatedAt)
            .ToListAsync(ct);

        var auditLogs = await db.LicenseCheckLogs.AsNoTracking()
            .OrderByDescending(l => l.CheckedAt)
            .Take(200)
            .ToListAsync(ct);

        var activeRefreshTokens = await db.RefreshTokens.AsNoTracking()
            .CountAsync(t => !t.Revoked && t.ExpiresAt > DateTime.UtcNow, ct);

        return new SsoExportSnapshot(clients, users, licenses, auditLogs, activeRefreshTokens, DateTime.UtcNow);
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

    private static void KpiCard(IContainer container, string label, string value, string sub)
    {
        container.Border(0.75f).BorderColor(BorderHex).Background("#F8FAFC").Padding(8).Column(c =>
        {
            c.Item().Text(label).FontSize(7.5f).FontColor("#64748B");
            c.Item().PaddingTop(2).Text(value).FontSize(13).Bold().FontColor(TealHex);
            c.Item().PaddingTop(1).Text(sub).FontSize(7).FontColor("#475569");
        });
    }

    private static void PdfTableHeader(TableDescriptor table, string[] headers)
    {
        table.Header(header =>
        {
            foreach (var h in headers)
            {
                header.Cell().Background(TealHex).Padding(5)
                    .Text(h).FontSize(8.5f).Bold().FontColor(Colors.White);
            }
        });
    }

    private static void PdfCell(TableDescriptor table, string text)
    {
        table.Cell().BorderBottom(0.5f).BorderColor(BorderHex).Padding(4)
            .Text(text).FontSize(8.2f);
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
        DateTime CreatedAt);

    private sealed record SsoExportSnapshot(
        List<ClientView> Clients,
        List<UserView> Users,
        List<AppLicense> Licenses,
        List<LicenseCheckLog> AuditLogs,
        int ActiveRefreshTokens,
        DateTime GeneratedAtUtc);
}
