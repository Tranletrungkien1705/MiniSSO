using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using MiniSSO.Data;
using MiniSSO.Domain;

namespace MiniSSO.Services;

/// <summary>Giữ khóa RSA ký JWT (nạp/tạo từ DB 1 lần) — an toàn khi seed chạy nền.</summary>
public sealed class SigningKeyStore
{
    private readonly SemaphoreSlim _initLock = new(1, 1);
    private volatile bool _loaded;

    public RSA Rsa { get; private set; } = RSA.Create(2048);
    public string Kid { get; private set; } = "boot";
    /// <summary>Khóa riêng của MiniSSO cho phiên tài khoản chưa gán tổ chức (sso-hot.mjs ký): app khác chỉ có JWKS nên không nhận được phiên này.</summary>
    public SymmetricSecurityKey SelfKey { get; private set; } = new(RandomNumberGenerator.GetBytes(32));

    public async Task EnsureLoadedAsync(AppDbContext db, CancellationToken ct = default)
    {
        if (_loaded) return;
        await _initLock.WaitAsync(ct);
        try
        {
            if (_loaded) return;
            Task<SigningKey?> Current() => db.SigningKeys.Where(k => k.IsActive).OrderBy(k => k.Id).FirstOrDefaultAsync(ct); // cùng thứ tự với sso-hot.mjs
            var rec = await Current();
            // Hai tiến trình cùng khởi động trên DB trống phải ra một khóa, nếu không token của bên này bị bên kia từ chối.
            await using var createLock = rec != null ? null : await VinaCore.Core.Data.VinaSafeMigrator.LockStartupAsync(db.Database.GetConnectionString() ?? "", "minisso-signing-key", ct);
            if (createLock != null) rec = await Current();
            if (rec == null)
            {
                using var rsa = RSA.Create(2048);
                var kid = Guid.NewGuid().ToString("N")[..12];
                rec = new SigningKey { Kid = kid, PrivateKeyPkcs8 = Convert.ToBase64String(rsa.ExportPkcs8PrivateKey()) };
                db.SigningKeys.Add(rec);
                await db.SaveChangesAsync(ct);
            }
            var loaded = RSA.Create();
            loaded.ImportPkcs8PrivateKey(Convert.FromBase64String(rec.PrivateKeyPkcs8), out _);
            Rsa = loaded;
            Kid = rec.Kid;
            SelfKey = new(SHA256.HashData(Encoding.UTF8.GetBytes(rec.PrivateKeyPkcs8 + "|minisso-self")));
            _loaded = true;
        }
        finally
        {
            _initLock.Release();
        }
    }

    public object Jwk()
    {
        var p = Rsa.ExportParameters(false);
        return new
        {
            kty = "RSA",
            use = "sig",
            alg = "RS256",
            kid = Kid,
            n = Base64Url(p.Modulus!),
            e = Base64Url(p.Exponent!)
        };
    }

    public RsaSecurityKey GetSecurityKey() => new(Rsa) { KeyId = Kid };

    public static string Base64Url(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}

public sealed class TokenService(SigningKeyStore keys, AppDbContext db)
{
    public const int AccessMinutes = 4320, DefaultClientAccessMinutes = 480, RefreshDays = 30; // 72 giờ (3 ngày) SPA Access Token, mặc định 480 phút cho OAuth Client + 30 ngày Refresh Token

    private List<string> ResolveAppAccess(AppUser u)
    {
        if (u.RoleList.Any(r => r.Equals("Admin", StringComparison.OrdinalIgnoreCase) || r.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase)))
            return ["ALL"];
        try
        {
            return db.UserAppGrants.AsNoTracking()
                .Where(g => g.UserId == u.Id && g.IsActive)
                .Select(g => g.AppCode)
                .Distinct()
                .ToList();
        }
        catch
        {
            return [];
        }
    }

    private SigningCredentials Creds() =>
        new(keys.GetSecurityKey(), SecurityAlgorithms.RsaSha256);

    public static string? ResolvePictureUrl(string? avatarUrl, string? issuer)
    {
        if (string.IsNullOrWhiteSpace(avatarUrl)) return null;
        var trimmed = avatarUrl.Trim();
        if (trimmed.StartsWith('/'))
        {
            var baseUrl = (issuer ?? "").TrimEnd('/');
            return string.IsNullOrEmpty(baseUrl) ? trimmed : $"{baseUrl}{trimmed}";
        }
        return trimmed;
    }

    public string IssueAccessToken(AppUser u, string issuer, string audience, string scope, Guid? sessionId = null, int? ttlMinutes = null)
    {
        if (u.IsPendingTenant) throw new InvalidOperationException("Tài khoản chưa được gán tổ chức.");
        var claims = new List<Claim>
        {
            new("sub", u.Id.ToString()),
            new("email", u.Email),
            new("name", u.FullName),
            new("scope", scope),
            new("client_id", audience)
        };
        var picture = ResolvePictureUrl(u.AvatarUrl, issuer);
        if (!string.IsNullOrWhiteSpace(picture)) claims.Add(new Claim("picture", picture));
        if (sessionId.HasValue) claims.Add(new Claim("sid", sessionId.Value.ToString()));
        if (!string.IsNullOrEmpty(u.Tenant)) claims.Add(new Claim("tenant", u.Tenant));
        foreach (var r in u.RoleList)
        {
            claims.Add(new Claim("role", r));
        }
        foreach (var appCode in ResolveAppAccess(u))
        {
            claims.Add(new Claim("app_access", appCode));
        }
        var effectiveMinutes = ttlMinutes.HasValue
            ? (ttlMinutes.Value > 0 ? ttlMinutes.Value : DefaultClientAccessMinutes)
            : AccessMinutes;
        return Write(issuer, audience, claims, DateTime.UtcNow.AddMinutes(effectiveMinutes));
    }

    public string IssueIdToken(AppUser u, string issuer, string clientId, string? nonce = null, Guid? sessionId = null, int? ttlMinutes = null)
    {
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var claims = new List<Claim>
        {
            new("sub", u.Id.ToString()),
            new("email", u.Email),
            new("name", u.FullName),
            new("email_verified", u.EmailVerified ? "true" : "false"),
            new("auth_time", now.ToString(), ClaimValueTypes.Integer64)
        };
        var picture = ResolvePictureUrl(u.AvatarUrl, issuer);
        if (!string.IsNullOrWhiteSpace(picture)) claims.Add(new Claim("picture", picture));
        if (!string.IsNullOrWhiteSpace(nonce)) claims.Add(new Claim("nonce", nonce));
        if (sessionId.HasValue) claims.Add(new Claim("sid", sessionId.Value.ToString()));
        if (!string.IsNullOrEmpty(u.Tenant)) claims.Add(new Claim("tenant", u.Tenant));
        foreach (var r in u.RoleList) claims.Add(new Claim("role", r));
        foreach (var appCode in ResolveAppAccess(u)) claims.Add(new Claim("app_access", appCode));
        var effectiveMinutes = ttlMinutes.HasValue
            ? (ttlMinutes.Value > 0 ? ttlMinutes.Value : DefaultClientAccessMinutes)
            : AccessMinutes;
        return Write(issuer, clientId, claims, DateTime.UtcNow.AddMinutes(effectiveMinutes));
    }

    private string Write(string issuer, string audience, List<Claim> claims, DateTime exp)
    {
        var now = DateTime.UtcNow;
        var jwt = new JwtSecurityToken(issuer, audience, claims, now, exp, Creds());
        jwt.Payload["iat"] = new DateTimeOffset(now).ToUnixTimeSeconds();
        jwt.Payload["jti"] = Guid.NewGuid().ToString("N");
        return new JwtSecurityTokenHandler().WriteToken(jwt);
    }

    public static string NewOpaque() =>
        SigningKeyStore.Base64Url(RandomNumberGenerator.GetBytes(32));

    public static string Sha256Hex(string raw)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(raw ?? ""));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }
}
