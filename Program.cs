using System.IdentityModel.Tokens.Jwt;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using MiniSSO.Data;
using MiniSSO.Services;
using Serilog;
using VinaCore.Core;
using VinaCore.Core.Copilot;

AppContext.SetSwitch("Npgsql.EnableLegacyTimestampBehavior", true);
FleetObs.ConfigureLogger("minisso");
var builder = WebApplication.CreateBuilder(args);
// Thiếu biến này thì ASP.NET chạy Production, nhưng Seeder lại tưởng là dev và dùng mật khẩu mẫu: ghi lại giá trị thật.
Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", builder.Environment.EnvironmentName);
builder.Host.UseSerilog();
builder.WebHost.UseUrls($"http://0.0.0.0:{Environment.GetEnvironmentVariable("PORT") ?? "8080"}");

static string ResolveConn(IConfiguration cfg) =>
    Environment.GetEnvironmentVariable("CONNECTION_STRING")
    ?? cfg.GetConnectionString("DefaultConnection")
    ?? "Data Source=minisso.db";

builder.Services.AddDbContext<AppDbContext>((sp, o) =>
{
    var conn = ResolveConn(sp.GetRequiredService<IConfiguration>());
    if (DbUtil.IsPostgres(conn)) o.UseNpgsql(DbUtil.ToNpgsql(conn));
    else o.UseSqlite(conn);
});

builder.Services.AddHttpContextAccessor();
builder.Services.AddMemoryCache();
builder.Services.AddHttpClient("PortalHealth", c =>
{
    c.Timeout = TimeSpan.FromSeconds(10);
    c.DefaultRequestHeaders.UserAgent.ParseAdd("VinaCore-PortalHealth/1.3");
});
builder.Services.AddHttpClient("AutoTranslate", c =>
{
    c.Timeout = TimeSpan.FromSeconds(30);
    c.DefaultRequestHeaders.UserAgent.ParseAdd("VinaCore-MiniSSO-AutoTranslate/1.0");
});
builder.Services.AddSingleton<AutoTranslateService>();
builder.Services.AddSingleton<SigningKeyStore>();
builder.Services.AddSingleton<SeedHostedService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<SeedHostedService>());
builder.Services.AddScoped<TokenService>();
builder.Services.AddScoped<AuditService>();
builder.Services.AddScoped<ScopeService>();
builder.Services.AddScoped<AuthService>();
builder.Services.AddScoped<ISsoExportService, SsoExportService>();

builder.Services.AddSingleton<DbDataProtectionKeyRepository>();
builder.Services.AddDataProtection().SetApplicationName("VinaCore-MiniSSO");
builder.Services.AddOptions<KeyManagementOptions>()
    .Configure<DbDataProtectionKeyRepository>((opts, repo) => { opts.XmlRepository = repo; });

builder.Services.AddAuthentication(options =>
{
    options.DefaultScheme = "SmartAuth";
    options.DefaultChallengeScheme = "SmartAuth";
})
.AddPolicyScheme("SmartAuth", "Cookie or Bearer JWT", options =>
{
    options.ForwardDefaultSelector = ctx =>
    {
        var authHeader = ctx.Request.Headers.Authorization.ToString();
        if (authHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            return JwtBearerDefaults.AuthenticationScheme;
        if (ctx.Request.Cookies.ContainsKey("vc_sso_session"))
            return JwtBearerDefaults.AuthenticationScheme;
        return CookieAuthenticationDefaults.AuthenticationScheme;
    };
})
.AddCookie(o =>
{
    o.LoginPath = "/login";
    o.Cookie.Name = "minisso.sid";
    o.Cookie.HttpOnly = true;
    o.Cookie.SameSite = SameSiteMode.Lax;
    o.Cookie.MaxAge = TimeSpan.FromDays(30);
    o.ExpireTimeSpan = TimeSpan.FromDays(30);
    o.SlidingExpiration = true;
    o.Events = new CookieAuthenticationEvents
    {
        OnRedirectToLogin = ctx =>
        {
            if (ctx.Request.Path.StartsWithSegments("/api"))
            {
                ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
                return Task.CompletedTask;
            }
            ctx.Response.Redirect(ctx.RedirectUri);
            return Task.CompletedTask;
        },
        OnRedirectToAccessDenied = ctx =>
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            return Task.CompletedTask;
        }
    };
})
.AddJwtBearer();

builder.Services.AddSingleton<IConfigureOptions<JwtBearerOptions>, ConfigureJwtBearerOptions>();
builder.Services.AddAuthorization();
builder.Services.AddFleetObs();
builder.Services.AddCors(o =>
{
    o.AddPolicy("RenderFleet", p => p
        .SetIsOriginAllowed(origin =>
        {
            if (string.IsNullOrWhiteSpace(origin)) return false;
            if (!Uri.TryCreate(origin, UriKind.Absolute, out var u)) return false;
            var host = u.Host.ToLowerInvariant();
            if (host is "localhost" or "127.0.0.1") return true;
            if (host.EndsWith(".onrender.com") || host.EndsWith(".pages.dev") || host.EndsWith(".github.io") || host.EndsWith(".vercel.app")) return true;
            var extra = Environment.GetEnvironmentVariable("CORS_ORIGINS");
            if (!string.IsNullOrWhiteSpace(extra))
            {
                foreach (var item in extra.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                    if (string.Equals(item, origin, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        })
        .AllowAnyHeader()
        .AllowAnyMethod()
        .AllowCredentials());

    o.AddPolicy("PublicI18n", p => p
        .AllowAnyOrigin()
        .AllowAnyHeader()
        .AllowAnyMethod());
});

builder.Services.AddSingleton<IVinaCopilotTool, ListPortalServices39Tool>();
builder.Services.AddSingleton<IVinaCopilotTool, SearchSsoUsersAndSessionsTool>();
builder.Services.AddSingleton<IVinaCopilotTool, GetConsentComplianceSummaryTool>();
builder.Services.AddSingleton<IVinaCopilotTool, RevokeUserSessionsDraftTool>();
builder.Services.AddVinaCorePlatform(opts =>
{
    opts.ConnectionString = ResolveConn(builder.Configuration);
    opts.SystemCode = "MiniSSO";
    opts.RequireConsentRecordForHistory = false;
    opts.Persona = new VinaCopilotPersona
    {
        BotName = "SsoAdminCopilot",
        SystemCode = "MiniSSO",
        RoleTitle = "Trợ lý AI Định danh OIDC & An ninh Hệ sinh thái (IT Security, Admin)",
        WelcomeMessage = "Xin chào! Tôi là SsoAdminCopilot. Tôi hỗ trợ tra cứu 39 dịch vụ cổng Portal, rà soát tài khoản/phiên SSO, kiểm tra tuân thủ NĐ 13/2023 và chuẩn bị thu hồi phiên (qua Thẻ Xác Nhận).",
        SuggestedPrompts =
        [
            "Liệt kê 39 ứng dụng trên Portal VinaCore",
            "Tra cứu tài khoản và phiên đăng nhập SSO hiện tại",
            "Báo cáo tuân thủ đồng thuận NĐ 13/2023 v2026.1",
            "Thu hồi toàn bộ phiên của sales@minisso.dev lý do kiểm tra an ninh"
        ]
    };
    opts.ResolveActor = http => VinaCopilotEndpoints.DefaultResolveActor(http, null);
});

builder.Services.AddControllers();

// Sau reverse-proxy (Render terminate TLS): tin X-Forwarded-Proto/Host/For để Request.Scheme=https & IP đúng.
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedProto | ForwardedHeaders.XForwardedHost | ForwardedHeaders.XForwardedFor;
    o.KnownNetworks.Clear();
    o.KnownProxies.Clear();
});

var app = builder.Build();
app.Services.GetRequiredService<VinaCoreOptions>().ConnectionString = ResolveConn(app.Configuration);
app.UseForwardedHeaders();
app.UseFleetObs();

app.Use(async (ctx, next) =>
{
    ctx.Response.Headers["X-Content-Type-Options"] = "nosniff";
    ctx.Response.Headers["X-Frame-Options"] = "SAMEORIGIN";
    ctx.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    ctx.Response.Headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()";
    if (ctx.Request.IsHttps)
        ctx.Response.Headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
    if (ctx.Request.Path.Equals("/index.html", StringComparison.OrdinalIgnoreCase))
    {
        ctx.Response.Redirect("/" + ctx.Request.QueryString.Value, permanent: true);
        return;
    }
    if (ctx.Request.Path.Equals("/portal.html", StringComparison.OrdinalIgnoreCase))
    {
        ctx.Response.Redirect("/portal" + ctx.Request.QueryString.Value, permanent: true);
        return;
    }
    if (ctx.Request.Path.Equals("/customer.html", StringComparison.OrdinalIgnoreCase))
    {
        ctx.Response.Redirect("/customer" + ctx.Request.QueryString.Value, permanent: true);
        return;
    }
    await next();
});

app.UseDefaultFiles();
app.UseStaticFiles();
app.UseCors("RenderFleet");
// Support Personal API Tokens (Authorization: Bearer pat_...) across /api/* and /oauth/userinfo
app.Use(async (ctx, next) =>
{
    var authHeader = ctx.Request.Headers.Authorization.ToString();
    if (authHeader.StartsWith("Bearer pat_", StringComparison.OrdinalIgnoreCase))
    {
        var raw = authHeader["Bearer ".Length..].Trim();
        var hash = TokenService.Sha256Hex(raw);
        var db = ctx.RequestServices.GetRequiredService<AppDbContext>();
        var now = DateTime.UtcNow;
        var pat = await db.PersonalApiTokens.FirstOrDefaultAsync(t => t.TokenHash == hash && t.IsActive && t.RevokedAtUtc == null && (t.ExpiresAtUtc == null || t.ExpiresAtUtc > now));
        if (pat != null)
        {
            var u = await db.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == pat.UserId && x.IsActive);
            if (u != null)
            {
                pat.LastUsedAtUtc = now;
                await db.SaveChangesAsync();
                var claims = new List<System.Security.Claims.Claim>
                {
                    new(System.Security.Claims.ClaimTypes.NameIdentifier, u.Id.ToString()),
                    new("sub", u.Id.ToString()),
                    new("email", u.Email),
                    new(System.Security.Claims.ClaimTypes.Email, u.Email),
                    new("name", u.FullName),
                    new("tenant", u.Tenant ?? ""),
                    new("scope", pat.Scopes ?? "openid profile email"),
                    new("auth_method", "pat")
                };
                foreach (var role in u.RoleList)
                {
                    claims.Add(new System.Security.Claims.Claim("role", role));
                    claims.Add(new System.Security.Claims.Claim(System.Security.Claims.ClaimTypes.Role, role));
                }
                ctx.User = new System.Security.Claims.ClaimsPrincipal(new System.Security.Claims.ClaimsIdentity(claims, "PersonalApiToken", "email", "role"));
            }
        }
    }
    await next();
});
app.UseAuthentication();
app.UseAuthorization();

string Issuer(HttpRequest r) => $"{r.Scheme}://{r.Host}";

IResult ServeSpa(IWebHostEnvironment env)
{
    var file = Path.Combine(env.WebRootPath, "index.html");
    return File.Exists(file)
        ? Results.File(file, "text/html; charset=utf-8")
        : Results.NotFound("SPA bundle not built.");
}

app.MapGet("/healthz", () => "ok");
app.MapGet("/portal", ServeSpa);
app.MapGet("/customer", ServeSpa);
app.MapGet("/login", ServeSpa);
app.MapGet("/register", ServeSpa);
app.MapGet("/privacy-consent", ServeSpa);
app.MapGet("/identity-hub", ServeSpa);
app.MapGet("/consents", ServeSpa);
app.MapGet("/oauth/consent", ServeSpa);

// ── OIDC discovery ───────────────────────────────────────────────────
app.MapGet("/.well-known/openid-configuration", async (HttpRequest r, AppDbContext db) =>
{
    var iss = Issuer(r);
    var dbScopes = await db.OAuthScopes.AsNoTracking().Where(s => s.IsActive).OrderBy(s => s.ScopeName).Select(s => s.ScopeName).ToListAsync();
    var supportedScopes = dbScopes.Count > 0 ? dbScopes.ToArray() : new[] { "openid", "profile", "email", "roles", "tenant", "api", "consent:read" };
    return Results.Ok(new
    {
        issuer = iss,
        authorization_endpoint = $"{iss}/oauth/authorize",
        token_endpoint = $"{iss}/oauth/token",
        userinfo_endpoint = $"{iss}/oauth/userinfo",
        revocation_endpoint = $"{iss}/oauth/revoke",
        end_session_endpoint = $"{iss}/oauth/logout",
        jwks_uri = $"{iss}/.well-known/jwks.json",
        response_types_supported = new[] { "code" },
        grant_types_supported = new[] { "authorization_code", "refresh_token", "password", "client_credentials" },
        scopes_supported = supportedScopes,
        token_endpoint_auth_methods_supported = new[] { "client_secret_post", "none" },
        code_challenge_methods_supported = new[] { "S256" },
        subject_types_supported = new[] { "public" },
        id_token_signing_alg_values_supported = new[] { "RS256" }
    });
});

app.MapGet("/.well-known/jwks.json", async (AppDbContext db, SigningKeyStore keys) =>
{
    await keys.EnsureLoadedAsync(db);
    return Results.Ok(new { keys = new[] { keys.Jwk() } });
});

// ── Token endpoint ───────────────────────────────────────────────────
app.MapPost("/oauth/token", async (HttpRequest r, AuthService auth) =>
{
    var res = await auth.TokenAsync(r.Form, Issuer(r));
    if (!res.Ok) return Results.BadRequest(new { error = res.Error });
    return Results.Ok(new
    {
        access_token = res.AccessToken,
        id_token = res.IdToken,
        refresh_token = res.RefreshToken,
        token_type = "Bearer",
        expires_in = res.ExpiresIn,
        scope = res.Scope
    });
});

// ── UserInfo (Bearer JWT or PAT) ────────────────────────────────────
async Task<IResult> HandleUserInfo(HttpRequest r, AppDbContext db, SigningKeyStore keys)
{
    await keys.EnsureLoadedAsync(db);
    var issuer = Issuer(r);
    if (r.HttpContext.User.Identity?.IsAuthenticated == true && r.HttpContext.User.FindFirst("auth_method")?.Value == "pat")
    {
        var patSub = r.HttpContext.User.FindFirst("sub")?.Value;
        if (Guid.TryParse(patSub, out var patUid))
        {
            var pu = await db.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == patUid && x.IsActive);
            if (pu == null) return Results.Unauthorized();
            var pPic = TokenService.ResolvePictureUrl(pu.AvatarUrl, issuer);
            return Results.Ok(new { sub = pu.Id, email = pu.Email, name = pu.FullName, picture = pPic, avatarUrl = pPic, roles = pu.RoleList, tenant = pu.Tenant });
        }
    }
    var authHeader = r.Headers.Authorization.ToString();
    if (!authHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)) return Results.Unauthorized();
    var token = authHeader["Bearer ".Length..].Trim();
    try
    {
        var handler = new JwtSecurityTokenHandler { MapInboundClaims = false };
        var result = handler.ValidateToken(token, new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = issuer,
            ValidateAudience = false,
            ValidateLifetime = true,
            IssuerSigningKey = keys.GetSecurityKey(),
            ValidateIssuerSigningKey = true
        }, out _);
        var sidClaim = result.FindFirst("sid")?.Value;
        if (Guid.TryParse(sidClaim, out var sidGuid) && sidGuid != Guid.Empty)
        {
            var sessOk = await db.UserSessions.AsNoTracking().AnyAsync(s => s.Id == sidGuid && s.IsActive && s.ExpiresAt > DateTime.UtcNow);
            if (!sessOk) return Results.Unauthorized();
        }
        var sub = result.FindFirst("sub")?.Value;
        if (!Guid.TryParse(sub, out var uid))
            return Results.Ok(new { sub, name = result.FindFirst("name")?.Value });
        var u = await db.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == uid && x.IsActive);
        if (u == null) return Results.Unauthorized();
        var picture = TokenService.ResolvePictureUrl(u.AvatarUrl, issuer);
        return Results.Ok(new
        {
            sub = u.Id,
            email = u.Email,
            name = u.FullName,
            picture,
            avatarUrl = picture,
            roles = u.RoleList,
            tenant = u.Tenant
        });
    }
    catch
    {
        return Results.Unauthorized();
    }
}

app.MapGet("/oauth/userinfo", HandleUserInfo);
app.MapGet("/connect/userinfo", HandleUserInfo);

app.MapVinaCopilotEndpoints("/api/v1/copilot", app.Services.GetRequiredService<VinaCoreOptions>().ResolveActor);
VinaCore.Core.Security.VinaScreenRbacEndpoints.MapVinaScreenRbacEndpoints(app);
app.MapControllers();
app.MapFallbackToFile("index.html");
app.Run();

internal sealed class ConfigureJwtBearerOptions(SigningKeyStore keyStore) : IConfigureNamedOptions<JwtBearerOptions>
{
    public void Configure(string? name, JwtBearerOptions options) => Configure(options);

    public void Configure(JwtBearerOptions options)
    {
        options.MapInboundClaims = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = false,
            ValidateAudience = false,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ClockSkew = TimeSpan.FromSeconds(60),
            NameClaimType = "email",
            RoleClaimType = "role",
            IssuerSigningKeyResolver = (_, _, _, _) => new[] { keyStore.GetSecurityKey() }
        };
        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = async ctx =>
            {
                if (string.IsNullOrEmpty(ctx.Token) &&
                    ctx.Request.Cookies.TryGetValue("vc_sso_session", out var ssoCookieTok) &&
                    !string.IsNullOrWhiteSpace(ssoCookieTok))
                {
                    ctx.Token = ssoCookieTok.Trim();
                }
                var db = ctx.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
                await keyStore.EnsureLoadedAsync(db);
            },
            OnTokenValidated = async ctx =>
            {
                var expectedIssuer = $"{ctx.HttpContext.Request.Scheme}://{ctx.HttpContext.Request.Host}";
                var resolvedPublic = VinaCore.Core.Auth.VinaSsoAuthEndpoints.ResolvePublicOrigin(ctx.HttpContext);
                var iss = ctx.Principal?.FindFirst("iss")?.Value;
                var issuerOk = string.Equals(iss, expectedIssuer, StringComparison.OrdinalIgnoreCase)
                    || string.Equals(iss, resolvedPublic, StringComparison.OrdinalIgnoreCase)
                    || string.Equals(iss, "https://minisso-pw2f.onrender.com", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(iss, "https://vinacore-minisso.vercel.app", StringComparison.OrdinalIgnoreCase);
                if (!issuerOk)
                {
                    ctx.Fail("invalid_issuer");
                    return;
                }

                var sub = ctx.Principal?.FindFirst("sub")?.Value;
                if (Guid.TryParse(sub, out var uid) && uid != Guid.Empty)
                {
                    var db = ctx.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
                    var active = await db.Users.AsNoTracking().AnyAsync(u => u.Id == uid && u.IsActive);
                    if (!active) { ctx.Fail("user_inactive"); return; }
                    var sidStr = ctx.Principal?.FindFirst("sid")?.Value;
                    if (Guid.TryParse(sidStr, out var sidGuid) && sidGuid != Guid.Empty)
                    {
                        var sessOk = await db.UserSessions.AsNoTracking().AnyAsync(s => s.Id == sidGuid && s.IsActive && s.ExpiresAt > DateTime.UtcNow);
                        if (!sessOk) { ctx.Fail("session_revoked"); return; }
                    }
                }
            }
        };
    }
}

public partial class Program { }
