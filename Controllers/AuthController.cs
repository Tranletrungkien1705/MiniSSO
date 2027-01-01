using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.IdentityModel.Tokens;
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
    AuditService audit,
    IDataProtectionProvider dataProtection,
    IMemoryCache cache) : ControllerBase
{
    private const int MaxMfaFailedAttempts = 5;
    private static readonly TimeSpan MfaAttemptWindow = TimeSpan.FromMinutes(5);
    private readonly IDataProtector _mfaProtector = dataProtection.CreateProtector("MiniSSO.MfaChallenge.v1");

    private static readonly object PendingAccount = new { error = "Tài khoản đang chờ quản trị gán tổ chức nên chưa mở được ứng dụng khác.", errorCode = "ACCOUNT_PENDING" };

    private sealed class MfaAttemptCounter
    {
        public int Count { get; set; }
        public DateTime ExpiresAtUtc { get; init; }
    }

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

        if (string.IsNullOrWhiteSpace(email) || !email.Contains('@'))
            return BadRequest(new { error = "Email không hợp lệ.", errorCode = "INVALID_EMAIL" });
        if (string.IsNullOrWhiteSpace(fullName))
            return BadRequest(new { error = "Vui lòng nhập Họ và tên.", errorCode = "FULLNAME_REQUIRED" });
        if (password.Trim().Length < 6)
            return BadRequest(new { error = "Mật khẩu tối thiểu 6 ký tự.", errorCode = "WEAK_PASSWORD" });
        if (PasswordHasher.IsBlockedSample(password))
            return BadRequest(new { error = PasswordHasher.SampleRejected, errorCode = "WEAK_PASSWORD" });

        if (await db.Users.AnyAsync(u => u.Email.ToLower() == email))
            return Conflict(new { error = "Email này đã được đăng ký trên hệ thống.", errorCode = "EMAIL_EXISTS" });

        var ip = ExtractClientIp();
        var ua = TruncateUa(Request.Headers.UserAgent.ToString());
        var now = DateTime.UtcNow;

        var user = new AppUser
        {
            Email = email,
            FullName = fullName,
            Phone = phone,
            // Role/tenant are granted by an Admin, never self-declared at public registration.
            Roles = "User",
            Tenant = AppUser.UnassignedTenant,
            PasswordHash = PasswordHasher.Hash(password),
            IsActive = true,
            CreatedAt = now
        };
        db.Users.Add(user);

        var policyVersion = await ConsentController.ResolvePolicyVersionAsync(db);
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
            PolicyVersion = policyVersion,
            AcceptedAtUtc = now,
            IpAddress = ip,
            UserAgent = ua
        };
        db.UserConsents.Add(consent);

        audit.Add("USER_REGISTERED", "AppUser", user.Id.ToString(), "INFO",
            $"Đăng ký mới {user.Email} kèm đồng thuận NĐ 13/2023 v{policyVersion} (Tier1=True, Tier2={consent.ConsentPreferencesAndAiHistory}).",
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
                tenant = (string?)null,
                pendingAccess = true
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
            var code = check.ErrorCode == "account_locked" ? 423 : check.ErrorCode is "account_disabled" or "sample_password" ? 403 : 401;
            return StatusCode(code, new { error = check.Message, errorCode = check.ErrorCode });
        }

        var user = check.User;
        var mfa = await db.UserMfaSettings.AsNoTracking().FirstOrDefaultAsync(m => m.UserId == user.Id && m.IsEnabled);
        if (mfa != null)
        {
            if (!string.IsNullOrWhiteSpace(req.MfaCode))
            {
                if (IsMfaRateLimited(user.Id, null))
                {
                    audit.Add("MFA_RATE_LIMITED", "UserMfa", user.Id.ToString(), "WARN",
                        "Tạm chặn xác thực MFA do vượt quá 5 lần nhập sai trong 5 phút.", user.Id, user.Email, ip);
                    await db.SaveChangesAsync();
                    return StatusCode(429, new { error = "Nhập sai mã MFA quá 5 lần trong 5 phút. Vui lòng thử lại sau.", errorCode = "MFA_RATE_LIMITED" });
                }

                bool validMfa = await VerifyMfaOrRecoveryAsync(user.Id, mfa, req.MfaCode);
                if (!validMfa)
                {
                    RecordMfaFailure(user.Id, null);
                    return Unauthorized(new { error = "Mã xác thực MFA / mã khôi phục không đúng.", errorCode = "INVALID_MFA" });
                }
                ClearMfaFailures(user.Id, null);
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
        if (!TryValidateMfaChallengeToken(req.ChallengeToken, out var challengeId, out var userId, out var rememberMe))
            return Unauthorized(new { error = "Phiên thử thách MFA không hợp lệ hoặc đã hết hạn.", errorCode = "INVALID_CHALLENGE" });

        if (cache.TryGetValue($"mfa_used:c:{challengeId}", out _))
            return Unauthorized(new { error = "Phiên thử thách MFA đã được sử dụng hoặc đã hết hạn.", errorCode = "INVALID_CHALLENGE" });

        var ip = ExtractClientIp();
        if (IsMfaRateLimited(userId, challengeId))
        {
            audit.Add("MFA_RATE_LIMITED", "UserMfa", userId.ToString(), "WARN",
                "Tạm chặn xác thực MFA do vượt quá 5 lần nhập sai trong 5 phút.", userId, ipAddress: ip);
            await db.SaveChangesAsync();
            return StatusCode(429, new { error = "Nhập sai mã MFA quá 5 lần trong 5 phút. Vui lòng đăng nhập lại sau.", errorCode = "MFA_RATE_LIMITED" });
        }

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == userId && u.IsActive);
        if (user == null)
            return Unauthorized(new { error = "Tài khoản không khả dụng." });

        var mfa = await db.UserMfaSettings.FirstOrDefaultAsync(m => m.UserId == user.Id && m.IsEnabled);
        if (mfa == null)
            return BadRequest(new { error = "MFA chưa được kích hoạt trên tài khoản." });

        var ok = await VerifyMfaOrRecoveryAsync(user.Id, mfa, req.Code);
        if (!ok)
        {
            var attempts = RecordMfaFailure(user.Id, challengeId);
            audit.Add("MFA_VERIFY_FAILED", "UserMfa", user.Id.ToString(), "WARN",
                $"Nhập sai mã MFA lần {attempts}/{MaxMfaFailedAttempts}.", user.Id, user.Email, ip);
            await db.SaveChangesAsync();
            return Unauthorized(new { error = "Mã TOTP hoặc mã khôi phục không hợp lệ.", errorCode = "INVALID_MFA" });
        }

        ClearMfaFailures(user.Id, challengeId);
        cache.Set($"mfa_used:c:{challengeId}", true, MfaAttemptWindow);
        mfa.LastVerifiedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync();

        return await IssueSessionAndCookieAsync(user, ip, rememberMe, mfaVerified: true);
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
        Response.Cookies.Delete("vc_sso_session", new CookieOptions { Path = "/" });
        var edgeBrokerUrl = ResolveEdgeBrokerUrl();
        var publicOrigin = VinaCore.Core.Auth.VinaSsoAuthEndpoints.ResolvePublicOrigin(HttpContext);
        var loginReturn = $"{publicOrigin}/login?checked=1";
        var edgeLogoutUrl = !string.IsNullOrWhiteSpace(edgeBrokerUrl)
            ? $"{edgeBrokerUrl}/edge/sso/logout?returnTo={Uri.EscapeDataString(loginReturn)}"
            : null;
        return Ok(new { ok = true, edgeLogoutUrl });
    }

    [HttpGet("me")]
    [HttpGet("session")]
    [AllowAnonymous]
    public async Task<IActionResult> Me()
    {
        Response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
        var edgeBrokerUrl = ResolveEdgeBrokerUrl();
        if (User.Identity?.IsAuthenticated != true)
            return Ok(new { authenticated = false, user = (object?)null, edgeBrokerUrl });

        var idStr = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (!Guid.TryParse(idStr, out var uid) || uid == Guid.Empty)
            return Ok(new { authenticated = false, user = (object?)null, edgeBrokerUrl });

        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == uid && u.IsActive);
        if (user == null)
        {
            await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return Ok(new { authenticated = false, user = (object?)null, edgeBrokerUrl });
        }

        // An absent SID remains the existing identity-only OAuth/PAT/legacy
        // handoff profile. An explicitly supplied SID must never become absent.
        Guid? sessionId = null;
        var sidClaims = User.FindAll("sid").ToArray();
        if (sidClaims.Length != 0)
        {
            if (sidClaims.Length != 1 || sidClaims[0].Value.Length != 36 || !Guid.TryParseExact(sidClaims[0].Value, "D", out var sid) || sid == Guid.Empty)
                return Ok(new { authenticated = false, user = (object?)null, edgeBrokerUrl });

            var session = await db.UserSessions.AsNoTracking()
                .Where(s => s.Id == sid && s.UserId == uid)
                .Select(s => new { s.IsActive, s.RevokedAt, s.ExpiresAt })
                .SingleOrDefaultAsync();
            if (session == null)
                return Ok(new { authenticated = false, user = (object?)null, edgeBrokerUrl });
            if (!session.IsActive || session.ExpiresAt <= DateTime.UtcNow)
            {
                // Retain native cookie sign-out only for a known owned session.
                await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
                return Ok(new { authenticated = false, user = (object?)null, edgeBrokerUrl });
            }
            if (session.RevokedAt != null)
                return Ok(new { authenticated = false, user = (object?)null, edgeBrokerUrl });

            sessionId = sid;
        }

        var latestConsent = await db.UserConsents.AsNoTracking()
            .Where(c => (c.UserId == user.Id || c.Email == user.Email) && c.RevokedAtUtc == null)
            .OrderByDescending(c => c.AcceptedAtUtc)
            .FirstOrDefaultAsync();

        var mfaEnabled = await db.UserMfaSettings.AsNoTracking().AnyAsync(m => m.UserId == user.Id && m.IsEnabled);
        var currentPolicyVersion = await ConsentController.ResolvePolicyVersionAsync(db);
        var needsConsent = latestConsent == null || !latestConsent.ConsentProfileAndLogin || latestConsent.PolicyVersion != currentPolicyVersion;

        var issuer = $"{Request.Scheme}://{Request.Host}";
        var picture = TokenService.ResolvePictureUrl(user.AvatarUrl, issuer);

        return Ok(new
        {
            authenticated = true,
            edgeBrokerUrl,
            user = new
            {
                id = user.Id,
                email = user.Email,
                fullName = user.FullName,
                picture,
                avatarUrl = picture,
                phone = user.Phone,
                roles = user.RoleList,
                tenant = user.IsPendingTenant ? null : user.Tenant,
                pendingAccess = user.IsPendingTenant,
                isActive = user.IsActive,
                sessionId,
                mfaEnabled,
                needsConsentConfirmation = needsConsent,
                consentTier1 = latestConsent?.ConsentProfileAndLogin ?? false,
                consentTier2 = latestConsent?.ConsentPreferencesAndAiHistory ?? false,
                consentVersion = latestConsent?.PolicyVersion ?? currentPolicyVersion
            }
        });
    }

    private async Task<IActionResult> IssueSessionAndCookieAsync(AppUser user, string ip, bool rememberMe, bool mfaVerified)
    {
        // Strict per-user isolation: if this browser already held a MiniSSO session for another account (or previous login),
        // immediately revoke the previous session & its refresh tokens so 2 users NEVER share tokens on the same device.
        if (User.Identity?.IsAuthenticated == true && Guid.TryParse(User.FindFirstValue("sid"), out var prevSid))
        {
            await auth.RevokeSessionAndTokensAsync(prevSid, "AccountSwitchedOrRelogin");
            await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        }

        var rawUa = Request.Headers.UserAgent.ToString() ?? "";
        var ua = TruncateUa(rawUa);
        var ttlHours = rememberMe ? 24 * TokenService.RefreshDays : 12;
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
        // Chưa gán tổ chức: chỉ có phiên trong MiniSSO, không có token và vé sang app khác.
        var accessToken = user.IsPendingTenant ? null : tokens.IssueAccessToken(user, issuer, "vinacore-fleet-sso", "openid profile email roles tenant api", session.Id);

        var rawRefreshToken = user.IsPendingTenant ? null : TokenService.NewOpaque();
        if (rawRefreshToken != null) db.RefreshTokens.Add(new RefreshToken
        {
            Token = TokenService.Sha256Hex(rawRefreshToken),
            TokenPrefix = rawRefreshToken.Length >= 8 ? rawRefreshToken[..8] : rawRefreshToken,
            UserId = user.Id,
            ClientId = "vinacore-fleet-sso",
            Scope = "openid profile email roles tenant api",
            FamilyId = Guid.NewGuid(),
            SessionId = session.Id,
            CreatedAt = DateTime.UtcNow,
            ExpiresAt = session.ExpiresAt
        });
        await db.SaveChangesAsync();

        var latestConsent = await db.UserConsents.AsNoTracking()
            .Where(c => (c.UserId == user.Id || c.Email == user.Email) && c.RevokedAtUtc == null)
            .OrderByDescending(c => c.AcceptedAtUtc)
            .FirstOrDefaultAsync();
        var currentPolicyVersion = await ConsentController.ResolvePolicyVersionAsync(db);
        bool needsConsent = latestConsent == null || !latestConsent.ConsentProfileAndLogin || latestConsent.PolicyVersion != currentPolicyVersion;

        var edgeBrokerUrl = ResolveEdgeBrokerUrl();
        string? edgeTicket = null;
        if (!string.IsNullOrWhiteSpace(edgeBrokerUrl) && !user.IsPendingTenant)
        {
            edgeTicket = MintCachedHandoffTicket(user.Id, session.Id, edgeBrokerUrl);
        }

        return Ok(new
        {
            ok = true,
            mfaRequired = false,
            accessToken,
            refreshToken = rawRefreshToken,
            expiresIn = 7200,
            edgeBrokerUrl,
            edgeTicket,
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
                tenant = user.IsPendingTenant ? null : user.Tenant,
                pendingAccess = user.IsPendingTenant,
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
        var challengeId = Guid.NewGuid().ToString("N");
        var exp = DateTimeOffset.UtcNow.AddMinutes(5).ToUnixTimeSeconds();
        var payload = $"{challengeId}|{userId:N}|{exp}|{(rememberMe ? "1" : "0")}";
        return _mfaProtector.Protect(payload);
    }

    private bool TryValidateMfaChallengeToken(string? token, out string challengeId, out Guid userId, out bool rememberMe)
    {
        challengeId = string.Empty;
        userId = Guid.Empty;
        rememberMe = false;
        if (string.IsNullOrWhiteSpace(token)) return false;

        try
        {
            var payload = _mfaProtector.Unprotect(token);
            var segs = payload.Split('|');
            if (segs.Length != 4) return false;
            if (string.IsNullOrWhiteSpace(segs[0])) return false;
            if (!Guid.TryParse(segs[1], out userId)) return false;
            if (!long.TryParse(segs[2], out var exp) || DateTimeOffset.UtcNow.ToUnixTimeSeconds() > exp) return false;
            challengeId = segs[0];
            rememberMe = segs[3] == "1";
            return true;
        }
        catch
        {
            return false;
        }
    }

    private bool IsMfaRateLimited(Guid userId, string? challengeId)
    {
        if (cache.TryGetValue($"mfa_fail:u:{userId:N}", out MfaAttemptCounter? uCounter) && uCounter is { Count: >= MaxMfaFailedAttempts })
            return true;
        if (!string.IsNullOrEmpty(challengeId) &&
            cache.TryGetValue($"mfa_fail:c:{challengeId}", out MfaAttemptCounter? cCounter) && cCounter is { Count: >= MaxMfaFailedAttempts })
            return true;
        return false;
    }

    private int RecordMfaFailure(Guid userId, string? challengeId)
    {
        var userCount = IncrementCounter($"mfa_fail:u:{userId:N}");
        var challengeCount = !string.IsNullOrEmpty(challengeId) ? IncrementCounter($"mfa_fail:c:{challengeId}") : 0;
        return Math.Max(userCount, challengeCount);
    }

    private int IncrementCounter(string key)
    {
        var now = DateTime.UtcNow;
        if (cache.TryGetValue(key, out MfaAttemptCounter? counter) && counter != null && counter.ExpiresAtUtc > now)
        {
            counter.Count++;
            return counter.Count;
        }

        var next = new MfaAttemptCounter { Count = 1, ExpiresAtUtc = now.Add(MfaAttemptWindow) };
        cache.Set(key, next, new MemoryCacheEntryOptions { AbsoluteExpiration = next.ExpiresAtUtc });
        return next.Count;
    }

    private void ClearMfaFailures(Guid userId, string? challengeId)
    {
        cache.Remove($"mfa_fail:u:{userId:N}");
        if (!string.IsNullOrEmpty(challengeId))
            cache.Remove($"mfa_fail:c:{challengeId}");
    }

    private static string ResolveEdgeBrokerUrl()
    {
        var explicitUrl = Environment.GetEnvironmentVariable("SSO_EDGE_BROKER_URL");
        if (!string.IsNullOrWhiteSpace(explicitUrl))
        {
            var trimmed = explicitUrl.Trim().TrimEnd('/');
            if (trimmed.Equals("off", StringComparison.OrdinalIgnoreCase) || trimmed.Equals("none", StringComparison.OrdinalIgnoreCase))
                return "";
            return trimmed;
        }
        return "https://vinacore-edge-gateway.kientlt59.workers.dev";
    }

    private string MintCachedHandoffTicket(Guid userId, Guid? sessionId, string targetOrigin)
    {
        var normalizedOrigin = new Uri(targetOrigin.Trim()).GetLeftPart(UriPartial.Authority).TrimEnd('/');
        var ticket = "vcht_" + TokenService.NewOpaque();
        var entry = new HandoffTicketEntry
        {
            UserId = userId,
            SessionId = sessionId,
            TargetOrigin = normalizedOrigin,
            ExpiresAtUtc = DateTime.UtcNow.AddSeconds(60)
        };
        cache.Set($"handoff:{ticket}", entry, new MemoryCacheEntryOptions
        {
            AbsoluteExpiration = entry.ExpiresAtUtc
        });
        return ticket;
    }

    [HttpPost("handoff/edge-sync")]
    [AllowAnonymous]
    public async Task<IActionResult> SyncEdgeBroker([FromBody] EdgeSyncReq? req)
    {
        if (User.Identity?.IsAuthenticated != true)
            return Unauthorized(new { error = "Chưa đăng nhập MiniSSO." });

        var sub = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (!Guid.TryParse(sub, out var uid))
            return Unauthorized(new { error = "Phiên đăng nhập không hợp lệ." });

        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == uid && u.IsActive);
        if (user == null)
            return Unauthorized(new { error = "Tài khoản không khả dụng." });

        Guid? sessionId = Guid.TryParse(User.FindFirstValue("sid"), out var sid) ? sid : null;
        if (sessionId.HasValue)
        {
            var s = await db.UserSessions.AsNoTracking().FirstOrDefaultAsync(x => x.Id == sessionId.Value);
            if (s != null && (!s.IsActive || s.ExpiresAt < DateTime.UtcNow))
                return Unauthorized(new { error = "Phiên đăng nhập đã bị thu hồi hoặc hết hạn." });
        }

        var edgeBrokerUrl = ResolveEdgeBrokerUrl();
        if (string.IsNullOrWhiteSpace(edgeBrokerUrl) || user.IsPendingTenant)
            return Ok(new { ok = true, edgeBrokerUrl = "", establishUrl = (string?)null });

        var ticket = MintCachedHandoffTicket(user.Id, sessionId, edgeBrokerUrl);
        var selfOrigin = VinaCore.Core.Auth.VinaSsoAuthEndpoints.ResolvePublicOrigin(HttpContext, req?.PublicOrigin);
        var safeReturn = $"{selfOrigin}/portal";
        if (!string.IsNullOrWhiteSpace(req?.ReturnTo))
        {
            var raw = req.ReturnTo.Trim();
            if (raw.StartsWith('/') && !raw.StartsWith("//"))
                safeReturn = $"{selfOrigin}{raw}";
            else if (await IsAllowedHandoffOriginAsync(raw))
                safeReturn = raw;
        }

        var establishUrl = $"{edgeBrokerUrl}/edge/sso/establish?ticket={Uri.EscapeDataString(ticket)}&returnTo={Uri.EscapeDataString(safeReturn)}";
        return Ok(new { ok = true, edgeBrokerUrl, edgeTicket = ticket, establishUrl });
    }

    [HttpGet("/sso-signin")]
    [AllowAnonymous]
    public IActionResult SsoSignInCompat([FromQuery] string? returnTo, [FromQuery] string? checkedFlag)
    {
        var checkedVal = Request.Query["checked"].FirstOrDefault() ?? checkedFlag;
        var safeReturn = !string.IsNullOrWhiteSpace(returnTo) && returnTo.StartsWith('/') && !returnTo.StartsWith("//")
            ? returnTo
            : "/";
        var qs = $"?returnUrl={Uri.EscapeDataString(safeReturn)}" + (checkedVal == "1" ? "&checked=1" : "");
        return Redirect($"/login{qs}");
    }

    [HttpGet("/sso-handoff")]
    [AllowAnonymous]
    public async Task<IActionResult> SsoHandoffCompat([FromQuery] string? ticket, [FromQuery] string? returnTo)
    {
        var safeReturn = !string.IsNullOrWhiteSpace(returnTo) && returnTo.StartsWith('/') && !returnTo.StartsWith("//")
            ? returnTo
            : "/";
        var fallback = $"/login?checked=1&returnUrl={Uri.EscapeDataString(safeReturn)}";
        if (string.IsNullOrWhiteSpace(ticket))
            return Redirect(fallback);

        var key = $"handoff:{ticket.Trim()}";
        if (!cache.TryGetValue(key, out HandoffTicketEntry? entry) || entry == null)
            return Redirect(fallback);
        cache.Remove(key);
        if (entry.ExpiresAtUtc < DateTime.UtcNow)
            return Redirect(fallback);

        var scheme = string.Equals(Request.Headers["X-Forwarded-Proto"].FirstOrDefault(), "https", StringComparison.OrdinalIgnoreCase)
            ? "https"
            : Request.Scheme;
        var rawHostOrigin = $"{scheme}://{Request.Host}".TrimEnd('/');
        var selfOrigin = VinaCore.Core.Auth.VinaSsoAuthEndpoints.ResolvePublicOrigin(HttpContext);
        if (!string.Equals(entry.TargetOrigin, selfOrigin, StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(entry.TargetOrigin, rawHostOrigin, StringComparison.OrdinalIgnoreCase))
            return Redirect(fallback);

        if (entry.SessionId.HasValue)
        {
            var handoffSess = await db.UserSessions.AsNoTracking().FirstOrDefaultAsync(s => s.Id == entry.SessionId.Value);
            if (handoffSess != null && (!handoffSess.IsActive || handoffSess.RevokedAt != null || handoffSess.ExpiresAt <= DateTime.UtcNow))
                return Redirect(fallback);
        }

        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == entry.UserId && u.IsActive);
        if (user == null)
            return Redirect(fallback);

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClaimTypes.Email, user.Email),
            new(ClaimTypes.Name, user.FullName),
            new("email", user.Email),
            new("name", user.FullName)
        };
        if (entry.SessionId.HasValue) claims.Add(new Claim("sid", entry.SessionId.Value.ToString()));
        if (!string.IsNullOrWhiteSpace(user.Tenant)) claims.Add(new Claim("tenant", user.Tenant));
        foreach (var r in user.RoleList) claims.Add(new Claim(ClaimTypes.Role, r));

        var identity = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);
        await HttpContext.SignInAsync(
            CookieAuthenticationDefaults.AuthenticationScheme,
            new ClaimsPrincipal(identity),
            new AuthenticationProperties { IsPersistent = true, ExpiresUtc = DateTime.UtcNow.AddDays(7) });

        return Redirect(safeReturn);
    }

    private sealed class HandoffTicketEntry
    {
        public Guid UserId { get; init; }
        public Guid? SessionId { get; init; }
        public string TargetOrigin { get; init; } = "";
        public DateTime ExpiresAtUtc { get; init; }
    }

    private async Task<bool> IsAllowedHandoffOriginAsync(string? rawOrigin)
    {
        if (string.IsNullOrWhiteSpace(rawOrigin) || !Uri.TryCreate(rawOrigin.Trim(), UriKind.Absolute, out var uri))
            return false;
        if (FleetHosts.IsTrusted(uri)) return true;
        var host = uri.Host.ToLowerInvariant();
        if (uri.Scheme != "https" || FleetHosts.Retired.Contains(host)) return false;
        var dbUrls = await db.EcosystemApps.AsNoTracking()
            .Where(a => a.IsActive && !string.IsNullOrEmpty(a.Url))
            .Select(a => a.Url)
            .ToListAsync();
        foreach (var u in dbUrls)
        {
            if (Uri.TryCreate(u, UriKind.Absolute, out var parsed) &&
                string.Equals(parsed.Host, host, StringComparison.OrdinalIgnoreCase))
                return true;
        }
        return false;
    }

    [HttpPost("handoff/mint")]
    [AllowAnonymous]
    public async Task<IActionResult> MintHandoffTicket([FromBody] HandoffMintReq req)
    {
        await keys.EnsureLoadedAsync(db);
        if (req is null || !await IsAllowedHandoffOriginAsync(req.TargetOrigin))
            return BadRequest(new { error = "TargetOrigin không nằm trong danh sách ứng dụng VinaCore được phép." });

        Guid userId = Guid.Empty;
        Guid? sessionId = null;

        // 1. Authenticate via refreshToken (Edge SSO Broker or app backend)
        if (!string.IsNullOrWhiteSpace(req.RefreshToken))
        {
            var rtHash = TokenService.Sha256Hex(req.RefreshToken.Trim());
            var rtRow = await db.RefreshTokens.AsNoTracking()
                .FirstOrDefaultAsync(x => x.Token == rtHash && !x.Revoked && x.ExpiresAt > DateTime.UtcNow);
            if (rtRow != null)
            {
                userId = rtRow.UserId;
                sessionId = rtRow.SessionId;
            }
        }

        // 2. Or authenticate via current valid cookie / JWT principal
        if (userId == Guid.Empty && User.Identity?.IsAuthenticated == true)
        {
            var sub = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
            if (Guid.TryParse(sub, out var parsedUid))
            {
                userId = parsedUid;
                if (Guid.TryParse(User.FindFirstValue("sid"), out var parsedSid))
                    sessionId = parsedSid;
            }
        }

        if (userId == Guid.Empty)
            return Unauthorized(new { error = "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." });

        if (sessionId.HasValue)
        {
            var mintSess = await db.UserSessions.AsNoTracking().FirstOrDefaultAsync(s => s.Id == sessionId.Value);
            if (mintSess != null && (!mintSess.IsActive || mintSess.RevokedAt != null || mintSess.ExpiresAt <= DateTime.UtcNow))
            {
                if (!string.IsNullOrWhiteSpace(req.RefreshToken))
                {
                    var rtHash = TokenService.Sha256Hex(req.RefreshToken.Trim());
                    var staleRt = await db.RefreshTokens.FirstOrDefaultAsync(x => x.Token == rtHash && !x.Revoked);
                    if (staleRt != null)
                    {
                        staleRt.Revoked = true;
                        staleRt.RevokedAt = DateTime.UtcNow;
                        staleRt.RevokedReason = "SessionExpiredOrRevoked";
                        await db.SaveChangesAsync();
                    }
                }
                return Unauthorized(new { error = "Phiên SSO đã hết hạn hoặc bị thu hồi.", errorCode = "SESSION_EXPIRED" });
            }
        }

        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId && u.IsActive);
        if (user == null)
            return Unauthorized(new { error = "Tài khoản không còn hoạt động." });
        if (user.IsPendingTenant)
            return StatusCode(403, PendingAccount);

        var normalizedOrigin = new Uri(req.TargetOrigin.Trim()).GetLeftPart(UriPartial.Authority).TrimEnd('/');
        var ticket = "vcht_" + TokenService.NewOpaque();
        var entry = new HandoffTicketEntry
        {
            UserId = user.Id,
            SessionId = sessionId,
            TargetOrigin = normalizedOrigin,
            ExpiresAtUtc = DateTime.UtcNow.AddSeconds(60)
        };
        cache.Set($"handoff:{ticket}", entry, new MemoryCacheEntryOptions
        {
            AbsoluteExpiration = entry.ExpiresAtUtc
        });

        return Ok(new { ok = true, ticket, expiresIn = 60, targetOrigin = normalizedOrigin });
    }

    [HttpPost("handoff/exchange")]
    [AllowAnonymous]
    public async Task<IActionResult> ExchangeHandoffTicket([FromBody] HandoffExchangeReq req)
    {
        await keys.EnsureLoadedAsync(db);
        if (req is null || string.IsNullOrWhiteSpace(req.Ticket) || string.IsNullOrWhiteSpace(req.TargetOrigin))
            return BadRequest(new { error = "Thiếu ticket hoặc targetOrigin." });

        var key = $"handoff:{req.Ticket.Trim()}";
        if (!cache.TryGetValue(key, out HandoffTicketEntry? entry) || entry == null)
            return Unauthorized(new { error = "Handoff ticket không tồn tại, đã dùng hoặc đã hết hạn." });

        // Strictly single-use: remove immediately upon lookup
        cache.Remove(key);

        if (entry.ExpiresAtUtc < DateTime.UtcNow)
            return Unauthorized(new { error = "Handoff ticket đã hết hạn." });

        if (!Uri.TryCreate(req.TargetOrigin.Trim(), UriKind.Absolute, out var reqUri))
            return BadRequest(new { error = "TargetOrigin không hợp lệ." });

        var normalizedOrigin = reqUri.GetLeftPart(UriPartial.Authority).TrimEnd('/');
        if (!string.Equals(entry.TargetOrigin, normalizedOrigin, StringComparison.OrdinalIgnoreCase))
            return Unauthorized(new { error = "TargetOrigin không khớp với ticket đã cấp." });

        DateTime? exchangeExpires = null;
        if (entry.SessionId.HasValue)
        {
            var handoffSess = await db.UserSessions.AsNoTracking().FirstOrDefaultAsync(s => s.Id == entry.SessionId.Value);
            if (handoffSess != null && (!handoffSess.IsActive || handoffSess.RevokedAt != null || handoffSess.ExpiresAt <= DateTime.UtcNow))
                return Unauthorized(new { error = "Phiên SSO đã hết hạn hoặc bị thu hồi.", errorCode = "SESSION_EXPIRED" });
            if (handoffSess != null) exchangeExpires = handoffSess.ExpiresAt;
        }

        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == entry.UserId && u.IsActive);
        if (user == null)
            return Unauthorized(new { error = "Tài khoản không khả dụng." });
        if (user.IsPendingTenant)
            return StatusCode(403, PendingAccount);

        var issuer = $"{Request.Scheme}://{Request.Host}";
        var accessToken = tokens.IssueAccessToken(user, issuer, "vinacore-fleet-sso", "openid profile email roles tenant api", entry.SessionId);
        var rawRefreshToken = TokenService.NewOpaque();
        db.RefreshTokens.Add(new RefreshToken
        {
            Token = TokenService.Sha256Hex(rawRefreshToken),
            TokenPrefix = rawRefreshToken.Length >= 8 ? rawRefreshToken[..8] : rawRefreshToken,
            UserId = user.Id,
            ClientId = "vinacore-fleet-sso",
            Scope = "openid profile email roles tenant api",
            FamilyId = Guid.NewGuid(),
            SessionId = entry.SessionId,
            CreatedAt = DateTime.UtcNow,
            ExpiresAt = exchangeExpires ?? DateTime.UtcNow.AddDays(TokenService.RefreshDays)
        });
        await db.SaveChangesAsync();

        return Ok(new
        {
            ok = true,
            accessToken,
            refreshToken = rawRefreshToken,
            expiresIn = 7200,
            user = new
            {
                id = user.Id,
                email = user.Email,
                fullName = user.FullName,
                roles = user.RoleList,
                tenant = user.Tenant
            }
        });
    }

    [HttpPost("handoff/revoke")]
    [AllowAnonymous]
    public async Task<IActionResult> RevokeHandoffRefresh([FromBody] HandoffRevokeReq? req)
    {
        await keys.EnsureLoadedAsync(db);
        var reason = string.IsNullOrWhiteSpace(req?.Reason) ? "GlobalSsoLogout" : req!.Reason!.Trim();

        var isAdmin = User.Identity?.IsAuthenticated == true &&
            (User.IsInRole("Admin") || User.IsInRole("SuperAdmin"));
        var isInternalBroker = IsValidInternalBrokerRequest();

        Guid? verifiedUserId = null;
        Guid? verifiedSessionId = null;

        if (!string.IsNullOrWhiteSpace(req?.RefreshToken))
        {
            var rtHash = TokenService.Sha256Hex(req.RefreshToken.Trim());
            var rtRow = await db.RefreshTokens.FirstOrDefaultAsync(t => t.Token == rtHash);
            if (rtRow != null)
            {
                verifiedSessionId ??= rtRow.SessionId;
                verifiedUserId ??= rtRow.UserId;
                if (!rtRow.Revoked)
                {
                    rtRow.Revoked = true;
                    rtRow.RevokedAt = DateTime.UtcNow;
                    rtRow.RevokedReason = reason;
                }
            }
        }

        if ((verifiedSessionId == null || verifiedUserId == null) && !string.IsNullOrWhiteSpace(req?.AccessToken))
        {
            var (jwtUid, jwtSid) = TryValidateAndExtractUidSidFromJwt(req.AccessToken.Trim());
            verifiedSessionId ??= jwtSid;
            verifiedUserId ??= jwtUid;
        }

        if ((verifiedSessionId == null || verifiedUserId == null) && User.Identity?.IsAuthenticated == true)
        {
            var sub = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
            if (Guid.TryParse(sub, out var principalUid))
                verifiedUserId ??= principalUid;
            if (Guid.TryParse(User.FindFirstValue("sid"), out var principalSid))
                verifiedSessionId ??= principalSid;
        }

        Guid? sessionId;
        Guid? userId;
        if (isAdmin || isInternalBroker)
        {
            sessionId = req?.SessionId ?? verifiedSessionId;
            userId = req?.UserId ?? verifiedUserId;
        }
        else
        {
            if (!verifiedUserId.HasValue && !verifiedSessionId.HasValue)
                return Unauthorized(new { error = "Yêu cầu refresh token, access token hợp lệ hoặc phiên đăng nhập để thu hồi phiên." });

            if (req?.UserId.HasValue == true && verifiedUserId.HasValue && req.UserId.Value != verifiedUserId.Value)
                return Unauthorized(new { error = "Không có quyền thu hồi phiên của tài khoản khác." });

            if (req?.SessionId.HasValue == true && verifiedSessionId.HasValue && req.SessionId.Value != verifiedSessionId.Value)
                return Unauthorized(new { error = "Không có quyền thu hồi phiên khác." });

            sessionId = verifiedSessionId;
            userId = verifiedUserId;
        }

        if (req?.RevokeAllUserSessions == true && userId.HasValue)
        {
            await auth.RevokeAllUserSessionsAsync(userId.Value, reason);
            audit.Add("GLOBAL_SSO_LOGOUT_ALL", "AppUser", userId.Value.ToString(), "INFO", $"Thu hồi toàn bộ phiên đăng nhập ({reason}).", userId);
            await db.SaveChangesAsync();
            return Ok(new { ok = true, scope = "all_user_sessions", userId });
        }

        if (sessionId.HasValue)
        {
            await auth.RevokeSessionAndTokensAsync(sessionId.Value, reason);
            audit.Add("GLOBAL_SSO_LOGOUT", "UserSession", sessionId.Value.ToString(), "INFO", $"Đăng xuất tập trung toàn hệ sinh thái ({reason}).", userId);
            await db.SaveChangesAsync();
            return Ok(new { ok = true, scope = "session", sessionId, userId });
        }

        if (userId.HasValue)
        {
            await auth.RevokeAllUserSessionsAsync(userId.Value, reason);
            audit.Add("GLOBAL_SSO_LOGOUT_USER", "AppUser", userId.Value.ToString(), "INFO", $"Đăng xuất tập trung theo tài khoản ({reason}).", userId);
            await db.SaveChangesAsync();
            return Ok(new { ok = true, scope = "user", userId });
        }

        await db.SaveChangesAsync();
        return Ok(new { ok = true, scope = "none" });
    }

    /// <summary>
    /// Kiểm tra tức thì phiên SSO & trạng thái Refresh Token cho toàn bộ 40 app con.
    /// Trả active=false ngay lập tức nếu: đăng xuất ở bất kỳ app nào, phiên bị thu hồi/hết hạn,
    /// refresh token hết hạn hoặc bị chặn, hoặc tài khoản bị khóa/vô hiệu hóa.
    /// </summary>
    [HttpGet("session-status")]
    [AllowAnonymous]
    public async Task<IActionResult> SessionStatus([FromQuery] Guid? sid, [FromQuery] Guid? uid, [FromQuery] string? rth)
    {
        Response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
        var now = DateTime.UtcNow;

        if (uid.HasValue)
        {
            var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == uid.Value);
            if (user == null || !user.IsActive)
                return Ok(new { active = false, reason = "user_disabled" });
            if (user.LockoutEndUtc.HasValue && user.LockoutEndUtc.Value > now)
                return Ok(new { active = false, reason = "user_locked" });
        }

        if (!string.IsNullOrWhiteSpace(rth))
        {
            var normHash = rth.Trim().ToLowerInvariant();
            var specificRt = await db.RefreshTokens.AsNoTracking().FirstOrDefaultAsync(t => t.Token == normHash);
            if (specificRt != null)
            {
                if (specificRt.Revoked)
                    return Ok(new { active = false, reason = "refresh_token_revoked" });
                if (specificRt.ExpiresAt <= now)
                    return Ok(new { active = false, reason = "refresh_token_expired" });
                sid ??= specificRt.SessionId;
            }
        }

        if (sid.HasValue)
        {
            var session = await db.UserSessions.AsNoTracking().FirstOrDefaultAsync(s => s.Id == sid.Value);
            if (session == null || !session.IsActive || session.RevokedAt != null || session.ExpiresAt <= now)
                return Ok(new { active = false, reason = "session_revoked" });

            // Enforce refresh-token liveness for this session: if refresh tokens were issued for this session
            // and ALL of them are now revoked or expired (or none remain valid), block immediately across all 40 apps!
            var sessionTokens = await db.RefreshTokens.AsNoTracking()
                .Where(t => t.SessionId == sid.Value)
                .Select(t => new { t.Revoked, t.ExpiresAt, t.RevokedReason })
                .ToListAsync();
            if (sessionTokens.Count > 0)
            {
                var hasAnyValidRt = sessionTokens.Any(t => !t.Revoked && t.ExpiresAt > now);
                if (!hasAnyValidRt)
                    return Ok(new { active = false, reason = "refresh_token_revoked_or_expired" });
            }
        }
        else if (uid.HasValue)
        {
            var anyActiveSession = await db.UserSessions.AsNoTracking()
                .AnyAsync(s => s.UserId == uid.Value && s.IsActive && s.RevokedAt == null && s.ExpiresAt > now);
            var anyActiveRt = await db.RefreshTokens.AsNoTracking()
                .AnyAsync(t => t.UserId == uid.Value && !t.Revoked && t.ExpiresAt > now);
            if (!anyActiveSession && !anyActiveRt)
                return Ok(new { active = false, reason = "no_active_session" });
        }
        else
        {
            return Ok(new { active = false, reason = "missing_identity" });
        }

        return Ok(new { active = true });
    }

    private bool IsValidInternalBrokerRequest()
    {
        var configured = Environment.GetEnvironmentVariable("SSO_INTERNAL_BROKER_SECRET");
        if (string.IsNullOrWhiteSpace(configured)) return false;
        var provided = Request.Headers["X-Internal-Broker-Secret"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(provided)) return false;
        var expectedBytes = Encoding.UTF8.GetBytes(configured.Trim());
        var providedBytes = Encoding.UTF8.GetBytes(provided.Trim());
        return expectedBytes.Length == providedBytes.Length &&
               CryptographicOperations.FixedTimeEquals(expectedBytes, providedBytes);
    }

    private (Guid? Uid, Guid? Sid) TryValidateAndExtractUidSidFromJwt(string jwt)
    {
        try
        {
            var handler = new JwtSecurityTokenHandler { MapInboundClaims = false };
            var principal = handler.ValidateToken(jwt, new TokenValidationParameters
            {
                ValidateIssuer = false,
                ValidateAudience = false,
                ValidateLifetime = false,
                ValidateIssuerSigningKey = true,
                ValidAlgorithms = [SecurityAlgorithms.RsaSha256],
                IssuerSigningKey = keys.GetSecurityKey()
            }, out _);

            var subVal = principal.FindFirst("sub")?.Value;
            var sidVal = principal.FindFirst("sid")?.Value;
            Guid? uid = Guid.TryParse(subVal, out var g1) ? g1 : null;
            Guid? sid = Guid.TryParse(sidVal, out var g2) ? g2 : null;
            return (uid, sid);
        }
        catch { return (null, null); }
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
    public bool ConsentProfileAndLogin { get; set; }
    public bool ConsentPreferencesAndAiHistory { get; set; }
    public string? PolicyVersion { get; set; }
}

public class EdgeSyncReq
{
    public string? ReturnTo { get; set; }
    public string? PublicOrigin { get; set; }
}

public class HandoffMintReq
{
    public string? RefreshToken { get; set; }
    public string TargetOrigin { get; set; } = "";
}

public class HandoffExchangeReq
{
    public string Ticket { get; set; } = "";
    public string TargetOrigin { get; set; } = "";
}

public class HandoffRevokeReq
{
    public string? RefreshToken { get; set; }
    public string? AccessToken { get; set; }
    public Guid? SessionId { get; set; }
    public Guid? UserId { get; set; }
    public bool RevokeAllUserSessions { get; set; }
    public string? Reason { get; set; }
}
