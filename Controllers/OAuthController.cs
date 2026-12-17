using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniSSO.Data;
using MiniSSO.Domain;
using MiniSSO.Services;

namespace MiniSSO.Controllers;

/// <summary>
/// Luồng OAuth2 / OIDC authorization_code + PKCE S256 thuần React SPA:
/// GET /oauth/authorize -> redirect React /login hoặc /oauth/consent.
/// </summary>
public class OAuthController(AuthService auth, AppDbContext db, AuditService audit) : Controller
{
    private static readonly Dictionary<string, string> ScopeDescriptions = new(StringComparer.OrdinalIgnoreCase)
    {
        ["openid"] = "Xác thực danh tính định danh duy nhất (sub) của bạn",
        ["profile"] = "Đọc họ tên và thông tin hồ sơ cơ bản",
        ["email"] = "Đọc địa chỉ email của tài khoản",
        ["roles"] = "Đọc vai trò và phân quyền của bạn trong tổ chức",
        ["api"] = "Gọi API hệ sinh thái thay mặt bạn"
    };

    private static bool IsProductionEnv() =>
        string.Equals(Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT"), "Production", StringComparison.OrdinalIgnoreCase);

    private async Task<HashSet<string>> GetAllowedEcosystemHostsAsync()
    {
        var hosts = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "vinacore-portal.pages.dev"
        };
        var urls = await db.EcosystemApps.AsNoTracking()
            .Where(a => a.IsActive && !string.IsNullOrEmpty(a.Url))
            .Select(a => a.Url)
            .ToListAsync();
        foreach (var u in urls)
        {
            if (Uri.TryCreate(u, UriKind.Absolute, out var parsed) && !string.IsNullOrWhiteSpace(parsed.Host))
                hosts.Add(parsed.Host);
        }
        var slugs = await db.EcosystemApps.AsNoTracking()
            .Where(a => a.IsActive && !string.IsNullOrEmpty(a.Slug))
            .Select(a => a.Slug)
            .ToListAsync();
        foreach (var slug in slugs)
        {
            var clean = System.Text.RegularExpressions.Regex.Replace(slug.ToLowerInvariant(), @"[^a-z0-9-]", "");
            if (clean.Length > 0) hosts.Add($"vinacore-{clean}.vercel.app");
        }
        var extra = Environment.GetEnvironmentVariable("SSO_ALLOWED_REDIRECT_HOSTS") ?? "";
        foreach (var h in extra.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            hosts.Add(h);
        if (Request?.Host.HasValue == true)
            hosts.Add(Request.Host.Host);
        return hosts;
    }

    public static bool IsAllowedRedirectUri(Client client, string? redirectUri, IReadOnlySet<string>? allowedHosts = null)
    {
        if (string.IsNullOrWhiteSpace(redirectUri)) return false;
        if (client.Redirects.Contains(redirectUri)) return true;
        if (!string.Equals(client.ClientId, "vinacore-fleet-sso", StringComparison.OrdinalIgnoreCase))
            return false;
        if (!Uri.TryCreate(redirectUri, UriKind.Absolute, out var uri)) return false;
        var host = uri.Host.ToLowerInvariant();
        var pathOk = uri.AbsolutePath.Equals("/auth/callback", StringComparison.OrdinalIgnoreCase);
        if (!pathOk) return false;
        if (uri.Scheme == "https" && allowedHosts != null && allowedHosts.Contains(host)) return true;
        if (!IsProductionEnv() && uri.Scheme is "http" or "https" && host is "localhost" or "127.0.0.1") return true;
        return false;
    }

    public static bool IsAllowedPostLogoutUri(string? uriStr, IReadOnlySet<string>? allowedHosts = null)
    {
        if (string.IsNullOrWhiteSpace(uriStr) || !Uri.TryCreate(uriStr, UriKind.Absolute, out var uri)) return false;
        var host = uri.Host.ToLowerInvariant();
        if (uri.Scheme == "https" && allowedHosts != null && allowedHosts.Contains(host)) return true;
        if (!IsProductionEnv() && uri.Scheme is "http" or "https" && host is "localhost" or "127.0.0.1") return true;
        return false;
    }

    [HttpGet("/oauth/authorize")]
    [AllowAnonymous]
    public async Task<IActionResult> Authorize(
        string? response_type,
        string? client_id,
        string? redirect_uri,
        string? scope,
        string? state,
        string? code_challenge,
        string? code_challenge_method,
        string? nonce)
    {
        if (response_type != "code")
            return BadRequest(new { error = "unsupported_response_type" });
        if (string.IsNullOrWhiteSpace(client_id))
            return BadRequest(new { error = "invalid_client" });

        var client = await auth.GetClientAsync(client_id);
        if (client == null || !client.Grants.Contains("authorization_code"))
            return BadRequest(new { error = "invalid_client" });
        if (!IsAllowedRedirectUri(client, redirect_uri, await GetAllowedEcosystemHostsAsync()))
            return BadRequest(new { error = "invalid_redirect_uri" });

        var resolvedScope = AuthService.ResolveAllowedScope(client, scope);
        if (resolvedScope == null)
            return RedirectWithError(redirect_uri!, "invalid_scope", state);

        if (client.RequirePkce)
        {
            if (string.IsNullOrWhiteSpace(code_challenge) || !string.Equals(code_challenge_method, "S256", StringComparison.Ordinal))
                return RedirectWithError(redirect_uri!, "invalid_request", state);
        }

        if (User.Identity?.IsAuthenticated != true)
            return Redirect($"/login?returnUrl={Uri.EscapeDataString(Request.Path + Request.QueryString)}");

        var uidStr = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (!Guid.TryParse(uidStr, out var uid) || !await db.Users.AnyAsync(u => u.Id == uid && u.IsActive))
        {
            await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return Redirect($"/login?returnUrl={Uri.EscapeDataString(Request.Path + Request.QueryString)}");
        }

        // First-party VinaCore Fleet SSO auto-completes without redundant consent click-through
        if (string.Equals(client.ClientId, "vinacore-fleet-sso", StringComparison.OrdinalIgnoreCase))
        {
            var (ok, _, autoRedirectUrl) = await CompleteConsentAsync(
                "allow", client_id, redirect_uri, resolvedScope, state, code_challenge, code_challenge_method, nonce);
            if (ok && !string.IsNullOrWhiteSpace(autoRedirectUrl))
                return Redirect(autoRedirectUrl);
        }

        var qs = System.Web.HttpUtility.ParseQueryString(string.Empty);
        qs["client_id"] = client_id;
        qs["redirect_uri"] = redirect_uri;
        qs["scope"] = resolvedScope;
        if (!string.IsNullOrEmpty(state)) qs["state"] = state;
        if (!string.IsNullOrEmpty(code_challenge)) qs["code_challenge"] = code_challenge;
        if (!string.IsNullOrEmpty(code_challenge_method)) qs["code_challenge_method"] = code_challenge_method;
        if (!string.IsNullOrEmpty(nonce)) qs["nonce"] = nonce;

        return Redirect($"/oauth/consent?{qs}");
    }

    [HttpGet("/api/oauth/consent-info")]
    [Authorize]
    public async Task<IActionResult> ConsentInfo(string? client_id, string? redirect_uri, string? scope)
    {
        if (string.IsNullOrWhiteSpace(client_id) || string.IsNullOrWhiteSpace(redirect_uri))
            return BadRequest(new { error = "invalid_request" });

        var client = await auth.GetClientAsync(client_id);
        if (client == null || !client.Grants.Contains("authorization_code"))
            return BadRequest(new { error = "invalid_client" });
        if (!IsAllowedRedirectUri(client, redirect_uri, await GetAllowedEcosystemHostsAsync()))
            return BadRequest(new { error = "invalid_redirect_uri" });

        var resolvedScope = AuthService.ResolveAllowedScope(client, scope);
        if (resolvedScope == null)
            return BadRequest(new { error = "invalid_scope" });

        var uidStr = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (!Guid.TryParse(uidStr, out var uid))
            return Unauthorized(new { error = "unauthorized" });
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == uid && u.IsActive);
        if (user == null)
            return Unauthorized(new { error = "account_disabled" });

        var requestedScopes = resolvedScope.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var dbScopes = await db.OAuthScopes.AsNoTracking()
            .Where(s => s.IsActive)
            .Select(s => new { s.ScopeName, s.DescriptionVi, s.DisplayNameVi })
            .ToListAsync();
        var dbScopeMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var sc in dbScopes)
        {
            var label = !string.IsNullOrWhiteSpace(sc.DescriptionVi) ? sc.DescriptionVi : sc.DisplayNameVi;
            if (!string.IsNullOrWhiteSpace(label))
                dbScopeMap[sc.ScopeName] = label;
        }

        var scopeItems = requestedScopes
            .Select(s => new
            {
                name = s,
                label = dbScopeMap.TryGetValue(s, out var dbDesc)
                    ? dbDesc
                    : (ScopeDescriptions.TryGetValue(s, out var desc) ? desc : s)
            });

        return Ok(new
        {
            clientId = client.ClientId,
            clientName = client.Name,
            userEmail = user.Email,
            userFullName = user.FullName,
            redirectUri = redirect_uri,
            scope = resolvedScope,
            scopes = scopeItems
        });
    }

    [HttpPost("/api/oauth/consent")]
    [Authorize]
    public async Task<IActionResult> ConsentJson([FromBody] ConsentReq req)
    {
        var (ok, error, redirectUrl) = await CompleteConsentAsync(
            req.Decision, req.ClientId, req.RedirectUri, req.Scope, req.State, req.CodeChallenge, req.CodeChallengeMethod, req.Nonce);
        if (!ok) return BadRequest(new { error });
        return Ok(new { redirectUrl });
    }

    [HttpPost("/oauth/authorize")]
    [Authorize]
    public async Task<IActionResult> ConsentForm(
        [FromForm] string decision,
        [FromForm] string client_id,
        [FromForm] string redirect_uri,
        [FromForm] string? scope,
        [FromForm] string? state,
        [FromForm] string? code_challenge,
        [FromForm] string? code_challenge_method,
        [FromForm] string? nonce)
    {
        var (ok, error, redirectUrl) = await CompleteConsentAsync(
            decision, client_id, redirect_uri, scope, state, code_challenge, code_challenge_method, nonce);
        if (!ok) return BadRequest(new { error });
        return Redirect(redirectUrl!);
    }

    [HttpPost("/oauth/revoke")]
    [AllowAnonymous]
    public async Task<IActionResult> Revoke([FromForm] string token, [FromForm] string client_id, [FromForm] string? client_secret)
    {
        var client = await auth.GetClientAsync(client_id ?? "");
        if (client == null || !AuthService.VerifyClientSecret(client, string.IsNullOrEmpty(client_secret) ? null : client_secret))
            return BadRequest(new { error = "invalid_client" });

        await auth.RevokeRefreshTokenAsync(token ?? "", client.ClientId);
        return Ok(new { ok = true });
    }

    [HttpGet("/oauth/logout")]
    [HttpPost("/oauth/logout")]
    [AllowAnonymous]
    public async Task<IActionResult> OidcLogout(string? post_logout_redirect_uri)
    {
        if (Guid.TryParse(User.FindFirstValue("sid"), out var sid))
        {
            await auth.RevokeSessionAndTokensAsync(sid, "OidcLogout");
            audit.Add("OIDC_LOGOUT", "UserSession", sid.ToString(), "INFO", "Đăng xuất phiên OIDC.");
            await db.SaveChangesAsync();
        }
        await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);

        if (!string.IsNullOrWhiteSpace(post_logout_redirect_uri))
        {
            var clients = await db.Clients.AsNoTracking().Where(c => c.IsActive).ToListAsync();
            var allowedHosts = await GetAllowedEcosystemHostsAsync();
            var allowed = IsAllowedPostLogoutUri(post_logout_redirect_uri, allowedHosts)
                || clients.Any(c => c.PostLogoutRedirects.Contains(post_logout_redirect_uri) || c.Redirects.Contains(post_logout_redirect_uri));
            if (allowed) return Redirect(post_logout_redirect_uri);
        }
        return Redirect("/login");
    }

    private async Task<(bool Ok, string? Error, string? RedirectUrl)> CompleteConsentAsync(
        string? decision,
        string? clientId,
        string? redirectUri,
        string? scope,
        string? state,
        string? codeChallenge,
        string? codeChallengeMethod,
        string? nonce)
    {
        if (string.IsNullOrWhiteSpace(clientId) || string.IsNullOrWhiteSpace(redirectUri))
            return (false, "invalid_request", null);

        var client = await auth.GetClientAsync(clientId);
        if (client == null || !client.Grants.Contains("authorization_code"))
            return (false, "invalid_client", null);
        if (!IsAllowedRedirectUri(client, redirectUri, await GetAllowedEcosystemHostsAsync()))
            return (false, "invalid_redirect_uri", null);

        var resolvedScope = AuthService.ResolveAllowedScope(client, scope);
        if (resolvedScope == null)
            return (false, "invalid_scope", null);

        var sep = redirectUri.Contains('?') ? '&' : '?';
        var stateSuffix = string.IsNullOrEmpty(state) ? "" : $"&state={Uri.EscapeDataString(state)}";
        if (!string.Equals(decision, "allow", StringComparison.OrdinalIgnoreCase))
        {
            audit.Add("OAUTH_CONSENT_DENIED", "Client", client.ClientId, "INFO", "Người dùng từ chối cấp quyền.");
            await db.SaveChangesAsync();
            return (true, null, $"{redirectUri}{sep}error=access_denied{stateSuffix}");
        }

        if (client.RequirePkce && (string.IsNullOrWhiteSpace(codeChallenge) || !string.Equals(codeChallengeMethod, "S256", StringComparison.Ordinal)))
            return (false, "code_challenge_s256_required", null);

        var uidStr = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (!Guid.TryParse(uidStr, out var uid))
            return (false, "unauthorized", null);

        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == uid && u.IsActive);
        if (user == null)
            return (false, "account_disabled", null);

        Guid? sessionId = Guid.TryParse(User.FindFirstValue("sid"), out var sid) ? sid : null;
        var code = await auth.CreateAuthCodeAsync(client.ClientId, uid, redirectUri, resolvedScope, codeChallenge, codeChallengeMethod, sessionId, nonce);
        audit.Add("OAUTH_CONSENT_GRANTED", "Client", client.ClientId, "INFO", $"Cấp code cho scope: {resolvedScope}.", uid, user.Email);
        await db.SaveChangesAsync();

        return (true, null, $"{redirectUri}{sep}code={Uri.EscapeDataString(code)}{stateSuffix}");
    }

    private RedirectResult RedirectWithError(string redirectUri, string error, string? state)
    {
        var sep = redirectUri.Contains('?') ? '&' : '?';
        var stateSuffix = string.IsNullOrEmpty(state) ? "" : $"&state={Uri.EscapeDataString(state)}";
        return Redirect($"{redirectUri}{sep}error={Uri.EscapeDataString(error)}{stateSuffix}");
    }
}

public class ConsentReq
{
    public string Decision { get; set; } = "deny";
    public string ClientId { get; set; } = "";
    public string RedirectUri { get; set; } = "";
    public string? Scope { get; set; }
    public string? State { get; set; }
    public string? CodeChallenge { get; set; }
    public string? CodeChallengeMethod { get; set; }
    public string? Nonce { get; set; }
}
