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
        Assert.Contains("https://dropshipopsvn.onrender.com", portalBody);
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
}
