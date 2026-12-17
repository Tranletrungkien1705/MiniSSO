using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using MiniSSO.Data;
using VinaCore.Core.Copilot;

namespace MiniSSO.Services;

internal static partial class SsoCopilotTextHelper
{
    public static string Normalize(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;
        var formD = text.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(formD.Length);
        foreach (var ch in formD)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) == UnicodeCategory.NonSpacingMark) continue;
            sb.Append(ch switch
            {
                'đ' => 'd',
                'Đ' => 'd',
                _ => char.ToLowerInvariant(ch)
            });
        }
        return MultiSpaceRegex().Replace(sb.ToString(), " ").Trim();
    }

    public static string? ExtractEmail(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        var m = EmailRegex().Match(text);
        return m.Success ? m.Value.Trim().ToLowerInvariant() : null;
    }

    public static string? ExtractReason(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        var m = ReasonRegex().Match(text);
        return m.Success ? m.Groups[1].Value.Trim() : null;
    }

    [GeneratedRegex(@"\s+")]
    private static partial Regex MultiSpaceRegex();

    [GeneratedRegex(@"[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}")]
    private static partial Regex EmailRegex();

    [GeneratedRegex(@"(?:ly\s*do|lý\s*do|reason)\s*[:\-]?\s*(.+)$", RegexOptions.IgnoreCase)]
    private static partial Regex ReasonRegex();
}

public sealed class ListPortalServices39Tool(IServiceScopeFactory scopeFactory) : IVinaCopilotTool
{
    private static readonly HashSet<string> StopWords = new(StringComparer.OrdinalIgnoreCase)
    {
        "liet", "ke", "39", "app", "apps", "ung", "dung", "portal", "vinacore", "minisso", "mini", "cloud",
        "he", "sinh", "thai", "danh", "sach", "muc", "dich", "vu", "cong", "hien", "thi", "xem", "tat", "ca",
        "tren", "trong", "cac", "cho", "toi", "biet", "kiem", "tra", "suc", "khoe", "thong", "tin",
        "toan", "bo", "cua", "nay", "nao", "dang", "hoat", "dong", "xin", "chao", "hay", "giup", "nhom"
    };

    public string Name => "list_portal_services_39";
    public string DisplayName => "Danh mục 39 dịch vụ Portal VinaCore";
    public string Description => "Tra cứu danh mục ứng dụng đang hoạt động trên cổng Portal 39 app của MiniSSO theo từ khóa hoặc nhóm.";
    public CopilotAccessMode AccessMode => CopilotAccessMode.ReadOnly;

    public IReadOnlyList<string> AllowedRoles =>
        ["Admin", "SuperAdmin", "IT Security", "ITSecurity", "Security", "Sales", "Dealer", "User", "Guest"];

    public IReadOnlyList<VinaCopilotParameter> Parameters =>
    [
        new("query", "string", "Từ khóa tên app, slug hoặc phạm vi Portal (Internal/Customer/Both)", Required: false)
    ];

    public IReadOnlyList<string> VietnameseKeywords =>
    [
        "portal", "39 app", "39 ung dung", "he sinh thai", "danh sach app",
        "dich vu cong", "cong ung dung", "danh muc app"
    ];

    public async Task<CopilotToolResult> ExecuteAsync(
        IReadOnlyDictionary<string, object?> arguments,
        CopilotActorContext actor,
        CancellationToken ct = default)
    {
        var query = arguments.TryGetValue("query", out var qObj) ? qObj?.ToString()?.Trim() : null;

        await using var scope = scopeFactory.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var allApps = await db.EcosystemApps.AsNoTracking()
            .Where(a => a.IsActive)
            .OrderBy(a => a.SortOrder)
            .ThenBy(a => a.Name)
            .ToListAsync(ct);

        var normTerms = SsoCopilotTextHelper.Normalize(query)
            .Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Where(t => t.Length >= 3 && !StopWords.Contains(t))
            .ToList();

        var filtered = allApps;
        if (normTerms.Count > 0)
        {
            var matched = allApps.Where(a =>
            {
                var hay = SsoCopilotTextHelper.Normalize($"{a.Slug} {a.Name} {a.Cat} {a.CatLabel} {a.PortalScope} {a.Description}");
                return normTerms.Any(t => hay.Contains(t, StringComparison.Ordinal));
            }).ToList();

            if (matched.Count > 0)
            {
                filtered = matched;
            }
        }

        var categoryCounts = allApps
            .GroupBy(a => string.IsNullOrWhiteSpace(a.CatLabel) ? a.Cat : a.CatLabel)
            .Select(g => $"{g.Key}: {g.Count()}")
            .Take(5);

        string[] columns = ["Slug", "Tên ứng dụng", "Nhóm nghiệp vụ", "Phạm vi Portal", "Health Status"];
        var rows = filtered.Take(40).Select(a => (IReadOnlyList<string>)new[]
        {
            a.Slug,
            a.Name,
            string.IsNullOrWhiteSpace(a.CatLabel) ? a.Cat : a.CatLabel,
            a.PortalScope,
            string.IsNullOrWhiteSpace(a.LastHealthStatus) ? "Ready" : a.LastHealthStatus
        }).ToList();

        var summary = $"MiniSSO đang công bố **{allApps.Count}** ứng dụng hoạt động trên Portal ({string.Join(" · ", categoryCounts)}). Hiển thị {rows.Count}/{filtered.Count} kết quả phù hợp.";

        return new CopilotToolResult(
            Summary: summary,
            Table: new CopilotTableData(
                Title: $"Cổng 39 ứng dụng MiniSSO ({allApps.Count} active)",
                Columns: columns,
                Rows: rows),
            ExportLinks:
            [
                new CopilotExportLink("Xuất Excel Portal (.xlsx)", "xlsx", "/api/v1/export/portal.xlsx"),
                new CopilotExportLink("In PDF Portal (.pdf)", "pdf", "/api/v1/export/portal.pdf")
            ]);
    }
}

public sealed class SearchSsoUsersAndSessionsTool(IServiceScopeFactory scopeFactory) : IVinaCopilotTool
{
    private static readonly HashSet<string> StopWords = new(StringComparer.OrdinalIgnoreCase)
    {
        "tra", "cuu", "tai", "khoan", "phien", "dang", "nhap", "sso",
        "hien", "tai", "nguoi", "dung", "tim", "kiem", "danh", "sach", "user", "users",
        "mfa", "session", "sessions", "quet", "cho", "toi", "co", "bao", "nhieu",
        "active", "hoat", "dong", "song", "chua", "bat", "lop", "nao", "cac", "trong", "he", "thong", "xem"
    };

    public string Name => "search_sso_users_and_sessions";
    public string DisplayName => "Tra cứu tài khoản & phiên SSO";
    public string Description => "Tìm kiếm người dùng, đếm số user đang hoạt động (active), kiểm tra trạng thái MFA và phiên đăng nhập SSO đang sống.";
    public CopilotAccessMode AccessMode => CopilotAccessMode.ReadOnly;
    public IReadOnlyList<string> AllowedRoles => ["Admin", "SuperAdmin", "IT Security", "ITSecurity", "Security"];

    public IReadOnlyList<VinaCopilotParameter> Parameters =>
    [
        new("query", "string", "Email, họ tên, tenant hoặc vai trò cần tìm", Required: false)
    ];

    public IReadOnlyList<string> VietnameseKeywords =>
    [
        "user", "users", "user active", "bao nhieu user", "quet user",
        "nguoi dung", "tai khoan", "tim user", "danh sach user", "tai khoan hoat dong",
        "phien dang nhap", "phien hoat dong", "phien sso", "kiem tra mfa", "chua bat mfa",
        "mfa", "brute force", "khoa tai khoan"
    ];

    public async Task<CopilotToolResult> ExecuteAsync(
        IReadOnlyDictionary<string, object?> arguments,
        CopilotActorContext actor,
        CancellationToken ct = default)
    {
        var rawQuery = arguments.TryGetValue("query", out var qObj) ? qObj?.ToString()?.Trim() : null;
        var normQuery = SsoCopilotTextHelper.Normalize(rawQuery);
        var emailHint = SsoCopilotTextHelper.ExtractEmail(rawQuery);

        await using var scope = scopeFactory.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var now = DateTime.UtcNow;
        var users = await db.Users.AsNoTracking().OrderBy(u => u.Email).ToListAsync(ct);
        var activeSessions = await db.UserSessions.AsNoTracking()
            .Where(s => s.IsActive && s.ExpiresAt > now)
            .OrderByDescending(s => s.LastActivityAt)
            .ToListAsync(ct);
        var mfaUserIds = (await db.UserMfaSettings.AsNoTracking()
            .Where(m => m.IsEnabled)
            .Select(m => m.UserId)
            .ToListAsync(ct)).ToHashSet();

        var activeUsers = users.Where(u => u.IsActive && !(u.LockoutEndUtc > now)).ToList();
        var wantsActiveOnly = normQuery.Contains("active") || normQuery.Contains("hoat dong");
        var wantsNoMfa = normQuery.Contains("chua bat mfa") || normQuery.Contains("khong bat mfa") || normQuery.Contains("chua co mfa");
        var wantsLockedOnly = normQuery.Contains("bi khoa") || normQuery.Contains("tam khoa") || normQuery.Contains("ngung");

        var filteredUsers = wantsNoMfa
            ? users.Where(u => !mfaUserIds.Contains(u.Id)).ToList()
            : wantsLockedOnly
                ? users.Where(u => !u.IsActive || u.LockoutEndUtc > now).ToList()
                : wantsActiveOnly
                    ? activeUsers
                    : users;

        if (!string.IsNullOrWhiteSpace(emailHint))
        {
            var matched = users.Where(u => u.Email.Contains(emailHint, StringComparison.OrdinalIgnoreCase)).ToList();
            if (matched.Count > 0) filteredUsers = matched;
        }
        else if (!string.IsNullOrWhiteSpace(rawQuery) && !wantsNoMfa && !wantsLockedOnly)
        {
            var terms = normQuery
                .Split(' ', StringSplitOptions.RemoveEmptyEntries)
                .Where(t => t.Length >= 3 && !StopWords.Contains(t))
                .ToList();
            if (terms.Count > 0)
            {
                var matched = filteredUsers.Where(u =>
                {
                    var hay = SsoCopilotTextHelper.Normalize($"{u.Email} {u.FullName} {u.Roles} {u.Tenant}");
                    return terms.Any(t => hay.Contains(t, StringComparison.Ordinal));
                }).ToList();
                if (matched.Count > 0) filteredUsers = matched;
            }
        }

        var sessionMap = activeSessions
            .GroupBy(s => s.UserId)
            .ToDictionary(g => g.Key, g => g.ToList());

        string[] columns = ["Email", "Họ tên", "Vai trò", "Tenant", "MFA", "Phiên SSO sống", "Trạng thái"];
        var rows = filteredUsers.Take(20).Select(u =>
        {
            var uSessions = sessionMap.TryGetValue(u.Id, out var sList) ? sList : [];
            var mfaText = mfaUserIds.Contains(u.Id) ? "Bật" : "Chưa bật";
            var lockText = u.LockoutEndUtc > now ? "Tạm khóa" : (u.IsActive ? "Hoạt động" : "Ngừng");
            var latestIp = uSessions.Count > 0 ? $" ({uSessions[0].IpAddress})" : "";
            return (IReadOnlyList<string>)new[]
            {
                u.Email,
                u.FullName,
                u.Roles,
                u.Tenant ?? "-",
                mfaText,
                $"{uSessions.Count}{latestIp}",
                lockText
            };
        }).ToList();

        var totalLocked = users.Count - activeUsers.Count;
        var summary = wantsNoMfa
            ? $"Có **{filteredUsers.Count}/{users.Count}** tài khoản **chưa bật MFA 2 lớp** ({mfaUserIds.Count} đã bật MFA, {activeUsers.Count} đang hoạt động)."
            : wantsActiveOnly
                ? $"Hệ thống hiện có **{activeUsers.Count}/{users.Count}** tài khoản (user) **đang hoạt động (active)** ({mfaUserIds.Count} bật MFA, {totalLocked} khóa/ngừng) và **{activeSessions.Count}** phiên SSO đang sống."
                : $"Hệ thống có **{activeUsers.Count}/{users.Count}** tài khoản đang hoạt động ({mfaUserIds.Count} bật MFA, {totalLocked} khóa/tạm ngừng) và **{activeSessions.Count}** phiên SSO đang sống. Hiển thị {rows.Count} tài khoản phù hợp.";

        return new CopilotToolResult(
            Summary: summary,
            Table: new CopilotTableData(
                Title: wantsActiveOnly ? $"Danh sách {activeUsers.Count} Tài khoản đang hoạt động (Active)" : "Danh sách Tài khoản & Phiên SSO",
                Columns: columns,
                Rows: rows),
            ExportLinks:
            [
                new CopilotExportLink("Xuất Excel (.xlsx)", "xlsx", "/api/v1/export/sso.xlsx"),
                new CopilotExportLink("In PDF (.pdf)", "pdf", "/api/v1/export/sso.pdf")
            ]);
    }
}

public sealed class GetConsentComplianceSummaryTool(IServiceScopeFactory scopeFactory) : IVinaCopilotTool
{
    public string Name => "get_consent_compliance_summary";
    public string DisplayName => "Thống kê tuân thủ NĐ 13/2023";
    public string Description => "Tổng hợp trạng thái Đồng thuận Dữ liệu Cá nhân 2 mức (v2026.1) và danh sách người dùng chưa xác nhận.";
    public CopilotAccessMode AccessMode => CopilotAccessMode.ReadOnly;
    public IReadOnlyList<string> AllowedRoles => ["Admin", "SuperAdmin", "IT Security", "ITSecurity", "Security"];

    public IReadOnlyList<VinaCopilotParameter> Parameters =>
    [
        new("query", "string", "Email hoặc SystemCode để lọc chi tiết", Required: false)
    ];

    public IReadOnlyList<string> VietnameseKeywords =>
    [
        "dong thuan", "nd 13", "nghi dinh 13", "consent", "tuan thu",
        "du lieu ca nhan", "v2026.1", "tier 2"
    ];

    public async Task<CopilotToolResult> ExecuteAsync(
        IReadOnlyDictionary<string, object?> arguments,
        CopilotActorContext actor,
        CancellationToken ct = default)
    {
        var rawQuery = arguments.TryGetValue("query", out var qObj) ? qObj?.ToString()?.Trim() : null;
        var emailHint = SsoCopilotTextHelper.ExtractEmail(rawQuery);

        await using var scope = scopeFactory.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var records = await db.UserConsents.AsNoTracking()
            .OrderByDescending(c => c.AcceptedAtUtc)
            .ToListAsync(ct);
        var activeUsers = await db.Users.AsNoTracking()
            .Where(u => u.IsActive)
            .OrderBy(u => u.Email)
            .ToListAsync(ct);

        var policyVersion = await Controllers.ConsentController.ResolvePolicyVersionAsync(db, ct);

        var activeTier1 = records.Count(c => c.RevokedAtUtc == null && c.ConsentProfileAndLogin);
        var activeTier2 = records.Count(c => c.RevokedAtUtc == null && c.ConsentProfileAndLogin && c.ConsentPreferencesAndAiHistory);
        var revokedCount = records.Count(c => c.RevokedAtUtc != null);

        var consentedEmails = records
            .Where(c => c.RevokedAtUtc == null && c.ConsentProfileAndLogin && c.PolicyVersion == policyVersion)
            .Select(c => c.Email)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var missingUsers = activeUsers
            .Where(u => !consentedEmails.Contains(u.Email))
            .Select(u => u.Email)
            .ToList();

        var filtered = string.IsNullOrWhiteSpace(emailHint)
            ? records
            : records.Where(c => c.Email.Contains(emailHint, StringComparison.OrdinalIgnoreCase)).ToList();

        string[] columns = ["Email", "Hệ thống", "Phiên bản", "Mức 1 (Bắt buộc)", "Mức 2 (AI/UI)", "Trạng thái", "Thời điểm (UTC)"];
        var rows = filtered.Take(20).Select(c => (IReadOnlyList<string>)new[]
        {
            c.Email,
            c.SystemCode,
            c.PolicyVersion,
            c.ConsentProfileAndLogin ? "Đã đồng ý" : "Chưa",
            c.ConsentPreferencesAndAiHistory ? "Có" : "Không",
            c.RevokedAtUtc.HasValue ? "Đã rút lại" : "Hiệu lực",
            c.AcceptedAtUtc.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture)
        }).ToList();

        var missingNote = missingUsers.Count > 0
            ? $" Tài khoản chưa xác nhận v{policyVersion}: {string.Join(", ", missingUsers.Take(5))}."
            : $" 100% tài khoản hoạt động đã xác nhận v{policyVersion}.";

        var summary = $"Báo cáo NĐ 13/2023 (v{policyVersion}): **{activeTier1}** đồng thuận Mức 1 hiệu lực, **{activeTier2}** bật Mức 2 AI, **{revokedCount}** bản ghi rút lại trên tổng {records.Count} bản ghi.{missingNote}";

        return new CopilotToolResult(
            Summary: summary,
            Table: new CopilotTableData(
                Title: "Sổ cái Đồng thuận NĐ 13/2023",
                Columns: columns,
                Rows: rows),
            ExportLinks:
            [
                new CopilotExportLink("Xuất Excel (.xlsx)", "xlsx", "/api/v1/export/sso.xlsx"),
                new CopilotExportLink("In PDF (.pdf)", "pdf", "/api/v1/export/sso.pdf")
            ]);
    }
}

public sealed class RevokeUserSessionsDraftTool(IServiceScopeFactory scopeFactory) : IVinaCopilotTool
{
    public string Name => "revoke_user_sessions_draft";
    public string DisplayName => "Thu hồi toàn bộ phiên & token người dùng";
    public string Description => "Thu hồi ngay toàn bộ phiên SSO và Refresh Token của một tài khoản chỉ định và ghi Security Audit Log.";
    public CopilotAccessMode AccessMode => CopilotAccessMode.Mutating;
    public IReadOnlyList<string> AllowedRoles => ["Admin", "SuperAdmin", "IT Security", "ITSecurity", "Security"];

    public IReadOnlyList<VinaCopilotParameter> Parameters =>
    [
        new("email", "string", "Email tài khoản cần thu hồi toàn bộ phiên SSO", Required: false),
        new("reason", "string", "Lý do thu hồi phiên (ví dụ: Nghi ngờ lộ phiên)", Required: false),
        new("query", "string", "Câu lệnh gốc chứa email và lý do", Required: false)
    ];

    public IReadOnlyList<string> VietnameseKeywords =>
    [
        "thu hoi phien", "thu hoi toan bo phien", "thu hoi token", "thu hoi", "revoke",
        "dang xuat tu xa", "khoa phien", "ngat phien", "clear session", "huy phien"
    ];

    public async Task<CopilotToolResult> ExecuteAsync(
        IReadOnlyDictionary<string, object?> arguments,
        CopilotActorContext actor,
        CancellationToken ct = default)
    {
        var rawEmail = arguments.TryGetValue("email", out var eObj) ? eObj?.ToString()?.Trim() : null;
        var rawReason = arguments.TryGetValue("reason", out var rObj) ? rObj?.ToString()?.Trim() : null;
        var rawQuery = arguments.TryGetValue("query", out var qObj) ? qObj?.ToString()?.Trim() : null;

        var email = SsoCopilotTextHelper.ExtractEmail(rawEmail)
            ?? SsoCopilotTextHelper.ExtractEmail(rawQuery);
        var reason = !string.IsNullOrWhiteSpace(rawReason)
            ? rawReason
            : SsoCopilotTextHelper.ExtractReason(rawQuery) ?? "CopilotAdminRevoked";

        await using var scope = scopeFactory.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var auth = scope.ServiceProvider.GetRequiredService<AuthService>();
        var audit = scope.ServiceProvider.GetRequiredService<AuditService>();
        var cache = scope.ServiceProvider.GetService<ICache>();

        Domain.AppUser? targetUser = null;
        if (!string.IsNullOrWhiteSpace(email))
        {
            targetUser = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Email.ToLower() == email, ct);
        }
        else if (!string.IsNullOrWhiteSpace(rawQuery))
        {
            var norm = SsoCopilotTextHelper.Normalize(rawQuery);
            var candidates = await db.Users.AsNoTracking().ToListAsync(ct);
            targetUser = candidates.FirstOrDefault(u =>
                norm.Contains(u.Email.Split('@')[0].ToLowerInvariant(), StringComparison.Ordinal) ||
                (!string.IsNullOrWhiteSpace(u.FullName) && norm.Contains(SsoCopilotTextHelper.Normalize(u.FullName), StringComparison.Ordinal)));
        }

        if (targetUser is null)
        {
            return new CopilotToolResult(
                Summary: "Không xác định được tài khoản mục tiêu để thu hồi phiên. Vui lòng nêu rõ email (ví dụ: sales@minisso.dev).");
        }

        var activeSessionCount = await db.UserSessions.CountAsync(s => s.UserId == targetUser.Id && s.IsActive, ct);
        var activeTokenCount = await db.RefreshTokens.CountAsync(t => t.UserId == targetUser.Id && !t.Revoked, ct);

        await auth.RevokeAllUserSessionsAsync(targetUser.Id, reason);
        var entityCode = $"SSO-REV-{targetUser.Id.ToString("N")[..8].ToUpperInvariant()}";

        Guid? actorUid = Guid.TryParse(actor.UserId, out var parsedActorId) ? parsedActorId : null;
        audit.Add(
            action: "COPILOT_REVOKE_ALL_SESSIONS",
            targetType: "AppUser",
            targetId: targetUser.Id.ToString(),
            severity: "WARN",
            detail: $"SsoAdminCopilot thu hồi {activeSessionCount} phiên và {activeTokenCount} refresh token của {targetUser.Email} (Lý do: {reason}).",
            actorUserId: actorUid,
            actorEmail: actor.Email,
            ipAddress: actor.IpAddress);

        await db.SaveChangesAsync(ct);
        if (cache is not null)
        {
            await cache.RemoveByPrefixAsync("sso:dash");
        }

        return new CopilotToolResult(
            Summary: $"Đã thu hồi **{activeSessionCount}** phiên SSO và **{activeTokenCount}** refresh token của tài khoản **{targetUser.Email}** (Mã sự kiện `{entityCode}`).",
            EntityCode: entityCode,
            Table: new CopilotTableData(
                Title: $"Kết quả thu hồi phiên {targetUser.Email}",
                Columns: ["Mã sự kiện", "Tài khoản", "Phiên đã đóng", "Refresh Token đã thu hồi", "Lý do"],
                Rows:
                [
                    [
                        entityCode,
                        targetUser.Email,
                        activeSessionCount.ToString(CultureInfo.InvariantCulture),
                        activeTokenCount.ToString(CultureInfo.InvariantCulture),
                        reason
                    ]
                ]),
            ExportLinks:
            [
                new CopilotExportLink("In PDF (.pdf)", "pdf", "/api/v1/export/sso.pdf")
            ]);
    }
}
