using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniSSO.Data;
using MiniSSO.Domain;
using MiniSSO.Services;

namespace MiniSSO.Controllers;

[ApiController]
[Route("api/auth")]
[Produces("application/json")]
public class AuthController(
    AppDbContext db,
    AuthService auth,
    TokenService tokens,
    SigningKeyStore keys,
    AuditService audit) : ControllerBase
{
    private const string CurrentPolicyVersion = "2026.1";

    [HttpPost("register")]
    [AllowAnonymous]
    public async Task<IActionResult> Register([FromBody] RegisterReq req)
    {
        if (req is null || !req.ConsentProfileAndLogin)
        {
            return BadRequest(new
            {
                error = "Bạn cần tích đồng ý Mức 1 (Nghị định 13/2023/NĐ-CP) để lưu trữ thông tin cá nhân và đăng ký tài khoản.",
                errorCode = "CONSENT_TIER1_REQUIRED"
            });
        }

        var email = (req.Email ?? "").Trim().ToLowerInvariant();
        var fullName = (req.FullName ?? "").Trim();
        var password = req.Password ?? "";
        var phone = string.IsNullOrWhiteSpace(req.Phone) ? null : req.Phone.Trim();
        var tenant = string.IsNullOrWhiteSpace(req.Tenant) ? "VinaCore" : req.Tenant.Trim();

        if (string.IsNullOrWhiteSpace(email) || !email.Contains('@'))
            return BadRequest(new { error = "Email không hợp lệ.", errorCode = "INVALID_EMAIL" });
        if (string.IsNullOrWhiteSpace(fullName))
            return BadRequest(new { error = "Vui lòng nhập Họ và tên.", errorCode = "FULLNAME_REQUIRED" });
        if (password.Trim().Length < 6)
            return BadRequest(new { error = "Mật khẩu tối thiểu 6 ký tự.", errorCode = "WEAK_PASSWORD" });

        if (await db.Users.AnyAsync(u => u.Email.ToLower() == email))
            return Conflict(new { error = "Email này đã được đăng ký trên hệ thống.", errorCode = "EMAIL_EXISTS" });

        // Never permit self-assigning Admin via public registration
        var safeRole = req.Role?.Trim() switch
        {
            "Sales" => "Sales",
            "Dealer" => "Dealer",
            _ => "User"
        };

        var ip = ExtractClientIp();
        var ua = TruncateUa(Request.Headers.UserAgent.ToString());
        var now = DateTime.UtcNow;

        var user = new AppUser
        {
            Email = email,
            FullName = fullName,
            Phone = phone,
            Roles = safeRole,
            Tenant = tenant,
            PasswordHash = PasswordHasher.Hash(password),
            IsActive = true,
            CreatedAt = now
        };
        db.Users.Add(user);

        var consent = new UserConsentRecord
        {
            UserId = user.Id,
            Email = user.Email,
            FullName = user.FullName,
            Phone = user.Phone,
            Role = user.Roles,
            SystemCode = "MiniSSO",
            ConsentProfileAndLogin = true,
            ConsentPreferencesAndAiHistory = req.ConsentPreferencesAndAiHistory,
            PolicyVersion = CurrentPolicyVersion,
            AcceptedAtUtc = now,
            IpAddress = ip,
            UserAgent = ua
        };
        db.UserConsents.Add(consent);

        audit.Add("USER_REGISTERED", "AppUser", user.Id.ToString(), "INFO",
            $"Đăng ký mới {user.Email} kèm đồng thuận NĐ 13/2023 v{CurrentPolicyVersion} (Tier1=True, Tier2={consent.ConsentPreferencesAndAiHistory}).",
            user.Id, user.Email, ip);
        await db.SaveChangesAsync();

        return Ok(new
        {
            ok = true,
            user = new
            {
                id = user.Id,
                email = user.Email,
                fullName = user.FullName,
                avatarUrl = user.AvatarUrl,
                phone = user.Phone,
                roles = user.RoleList,
                tenant = user.Tenant
            },
            consent = new
            {
                consent.Id,
                consent.ConsentProfileAndLogin,
                consent.ConsentPreferencesAndAiHistory,
                consent.PolicyVersion,
                consent.AcceptedAtUtc
            }
        });
    }

    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<IActionResult> Login([FromBody] LoginReq req)
    {
        await keys.EnsureLoadedAsync(db);
        var ip = ExtractClientIp();
        var check = await auth.ValidateUserWithLockoutAsync(req.Email, req.Password, ip);
        if (!check.Ok || check.User == null)
        {
            var code = check.ErrorCode == "account_locked" ? 423 : check.ErrorCode == "account_disabled" ? 403 : 401;
            return StatusCode(code, new { error = check.Message, errorCode = check.ErrorCode });
        }

        var user = check.User;
        var mfa = await db.UserMfaSettings.AsNoTracking().FirstOrDefaultAsync(m => m.UserId == user.Id && m.IsEnabled);
        if (mfa != null)
        {
            if (!string.IsNullOrWhiteSpace(req.MfaCode))
            {
                bool validMfa = await VerifyMfaOrRecoveryAsync(user.Id, mfa, req.MfaCode);
                if (!validMfa)
                    return Unauthorized(new { error = "Mã xác thực MFA / mã khôi phục không đúng.", errorCode = "INVALID_MFA" });
            }
            else
            {
                var challengeToken = BuildMfaChallengeToken(user.Id, req.RememberMe);
                return Ok(new
                {
                    ok = false,
                    mfaRequired = true,
                    challengeToken,
                    email = user.Email,
                    friendlyName = mfa.FriendlyName
                });
            }
        }

        return await IssueSessionAndCookieAsync(user, ip, req.RememberMe, mfaVerified: mfa != null);
    }

    [HttpPost("mfa-verify")]
    [AllowAnonymous]
    public async Task<IActionResult> VerifyMfa([FromBody] MfaVerifyLoginReq req)
    {
        await keys.EnsureLoadedAsync(db);
        if (!TryValidateMfaChallengeToken(req.ChallengeToken, out var userId, out var rememberMe))
            return Unauthorized(new { error = "Phiên thử thách MFA không hợp lệ hoặc đã hết hạn.", errorCode = "INVALID_CHALLENGE" });

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId && u.IsActive);
        if (user == null)
            return Unauthorized(new { error = "Tài khoản không khả dụng." });

        var mfa = await db.UserMfaSettings.FirstOrDefaultAsync(m => m.UserId == user.Id && m.IsEnabled);
        if (mfa == null)
            return BadRequest(new { error = "MFA chưa được kích hoạt trên tài khoản." });

        var ok = await VerifyMfaOrRecoveryAsync(user.Id, mfa, req.Code);
        if (!ok)
            return Unauthorized(new { error = "Mã TOTP hoặc mã khôi phục không hợp lệ.", errorCode = "INVALID_MFA" });

        mfa.LastVerifiedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync();

        return await IssueSessionAndCookieAsync(user, ExtractClientIp(), rememberMe, mfaVerified: true);
    }

    [HttpPost("logout")]
    [AllowAnonymous]
    public async Task<IActionResult> Logout()
    {
        if (Guid.TryParse(User.FindFirstValue("sid"), out var sid))
        {
            await auth.RevokeSessionAndTokensAsync(sid, "UserLogout");
            audit.Add("LOGOUT", "UserSession", sid.ToString(), "INFO", "Người dùng đăng xuất.");
            await db.SaveChangesAsync();
        }
        await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return Ok(new { ok = true });
    }

    [HttpGet("me")]
    [AllowAnonymous]
    public async Task<IActionResult> Me()
    {
        if (User.Identity?.IsAuthenticated != true)
            return Ok(new { authenticated = false, user = (object?)null });

        var idStr = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (!Guid.TryParse(idStr, out var uid))
            return Ok(new { authenticated = false, user = (object?)null });

        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == uid && u.IsActive);
        if (user == null)
        {
            await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return Ok(new { authenticated = false, user = (object?)null });
        }

        Guid? sessionId = null;
        if (Guid.TryParse(User.FindFirstValue("sid"), out var sid))
        {
            var session = await db.UserSessions.AsNoTracking().FirstOrDefaultAsync(s => s.Id == sid);
            if (session != null && (!session.IsActive || session.ExpiresAt < DateTime.UtcNow))
            {
                await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
                return Ok(new { authenticated = false, user = (object?)null });
            }
            sessionId = sid;
        }

        var latestConsent = await db.UserConsents.AsNoTracking()
            .Where(c => (c.UserId == user.Id || c.Email == user.Email) && c.RevokedAtUtc == null)
            .OrderByDescending(c => c.AcceptedAtUtc)
            .FirstOrDefaultAsync();

        var mfaEnabled = await db.UserMfaSettings.AsNoTracking().AnyAsync(m => m.UserId == user.Id && m.IsEnabled);
        var needsConsent = latestConsent == null || !latestConsent.ConsentProfileAndLogin || latestConsent.PolicyVersion != CurrentPolicyVersion;

        var issuer = $"{Request.Scheme}://{Request.Host}";
        var picture = TokenService.ResolvePictureUrl(user.AvatarUrl, issuer);

        return Ok(new
        {
            authenticated = true,
            user = new
            {
                id = user.Id,
                email = user.Email,
                fullName = user.FullName,
                picture,
                avatarUrl = picture,
                phone = user.Phone,
                roles = user.RoleList,
                tenant = user.Tenant,
                isActive = user.IsActive,
                sessionId,
                mfaEnabled,
                needsConsentConfirmation = needsConsent,
                consentTier1 = latestConsent?.ConsentProfileAndLogin ?? false,
                consentTier2 = latestConsent?.ConsentPreferencesAndAiHistory ?? false,
                consentVersion = latestConsent?.PolicyVersion ?? CurrentPolicyVersion
            }
        });
    }

    private async Task<IActionResult> IssueSessionAndCookieAsync(AppUser user, string ip, bool rememberMe, bool mfaVerified)
    {
        var rawUa = Request.Headers.UserAgent.ToString() ?? "";
        var ua = TruncateUa(rawUa);
        var ttlHours = rememberMe ? 24 * 7 : 12;
        var session = new UserSession
        {
            UserId = user.Id,
            UserEmail = user.Email,
            IpAddress = ip,
            UserAgent = ua,
            DeviceOsBrowser = TotpHelper.DescribeDevice(rawUa),
            GeoLocation = TotpHelper.InferGeo(ip, Request.Headers["CF-IPCountry"].FirstOrDefault()),
            MfaVerified = mfaVerified,
            CreatedAt = DateTime.UtcNow,
            LastActivityAt = DateTime.UtcNow,
            ExpiresAt = DateTime.UtcNow.AddHours(ttlHours),
            IsActive = true
        };
        db.UserSessions.Add(session);
        audit.Add("LOGIN_SUCCESS", "UserSession", session.Id.ToString(), "INFO",
            $"Đăng nhập thành công ({string.Join(",", user.RoleList)}){(mfaVerified ? " + MFA" : "")}.", user.Id, user.Email, ip);
        await db.SaveChangesAsync();

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClaimTypes.Email, user.Email),
            new(ClaimTypes.Name, user.FullName),
            new("email", user.Email),
            new("name", user.FullName),
            new("sid", session.Id.ToString())
        };
        if (!string.IsNullOrWhiteSpace(user.Tenant)) claims.Add(new Claim("tenant", user.Tenant));
        foreach (var r in user.RoleList) claims.Add(new Claim(ClaimTypes.Role, r));

        var identity = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);
        await HttpContext.SignInAsync(
            CookieAuthenticationDefaults.AuthenticationScheme,
            new ClaimsPrincipal(identity),
            new AuthenticationProperties { IsPersistent = rememberMe, ExpiresUtc = session.ExpiresAt });

        var issuer = $"{Request.Scheme}://{Request.Host}";
        var picture = TokenService.ResolvePictureUrl(user.AvatarUrl, issuer);
        var accessToken = tokens.IssueAccessToken(user, issuer, "minisso-spa", "openid profile email roles", session.Id);

        var latestConsent = await db.UserConsents.AsNoTracking()
            .Where(c => (c.UserId == user.Id || c.Email == user.Email) && c.RevokedAtUtc == null)
            .OrderByDescending(c => c.AcceptedAtUtc)
            .FirstOrDefaultAsync();
        bool needsConsent = latestConsent == null || !latestConsent.ConsentProfileAndLogin || latestConsent.PolicyVersion != CurrentPolicyVersion;

        return Ok(new
        {
            ok = true,
            mfaRequired = false,
            accessToken,
            needsConsentConfirmation = needsConsent,
            user = new
            {
                id = user.Id,
                email = user.Email,
                fullName = user.FullName,
                picture,
                avatarUrl = picture,
                phone = user.Phone,
                roles = user.RoleList,
                tenant = user.Tenant,
                isActive = user.IsActive,
                sessionId = session.Id,
                mfaEnabled = mfaVerified,
                needsConsentConfirmation = needsConsent,
                consentTier1 = latestConsent?.ConsentProfileAndLogin ?? false,
                consentTier2 = latestConsent?.ConsentPreferencesAndAiHistory ?? false
            }
        });
    }

    private async Task<bool> VerifyMfaOrRecoveryAsync(Guid userId, UserMfaSetting mfa, string? code)
    {
        if (string.IsNullOrWhiteSpace(code)) return false;
        if (TotpHelper.VerifyCode(mfa.TotpSecretBase32, code)) return true;

        var norm = code.Trim().ToUpperInvariant();
        var hash = TokenService.Sha256Hex(norm);
        var rc = await db.UserRecoveryCodes.FirstOrDefaultAsync(x => x.UserId == userId && !x.IsUsed && x.CodeHash == hash);
        if (rc == null) return false;
        rc.IsUsed = true;
        rc.UsedAtUtc = DateTime.UtcNow;
        audit.Add("MFA_RECOVERY_CODE_USED", "UserMfa", userId.ToString(), "WARN", $"Sử dụng mã khôi phục {rc.CodePrefix}****.");
        await db.SaveChangesAsync();
        return true;
    }

    private string BuildMfaChallengeToken(Guid userId, bool rememberMe)
    {
        var exp = DateTimeOffset.UtcNow.AddMinutes(5).ToUnixTimeSeconds();
        var payload = $"{userId:N}|{exp}|{(rememberMe ? "1" : "0")}";
        var key = SHA256.HashData(Encoding.UTF8.GetBytes(keys.Kid + "|minisso-mfa-challenge"));
        using var hmac = new HMACSHA256(key);
        var sig = SigningKeyStore.Base64Url(hmac.ComputeHash(Encoding.UTF8.GetBytes(payload)));
        return $"{SigningKeyStore.Base64Url(Encoding.UTF8.GetBytes(payload))}.{sig}";
    }

    private bool TryValidateMfaChallengeToken(string? token, out Guid userId, out bool rememberMe)
    {
        userId = Guid.Empty;
        rememberMe = false;
        if (string.IsNullOrWhiteSpace(token)) return false;
        var parts = token.Split('.');
        if (parts.Length != 2) return false;

        try
        {
            var pad = parts[0].Replace('-', '+').Replace('_', '/');
            switch (pad.Length % 4) { case 2: pad += "=="; break; case 3: pad += "="; break; }
            var payload = Encoding.UTF8.GetString(Convert.FromBase64String(pad));
            var key = SHA256.HashData(Encoding.UTF8.GetBytes(keys.Kid + "|minisso-mfa-challenge"));
            using var hmac = new HMACSHA256(key);
            var expectedSig = SigningKeyStore.Base64Url(hmac.ComputeHash(Encoding.UTF8.GetBytes(payload)));
            if (!CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(expectedSig), Encoding.ASCII.GetBytes(parts[1])))
                return false;

            var segs = payload.Split('|');
            if (segs.Length != 3) return false;
            if (!Guid.TryParse(segs[0], out userId)) return false;
            if (!long.TryParse(segs[1], out var exp) || DateTimeOffset.UtcNow.ToUnixTimeSeconds() > exp) return false;
            rememberMe = segs[2] == "1";
            return true;
        }
        catch
        {
            return false;
        }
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

    private static string TruncateUa(string? ua)
    {
        if (string.IsNullOrWhiteSpace(ua)) return "";
        return ua.Length <= 240 ? ua : ua[..240];
    }
}

public class LoginReq
{
    public string Email { get; set; } = "";
    public string Password { get; set; } = "";
    public bool RememberMe { get; set; } = true;
    public string? MfaCode { get; set; }
}

public class MfaVerifyLoginReq
{
    public string ChallengeToken { get; set; } = "";
    public string Code { get; set; } = "";
}

public class RegisterReq
{
    public string Email { get; set; } = "";
    public string Password { get; set; } = "";
    public string FullName { get; set; } = "";
    public string? Phone { get; set; }
    public string? Tenant { get; set; }
    public string? Role { get; set; }
    public bool ConsentProfileAndLogin { get; set; }
    public bool ConsentPreferencesAndAiHistory { get; set; }
    public string? PolicyVersion { get; set; }
}
