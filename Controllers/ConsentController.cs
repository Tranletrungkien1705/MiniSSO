using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniSSO.Data;
using MiniSSO.Domain;
using MiniSSO.Services;

namespace MiniSSO.Controllers;

/// <summary>
/// Quản lý Đồng thuận Dữ liệu Cá nhân 2 mức theo Nghị định 13/2023/NĐ-CP &amp; Luật BVDLCN.
/// </summary>
[ApiController]
[Route("api/v1/consent")]
[Produces("application/json")]
public class ConsentController(AppDbContext db, AuditService audit) : ControllerBase
{
    public const string CurrentPolicyVersion = "2026.1";

    internal static async Task<string> ResolvePolicyVersionAsync(AppDbContext db, CancellationToken ct = default)
    {
        var configured = await db.SystemSettings.AsNoTracking()
            .Where(s => s.SettingKey == "consent.policy_version")
            .Select(s => s.SettingValue)
            .FirstOrDefaultAsync(ct);
        return string.IsNullOrWhiteSpace(configured) ? CurrentPolicyVersion : configured.Trim();
    }

    [HttpGet("policy")]
    [AllowAnonymous]
    public async Task<IActionResult> GetPolicy(CancellationToken ct)
    {
        var policyVersion = await ResolvePolicyVersionAsync(db, ct);
        return Ok(new
        {
            policyVersion,
            decree = "Nghị định 13/2023/NĐ-CP & Luật Bảo vệ Dữ liệu Cá nhân 91/2025/QH15",
            effectiveDate = "2026-01-01",
            title = "Chính sách Bảo vệ & Lưu trữ Dữ liệu Cá nhân VinaCore SSO",
            tier1Description = "Tôi đồng ý cho hệ thống lưu trữ Họ tên, Email, Số điện thoại, Vai trò công việc và thông tin phiên đăng nhập để xác thực SSO & vận hành theo NĐ 13/2023/NĐ-CP.",
            tier2Description = "Tôi đồng ý ghi nhớ tùy chỉnh giao diện và lịch sử hội thoại trợ lý AI Chatbot trên hệ thống.",
            dataCollected = new[]
            {
                "Họ và tên, Email đăng nhập, Số điện thoại liên hệ, Vai trò & Tổ chức (Tenant)",
                "Nhật ký xác thực phiên (Thời điểm UTC, Địa chỉ IP, Thiết bị / Trình duyệt)",
                "Tùy chọn giao diện & lịch sử hội thoại trợ lý AI Chatbot (chỉ lưu khi người dùng tích Mức 2)"
            },
            retentionPeriod = "Trong suốt thời gian tài khoản hoạt động và tối đa 12 tháng sau yêu cầu xóa/hủy (riêng nhật ký kiểm toán an ninh lưu 24 tháng dạng ẩn danh theo NĐ 53/2022/NĐ-CP).",
            userRights = new[]
            {
                "Quyền được biết và xem lại toàn bộ lịch sử đồng thuận",
                "Quyền xuất bản sao dữ liệu cá nhân & đồng thuận (JSON)",
                "Quyền rút lại đồng thuận Mức 2 (tùy chọn) hoặc rút lại toàn bộ bất cứ lúc nào",
                "Quyền khiếu nại và yêu cầu chỉnh sửa/ẩn danh hóa dữ liệu theo NĐ 13/2023/NĐ-CP"
            }
        });
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<IActionResult> MyConsent()
    {
        var user = await ResolveCurrentUserAsync();
        if (user == null) return Unauthorized(new { error = "Không xác định được tài khoản." });

        var history = await db.UserConsents.AsNoTracking()
            .Where(c => c.UserId == user.Id || c.Email == user.Email)
            .OrderByDescending(c => c.AcceptedAtUtc)
            .ToListAsync();

        var currentPolicyVersion = await ResolvePolicyVersionAsync(db);
        var latest = history.FirstOrDefault();
        var isRevoked = latest?.RevokedAtUtc.HasValue == true;
        var hasTier1 = latest != null && !isRevoked && latest.ConsentProfileAndLogin;
        var hasTier2 = hasTier1 && latest!.ConsentPreferencesAndAiHistory;

        return Ok(new
        {
            hasAcceptedTier1 = hasTier1,
            hasAcceptedTier2 = hasTier2,
            isRevoked,
            needsConsentConfirmation = !hasTier1 || latest?.PolicyVersion != currentPolicyVersion,
            policyVersion = latest?.PolicyVersion ?? currentPolicyVersion,
            latestRecord = latest,
            history
        });
    }

    [HttpPost("accept")]
    [Authorize]
    public async Task<IActionResult> Accept([FromBody] AcceptConsentReq req)
    {
        if (req == null || !req.ConsentProfileAndLogin)
        {
            return BadRequest(new
            {
                error = "Bạn cần tích đồng ý Mức 1 (NĐ 13/2023/NĐ-CP) để tiếp tục sử dụng tài khoản.",
                errorCode = "CONSENT_TIER1_REQUIRED"
            });
        }

        var user = await ResolveCurrentUserAsync();
        if (user == null) return Unauthorized(new { error = "Không xác định được tài khoản." });

        var now = DateTime.UtcNow;
        var ip = ExtractClientIp();
        var ua = TruncateUa(Request.Headers.UserAgent.ToString());

        // Close any previously active record cleanly before writing the immutable new acceptance row
        var activeRows = await db.UserConsents
            .Where(c => (c.UserId == user.Id || c.Email == user.Email) && c.RevokedAtUtc == null)
            .ToListAsync();
        foreach (var row in activeRows) row.RevokedAtUtc = now;

        var currentPolicyVersion = await ResolvePolicyVersionAsync(db);
        var record = new UserConsentRecord
        {
            UserId = user.Id,
            Email = user.Email,
            FullName = string.IsNullOrWhiteSpace(req.FullName) ? user.FullName : req.FullName.Trim(),
            Phone = string.IsNullOrWhiteSpace(req.Phone) ? user.Phone : req.Phone.Trim(),
            Role = user.Roles,
            SystemCode = string.IsNullOrWhiteSpace(req.SystemCode) ? "MiniSSO" : req.SystemCode.Trim(),
            ConsentProfileAndLogin = true,
            ConsentPreferencesAndAiHistory = req.ConsentPreferencesAndAiHistory,
            PolicyVersion = string.IsNullOrWhiteSpace(req.PolicyVersion) ? currentPolicyVersion : req.PolicyVersion.Trim(),
            AcceptedAtUtc = now,
            IpAddress = ip,
            UserAgent = ua
        };
        db.UserConsents.Add(record);

        audit.Add("CONSENT_ACCEPTED", "UserConsentRecord", record.Id.ToString(), "INFO",
            $"Chấp nhận đồng thuận NĐ 13/2023 v{record.PolicyVersion} (Tier1=True, Tier2={record.ConsentPreferencesAndAiHistory}).",
            user.Id, user.Email, ip);
        await db.SaveChangesAsync();

        return Ok(new
        {
            hasAcceptedTier1 = true,
            hasAcceptedTier2 = record.ConsentPreferencesAndAiHistory,
            isRevoked = false,
            policyVersion = record.PolicyVersion,
            latestRecord = record
        });
    }

    [HttpPost("revoke")]
    [Authorize]
    public async Task<IActionResult> Revoke([FromBody] RevokeConsentReq? req)
    {
        var user = await ResolveCurrentUserAsync();
        if (user == null) return Unauthorized(new { error = "Không xác định được tài khoản." });

        var activeRows = await db.UserConsents
            .Where(c => (c.UserId == user.Id || c.Email == user.Email) && c.RevokedAtUtc == null)
            .OrderByDescending(c => c.AcceptedAtUtc)
            .ToListAsync();
        if (activeRows.Count == 0)
            return NotFound(new { error = "Không tìm thấy bản ghi đồng thuận đang hiệu lực để thu hồi." });

        var now = DateTime.UtcNow;
        var ip = ExtractClientIp();
        var ua = TruncateUa(Request.Headers.UserAgent.ToString());
        var latest = activeRows[0];

        foreach (var row in activeRows)
            row.RevokedAtUtc = now;

        UserConsentRecord? nextActive = null;
        if (req?.RevokeTier2Only == true)
        {
            var currentPolicyVersion = await ResolvePolicyVersionAsync(db);
            nextActive = new UserConsentRecord
            {
                UserId = user.Id,
                Email = user.Email,
                FullName = user.FullName,
                Phone = user.Phone,
                Role = user.Roles,
                SystemCode = latest.SystemCode,
                ConsentProfileAndLogin = true,
                ConsentPreferencesAndAiHistory = false,
                PolicyVersion = currentPolicyVersion,
                AcceptedAtUtc = now.AddMilliseconds(10),
                IpAddress = ip,
                UserAgent = ua
            };
            db.UserConsents.Add(nextActive);
            audit.Add("CONSENT_TIER2_REVOKED", "UserConsentRecord", nextActive.Id.ToString(), "INFO",
                $"Người dùng {user.Email} tắt đồng thuận Mức 2 (AI/Tùy chỉnh giao diện).", user.Id, user.Email, ip);
        }
        else
        {
            audit.Add("CONSENT_REVOKED", "UserConsentRecord", latest.Id.ToString(), "WARN",
                $"Người dùng {user.Email} rút lại toàn bộ đồng thuận NĐ 13/2023.", user.Id, user.Email, ip);
        }

        await db.SaveChangesAsync();

        if (nextActive != null)
        {
            return Ok(new
            {
                hasAcceptedTier1 = true,
                hasAcceptedTier2 = false,
                isRevoked = false,
                policyVersion = nextActive.PolicyVersion,
                latestRecord = nextActive
            });
        }

        return Ok(new
        {
            hasAcceptedTier1 = false,
            hasAcceptedTier2 = false,
            isRevoked = true,
            policyVersion = latest.PolicyVersion,
            latestRecord = latest
        });
    }

    [HttpGet("export")]
    [Authorize]
    public async Task<IActionResult> ExportMyConsent([FromQuery] int? download)
    {
        var user = await ResolveCurrentUserAsync();
        if (user == null) return Unauthorized(new { error = "Không xác định được tài khoản." });

        var history = await db.UserConsents.AsNoTracking()
            .Where(c => c.UserId == user.Id || c.Email == user.Email)
            .OrderByDescending(c => c.AcceptedAtUtc)
            .ToListAsync();

        var latest = history.FirstOrDefault();
        var isRevoked = latest?.RevokedAtUtc.HasValue == true;
        var hasTier1 = latest != null && !isRevoked && latest.ConsentProfileAndLogin;

        var sessionsCount = await db.UserSessions.AsNoTracking().CountAsync(s => s.UserId == user.Id && s.IsActive);
        var currentPolicyVersion = await ResolvePolicyVersionAsync(db);

        var package = new
        {
            policyVersion = currentPolicyVersion,
            exportedAtUtc = DateTime.UtcNow,
            subject = new
            {
                user.Id,
                user.Email,
                user.FullName,
                user.Phone,
                roles = user.RoleList,
                user.Tenant,
                user.CreatedAt,
                user.LastLoginAt,
                activeSessionsCount = sessionsCount
            },
            currentStatus = new
            {
                hasAcceptedTier1 = hasTier1,
                hasAcceptedTier2 = hasTier1 && latest!.ConsentPreferencesAndAiHistory,
                isRevoked,
                policyVersion = latest?.PolicyVersion ?? currentPolicyVersion
            },
            history
        };

        if (download == 1)
        {
            var json = JsonSerializer.SerializeToUtf8Bytes(package, new JsonSerializerOptions { WriteIndented = true });
            return File(json, "application/json", "minisso-personal-data-consent.json");
        }
        return Ok(package);
    }

    [HttpGet("records")]
    [Authorize(Roles = "Admin,SuperAdmin")]
    public async Task<IActionResult> AdminRecords(
        [FromQuery] string? q,
        [FromQuery] string? tier2,
        [FromQuery] string? status,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 15)
    {
        page = Math.Max(1, page);
        pageSize = pageSize is 25 or 50 ? pageSize : 15;

        var query = db.UserConsents.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(c =>
                c.Email.ToLower().Contains(term) ||
                c.FullName.ToLower().Contains(term) ||
                (c.Phone != null && c.Phone.ToLower().Contains(term)) ||
                c.PolicyVersion.ToLower().Contains(term));
        }
        if (string.Equals(tier2, "true", StringComparison.OrdinalIgnoreCase))
            query = query.Where(c => c.ConsentPreferencesAndAiHistory);
        else if (string.Equals(tier2, "false", StringComparison.OrdinalIgnoreCase))
            query = query.Where(c => !c.ConsentPreferencesAndAiHistory);

        if (string.Equals(status, "active", StringComparison.OrdinalIgnoreCase))
            query = query.Where(c => c.RevokedAtUtc == null && c.ConsentProfileAndLogin);
        else if (string.Equals(status, "revoked", StringComparison.OrdinalIgnoreCase))
            query = query.Where(c => c.RevokedAtUtc != null);

        var total = await query.CountAsync();
        var items = await query.AsNoTracking().OrderByDescending(c => c.AcceptedAtUtc)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();

        var allStats = await db.UserConsents.AsNoTracking().ToListAsync();
        var stats = new
        {
            total = allStats.Count,
            activeTier1 = allStats.Count(c => c.RevokedAtUtc == null && c.ConsentProfileAndLogin),
            activeTier2 = allStats.Count(c => c.RevokedAtUtc == null && c.ConsentProfileAndLogin && c.ConsentPreferencesAndAiHistory),
            revoked = allStats.Count(c => c.RevokedAtUtc != null)
        };

        return Ok(new { items, total, page, pageSize, stats });
    }

    private async Task<AppUser?> ResolveCurrentUserAsync()
    {
        var uidStr = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (Guid.TryParse(uidStr, out var uid))
            return await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == uid && u.IsActive);

        var email = User.FindFirstValue("email") ?? User.FindFirstValue(ClaimTypes.Email);
        if (!string.IsNullOrWhiteSpace(email))
            return await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Email == email.Trim().ToLowerInvariant() && u.IsActive);

        return null;
    }

    private string ExtractClientIp()
    {
        var fwd = Request.Headers["X-Forwarded-For"].FirstOrDefault();
        if (!string.IsNullOrWhiteSpace(fwd))
        {
            var first = fwd.Split(',', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault()?.Trim();
            if (!string.IsNullOrWhiteSpace(first)) return first;
        }
        return HttpContext.Connection.RemoteIpAddress?.ToString() ?? "";
    }

    private static string TruncateUa(string? ua) => string.IsNullOrWhiteSpace(ua) ? "" : (ua.Length <= 240 ? ua : ua[..240]);
}

public class AcceptConsentReq
{
    public bool ConsentProfileAndLogin { get; set; }
    public bool ConsentPreferencesAndAiHistory { get; set; }
    public string? FullName { get; set; }
    public string? Phone { get; set; }
    public string? SystemCode { get; set; }
    public string? PolicyVersion { get; set; }
}

public class RevokeConsentReq
{
    public bool RevokeTier2Only { get; set; }
}
