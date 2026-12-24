using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniSSO.Data;
using MiniSSO.Domain;
using MiniSSO.Services;

namespace MiniSSO.Controllers;

/// <summary>
/// Tự phục vụ Định danh Người dùng: MFA/TOTP &amp; Mã khôi phục, Phiên/Thiết bị &amp; Kho Personal API Token.
/// Mọi endpoint đều yêu cầu [Authorize] và khóa chặt vào tài khoản của chính người dùng hiện tại.
/// </summary>
[ApiController]
[Route("api/v1/identity")]
[Produces("application/json")]
[Authorize]
public class IdentitySelfController(AppDbContext db, AuthService auth, AuditService audit) : ControllerBase
{
    // ── MFA / TOTP & Recovery Codes ────────────────────────────────────────────
    [HttpGet("mfa/status")]
    public async Task<IActionResult> MfaStatus()
    {
        var user = await ResolveUserAsync();
        if (user == null) return Unauthorized();

        var mfa = await db.UserMfaSettings.AsNoTracking().FirstOrDefaultAsync(m => m.UserId == user.Id);
        var unusedCodes = await db.UserRecoveryCodes.AsNoTracking().CountAsync(c => c.UserId == user.Id && !c.IsUsed);

        return Ok(new
        {
            isEnabled = mfa?.IsEnabled ?? false,
            friendlyName = mfa?.FriendlyName ?? "Authenticator App",
            enrolledAtUtc = mfa?.EnrolledAtUtc,
            lastVerifiedAtUtc = mfa?.LastVerifiedAtUtc,
            unusedRecoveryCodesCount = unusedCodes
        });
    }

    [HttpPost("mfa/setup")]
    public async Task<IActionResult> SetupMfa([FromBody] MfaSetupReq? req)
    {
        var user = await ResolveUserAsync();
        if (user == null) return Unauthorized();

        var mfa = await db.UserMfaSettings.FirstOrDefaultAsync(m => m.UserId == user.Id);
        if (mfa != null && mfa.IsEnabled)
        {
            return Conflict(new
            {
                error = "MFA đang được bật trên tài khoản. Vui lòng tắt MFA hiện tại trước khi thiết lập lại.",
                errorCode = "MFA_ALREADY_ENABLED"
            });
        }

        var secret = TotpHelper.GenerateBase32Secret();
        if (mfa == null)
        {
            mfa = new UserMfaSetting
            {
                UserId = user.Id,
                TotpSecretBase32 = secret,
                FriendlyName = string.IsNullOrWhiteSpace(req?.FriendlyName) ? "Authenticator App" : req!.FriendlyName!.Trim(),
                IsEnabled = false
            };
            db.UserMfaSettings.Add(mfa);
        }
        else
        {
            mfa.TotpSecretBase32 = secret;
            if (!string.IsNullOrWhiteSpace(req?.FriendlyName)) mfa.FriendlyName = req!.FriendlyName!.Trim();
        }

        await db.SaveChangesAsync();
        var otpAuthUri = TotpHelper.BuildOtpAuthUri("MiniSSO", user.Email, secret);

        return Ok(new
        {
            secretBase32 = secret,
            otpAuthUri,
            friendlyName = mfa.FriendlyName,
            issuer = "MiniSSO"
        });
    }

    [HttpPost("mfa/verify-enable")]
    public async Task<IActionResult> VerifyAndEnableMfa([FromBody] MfaCodeReq req)
    {
        var user = await ResolveUserAsync();
        if (user == null) return Unauthorized();

        var mfa = await db.UserMfaSettings.FirstOrDefaultAsync(m => m.UserId == user.Id);
        if (mfa == null || string.IsNullOrWhiteSpace(mfa.TotpSecretBase32))
            return BadRequest(new { error = "Chưa khởi tạo bí mật TOTP. Vui lòng bấm Thiết lập trước." });

        if (!TotpHelper.VerifyCode(mfa.TotpSecretBase32, req?.Code))
            return BadRequest(new { error = "Mã OTP 6 chữ số không chính xác hoặc đã hết hạn." });

        var now = DateTime.UtcNow;
        mfa.IsEnabled = true;
        mfa.EnrolledAtUtc = now;
        mfa.LastVerifiedAtUtc = now;

        var recoveryCodes = await ReplaceRecoveryCodesAsync(user.Id);
        audit.Add("MFA_ENABLED", "UserMfaSetting", user.Id.ToString(), "INFO",
            $"Kích hoạt MFA TOTP ({mfa.FriendlyName}) cho {user.Email}.", user.Id, user.Email);
        await db.SaveChangesAsync();

        return Ok(new
        {
            ok = true,
            isEnabled = true,
            recoveryCodes
        });
    }

    [HttpPost("mfa/recovery-codes/regenerate")]
    public async Task<IActionResult> RegenerateRecoveryCodes()
    {
        var user = await ResolveUserAsync();
        if (user == null) return Unauthorized();

        var mfa = await db.UserMfaSettings.AsNoTracking().FirstOrDefaultAsync(m => m.UserId == user.Id && m.IsEnabled);
        if (mfa == null)
            return BadRequest(new { error = "Cần kích hoạt MFA TOTP trước khi tạo lại mã khôi phục." });

        var codes = await ReplaceRecoveryCodesAsync(user.Id);
        audit.Add("MFA_RECOVERY_REGENERATED", "UserMfaSetting", user.Id.ToString(), "WARN",
            $"Tạo lại {codes.Count} mã khôi phục MFA cho {user.Email}.", user.Id, user.Email);
        await db.SaveChangesAsync();

        return Ok(new { ok = true, recoveryCodes = codes });
    }

    [HttpPost("mfa/disable")]
    public async Task<IActionResult> DisableMfa([FromBody] MfaDisableReq? req)
    {
        var user = await ResolveUserAsync();
        if (user == null) return Unauthorized();

        var mfa = await db.UserMfaSettings.FirstOrDefaultAsync(m => m.UserId == user.Id);
        if (mfa == null || !mfa.IsEnabled)
            return BadRequest(new { error = "MFA chưa bật trên tài khoản." });

        var hasPassword = !string.IsNullOrWhiteSpace(user.PasswordHash);
        var totpCode = !string.IsNullOrWhiteSpace(req?.Code) ? req.Code : req?.TotpCode;
        if (hasPassword)
        {
            if (string.IsNullOrWhiteSpace(req?.CurrentPassword))
                return BadRequest(new { error = "Vui lòng nhập mật khẩu hiện tại để tắt MFA." });
            if (!PasswordHasher.Verify(req.CurrentPassword, user.PasswordHash))
                return BadRequest(new { error = "Mật khẩu hiện tại không đúng." });
        }
        else
        {
            if (string.IsNullOrWhiteSpace(totpCode))
                return BadRequest(new { error = "Vui lòng nhập mã TOTP hiện hành để tắt MFA." });
            if (!TotpHelper.VerifyCode(mfa.TotpSecretBase32, totpCode))
                return BadRequest(new { error = "Mã OTP 6 chữ số không chính xác hoặc đã hết hạn." });
        }

        mfa.IsEnabled = false;
        var oldCodes = await db.UserRecoveryCodes.Where(c => c.UserId == user.Id).ToListAsync();
        db.UserRecoveryCodes.RemoveRange(oldCodes);

        audit.Add("MFA_DISABLED", "UserMfaSetting", user.Id.ToString(), "WARN",
            $"Tắt MFA TOTP cho {user.Email}.", user.Id, user.Email);
        await db.SaveChangesAsync();

        return Ok(new { ok = true, isEnabled = false });
    }

    // ── My Active Sessions & Geo/Device Inspector ──────────────────────────────
    [HttpGet("my-sessions")]
    public async Task<IActionResult> MySessions([FromQuery] int page = 1, [FromQuery] int pageSize = 15)
    {
        var user = await ResolveUserAsync();
        if (user == null) return Unauthorized();

        page = Math.Max(1, page);
        pageSize = pageSize is 25 or 50 ? pageSize : 15;
        var currentSid = Guid.TryParse(User.FindFirstValue("sid"), out var sid) ? sid : (Guid?)null;
        var now = DateTime.UtcNow;

        var query = db.UserSessions.AsNoTracking().Where(s => s.UserId == user.Id);
        var total = await query.CountAsync();
        var list = await query.OrderByDescending(s => s.LastActivityAt).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();

        var items = list.Select(s => new
        {
            s.Id,
            s.IpAddress,
            s.UserAgent,
            deviceOsBrowser = string.IsNullOrWhiteSpace(s.DeviceOsBrowser) ? TotpHelper.DescribeDevice(s.UserAgent) : s.DeviceOsBrowser,
            geoLocation = string.IsNullOrWhiteSpace(s.GeoLocation) ? TotpHelper.InferGeo(s.IpAddress) : s.GeoLocation,
            s.MfaVerified,
            s.CreatedAt,
            s.LastActivityAt,
            s.ExpiresAt,
            s.RevokedAt,
            s.RevokedReason,
            s.IsActive,
            isExpired = s.ExpiresAt <= now,
            isCurrent = currentSid.HasValue && s.Id == currentSid.Value
        });

        return Ok(new { items, total, page, pageSize });
    }

    [HttpPost("my-sessions/{id:guid}/revoke")]
    public async Task<IActionResult> RevokeMySession(Guid id)
    {
        var user = await ResolveUserAsync();
        if (user == null) return Unauthorized();

        var session = await db.UserSessions.FirstOrDefaultAsync(s => s.Id == id && s.UserId == user.Id);
        if (session == null) return NotFound(new { error = "Không tìm thấy phiên của bạn." });

        await auth.RevokeSessionAndTokensAsync(id, "UserSelfRevoked");
        audit.Add("SELF_SESSION_REVOKED", "UserSession", id.ToString(), "INFO",
            $"Người dùng tự thu hồi thiết bị ({session.IpAddress}).", user.Id, user.Email);
        await db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    [HttpPost("my-sessions/revoke-others")]
    public async Task<IActionResult> RevokeOtherSessions()
    {
        var user = await ResolveUserAsync();
        if (user == null) return Unauthorized();

        var currentSid = Guid.TryParse(User.FindFirstValue("sid"), out var sid) ? sid : (Guid?)null;
        var others = await db.UserSessions.AsNoTracking().Where(s => s.UserId == user.Id && s.IsActive && (!currentSid.HasValue || s.Id != currentSid.Value)).ToListAsync();
        foreach (var s in others)
        {
            await auth.RevokeSessionAndTokensAsync(s.Id, "UserRevokedOtherDevices");
        }
        audit.Add("SELF_OTHER_SESSIONS_REVOKED", "AppUser", user.Id.ToString(), "INFO",
            $"Thu hồi {others.Count} phiên thiết bị khác của {user.Email}.", user.Id, user.Email);
        await db.SaveChangesAsync();
        return Ok(new { ok = true, revokedCount = others.Count });
    }

    // ── Personal API Token Vault ───────────────────────────────────────────────
    [HttpGet("tokens")]
    public async Task<IActionResult> ListMyTokens([FromQuery] string? q, [FromQuery] int page = 1, [FromQuery] int pageSize = 15)
    {
        var user = await ResolveUserAsync();
        if (user == null) return Unauthorized();

        page = Math.Max(1, page);
        pageSize = pageSize is 25 or 50 ? pageSize : 15;

        var query = db.PersonalApiTokens.AsNoTracking().Where(t => t.UserId == user.Id);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(t => t.TokenName.ToLower().Contains(term) || t.Scopes.ToLower().Contains(term));
        }

        var total = await query.CountAsync();
        var list = await query.AsNoTracking().OrderByDescending(t => t.CreatedAtUtc).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        var now = DateTime.UtcNow;

        var items = list.Select(t => new
        {
            t.Id,
            t.TokenName,
            tokenMasked = $"{t.TokenPrefix}••••••••••••",
            t.Scopes,
            t.CreatedAtUtc,
            t.ExpiresAtUtc,
            t.RevokedAtUtc,
            t.IsActive,
            isExpired = t.ExpiresAtUtc.HasValue && t.ExpiresAtUtc.Value <= now
        });

        return Ok(new { items, total, page, pageSize });
    }

    [HttpPost("tokens")]
    public async Task<IActionResult> CreateMyToken([FromBody] CreatePatReq req)
    {
        var user = await ResolveUserAsync();
        if (user == null) return Unauthorized();
        if (user.IsPendingTenant) return StatusCode(403, new { error = "Tài khoản đang chờ quản trị gán tổ chức nên chưa tạo được khóa truy cập.", errorCode = "ACCOUNT_PENDING" });
        if (string.IsNullOrWhiteSpace(req?.TokenName))
            return BadRequest(new { error = "Vui lòng nhập tên gợi nhớ cho Personal API Token." });

        var rawToken = "pat_" + Guid.NewGuid().ToString("N");
        var days = Math.Clamp(req.ExpiresDays ?? 90, 1, 365);
        var now = DateTime.UtcNow;

        var pat = new PersonalApiToken
        {
            UserId = user.Id,
            UserEmail = user.Email,
            TokenName = req.TokenName.Trim(),
            TokenPrefix = rawToken[..10],
            TokenHash = TokenService.Sha256Hex(rawToken),
            Scopes = string.IsNullOrWhiteSpace(req.Scopes) ? "openid profile email" : req.Scopes.Trim(),
            CreatedAtUtc = now,
            ExpiresAtUtc = now.AddDays(days),
            IsActive = true
        };
        db.PersonalApiTokens.Add(pat);
        audit.Add("PAT_CREATED", "PersonalApiToken", pat.Id.ToString(), "INFO",
            $"Tạo Personal API Token '{pat.TokenName}' ({pat.Scopes}).", user.Id, user.Email);
        await db.SaveChangesAsync();

        return Ok(new
        {
            id = pat.Id,
            pat.TokenName,
            plainTextToken = rawToken,
            tokenMasked = $"{pat.TokenPrefix}••••••••••••",
            pat.Scopes,
            pat.ExpiresAtUtc
        });
    }

    [HttpPost("tokens/{id:guid}/revoke")]
    public async Task<IActionResult> RevokeMyToken(Guid id)
    {
        var user = await ResolveUserAsync();
        if (user == null) return Unauthorized();

        var pat = await db.PersonalApiTokens.FirstOrDefaultAsync(t => t.Id == id && t.UserId == user.Id);
        if (pat == null) return NotFound(new { error = "Không tìm thấy Personal API Token." });

        pat.IsActive = false;
        pat.RevokedAtUtc = DateTime.UtcNow;
        audit.Add("PAT_REVOKED", "PersonalApiToken", pat.Id.ToString(), "WARN",
            $"Thu hồi Personal API Token '{pat.TokenName}'.", user.Id, user.Email);
        await db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    [HttpDelete("tokens/{id:guid}")]
    public async Task<IActionResult> DeleteMyToken(Guid id)
    {
        var user = await ResolveUserAsync();
        if (user == null) return Unauthorized();

        var pat = await db.PersonalApiTokens.FirstOrDefaultAsync(t => t.Id == id && t.UserId == user.Id);
        if (pat == null) return NotFound(new { error = "Không tìm thấy Personal API Token." });

        db.PersonalApiTokens.Remove(pat);
        audit.Add("PAT_DELETED", "PersonalApiToken", pat.Id.ToString(), "WARN",
            $"Xóa Personal API Token '{pat.TokenName}'.", user.Id, user.Email);
        await db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    private async Task<List<string>> ReplaceRecoveryCodesAsync(Guid userId)
    {
        var existing = await db.UserRecoveryCodes.Where(c => c.UserId == userId).ToListAsync();
        db.UserRecoveryCodes.RemoveRange(existing);

        var codes = TotpHelper.GenerateRecoveryCodes(8);
        foreach (var code in codes)
        {
            db.UserRecoveryCodes.Add(new UserRecoveryCode
            {
                UserId = userId,
                CodeHash = TokenService.Sha256Hex(code),
                CodePrefix = code[..4],
                IsUsed = false
            });
        }
        return codes;
    }

    private async Task<AppUser?> ResolveUserAsync()
    {
        var uidStr = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (!Guid.TryParse(uidStr, out var uid)) return null;
        return await db.Users.FirstOrDefaultAsync(u => u.Id == uid && u.IsActive);
    }
}

public class MfaSetupReq { public string? FriendlyName { get; set; } }
public class MfaCodeReq { public string Code { get; set; } = ""; }
public class MfaDisableReq { public string? CurrentPassword { get; set; } public string? Code { get; set; } public string? TotpCode { get; set; } }
public class CreatePatReq { public string TokenName { get; set; } = ""; public string? Scopes { get; set; } public int? ExpiresDays { get; set; } }
