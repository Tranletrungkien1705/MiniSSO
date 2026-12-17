using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace MiniSSO.Tests;

public class DomainWorkflowE2ETests(MiniSsoFactory factory) : IClassFixture<MiniSsoFactory>
{
    private HttpClient CreateClient() =>
        factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = true
        });

    [Fact]
    public async Task EndToEnd_OidcDiscoveryJwks_Login_HandoffMintExchangeRevoke_OrgChart_And_RbacCheck()
    {
        await factory.WaitSeededAsync();
        using var client = CreateClient();

        // 1. OIDC Discovery & JWKS
        var discoResp = await client.GetAsync("/.well-known/openid-configuration");
        Assert.Equal(HttpStatusCode.OK, discoResp.StatusCode);
        var discoJson = await discoResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(string.IsNullOrWhiteSpace(discoJson.GetProperty("issuer").GetString()));
        Assert.False(string.IsNullOrWhiteSpace(discoJson.GetProperty("authorization_endpoint").GetString()));
        Assert.False(string.IsNullOrWhiteSpace(discoJson.GetProperty("token_endpoint").GetString()));
        Assert.False(string.IsNullOrWhiteSpace(discoJson.GetProperty("jwks_uri").GetString()));

        var jwksResp = await client.GetAsync("/.well-known/jwks.json");
        Assert.Equal(HttpStatusCode.OK, jwksResp.StatusCode);
        var jwksJson = await jwksResp.Content.ReadFromJsonAsync<JsonElement>();
        var keys = jwksJson.GetProperty("keys").EnumerateArray().ToList();
        Assert.NotEmpty(keys);
        Assert.Equal("RSA", keys[0].GetProperty("kty").GetString());
        Assert.False(string.IsNullOrWhiteSpace(keys[0].GetProperty("kid").GetString()));
        Assert.False(string.IsNullOrWhiteSpace(keys[0].GetProperty("n").GetString()));
        Assert.False(string.IsNullOrWhiteSpace(keys[0].GetProperty("e").GetString()));

        // 2. Login as Admin
        var loginResp = await client.PostAsJsonAsync("/api/auth/login", new
        {
            email = "admin@minisso.dev",
            password = "Admin@123"
        });
        Assert.Equal(HttpStatusCode.OK, loginResp.StatusCode);
        var loginJson = await loginResp.Content.ReadFromJsonAsync<JsonElement>();
        var accessToken = loginJson.GetProperty("accessToken").GetString()!;
        var refreshToken = loginJson.GetProperty("refreshToken").GetString()!;
        var userObj = loginJson.GetProperty("user");
        var userId = userObj.GetProperty("id").GetGuid();
        var sessionId = userObj.GetProperty("sessionId").GetGuid();
        Assert.False(string.IsNullOrWhiteSpace(accessToken));
        Assert.False(string.IsNullOrWhiteSpace(refreshToken));

        // 3. Handoff Mint -> Exchange -> Single-Use Guard -> Revoke
        var targetOrigin = "http://127.0.0.1:5080";

        // Disallowed origin must be rejected
        var badOriginMint = await client.PostAsJsonAsync("/api/auth/handoff/mint", new
        {
            refreshToken,
            targetOrigin = "https://evil.example.com"
        });
        Assert.Equal(HttpStatusCode.BadRequest, badOriginMint.StatusCode);

        // Mint valid handoff ticket
        var mintResp = await client.PostAsJsonAsync("/api/auth/handoff/mint", new
        {
            refreshToken,
            targetOrigin
        });
        Assert.Equal(HttpStatusCode.OK, mintResp.StatusCode);
        var mintJson = await mintResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(mintJson.GetProperty("ok").GetBoolean());
        var ticket = mintJson.GetProperty("ticket").GetString()!;
        Assert.StartsWith("vcht_", ticket);

        // Exchange ticket for child-app tokens
        var exchResp = await client.PostAsJsonAsync("/api/auth/handoff/exchange", new
        {
            ticket,
            targetOrigin
        });
        Assert.Equal(HttpStatusCode.OK, exchResp.StatusCode);
        var exchJson = await exchResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(exchJson.GetProperty("ok").GetBoolean());
        var childAccess = exchJson.GetProperty("accessToken").GetString()!;
        var childRefresh = exchJson.GetProperty("refreshToken").GetString()!;
        Assert.False(string.IsNullOrWhiteSpace(childAccess));
        Assert.False(string.IsNullOrWhiteSpace(childRefresh));

        // Replay of the same single-use ticket must fail
        var replayResp = await client.PostAsJsonAsync("/api/auth/handoff/exchange", new
        {
            ticket,
            targetOrigin
        });
        Assert.Equal(HttpStatusCode.Unauthorized, replayResp.StatusCode);

        // Revoke handoff session & refresh tokens
        var revokeResp = await client.PostAsJsonAsync("/api/auth/handoff/revoke", new
        {
            refreshToken = childRefresh,
            reason = "E2EWorkflowRevoke"
        });
        Assert.Equal(HttpStatusCode.OK, revokeResp.StatusCode);

        // Session status must immediately report active=false
        var statusResp = await client.GetAsync($"/api/auth/session-status?sid={sessionId}&uid={userId}");
        Assert.Equal(HttpStatusCode.OK, statusResp.StatusCode);
        var statusJson = await statusResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(statusJson.GetProperty("active").GetBoolean());

        // Minting with revoked refreshToken must now fail with 401
        using var unauthedClient = CreateClient();
        var revokedMint = await unauthedClient.PostAsJsonAsync("/api/auth/handoff/mint", new
        {
            refreshToken,
            targetOrigin
        });
        Assert.Equal(HttpStatusCode.Unauthorized, revokedMint.StatusCode);

        // 4. Org Chart & RBAC Role Check
        // Re-login as Admin with fresh Bearer token
        var adminLogin2 = await unauthedClient.PostAsJsonAsync("/api/auth/login", new
        {
            email = "admin@minisso.dev",
            password = "Admin@123"
        });
        Assert.Equal(HttpStatusCode.OK, adminLogin2.StatusCode);
        var adminBearer = (await adminLogin2.Content.ReadFromJsonAsync<JsonElement>())
            .GetProperty("accessToken").GetString()!;

        using var adminApi = CreateClient();
        adminApi.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminBearer);

        var netsResp = await adminApi.GetAsync("/api/org-chart/networks");
        Assert.Equal(HttpStatusCode.OK, netsResp.StatusCode);
        var nets = await netsResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(nets.GetArrayLength() >= 5);

        var chartResp = await adminApi.GetAsync("/api/v1/org-units/chart?includeDepartments=true");
        Assert.Equal(HttpStatusCode.OK, chartResp.StatusCode);
        var chartJson = await chartResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(chartJson.GetProperty("units").GetArrayLength() > 0);

        var matrixResp = await adminApi.GetAsync("/api/rbac/matrix");
        Assert.Equal(HttpStatusCode.OK, matrixResp.StatusCode);
        var matrixJson = await matrixResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(matrixJson.GetProperty("roles").GetArrayLength() > 0);
        Assert.True(matrixJson.GetProperty("permissions").GetArrayLength() > 0);

        var scopedUsersResp = await adminApi.GetAsync("/api/rbac/users?page=1&pageSize=15");
        Assert.Equal(HttpStatusCode.OK, scopedUsersResp.StatusCode);
        Assert.True((await scopedUsersResp.Content.ReadFromJsonAsync<JsonElement>())
            .GetProperty("items").GetArrayLength() > 0);

        // Non-admin user must receive 403 Forbidden on admin RBAC endpoints
        using var salesClient = CreateClient();
        var salesLogin = await salesClient.PostAsJsonAsync("/api/auth/login", new
        {
            email = "sales@minisso.dev",
            password = "Sales@123"
        });
        Assert.Equal(HttpStatusCode.OK, salesLogin.StatusCode);
        var salesBearer = (await salesLogin.Content.ReadFromJsonAsync<JsonElement>())
            .GetProperty("accessToken").GetString()!;

        using var salesApi = CreateClient();
        salesApi.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", salesBearer);
        Assert.Equal(HttpStatusCode.Forbidden, (await salesApi.GetAsync("/api/rbac/matrix")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await salesApi.PostAsJsonAsync("/api/rbac/matrix", new { grants = Array.Empty<object>() })).StatusCode);
    }
}
