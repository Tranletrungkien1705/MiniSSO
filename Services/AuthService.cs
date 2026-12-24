using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using MiniSSO.Data;
using MiniSSO.Domain;

namespace MiniSSO.Services;

public sealed record TokenResult(bool Ok, string? Error, string? AccessToken = null, string? IdToken = null,
    string? RefreshToken = null, int ExpiresIn = 0, string? Scope = null);

public sealed record LoginCheckResult(bool Ok, string ErrorCode, string Message, AppUser? User = null);

public sealed class AuthService(AppDbContext db, TokenService tokens, SigningKeyStore keys, AuditService audit)
{
    private const int MaxFailedAttempts = 5;
    private const string SampleClientSecret = "service-secret-demo"; // khóa mẫu của Seeder, công khai trong mã nguồn
    private static readonly TimeSpan LockoutDuration = TimeSpan.FromMinutes(15);

    public async Task<AppUser?> ValidateUserAsync(string email, string password)
    {
        var res = await ValidateUserWithLockoutAsync(email, password, null);
        return res.User;
    }

    public async Task<LoginCheckResult> ValidateUserWithLockoutAsync(string email, string password, string? ip)
    {
        var norm = (email ?? "").Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(norm) || string.IsNullOrEmpty(password))
            return new(false, "invalid_credentials", "Vui lòng nhập đầy đủ email và mật khẩu.");

        var u = await db.Users.FirstOrDefaultAsync(x => x.Email.ToLower() == norm);
        if (u == null)
        {
            audit.Add("LOGIN_FAILED", "User", norm, "WARN", "Tài khoản không tồn tại.", ipAddress: ip);
            await db.SaveChangesAsync();
            return new(false, "invalid_credentials", "Email hoặc mật khẩu không đúng.");
        }

        if (!u.IsActive)
        {
            audit.Add("LOGIN_BLOCKED_INACTIVE", "User", u.Id.ToString(), "WARN", "Tài khoản đã bị vô hiệu hóa.", u.Id, u.Email, ip);
            await db.SaveChangesAsync();
            return new(false, "account_disabled", "Tài khoản đã bị khóa hoặc ngừng hoạt động.");
        }

        if (u.LockoutEndUtc.HasValue && u.LockoutEndUtc.Value > DateTime.UtcNow)
        {
            audit.Add("LOGIN_BLOCKED_LOCKED", "User", u.Id.ToString(), "WARN", "Đang bị tạm khóa do nhập sai nhiều lần.", u.Id, u.Email, ip);
            await db.SaveChangesAsync();
            return new(false, "account_locked", "Tài khoản đang bị tạm khóa do nhập sai mật khẩu quá số lần quy định. Vui lòng thử lại sau.");
        }

        if (!PasswordHasher.Verify(password, u.PasswordHash))
        {
            if (u.LockoutEndUtc.HasValue) { u.FailedLoginCount = 0; u.LockoutEndUtc = null; } // hết hạn khóa thì đếm lại từ đầu
            u.FailedLoginCount++;
            if (u.FailedLoginCount >= MaxFailedAttempts)
            {
                u.LockoutEndUtc = DateTime.UtcNow.Add(LockoutDuration);
                audit.Add("ACCOUNT_LOCKED_BRUTEFORCE", "User", u.Id.ToString(), "CRITICAL",
                    $"Tạm khóa {LockoutDuration.TotalMinutes} phút sau {u.FailedLoginCount} lần sai mật khẩu.", u.Id, u.Email, ip);
            }
            else
            {
                audit.Add("LOGIN_FAILED", "User", u.Id.ToString(), "WARN",
                    $"Sai mật khẩu (lần {u.FailedLoginCount}/{MaxFailedAttempts}).", u.Id, u.Email, ip);
            }
            await db.SaveChangesAsync();
            return new(false, "invalid_credentials", "Email hoặc mật khẩu không đúng.");
        }

        if (PasswordHasher.IsBlockedSample(password))
        {
            audit.Add("LOGIN_BLOCKED_SAMPLE_PASSWORD", "User", u.Id.ToString(), "CRITICAL", "Mật khẩu đúng nhưng là mật khẩu mẫu công khai. Cần đặt lại mật khẩu.", u.Id, u.Email, ip);
            await db.SaveChangesAsync();
            return new(false, "sample_password", "Tài khoản còn dùng mật khẩu mẫu nên đã bị chặn. Nhờ quản trị đặt lại mật khẩu.");
        }

        u.FailedLoginCount = 0;
        u.LockoutEndUtc = null;
        u.LastLoginAt = DateTime.UtcNow;
        if (!string.IsNullOrEmpty(ip)) u.LastLoginIp = ip;
        await db.SaveChangesAsync();
        return new(true, "ok", "OK", u);
    }

    public Task<Client?> GetClientAsync(string clientId) =>
        db.Clients.FirstOrDefaultAsync(c => c.ClientId == clientId && c.IsActive);

    public static bool VerifyClientSecret(Client c, string? secret) =>
        string.IsNullOrEmpty(c.ClientSecretHash) || (secret != null && PasswordHasher.Verify(secret, c.ClientSecretHash));

    public static string? ResolveAllowedScope(Client client, string? requestedScope)
    {
        if (string.IsNullOrWhiteSpace(requestedScope))
            return string.Join(' ', client.Scopes);

        var requested = requestedScope.Split(new[] { ' ', ',' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var allowed = new HashSet<string>(client.Scopes, StringComparer.Ordinal);
        if (requested.Any(s => !allowed.Contains(s)))
            return null;

        return string.Join(' ', requested.Distinct(StringComparer.Ordinal));
    }

    public async Task<string> CreateAuthCodeAsync(
        string clientId,
        Guid userId,
        string redirectUri,
        string scope,
        string? challenge,
        string? method,
        Guid? sessionId = null,
        string? nonce = null)
    {
        var rawCode = TokenService.NewOpaque();
        var codeHash = TokenService.Sha256Hex(rawCode);
        db.AuthCodes.Add(new AuthCode
        {
            Code = codeHash,
            ClientId = clientId,
            UserId = userId,
            RedirectUri = redirectUri,
            Scope = scope,
            CodeChallenge = challenge,
            CodeChallengeMethod = method,
            SessionId = sessionId,
            Nonce = nonce,
            ExpiresAt = DateTime.UtcNow.AddMinutes(5)
        });
        await db.SaveChangesAsync();
        return rawCode;
    }

    /// <summary>Xử lý /oauth/token theo grant_type.</summary>
    public async Task<TokenResult> TokenAsync(IFormCollection f, string issuer)
    {
        await keys.EnsureLoadedAsync(db);
        var grant = f["grant_type"].ToString();
        var clientId = f["client_id"].ToString();
        var secret = f["client_secret"].ToString();
        var client = await GetClientAsync(clientId);
        if (client == null) return new(false, "invalid_client");
        if (!VerifyClientSecret(client, string.IsNullOrEmpty(secret) ? null : secret)) return new(false, "invalid_client");
        if (!client.Grants.Contains(grant)) return new(false, "unauthorized_client");
        // shortcut: chỉ chặn khóa mẫu ở client_credentials vì vài app còn đăng nhập bằng mật khẩu qua khóa này; chặn hẳn khi mọi app đã có SSO_CLIENT_SECRET riêng.
        if (grant == "client_credentials" && FleetHosts.IsProduction && PasswordHasher.Normalize(secret) == SampleClientSecret)
        {
            audit.Add("TOKEN_BLOCKED_SAMPLE_SECRET", "Client", client.ClientId, "CRITICAL", "Khóa client là khóa mẫu công khai. Cần đổi khóa và SSO_CLIENT_SECRET của các app.");
            await db.SaveChangesAsync();
            return new(false, "invalid_client");
        }

        return grant switch
        {
            "authorization_code" => await AuthCodeGrant(f, client, issuer),
            "refresh_token" => await RefreshGrant(f, client, issuer),
            "password" => await PasswordGrant(f, client, issuer),
            "client_credentials" when string.IsNullOrEmpty(client.ClientSecretHash) => new(false, "unauthorized_client"),
            "client_credentials" => ClientCredsGrant(client, issuer),
            _ => new(false, "unsupported_grant_type")
        };
    }

    private async Task<TokenResult> AuthCodeGrant(IFormCollection f, Client client, string issuer)
    {
        var rawCode = f["code"].ToString();
        if (string.IsNullOrWhiteSpace(rawCode)) return new(false, "invalid_grant");

        var codeHash = TokenService.Sha256Hex(rawCode);
        var ac = await db.AuthCodes.FirstOrDefaultAsync(x => x.Code == codeHash);
        if (ac == null) return new(false, "invalid_grant");

        // Phát hiện tái sử dụng authorization code -> thu hồi toàn bộ phiên/refresh token liên quan (RFC 6749 §4.1.2)
        if (ac.Consumed)
        {
            if (ac.SessionId.HasValue)
            {
                await RevokeSessionAndTokensAsync(ac.SessionId.Value, "AuthCodeReuseDetected");
            }
            audit.Add("AUTH_CODE_REUSE_DETECTED", "AuthCode", ac.Id.ToString(), "CRITICAL",
                $"Authorization code đã sử dụng bị gửi lại cho client {client.ClientId}.", ac.UserId);
            await db.SaveChangesAsync();
            return new(false, "invalid_grant");
        }

        if (ac.ExpiresAt < DateTime.UtcNow || ac.ClientId != client.ClientId) return new(false, "invalid_grant");
        if (ac.RedirectUri != f["redirect_uri"].ToString()) return new(false, "invalid_grant");

        if (client.RequirePkce || ac.CodeChallenge != null)
        {
            var verifier = f["code_verifier"].ToString();
            if (string.IsNullOrEmpty(ac.CodeChallenge) || string.IsNullOrEmpty(verifier) ||
                !VerifyPkce(verifier, ac.CodeChallenge, ac.CodeChallengeMethod))
                return new(false, "invalid_grant");
        }

        ac.Consumed = true;
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == ac.UserId && u.IsActive);
        if (user == null)
        {
            audit.Add("TOKEN_BLOCKED_INACTIVE_USER", "User", ac.UserId.ToString(), "WARN",
                "Từ chối đổi AuthCode vì người dùng đã bị khóa.", ac.UserId);
            await db.SaveChangesAsync();
            return new(false, "invalid_grant");
        }

        if (ac.SessionId.HasValue)
        {
            var session = await db.UserSessions.FirstOrDefaultAsync(s => s.Id == ac.SessionId.Value);
            if (session != null && !session.IsActive)
            {
                await db.SaveChangesAsync();
                return new(false, "invalid_grant");
            }
        }

        await db.SaveChangesAsync();
        var scopes = ac.Scope.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return await IssueAsync(user, client, ac.Scope, issuer, includeId: scopes.Contains("openid"),
            familyId: Guid.NewGuid(), sessionId: ac.SessionId, nonce: ac.Nonce);
    }

    private async Task<TokenResult> RefreshGrant(IFormCollection f, Client client, string issuer)
    {
        var rawRt = f["refresh_token"].ToString();
        if (string.IsNullOrWhiteSpace(rawRt)) return new(false, "invalid_grant");

        var rtHash = TokenService.Sha256Hex(rawRt);
        var row = await db.RefreshTokens.FirstOrDefaultAsync(x => x.Token == rtHash);
        if (row == null) return new(false, "invalid_grant");

        // Phát hiện Refresh Token Reuse Attack (RFC 9700): token đã thu hồi bị dùng lại -> thu hồi cả Family & Session
        if (row.Revoked)
        {
            var familyTokens = await db.RefreshTokens
                .Where(t => t.FamilyId == row.FamilyId && !t.Revoked)
                .ToListAsync();
            foreach (var ft in familyTokens)
            {
                ft.Revoked = true;
                ft.RevokedAt = DateTime.UtcNow;
                ft.RevokedReason = "ReuseDetected";
            }
            if (row.SessionId.HasValue)
                await RevokeSessionAndTokensAsync(row.SessionId.Value, "RefreshTokenReuseDetected");

            audit.Add("REFRESH_TOKEN_REUSE_DETECTED", "RefreshToken", row.Id.ToString(), "CRITICAL",
                $"Phát hiện dùng lại refresh token đã thu hồi (Family {row.FamilyId}, Client {client.ClientId}).", row.UserId);
            await db.SaveChangesAsync();
            return new(false, "invalid_grant");
        }

        if (row.ExpiresAt < DateTime.UtcNow || row.ClientId != client.ClientId)
            return new(false, "invalid_grant");

        row.Revoked = true;
        row.RevokedAt = DateTime.UtcNow;
        row.RevokedReason = "Rotated";

        if (row.SessionId.HasValue)
        {
            var session = await db.UserSessions.FirstOrDefaultAsync(s => s.Id == row.SessionId.Value);
            if (session != null && (!session.IsActive || session.ExpiresAt < DateTime.UtcNow))
            {
                row.RevokedReason = "SessionRevoked";
                await db.SaveChangesAsync();
                return new(false, "invalid_grant");
            }
            if (session != null) session.LastActivityAt = DateTime.UtcNow;
        }

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == row.UserId && u.IsActive);
        if (user == null)
        {
            row.RevokedReason = "UserInactive";
            audit.Add("REFRESH_BLOCKED_INACTIVE_USER", "User", row.UserId.ToString(), "WARN",
                "Từ chối làm mới token vì tài khoản đã bị vô hiệu hóa.", row.UserId);
            await db.SaveChangesAsync();
            return new(false, "invalid_grant");
        }

        await db.SaveChangesAsync();
        var scopes = row.Scope.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return await IssueAsync(user, client, row.Scope, issuer, includeId: scopes.Contains("openid"),
            familyId: row.FamilyId == Guid.Empty ? Guid.NewGuid() : row.FamilyId, sessionId: row.SessionId);
    }

    private async Task<TokenResult> PasswordGrant(IFormCollection f, Client client, string issuer)
    {
        var user = await ValidateUserAsync(f["username"].ToString(), f["password"].ToString());
        if (user == null) return new(false, "invalid_grant");
        // Grant này không có bước nhập mã 2 lớp nên không được cấp token cho tài khoản đã bật MFA.
        if (await db.UserMfaSettings.AsNoTracking().AnyAsync(m => m.UserId == user.Id && m.IsEnabled)) return new(false, "mfa_required");

        var scope = ResolveAllowedScope(client, f["scope"].ToString());
        if (scope == null) return new(false, "invalid_scope");

        var scopes = scope.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return await IssueAsync(user, client, scope, issuer, includeId: scopes.Contains("openid"),
            familyId: Guid.NewGuid(), sessionId: null);
    }

    private static int ResolveClientAccessTtlMinutes(Client client) =>
        client.AccessTokenTtlMinutes > 0 ? client.AccessTokenTtlMinutes : TokenService.DefaultClientAccessMinutes;

    private TokenResult ClientCredsGrant(Client client, string issuer)
    {
        var ttlMinutes = ResolveClientAccessTtlMinutes(client);
        var scope = string.Join(' ', client.Scopes);
        var svcUser = new AppUser { Id = Guid.Empty, Email = client.ClientId, FullName = client.Name, Roles = "service" };
        var access = tokens.IssueAccessToken(svcUser, issuer, client.ClientId, scope, ttlMinutes: ttlMinutes);
        return new(true, null, access, null, null, ttlMinutes * 60, scope);
    }

    private async Task<TokenResult> IssueAsync(
        AppUser user,
        Client client,
        string scope,
        string issuer,
        bool includeId,
        Guid familyId,
        Guid? sessionId,
        string? nonce = null)
    {
        // Mọi grant có người dùng (code, refresh, password) đều đi qua đây.
        if (user.IsPendingTenant)
        {
            audit.Add("TOKEN_BLOCKED_PENDING_TENANT", "User", user.Id.ToString(), "WARN", $"Từ chối cấp token cho {client.ClientId}: tài khoản chưa được gán tổ chức.", user.Id, user.Email);
            await db.SaveChangesAsync();
            return new(false, "invalid_grant");
        }
        var ttlMinutes = ResolveClientAccessTtlMinutes(client);
        var access = tokens.IssueAccessToken(user, issuer, client.ClientId, scope, sessionId, ttlMinutes);
        var id = includeId ? tokens.IssueIdToken(user, issuer, client.ClientId, nonce, sessionId, ttlMinutes) : null;
        string? rawRefresh = null;
        if (client.Grants.Contains("refresh_token"))
        {
            rawRefresh = TokenService.NewOpaque();
            db.RefreshTokens.Add(new RefreshToken
            {
                Token = TokenService.Sha256Hex(rawRefresh),
                TokenPrefix = rawRefresh.Length >= 8 ? rawRefresh[..8] : rawRefresh,
                UserId = user.Id,
                ClientId = client.ClientId,
                Scope = scope,
                FamilyId = familyId,
                SessionId = sessionId,
                CreatedAt = DateTime.UtcNow,
                ExpiresAt = DateTime.UtcNow.AddDays(TokenService.RefreshDays)
            });
            await db.SaveChangesAsync();
        }
        return new(true, null, access, id, rawRefresh, ttlMinutes * 60, scope);
    }

    public async Task RevokeSessionAndTokensAsync(Guid sessionId, string reason)
    {
        var now = DateTime.UtcNow;
        var session = await db.UserSessions.FirstOrDefaultAsync(s => s.Id == sessionId);
        if (session != null && session.IsActive)
        {
            session.IsActive = false;
            session.RevokedAt = now;
            session.RevokedReason = reason;
        }
        var tokensToRevoke = await db.RefreshTokens
            .AsTracking() // vinacore:tracked-write
            .Where(t => t.SessionId == sessionId && !t.Revoked)
            .ToListAsync();
        foreach (var t in tokensToRevoke)
        {
            t.Revoked = true;
            t.RevokedAt = now;
            t.RevokedReason = reason;
        }
    }

    public async Task RevokeAllUserSessionsAsync(Guid userId, string reason)
    {
        var now = DateTime.UtcNow;
        var sessions = await db.UserSessions
            .AsTracking() // vinacore:tracked-write
            .Where(s => s.UserId == userId && s.IsActive)
            .ToListAsync();
        foreach (var s in sessions)
        {
            s.IsActive = false;
            s.RevokedAt = now;
            s.RevokedReason = reason;
        }
        var tokensToRevoke = await db.RefreshTokens
            .AsTracking() // vinacore:tracked-write
            .Where(t => t.UserId == userId && !t.Revoked)
            .ToListAsync();
        foreach (var t in tokensToRevoke)
        {
            t.Revoked = true;
            t.RevokedAt = now;
            t.RevokedReason = reason;
        }
    }

    public async Task<bool> RevokeRefreshTokenAsync(string rawToken, string clientId, string reason = "ClientRevoked")
    {
        if (string.IsNullOrWhiteSpace(rawToken)) return false;
        var hash = TokenService.Sha256Hex(rawToken);
        var rt = await db.RefreshTokens.FirstOrDefaultAsync(t => t.Token == hash && (string.IsNullOrEmpty(clientId) || t.ClientId == clientId));
        if (rt == null) return false;
        if (rt.SessionId.HasValue)
        {
            // Cascade global revocation: killing any refresh token of a session kills the entire SSO session + all apps' tokens!
            await RevokeSessionAndTokensAsync(rt.SessionId.Value, reason);
        }
        else if (!rt.Revoked)
        {
            rt.Revoked = true;
            rt.RevokedAt = DateTime.UtcNow;
            rt.RevokedReason = reason;
        }
        await db.SaveChangesAsync();
        return true;
    }

    /// <summary>Đối chiếu danh tính trong cookie/JWT với DB: từ chối khi tài khoản khóa hoặc phiên bị thu hồi, đồng bộ email/tenant/vai trò hiện tại.</summary>
    public static async Task<string?> SyncPrincipalAsync(AppDbContext db, ClaimsPrincipal? principal)
    {
        if (principal?.Identity is not ClaimsIdentity id) return "invalid_principal";
        if (!Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier) ?? principal.FindFirstValue("sub"), out var uid) || uid == Guid.Empty) return null;
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == uid && u.IsActive);
        if (user == null) return "user_inactive";
        if (Guid.TryParse(principal.FindFirstValue("sid"), out var sid) && sid != Guid.Empty
            && !await db.UserSessions.AsNoTracking().AnyAsync(s => s.Id == sid && s.IsActive && s.ExpiresAt > DateTime.UtcNow))
            return "session_revoked";

        foreach (var c in id.Claims.Where(c => c.Type is "email" or "tenant" || c.Type == id.RoleClaimType).ToList()) id.RemoveClaim(c);
        id.AddClaim(new Claim("email", user.Email));
        if (!string.IsNullOrWhiteSpace(user.Tenant)) id.AddClaim(new Claim("tenant", user.Tenant));
        foreach (var r in user.RoleList) id.AddClaim(new Claim(id.RoleClaimType, r));
        return null;
    }

    private static bool VerifyPkce(string verifier, string challenge, string? method)
    {
        // Ép chuẩn S256 (từ chối plain yếu)
        if (!string.Equals(method, "S256", StringComparison.Ordinal))
            return false;

        var hash = SHA256.HashData(Encoding.ASCII.GetBytes(verifier));
        var computed = SigningKeyStore.Base64Url(hash);
        return CryptographicOperations.FixedTimeEquals(
            Encoding.ASCII.GetBytes(computed),
            Encoding.ASCII.GetBytes(challenge));
    }
}
