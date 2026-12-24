using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using MiniSSO.Data;
using MiniSSO.Domain;
using MiniSSO.Services;
using Xunit;

namespace MiniSSO.Tests;

public sealed class MiniSsoFactory : WebApplicationFactory<Program>, IDisposable
{
    private readonly string _dbPath = Path.Combine(Path.GetTempPath(), $"minisso_test_{Guid.NewGuid():N}.db");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureServices(services =>
        {
            var descriptor = services.SingleOrDefault(d => d.ServiceType == typeof(DbContextOptions<AppDbContext>));
            if (descriptor != null) services.Remove(descriptor);

            services.AddDbContext<AppDbContext>(o => o.UseSqlite($"Data Source={_dbPath}"));
        });
    }

    public async Task WaitSeededAsync()
    {
        var seeder = Services.GetRequiredService<SeedHostedService>();
        await seeder.ReadyTask;
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing)
        {
            try { if (File.Exists(_dbPath)) File.Delete(_dbPath); } catch { }
        }
    }
}

public class SecurityAndOidcIntegrationTests
{
    private static HttpClient CreateNoRedirectClient(MiniSsoFactory factory)
        => factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = true });

    private static async Task<string> LoginAsAsync(HttpClient client, string email, string password)
    {
        var resp = await client.PostAsJsonAsync("/api/auth/login", new { email, password });
        resp.EnsureSuccessStatusCode();
        var doc = await resp.Content.ReadFromJsonAsync<JsonElement>();
        return doc.GetProperty("accessToken").GetString()!;
    }

    [Fact]
    public async Task Healthz_And_Public_Endpoints_Work_Without_Exposing_Secrets()
    {
        using var factory = new MiniSsoFactory();
        using var client = CreateNoRedirectClient(factory);
        await factory.WaitSeededAsync();

        var health = await client.GetAsync("/healthz");
        Assert.Equal(HttpStatusCode.OK, health.StatusCode);
        Assert.Equal("ok", await health.Content.ReadAsStringAsync());

        var me = await client.GetAsync("/api/auth/me");
        Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        var meJson = await me.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(meJson.GetProperty("authenticated").GetBoolean());

        var portal = await client.GetAsync("/api/v1/portal/apps");
        Assert.Equal(HttpStatusCode.OK, portal.StatusCode);
        var portalBody = await portal.Content.ReadAsStringAsync();
        Assert.Contains("DropshipOpsVN (Public)", portalBody);
        Assert.Contains("https://vinacore-dropshipopsvn.vercel.app", portalBody);
        Assert.Contains("https://dropshipopsvn.onrender.com", portalBody);
        var portalApps = JsonSerializer.Deserialize<JsonElement>(portalBody);
        var dropship = portalApps.EnumerateArray().First(x => x.GetProperty("slug").GetString() == "dropshipopsvn");
        Assert.Equal("https://vinacore-dropshipopsvn.vercel.app", dropship.GetProperty("url").GetString());
        Assert.Equal("https://vinacore-dropshipopsvn.vercel.app", dropship.GetProperty("vercelUrl").GetString());
        Assert.Equal("https://dropshipopsvn.onrender.com", dropship.GetProperty("renderUrl").GetString());
        Assert.Equal("vercel", dropship.GetProperty("preferredHost").GetString());
        Assert.DoesNotContain("Admin@123", portalBody);
        Assert.DoesNotContain("Sales@123", portalBody);
        Assert.DoesNotContain("Dealer@123", portalBody);
        Assert.DoesNotContain("service-secret-demo", portalBody);

        var disco = await client.GetAsync("/.well-known/openid-configuration");
        Assert.Equal(HttpStatusCode.OK, disco.StatusCode);

        var jwks = await client.GetAsync("/.well-known/jwks.json");
        Assert.Equal(HttpStatusCode.OK, jwks.StatusCode);
    }

    [Fact]
    public async Task Admin_And_Export_Endpoints_Require_Admin_Role()
    {
        using var factory = new MiniSsoFactory();
        using var anonClient = CreateNoRedirectClient(factory);
        await factory.WaitSeededAsync();

        var protectedPaths = new[]
        {
            "/api/v1/dashboard",
            "/api/v1/users",
            "/api/v1/clients",
            "/api/v1/licenses",
            "/api/v1/license/logs",
            "/api/v1/sessions",
            "/api/v1/audit-logs",
            "/api/v1/oidc-info",
            "/api/v1/export/sso.xlsx",
            "/api/v1/export/sso.pdf"
        };

        foreach (var path in protectedPaths)
        {
            var r = await anonClient.GetAsync(path);
            Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
        }

        // Non-admin user gets 403 Forbidden
        using var salesClient = CreateNoRedirectClient(factory);
        var salesJwt = await LoginAsAsync(salesClient, "sales@minisso.dev", "Sales@123");
        Assert.Equal(HttpStatusCode.Forbidden, (await salesClient.GetAsync("/api/v1/users")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await salesClient.GetAsync("/api/v1/export/sso.pdf")).StatusCode);

        // Bearer JWT of non-admin also gets 403
        using var bearerNonAdmin = CreateNoRedirectClient(factory);
        bearerNonAdmin.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", salesJwt);
        Assert.Equal(HttpStatusCode.Forbidden, (await bearerNonAdmin.GetAsync("/api/v1/users")).StatusCode);

        // Admin cookie gets 200 OK + valid Excel/PDF magic bytes
        using var adminClient = CreateNoRedirectClient(factory);
        var adminJwt = await LoginAsAsync(adminClient, "admin@minisso.dev", "Admin@123");
        Assert.Equal(HttpStatusCode.OK, (await adminClient.GetAsync("/api/v1/dashboard")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await adminClient.GetAsync("/api/v1/users")).StatusCode);

        var xlsx = await adminClient.GetAsync("/api/v1/export/sso.xlsx");
        Assert.Equal(HttpStatusCode.OK, xlsx.StatusCode);
        var xlsxBytes = await xlsx.Content.ReadAsByteArrayAsync();
        Assert.Equal((byte)'P', xlsxBytes[0]);
        Assert.Equal((byte)'K', xlsxBytes[1]);

        var pdf = await adminClient.GetAsync("/api/v1/export/sso.pdf");
        Assert.Equal(HttpStatusCode.OK, pdf.StatusCode);
        var pdfBytes = await pdf.Content.ReadAsByteArrayAsync();
        Assert.Equal("%PDF-", Encoding.ASCII.GetString(pdfBytes, 0, 5));

        // Admin Bearer JWT also works
        using var bearerAdmin = CreateNoRedirectClient(factory);
        bearerAdmin.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminJwt);
        Assert.Equal(HttpStatusCode.OK, (await bearerAdmin.GetAsync("/api/v1/licenses")).StatusCode);
    }

    [Fact]
    public async Task Oidc_Pkce_S256_Consent_And_Refresh_Reuse_Detection_Work()
    {
        using var factory = new MiniSsoFactory();
        using var client = CreateNoRedirectClient(factory);
        await factory.WaitSeededAsync();

        var verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk-verifier-12345";
        var challenge = SigningKeyStore.Base64Url(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
        var redirectUri = "http://localhost:5000/callback";

        // 1. Unauthenticated /oauth/authorize redirects to React /login
        var authUnauth = await client.GetAsync(
            $"/oauth/authorize?response_type=code&client_id=fleet-web&redirect_uri={Uri.EscapeDataString(redirectUri)}&scope=openid%20profile%20email&state=xyz&code_challenge={challenge}&code_challenge_method=S256");
        Assert.Equal(HttpStatusCode.Redirect, authUnauth.StatusCode);
        Assert.StartsWith("/login?returnUrl=", authUnauth.Headers.Location!.OriginalString);

        // 2. PKCE plain rejected
        var authPlain = await client.GetAsync(
            $"/oauth/authorize?response_type=code&client_id=fleet-web&redirect_uri={Uri.EscapeDataString(redirectUri)}&scope=openid&state=xyz&code_challenge=abc&code_challenge_method=plain");
        Assert.Equal(HttpStatusCode.Redirect, authPlain.StatusCode);
        Assert.Contains("error=invalid_request", authPlain.Headers.Location!.OriginalString);

        // 3. Login via /api/auth/login -> /oauth/authorize redirects to React /oauth/consent
        await LoginAsAsync(client, "admin@minisso.dev", "Admin@123");
        var authAuthed = await client.GetAsync(
            $"/oauth/authorize?response_type=code&client_id=fleet-web&redirect_uri={Uri.EscapeDataString(redirectUri)}&scope=openid%20profile%20email&state=xyz&code_challenge={challenge}&code_challenge_method=S256");
        Assert.Equal(HttpStatusCode.Redirect, authAuthed.StatusCode);
        Assert.StartsWith("/oauth/consent?", authAuthed.Headers.Location!.OriginalString);

        // 4. Consent info + submit consent
        var consentInfo = await client.GetAsync($"/api/oauth/consent-info?client_id=fleet-web&redirect_uri={Uri.EscapeDataString(redirectUri)}&scope=openid%20profile");
        Assert.Equal(HttpStatusCode.OK, consentInfo.StatusCode);

        var consentPost = await client.PostAsJsonAsync("/api/oauth/consent", new
        {
            decision = "allow",
            clientId = "fleet-web",
            redirectUri,
            scope = "openid profile email",
            state = "xyz",
            codeChallenge = challenge,
            codeChallengeMethod = "S256"
        });
        consentPost.EnsureSuccessStatusCode();
        var consentJson = await consentPost.Content.ReadFromJsonAsync<JsonElement>();
        var callbackUrl = new Uri(consentJson.GetProperty("redirectUrl").GetString()!);
        var query = System.Web.HttpUtility.ParseQueryString(callbackUrl.Query);
        var code = query["code"];
        Assert.False(string.IsNullOrEmpty(code));
        Assert.Equal("xyz", query["state"]);

        // 5. Exchange code for tokens
        var tokenResp = await client.PostAsync("/oauth/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "authorization_code",
            ["client_id"] = "fleet-web",
            ["code"] = code!,
            ["redirect_uri"] = redirectUri,
            ["code_verifier"] = verifier
        }));
        tokenResp.EnsureSuccessStatusCode();
        var tokJson = await tokenResp.Content.ReadFromJsonAsync<JsonElement>();
        var access1 = tokJson.GetProperty("access_token").GetString()!;
        var refresh1 = tokJson.GetProperty("refresh_token").GetString()!;
        Assert.False(string.IsNullOrEmpty(tokJson.GetProperty("id_token").GetString()));

        // 6. UserInfo works with Bearer access token
        using var uiReq = new HttpRequestMessage(HttpMethod.Get, "/oauth/userinfo");
        uiReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", access1);
        var uiResp = await client.SendAsync(uiReq);
        Assert.Equal(HttpStatusCode.OK, uiResp.StatusCode);

        // 7. Refresh token rotation
        var rtResp1 = await client.PostAsync("/oauth/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "refresh_token",
            ["client_id"] = "fleet-web",
            ["refresh_token"] = refresh1
        }));
        Assert.Equal(HttpStatusCode.OK, rtResp1.StatusCode);
        var refresh2 = (await rtResp1.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("refresh_token").GetString()!;

        // 8. Reuse of old refresh1 triggers reuse detection and invalidates refresh2 as well!
        var reuseResp = await client.PostAsync("/oauth/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "refresh_token",
            ["client_id"] = "fleet-web",
            ["refresh_token"] = refresh1
        }));
        Assert.Equal(HttpStatusCode.BadRequest, reuseResp.StatusCode);

        var rtResp2AfterReuse = await client.PostAsync("/oauth/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "refresh_token",
            ["client_id"] = "fleet-web",
            ["refresh_token"] = refresh2
        }));
        Assert.Equal(HttpStatusCode.BadRequest, rtResp2AfterReuse.StatusCode);
    }

    [Fact]
    public async Task Deactivated_User_Cannot_Refresh_Or_Use_AuthCode_And_Session_Revocation_Works()
    {
        using var factory = new MiniSsoFactory();
        using var adminClient = CreateNoRedirectClient(factory);
        using var salesClient = CreateNoRedirectClient(factory);
        await factory.WaitSeededAsync();

        await LoginAsAsync(adminClient, "admin@minisso.dev", "Admin@123");
        await LoginAsAsync(salesClient, "sales@minisso.dev", "Sales@123");

        // Obtain refresh token for sales user via fleet-service password grant
        var tokResp = await salesClient.PostAsync("/oauth/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "password",
            ["client_id"] = "fleet-service",
            ["client_secret"] = "service-secret-demo",
            ["username"] = "sales@minisso.dev",
            ["password"] = "Sales@123",
            ["scope"] = "openid profile"
        }));
        Assert.Equal(HttpStatusCode.OK, tokResp.StatusCode);
        var refreshToken = (await tokResp.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("refresh_token").GetString()!;

        // Find sales user ID and toggle IsActive = false
        var usersJson = await (await adminClient.GetAsync("/api/v1/users?q=sales@minisso.dev")).Content.ReadFromJsonAsync<JsonElement>();
        var salesId = usersJson.GetProperty("items")[0].GetProperty("id").GetGuid();

        var toggleResp = await adminClient.PostAsync($"/api/v1/users/{salesId}/toggle", null);
        Assert.Equal(HttpStatusCode.OK, toggleResp.StatusCode);

        // Refresh grant must fail for deactivated user
        var rtFail = await salesClient.PostAsync("/oauth/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "refresh_token",
            ["client_id"] = "fleet-service",
            ["refresh_token"] = refreshToken
        }));
        Assert.Equal(HttpStatusCode.BadRequest, rtFail.StatusCode);

        // Sales /api/auth/me must now report unauthenticated
        var salesMe = await (await salesClient.GetAsync("/api/auth/me")).Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(salesMe.GetProperty("authenticated").GetBoolean());
    }

    [Fact]
    public async Task Public_License_Check_And_Admin_License_Management_Work()
    {
        using var factory = new MiniSsoFactory();
        using var anonClient = CreateNoRedirectClient(factory);
        using var adminClient = CreateNoRedirectClient(factory);
        await factory.WaitSeededAsync();

        // Public license check on seeded license
        var checkOk = await anonClient.PostAsJsonAsync("/api/v1/license/check", new
        {
            licenseKey = "FLEET-DEFAULT-2026",
            appSlug = "minidms",
            instanceHost = "minidms-tk.onrender.com",
            reportedSeats = 12
        });
        Assert.Equal(HttpStatusCode.OK, checkOk.StatusCode);
        var checkOkJson = await checkOk.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(checkOkJson.GetProperty("valid").GetBoolean());

        // Admin creates, revokes, and checks logs
        await LoginAsAsync(adminClient, "admin@minisso.dev", "Admin@123");
        var issueResp = await adminClient.PostAsJsonAsync("/api/v1/licenses", new
        {
            ownerName = "Test Corp",
            planName = "Pro",
            maxSeats = 20,
            allowedAppSlugs = "minidms"
        });
        Assert.Equal(HttpStatusCode.OK, issueResp.StatusCode);
        var issueJson = await issueResp.Content.ReadFromJsonAsync<JsonElement>();
        var licId = issueJson.GetProperty("id").GetGuid();
        var rawKey = issueJson.GetProperty("licenseKey").GetString()!;

        var checkNew = await anonClient.PostAsJsonAsync("/api/v1/license/check", new
        {
            licenseKey = rawKey,
            appSlug = "minidms",
            instanceHost = "test.local"
        });
        Assert.True((await checkNew.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("valid").GetBoolean());

        // Revoke license -> check returns valid = false
        await adminClient.PostAsync($"/api/v1/licenses/{licId}/revoke", null);
        var checkRevoked = await anonClient.PostAsJsonAsync("/api/v1/license/check", new
        {
            licenseKey = rawKey,
            appSlug = "minidms"
        });
        Assert.False((await checkRevoked.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("valid").GetBoolean());

        // Logs contain entries and mask the license key
        var logsResp = await adminClient.GetAsync("/api/v1/license/logs?appSlug=minidms&pageSize=15");
        Assert.Equal(HttpStatusCode.OK, logsResp.StatusCode);
        var logsBody = await logsResp.Content.ReadAsStringAsync();
        Assert.DoesNotContain(rawKey, logsBody);
        Assert.Contains("****", logsBody);
    }

    [Fact]
    public async Task Register_RequiresTier1Consent_Rejects400_And_Persists_And_Exports_Revokes()
    {
        using var factory = new MiniSsoFactory();
        using var client = CreateNoRedirectClient(factory);
        using var adminClient = CreateNoRedirectClient(factory);
        await factory.WaitSeededAsync();

        // 1. Policy endpoint is public & returns v2026.1
        var policyResp = await client.GetAsync("/api/v1/consent/policy");
        Assert.Equal(HttpStatusCode.OK, policyResp.StatusCode);
        var policyJson = await policyResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("2026.1", policyJson.GetProperty("policyVersion").GetString());

        // 2. Unchecked Tier-1 consent MUST be rejected with 400 BadRequest and errorCode CONSENT_TIER1_REQUIRED
        var rejectResp = await client.PostAsJsonAsync("/api/auth/register", new
        {
            email = "noconsent@minisso.dev",
            password = "Password@123",
            fullName = "No Consent User",
            phone = "0901234567",
            consentProfileAndLogin = false,
            consentPreferencesAndAiHistory = true
        });
        Assert.Equal(HttpStatusCode.BadRequest, rejectResp.StatusCode);
        var rejectJson = await rejectResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("CONSENT_TIER1_REQUIRED", rejectJson.GetProperty("errorCode").GetString());

        // Verify unconsented user cannot log in (was never persisted)
        var failLogin = await client.PostAsJsonAsync("/api/auth/login", new { email = "noconsent@minisso.dev", password = "Password@123" });
        Assert.Equal(HttpStatusCode.Unauthorized, failLogin.StatusCode);

        // 3. Checked Tier-1 (even if caller declares a role/tenant) succeeds, forces role "User" and no tenant until an admin assigns one, persists Tier1 & Tier2
        var okResp = await client.PostAsJsonAsync("/api/auth/register", new
        {
            email = "newmember@minisso.dev",
            password = "Password@123",
            fullName = "Nguyễn Thanh Minh",
            phone = "0988776655",
            role = "Dealer",
            tenant = "Other Company",
            consentProfileAndLogin = true,
            consentPreferencesAndAiHistory = true
        });
        Assert.Equal(HttpStatusCode.OK, okResp.StatusCode);
        var okJson = await okResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(okJson.GetProperty("ok").GetBoolean());
        var regRoles = okJson.GetProperty("user").GetProperty("roles").EnumerateArray().Select(e => e.GetString()).ToList();
        Assert.Equal(["User"], regRoles);
        Assert.Equal(JsonValueKind.Null, okJson.GetProperty("user").GetProperty("tenant").ValueKind);
        Assert.True(okJson.GetProperty("user").GetProperty("pendingAccess").GetBoolean());
        Assert.True(okJson.GetProperty("consent").GetProperty("consentProfileAndLogin").GetBoolean());
        Assert.True(okJson.GetProperty("consent").GetProperty("consentPreferencesAndAiHistory").GetBoolean());
        Assert.Equal("2026.1", okJson.GetProperty("consent").GetProperty("policyVersion").GetString());

        // 4. Login -> /api/auth/me reflects recorded v2026.1 consent
        (await client.PostAsJsonAsync("/api/auth/login", new { email = "newmember@minisso.dev", password = "Password@123" })).EnsureSuccessStatusCode();
        var meJson = await (await client.GetAsync("/api/auth/me")).Content.ReadFromJsonAsync<JsonElement>();
        var u = meJson.GetProperty("user");
        Assert.False(u.GetProperty("needsConsentConfirmation").GetBoolean());
        Assert.True(u.GetProperty("consentTier1").GetBoolean());
        Assert.True(u.GetProperty("consentTier2").GetBoolean());

        // 5. Export JSON consent package
        var expResp = await client.GetAsync("/api/v1/consent/export?download=1");
        Assert.Equal(HttpStatusCode.OK, expResp.StatusCode);
        var expBody = await expResp.Content.ReadAsStringAsync();
        Assert.Contains("newmember@minisso.dev", expBody);
        Assert.Contains("2026.1", expBody);

        // 6. Revoke Tier-2 only -> preserves Tier-1 active, turns Tier-2 off
        var revT2 = await client.PostAsJsonAsync("/api/v1/consent/revoke", new { revokeTier2Only = true });
        Assert.Equal(HttpStatusCode.OK, revT2.StatusCode);
        var revT2Json = await revT2.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(revT2Json.GetProperty("hasAcceptedTier1").GetBoolean());
        Assert.False(revT2Json.GetProperty("hasAcceptedTier2").GetBoolean());
        Assert.False(revT2Json.GetProperty("isRevoked").GetBoolean());

        // 7. Full revoke -> marks revoked
        var revAll = await client.PostAsJsonAsync("/api/v1/consent/revoke", new { revokeTier2Only = false });
        Assert.Equal(HttpStatusCode.OK, revAll.StatusCode);
        var revAllJson = await revAll.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(revAllJson.GetProperty("hasAcceptedTier1").GetBoolean());
        Assert.True(revAllJson.GetProperty("isRevoked").GetBoolean());

        // 8. Admin records endpoint requires Admin role & returns paged list
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/v1/consent/records?page=1&pageSize=15")).StatusCode);
        await LoginAsAsync(adminClient, "admin@minisso.dev", "Admin@123");
        var adminRecResp = await adminClient.GetAsync("/api/v1/consent/records?page=1&pageSize=15");
        Assert.Equal(HttpStatusCode.OK, adminRecResp.StatusCode);
        var adminRecJson = await adminRecResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(adminRecJson.GetProperty("total").GetInt32() >= 3);
    }

    [Fact]
    public async Task SelfRegisteredAccount_CannotReachOtherApps_UntilAdminAssignsTenant()
    {
        using var factory = new MiniSsoFactory();
        using var client = CreateNoRedirectClient(factory);
        using var admin = CreateNoRedirectClient(factory);
        await factory.WaitSeededAsync();
        const string email = "moi@khach.vn", pwd = "Moi@12345", target = "http://localhost:5999", redirect = "http://localhost:5999/auth/callback";
        static async Task<JsonElement> Json(HttpResponseMessage r) => await r.Content.ReadFromJsonAsync<JsonElement>();
        var verifier = new string('v', 50);
        var challenge = SigningKeyStore.Base64Url(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
        var authorize = $"/oauth/authorize?response_type=code&client_id=vinacore-fleet-sso&redirect_uri={Uri.EscapeDataString(redirect)}&scope=openid&code_challenge={challenge}&code_challenge_method=S256";

        (await client.PostAsJsonAsync("/api/auth/register", new { email, password = pwd, fullName = "Người Mới", consentProfileAndLogin = true })).EnsureSuccessStatusCode();
        var login = await Json(await client.PostAsJsonAsync("/api/auth/login", new { email, password = pwd }));
        foreach (var k in new[] { "accessToken", "refreshToken", "edgeTicket" }) Assert.Equal(JsonValueKind.Null, login.GetProperty(k).ValueKind);
        var uid = login.GetProperty("user").GetProperty("id").GetGuid();

        // Trong MiniSSO vẫn thấy hồ sơ của mình và cờ chờ gán.
        var me = (await Json(await client.GetAsync("/api/auth/me"))).GetProperty("user");
        Assert.True(me.GetProperty("pendingAccess").GetBoolean());
        Assert.Equal(JsonValueKind.Null, me.GetProperty("tenant").ValueKind);

        // Từng đường lấy vé, mã, token sang app khác.
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync("/api/auth/handoff/mint", new { targetOrigin = target })).StatusCode);
        Assert.Equal(JsonValueKind.Null, (await Json(await client.PostAsJsonAsync("/api/auth/handoff/edge-sync", new { }))).GetProperty("establishUrl").ValueKind);
        Assert.Equal("/portal", (await client.GetAsync(authorize)).Headers.Location!.ToString());
        var consent = await client.PostAsJsonAsync("/api/oauth/consent", new { decision = "allow", clientId = "vinacore-fleet-sso", redirectUri = redirect, scope = "openid", codeChallenge = challenge, codeChallengeMethod = "S256" });
        Assert.Equal(HttpStatusCode.BadRequest, consent.StatusCode);
        Assert.Contains("account_pending", await consent.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync("/api/v1/identity/tokens", new { tokenName = "x" })).StatusCode);

        // Vé, mã và refresh token có sẵn (kiểu tài khoản bị đưa về chờ gán) cũng không đổi được.
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var c = await db.Clients.FirstAsync(x => x.ClientId == "vinacore-fleet-sso");
            c.AllowedGrants += ",password";
            db.RefreshTokens.Add(new RefreshToken { Token = TokenService.Sha256Hex("rt-cu"), UserId = uid, ClientId = c.ClientId, Scope = "openid", FamilyId = Guid.NewGuid(), ExpiresAt = DateTime.UtcNow.AddDays(1) });
            db.AuthCodes.Add(new AuthCode { Code = TokenService.Sha256Hex("code-cu"), UserId = uid, ClientId = c.ClientId, Scope = "openid", RedirectUri = redirect, CodeChallenge = challenge, CodeChallengeMethod = "S256", ExpiresAt = DateTime.UtcNow.AddMinutes(5) });
            await db.SaveChangesAsync();
        }
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync("/api/auth/handoff/mint", new { refreshToken = "rt-cu", targetOrigin = target })).StatusCode);
        foreach (var form in new Dictionary<string, string>[] {
            new() { ["grant_type"] = "password", ["username"] = email, ["password"] = pwd },
            new() { ["grant_type"] = "refresh_token", ["refresh_token"] = "rt-cu" },
            new() { ["grant_type"] = "authorization_code", ["code"] = "code-cu", ["redirect_uri"] = redirect, ["code_verifier"] = verifier } })
        {
            form["client_id"] = "vinacore-fleet-sso";
            var r = await client.PostAsync("/oauth/token", new FormUrlEncodedContent(form));
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
            Assert.Contains("invalid_grant", await r.Content.ReadAsStringAsync());
        }

        // Quản trị lọc thấy, để trống tổ chức thì vẫn chờ, gán xong thì phiên đang mở vào được ngay.
        await LoginAsAsync(admin, "admin@minisso.dev", "Admin@123");
        async Task<string[]> Filter(string status) => (await Json(await admin.GetAsync($"/api/rbac/users?status={status}"))).GetProperty("items").EnumerateArray().Select(x => x.GetProperty("email").GetString()!).ToArray();
        Assert.Equal([email], await Filter("pending"));
        (await admin.PutAsJsonAsync($"/api/v1/users/{uid}", new { tenant = "" })).EnsureSuccessStatusCode();
        Assert.Equal([email], await Filter("pending"));
        Assert.Empty(await Filter("selfreg"));
        (await admin.PutAsJsonAsync($"/api/v1/users/{uid}", new { tenant = "VinaCore", roles = "User" })).EnsureSuccessStatusCode();
        Assert.Empty(await Filter("pending"));
        Assert.Equal([email], await Filter("selfreg"));

        Assert.False((await Json(await client.GetAsync("/api/auth/me"))).GetProperty("user").GetProperty("pendingAccess").GetBoolean());
        var ticket = (await Json(await client.PostAsJsonAsync("/api/auth/handoff/mint", new { targetOrigin = target }))).GetProperty("ticket").GetString();
        var exchanged = await Json(await client.PostAsJsonAsync("/api/auth/handoff/exchange", new { ticket, targetOrigin = target }));
        Assert.False(string.IsNullOrEmpty(exchanged.GetProperty("accessToken").GetString()));
        Assert.StartsWith(redirect + "?code=", (await client.GetAsync(authorize)).Headers.Location!.ToString());

        // Chưa ai xác minh email tự khai, quản trị gán công ty cũng không làm nó thành đã xác minh.
        var tok = await Json(await client.PostAsync("/oauth/token", new FormUrlEncodedContent(new Dictionary<string, string> { ["grant_type"] = "password", ["client_id"] = "vinacore-fleet-sso", ["username"] = email, ["password"] = pwd, ["scope"] = "openid email" })));
        Assert.Equal("false", new System.IdentityModel.Tokens.Jwt.JwtSecurityTokenHandler().ReadJwtToken(tok.GetProperty("id_token").GetString()!).Claims.Single(c => c.Type == "email_verified").Value);

        // Phiên do sso-hot.mjs ký cho tài khoản chờ gán dùng được ở MiniSSO, không dùng được làm token OAuth.
        using var hot = CreateNoRedirectClient(factory);
        var keyStore = factory.Services.GetRequiredService<SigningKeyStore>();
        var selfJwt = new System.IdentityModel.Tokens.Jwt.JwtSecurityTokenHandler().WriteToken(new System.IdentityModel.Tokens.Jwt.JwtSecurityToken("http://localhost", null,
            [new("sub", uid.ToString()), new("email", email)], null, DateTime.UtcNow.AddHours(1), new(keyStore.SelfKey, Microsoft.IdentityModel.Tokens.SecurityAlgorithms.HmacSha256)));
        hot.DefaultRequestHeaders.Add("Cookie", $"vc_sso_session={selfJwt}");
        Assert.Equal(HttpStatusCode.OK, (await hot.GetAsync("/api/v1/identity/my-sessions")).StatusCode);
        hot.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", selfJwt);
        Assert.Equal(HttpStatusCode.Unauthorized, (await hot.GetAsync("/oauth/userinfo")).StatusCode);
    }

    [Fact]
    public async Task Mfa_Totp_Enrollment_LoginChallenge_And_RecoveryCode_Work()
    {
        using var factory = new MiniSsoFactory();
        using var userClient = CreateNoRedirectClient(factory);
        using var loginClient = CreateNoRedirectClient(factory);
        await factory.WaitSeededAsync();

        // Register dedicated user so other seeded user tests remain unaffected
        var regResp = await userClient.PostAsJsonAsync("/api/auth/register", new
        {
            email = "mfauser@minisso.dev",
            password = "MfaUser@123",
            fullName = "MFA Tester",
            consentProfileAndLogin = true,
            consentPreferencesAndAiHistory = false
        });
        regResp.EnsureSuccessStatusCode();
        await LoginAsAsync(userClient, "mfauser@minisso.dev", "MfaUser@123");

        // Setup MFA -> compute valid TOTP -> Verify & enable -> receive 8 recovery codes
        var setupResp = await userClient.PostAsJsonAsync("/api/v1/identity/mfa/setup", new { friendlyName = "Test Authenticator" });
        Assert.Equal(HttpStatusCode.OK, setupResp.StatusCode);
        var setupJson = await setupResp.Content.ReadFromJsonAsync<JsonElement>();
        var secret = setupJson.GetProperty("secretBase32").GetString()!;
        Assert.Contains("otpauth://totp/", setupJson.GetProperty("otpAuthUri").GetString());

        var code = TotpHelper.ComputeCode(secret, DateTimeOffset.UtcNow);
        var enableResp = await userClient.PostAsJsonAsync("/api/v1/identity/mfa/verify-enable", new { code });
        Assert.Equal(HttpStatusCode.OK, enableResp.StatusCode);
        var enableJson = await enableResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(enableJson.GetProperty("isEnabled").GetBoolean());
        var recoveryCodes = enableJson.GetProperty("recoveryCodes").EnumerateArray().Select(x => x.GetString()!).ToList();
        Assert.Equal(8, recoveryCodes.Count);

        // Fresh login returns MFA challenge instead of immediate token
        var step1 = await loginClient.PostAsJsonAsync("/api/auth/login", new { email = "mfauser@minisso.dev", password = "MfaUser@123" });
        Assert.Equal(HttpStatusCode.OK, step1.StatusCode);
        var step1Json = await step1.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(step1Json.GetProperty("mfaRequired").GetBoolean());
        var challenge = step1Json.GetProperty("challengeToken").GetString()!;

        // Complete login using one-time recovery code
        var step2 = await loginClient.PostAsJsonAsync("/api/auth/mfa-verify", new { challengeToken = challenge, code = recoveryCodes[0] });
        Assert.Equal(HttpStatusCode.OK, step2.StatusCode);
        var step2Json = await step2.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(step2Json.GetProperty("mfaRequired").GetBoolean());
        Assert.True(step2Json.GetProperty("user").GetProperty("pendingAccess").GetBoolean());
        Assert.Equal(JsonValueKind.Null, step2Json.GetProperty("accessToken").ValueKind); // tự đăng ký: chưa gán tổ chức nên MFA đúng vẫn không có token
    }

    [Fact]
    public async Task PersonalTokens_Sessions_Tenants_Scopes_And_39PortalApps_Work()
    {
        using var factory = new MiniSsoFactory();
        using var client = CreateNoRedirectClient(factory);
        using var adminClient = CreateNoRedirectClient(factory);
        await factory.WaitSeededAsync();

        // 1. Portal catalog returns all 39 apps including DropshipOpsVN (Public) + MiniVeloca + MiniHCC + MiniDevHub
        var portalJson = await (await client.GetAsync("/api/v1/portal/apps")).Content.ReadFromJsonAsync<JsonElement>();
        var slugs = portalJson.EnumerateArray().Select(x => x.GetProperty("slug").GetString()).ToList();
        Assert.Equal(39, slugs.Count);
        Assert.Contains("miniveloca", slugs);
        Assert.Contains("minihcc", slugs);
        Assert.Contains("minidevhub", slugs);

        // 2. Older seeded user (sales) sees first-login consent confirmation flag until accepting v2026.1
        await LoginAsAsync(client, "sales@minisso.dev", "Sales@123");
        var salesMe = await (await client.GetAsync("/api/auth/me")).Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(salesMe.GetProperty("user").GetProperty("needsConsentConfirmation").GetBoolean());

        var acceptResp = await client.PostAsJsonAsync("/api/v1/consent/accept", new { consentProfileAndLogin = true, consentPreferencesAndAiHistory = true });
        Assert.Equal(HttpStatusCode.OK, acceptResp.StatusCode);
        var salesMeAfter = await (await client.GetAsync("/api/auth/me")).Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(salesMeAfter.GetProperty("user").GetProperty("needsConsentConfirmation").GetBoolean());

        // 3. Self-service PAT Vault + My Sessions
        var patCreate = await client.PostAsJsonAsync("/api/v1/identity/tokens", new { tokenName = "CI/CD Sync", scopes = "openid profile", expiresDays = 30 });
        Assert.Equal(HttpStatusCode.OK, patCreate.StatusCode);
        var patJson = await patCreate.Content.ReadFromJsonAsync<JsonElement>();
        var rawPat = patJson.GetProperty("plainTextToken").GetString()!;
        Assert.StartsWith("pat_", rawPat);
        var patId = patJson.GetProperty("id").GetGuid();

        var patListBody = await (await client.GetAsync("/api/v1/identity/tokens?page=1&pageSize=15")).Content.ReadAsStringAsync();
        Assert.DoesNotContain(rawPat, patListBody);
        Assert.Contains("CI/CD Sync", patListBody);

        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync($"/api/v1/identity/tokens/{patId}/revoke", null)).StatusCode);

        var mySessions = await (await client.GetAsync("/api/v1/identity/my-sessions?page=1&pageSize=15")).Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(mySessions.GetProperty("total").GetInt32() >= 1);
        Assert.False(string.IsNullOrEmpty(mySessions.GetProperty("items")[0].GetProperty("geoLocation").GetString()));

        // 4. Admin Multi-Tenant + OAuth Scope CRUD & Excel/PDF exports contain NĐ 13/2023 sheet/section
        await LoginAsAsync(adminClient, "admin@minisso.dev", "Admin@123");
        var tResp = await adminClient.PostAsJsonAsync("/api/v1/tenants", new { tenantCode = "TESTCORP", name = "Test Tenant Corp", taxCode = "0109998887" });
        Assert.Equal(HttpStatusCode.OK, tResp.StatusCode);
        var sResp = await adminClient.PostAsJsonAsync("/api/v1/scopes", new { scopeName = "audit.read", displayNameVi = "Đọc Audit", mappedClaims = "sub,role" });
        Assert.Equal(HttpStatusCode.OK, sResp.StatusCode);

        var xlsx = await adminClient.GetAsync("/api/v1/export/sso.xlsx");
        Assert.Equal(HttpStatusCode.OK, xlsx.StatusCode);
        var pdf = await adminClient.GetAsync("/api/v1/export/sso.pdf");
        Assert.Equal(HttpStatusCode.OK, pdf.StatusCode);
    }

    [Fact]
    public async Task QuanTri_ChiTaoTuBienMoiTruong_KhoiDongLaiKhongGhiDeTaiKhoanDaCo()
    {
        using var factory = new MiniSsoFactory();
        await factory.WaitSeededAsync();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        await Seeder.UpsertGlobalAdminsAsync(db, "quantri@thu.vn", null);
        Assert.False(await db.Users.AnyAsync(u => u.Email == "quantri@thu.vn"));

        await Seeder.UpsertGlobalAdminsAsync(db, "QuanTri@thu.vn; quantri@thu.vn", "Mk-ban-dau-1");
        var user = await db.Users.SingleAsync(u => u.Email == "quantri@thu.vn");
        Assert.True(user.IsActive);
        Assert.Contains("Admin", user.RoleList);
        Assert.True(PasswordHasher.Verify("Mk-ban-dau-1", user.PasswordHash));

        user.PasswordHash = PasswordHasher.Hash("Mk-moi-2");
        user.Roles = "User";
        user.IsActive = false;
        await db.SaveChangesAsync();
        var before = await db.Users.AsNoTracking().OrderBy(u => u.Email).Select(u => u.Email + u.PasswordHash + u.Roles + u.IsActive).ToListAsync();
        for (var i = 0; i < 2; i++)
        {
            await Seeder.SeedAsync(db);
            await Seeder.UpsertGlobalAdminsAsync(db, "QuanTri@thu.vn; quantri@thu.vn", "Mk-ban-dau-1");
        }

        Assert.Equal(before, await db.Users.AsNoTracking().OrderBy(u => u.Email).Select(u => u.Email + u.PasswordHash + u.Roles + u.IsActive).ToListAsync());
        Assert.True(PasswordHasher.Verify("Mk-moi-2", (await db.Users.AsNoTracking().SingleAsync(u => u.Email == "quantri@thu.vn")).PasswordHash));
    }

    [Fact]
    public async Task Oidc_Picture_Claim_And_Full_AvatarUrl_Sync_Works()
    {
        using var factory = new MiniSsoFactory();
        using var client = CreateNoRedirectClient(factory);
        await factory.WaitSeededAsync();

        // Set a relative AvatarUrl on admin user
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var admin = await db.Users.FirstAsync(u => u.Email == "admin@minisso.dev");
            admin.AvatarUrl = "/api/v1/media/test-avatar-01";
            await db.SaveChangesAsync();
        }

        // 1. Login -> accessToken JWT has absolute "picture" claim, and /api/auth/me returns picture + avatarUrl
        var loginJwt = await LoginAsAsync(client, "admin@minisso.dev", "Admin@123");
        var handler = new System.IdentityModel.Tokens.Jwt.JwtSecurityTokenHandler { MapInboundClaims = false };
        var parsedAccess = handler.ReadJwtToken(loginJwt);
        var expectedPicture = "http://localhost/api/v1/media/test-avatar-01";
        Assert.Equal(expectedPicture, parsedAccess.Claims.FirstOrDefault(c => c.Type == "picture")?.Value);

        var meResp = await client.GetAsync("/api/auth/me");
        Assert.Equal(HttpStatusCode.OK, meResp.StatusCode);
        var meUser = (await meResp.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("user");
        Assert.Equal(expectedPicture, meUser.GetProperty("picture").GetString());
        Assert.Equal(expectedPicture, meUser.GetProperty("avatarUrl").GetString());

        // 2. Password grant -> both access_token and id_token include "picture"
        var tokResp = await client.PostAsync("/oauth/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "password",
            ["client_id"] = "fleet-service",
            ["client_secret"] = "service-secret-demo",
            ["username"] = "admin@minisso.dev",
            ["password"] = "Admin@123",
            ["scope"] = "openid profile email"
        }));
        Assert.Equal(HttpStatusCode.OK, tokResp.StatusCode);
        var tokJson = await tokResp.Content.ReadFromJsonAsync<JsonElement>();
        var oauthAccess = handler.ReadJwtToken(tokJson.GetProperty("access_token").GetString()!);
        var oauthId = handler.ReadJwtToken(tokJson.GetProperty("id_token").GetString()!);
        Assert.Equal(expectedPicture, oauthAccess.Claims.FirstOrDefault(c => c.Type == "picture")?.Value);
        Assert.Equal(expectedPicture, oauthId.Claims.FirstOrDefault(c => c.Type == "picture")?.Value);
        Assert.Equal("true", oauthId.Claims.Single(c => c.Type == "email_verified").Value);

        // 3. Both /oauth/userinfo and /connect/userinfo return picture & avatarUrl
        foreach (var path in new[] { "/oauth/userinfo", "/connect/userinfo" })
        {
            using var uiReq = new HttpRequestMessage(HttpMethod.Get, path);
            uiReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", tokJson.GetProperty("access_token").GetString()!);
            var uiResp = await client.SendAsync(uiReq);
            Assert.Equal(HttpStatusCode.OK, uiResp.StatusCode);
            var uiJson = await uiResp.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal(expectedPicture, uiJson.GetProperty("picture").GetString());
            Assert.Equal(expectedPicture, uiJson.GetProperty("avatarUrl").GetString());
        }
    }

    [Fact]
    public async Task Notification_Feed_Public_Returns_Safe_Sorted_Items()
    {
        using var factory = new MiniSsoFactory();
        using var anonClient = CreateNoRedirectClient(factory);
        await factory.WaitSeededAsync();

        var resp = await anonClient.GetAsync("/api/v1/notifications/feed");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var body = await resp.Content.ReadAsStringAsync();
        Assert.DoesNotContain("FLEET-DEFAULT-2026", body);
        Assert.DoesNotContain("Admin@123", body);

        var json = JsonDocument.Parse(body).RootElement;
        var items = json.GetProperty("items").EnumerateArray().ToList();
        Assert.NotEmpty(items);
        Assert.True(items.Count <= 8);

        DateTime? prev = null;
        foreach (var item in items)
        {
            Assert.False(string.IsNullOrWhiteSpace(item.GetProperty("id").GetString()));
            Assert.False(string.IsNullOrWhiteSpace(item.GetProperty("level").GetString()));
            Assert.False(string.IsNullOrWhiteSpace(item.GetProperty("title").GetString()));
            Assert.False(string.IsNullOrWhiteSpace(item.GetProperty("desc").GetString()));
            Assert.False(string.IsNullOrWhiteSpace(item.GetProperty("href").GetString()));
            var ts = DateTime.Parse(item.GetProperty("time").GetString()!, null, System.Globalization.DateTimeStyles.RoundtripKind);
            if (prev.HasValue) Assert.True(prev.Value >= ts, "Feed items must be ordered newest first");
            prev = ts;
        }
    }

    public static readonly string[] FakeHosts =
    [
        "minipay-evil.onrender.com", "vinacore-minipay-x.vercel.app", "minisso.onrender.com", "evil.github.io", "evil.pages.dev",
        "vinacore-minipay.vercel.app.evil.com", "minigeo-v2.onrender.com"
    ];

    [Fact]
    public async Task DanhSachMayChu_Du40App_TenGiaVaTenDaBoBiTuChoi_CaCapVeCorsVaOAuth()
    {
        using var factory = new MiniSsoFactory();
        using var client = CreateNoRedirectClient(factory);
        await factory.WaitSeededAsync();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var apps = await db.EcosystemApps.ToListAsync();
        Assert.True(apps.Count >= 39);
        Assert.All(apps, a => Assert.Contains(new Uri(a.Url).Host, FleetHosts.Live));
        Assert.All(apps, a => Assert.Contains($"vinacore-{a.Slug}.vercel.app", FleetHosts.Live));
        // Tên đã bỏ trống vẫn còn trong bảng, và một địa chỉ riêng do quản trị tự đặt.
        apps[0].Url = "https://" + FleetHosts.Retired.First();
        apps[1].Url = "https://dms.khach-hang.vn";
        await db.SaveChangesAsync();

        await LoginAsAsync(client, "admin@minisso.dev", "Admin@123");
        async Task<HttpStatusCode> Mint(string origin) => (await client.PostAsJsonAsync("/api/auth/handoff/mint", new { targetOrigin = origin })).StatusCode;
        async Task<bool> Cors(string origin)
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, "/api/auth/me");
            req.Headers.Add("Origin", origin);
            return (await client.SendAsync(req)).Headers.Contains("Access-Control-Allow-Origin");
        }
        async Task<bool> OAuth(string host) => (await client.GetAsync("/oauth/authorize?response_type=code&client_id=vinacore-fleet-sso&scope=openid&code_challenge=x&code_challenge_method=S256&redirect_uri="
            + Uri.EscapeDataString($"https://{host}/auth/callback"))).StatusCode == HttpStatusCode.Redirect;

        var live = FleetHosts.Live.Where(h => h.EndsWith(".vercel.app") || h.EndsWith(".onrender.com")).ToList();
        Assert.Equal(40, live.Count(h => h.EndsWith(".vercel.app")));
        Assert.Equal(40, live.Count(h => h.EndsWith(".onrender.com")));
        foreach (var host in live)
        {
            Assert.True(await Mint("https://" + host) == HttpStatusCode.OK, host);
            Assert.True(await Cors("https://" + host), host);
            Assert.True(await OAuth(host), host);
        }
        // Địa chỉ riêng do quản trị đặt, cổng portal và worker.
        foreach (var origin in new[] { "https://dms.khach-hang.vn", "https://vinacore-portal.pages.dev", "https://vinacore-edge-gateway.kientlt59.workers.dev" })
            Assert.Equal(HttpStatusCode.OK, await Mint(origin));
        foreach (var (returnTo, kept) in new[] { ("https://vinacore-minipay.vercel.app/x", true), ("https://minipay-evil.onrender.com/x", false) })
        {
            var sync = await (await client.PostAsJsonAsync("/api/auth/handoff/edge-sync", new { returnTo })).Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal(kept, sync.GetProperty("establishUrl").GetString()!.Contains(Uri.EscapeDataString(returnTo)));
        }
        foreach (var host in FakeHosts)
        {
            Assert.True(await Mint("https://" + host) == HttpStatusCode.BadRequest, host);
            Assert.False(await Cors("https://" + host), host);
            Assert.False(await OAuth(host), host);
        }
        Assert.Equal(HttpStatusCode.BadRequest, await Mint("http://vinacore-minipay.vercel.app"));
        Assert.Equal(HttpStatusCode.BadRequest, await Mint("https://vinacore-minipay.vercel.app:8443"));

        await Seeder.SeedAsync(db);
        db.ChangeTracker.Clear();
        apps = await db.EcosystemApps.ToListAsync();
        Assert.DoesNotContain(apps, a => FleetHosts.Retired.Contains(new Uri(a.Url).Host));
        Assert.Contains(apps, a => a.Url == "https://dms.khach-hang.vn");
    }

    [Fact]
    public void MayTinhNoiBo_ChiDuocTinNgoaiProduction()
    {
        var old = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT");
        var fleet = new Client { ClientId = "vinacore-fleet-sso", RedirectUris = "http://localhost/auth/callback" };
        try
        {
            Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", "Production");
            Assert.False(FleetHosts.IsTrusted(new Uri("http://localhost:5173")));
            Assert.False(MiniSSO.Controllers.OAuthController.IsAllowedRedirectUri(fleet, "http://localhost/auth/callback"));
            Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", "Development");
            Assert.True(FleetHosts.IsTrusted(new Uri("http://localhost:5173")));
        }
        finally { Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", old); }
    }

    [Fact]
    public void ResolvePublicOrigin_Prioritizes_Trusted_Vercel_Origin_And_Rejects_Spoofed()
    {
        // 1. Proxied Vercel -> Render request carrying ?vcOrigin= for same app stays on Vercel
        var ctx1 = new Microsoft.AspNetCore.Http.DefaultHttpContext();
        ctx1.Request.Scheme = "https";
        ctx1.Request.Host = new Microsoft.AspNetCore.Http.HostString("minicskh-2afa.onrender.com");
        ctx1.Request.QueryString = new Microsoft.AspNetCore.Http.QueryString("?vcOrigin=https%3A%2F%2Fvinacore-minicskh.vercel.app");
        Assert.Equal("https://vinacore-minicskh.vercel.app", VinaCore.Core.Auth.VinaSsoAuthEndpoints.ResolvePublicOrigin(ctx1));

        // 2. Spoofed external or cross-app origin is rejected and falls back to Render host
        var ctx2 = new Microsoft.AspNetCore.Http.DefaultHttpContext();
        ctx2.Request.Scheme = "https";
        ctx2.Request.Host = new Microsoft.AspNetCore.Http.HostString("minicskh-2afa.onrender.com");
        ctx2.Request.QueryString = new Microsoft.AspNetCore.Http.QueryString("?vcOrigin=https%3A%2F%2Fevil.com");
        Assert.Equal("https://minicskh-2afa.onrender.com", VinaCore.Core.Auth.VinaSsoAuthEndpoints.ResolvePublicOrigin(ctx2));

        var ctx3 = new Microsoft.AspNetCore.Http.DefaultHttpContext();
        ctx3.Request.Scheme = "https";
        ctx3.Request.Host = new Microsoft.AspNetCore.Http.HostString("minicskh-2afa.onrender.com");
        ctx3.Request.Headers.Origin = "https://vinacore-minidms.vercel.app";
        Assert.Equal("https://minicskh-2afa.onrender.com", VinaCore.Core.Auth.VinaSsoAuthEndpoints.ResolvePublicOrigin(ctx3));

        // 3. Same-origin POST from Vercel Origin header preserves Vercel
        var ctx4 = new Microsoft.AspNetCore.Http.DefaultHttpContext();
        ctx4.Request.Scheme = "https";
        ctx4.Request.Host = new Microsoft.AspNetCore.Http.HostString("minicskh-2afa.onrender.com");
        ctx4.Request.Headers.Origin = "https://vinacore-minicskh.vercel.app";
        Assert.Equal("https://vinacore-minicskh.vercel.app", VinaCore.Core.Auth.VinaSsoAuthEndpoints.ResolvePublicOrigin(ctx4));

        // 4. Hot Auth authority routing prefers Vercel Functions with Render fallback when using canonical Render authority
        var hotList = VinaCore.Core.Auth.VinaSsoAuthEndpoints.ResolveHotAuthAuthorities("https://minisso-pw2f.onrender.com");
        Assert.Equal(2, hotList.Count);
        Assert.Equal("https://vinacore-minisso.vercel.app", hotList[0]);
        Assert.Equal("https://minisso-pw2f.onrender.com", hotList[1]);
        Assert.Single(VinaCore.Core.Auth.VinaSsoAuthEndpoints.ResolveHotAuthAuthorities("http://127.0.0.1:5000"));
    }

    [Fact]
    public async Task Demoted_Or_Revoked_Account_Loses_Access_At_Once_And_Admin_Cannot_Demote_Self()
    {
        using var factory = new MiniSsoFactory();
        using var admin = CreateNoRedirectClient(factory);
        using var second = CreateNoRedirectClient(factory);
        using var bearer = CreateNoRedirectClient(factory);
        await factory.WaitSeededAsync();
        await LoginAsAsync(admin, "admin@minisso.dev", "Admin@123");

        var made = await admin.PostAsJsonAsync("/api/v1/users", new { email = "phu@minisso.dev", password = "PhuTa@123", fullName = "Quản trị phụ", roles = "Admin", tenant = "VinaCore" });
        Assert.Equal(HttpStatusCode.OK, made.StatusCode);
        var id = (await made.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        var token = await LoginAsAsync(second, "phu@minisso.dev", "PhuTa@123");
        bearer.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);
        Assert.Equal(HttpStatusCode.OK, (await second.GetAsync("/api/v1/users")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await bearer.GetAsync("/api/v1/users")).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync($"/api/v1/users/{id}", new { roles = "Sales" })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await second.GetAsync("/api/v1/users")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await bearer.GetAsync("/api/v1/users")).StatusCode);

        var me = (await (await admin.GetAsync("/api/v1/users?q=admin@minisso.dev")).Content.ReadFromJsonAsync<JsonElement>()).GetProperty("items")[0].GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync($"/api/v1/users/{me}", new { roles = "Sales" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync("/api/v1/users")).StatusCode);

        // Đơn vị không có thật phải báo 400, không phải lỗi máy chủ
        var lost = await admin.PostAsJsonAsync("/api/v1/users", new { email = "lac@minisso.dev", password = "LacDonVi@1", orgUnitId = Guid.NewGuid() });
        Assert.Equal(HttpStatusCode.BadRequest, lost.StatusCode);
    }

    [Fact]
    public async Task Public_Client_Gets_No_Service_Token_And_Password_Grant_Respects_Mfa()
    {
        using var factory = new MiniSsoFactory();
        using var client = CreateNoRedirectClient(factory);
        await factory.WaitSeededAsync();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Clients.Add(new Client { ClientId = "cong-khai", Name = "Client công khai", AllowedGrants = "client_credentials", AllowedScopes = "openid,api", RedirectUris = "", IsActive = true });
            var sales = await db.Users.FirstAsync(u => u.Email == "sales@minisso.dev");
            db.UserMfaSettings.Add(new UserMfaSetting { UserId = sales.Id, IsEnabled = true, TotpSecretBase32 = "JBSWY3DPEHPK3PXP" });
            await db.SaveChangesAsync();
        }

        var open = await client.PostAsync("/oauth/token", new FormUrlEncodedContent(new Dictionary<string, string> { ["grant_type"] = "client_credentials", ["client_id"] = "cong-khai" }));
        Assert.Equal(HttpStatusCode.BadRequest, open.StatusCode);
        Assert.Contains("unauthorized_client", await open.Content.ReadAsStringAsync());

        var pw = await client.PostAsync("/oauth/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "password", ["client_id"] = "fleet-service", ["client_secret"] = "service-secret-demo", ["username"] = "sales@minisso.dev", ["password"] = "Sales@123", ["scope"] = "openid profile"
        }));
        Assert.Equal(HttpStatusCode.BadRequest, pw.StatusCode);
        Assert.DoesNotContain("access_token", await pw.Content.ReadAsStringAsync());
    }
}
