using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using MiniSSO.Data;
using MiniSSO.Services;
using Xunit;

namespace MiniSSO.Tests;

public sealed class SsoCopilotTestFactory : WebApplicationFactory<Program>, IDisposable
{
    private readonly string _dbPath = Path.Combine(Path.GetTempPath(), $"minisso_copilot_{Guid.NewGuid():N}.db");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, cfg) =>
        {
            cfg.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = $"Data Source={_dbPath}"
            });
        });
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

public class SsoAdminCopilotTests
{
    private static HttpClient CreateClient(SsoCopilotTestFactory factory)
        => factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = true });

    private static async Task LoginAsync(HttpClient client, string email, string password)
    {
        var resp = await client.PostAsJsonAsync("/api/auth/login", new { email, password });
        resp.EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task SsoAdminCopilot_Meta_Enforces_Rbac_Between_Guest_Sales_And_Admin()
    {
        using var factory = new SsoCopilotTestFactory();
        using var guestClient = CreateClient(factory);
        using var salesClient = CreateClient(factory);
        await factory.WaitSeededAsync();

        // Unauthenticated Guest -> empty allowedTools & 401 Unauthorized on chat
        var guestMeta = await (await guestClient.GetAsync("/api/v1/copilot/meta")).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("SsoAdminCopilot", guestMeta.GetProperty("persona").GetProperty("botName").GetString());
        var guestTools = guestMeta.GetProperty("allowedTools").EnumerateArray()
            .Select(x => x.GetProperty("name").GetString()).ToList();
        Assert.Empty(guestTools);

        foreach (var restrictedPrompt in new[]
        {
            "Tra cứu tài khoản và phiên đăng nhập SSO hiện tại",
            "Báo cáo tuân thủ đồng thuận NĐ 13/2023 v2026.1",
            "Thu hồi toàn bộ phiên của sales@minisso.dev lý do test"
        })
        {
            var blockedResp = await guestClient.PostAsJsonAsync("/api/v1/copilot/chat", new { message = restrictedPrompt });
            Assert.Equal(HttpStatusCode.Unauthorized, blockedResp.StatusCode);
        }

        // Sales role CAN run list_portal_services_39, cannot elevate via request.role or call Admin tools
        await LoginAsync(salesClient, "sales@minisso.dev", "Sales@123");
        var salesMeta = await (await salesClient.GetAsync("/api/v1/copilot/meta")).Content.ReadFromJsonAsync<JsonElement>();
        var salesTools = salesMeta.GetProperty("allowedTools").EnumerateArray()
            .Select(x => x.GetProperty("name").GetString()).ToList();
        Assert.Contains("list_portal_services_39", salesTools);
        Assert.DoesNotContain("revoke_user_sessions_draft", salesTools);

        var portalChat = await salesClient.PostAsJsonAsync("/api/v1/copilot/chat", new
        {
            message = "Liệt kê 39 ứng dụng trên Portal VinaCore"
        });
        Assert.Equal(HttpStatusCode.OK, portalChat.StatusCode);
        var portalJson = await portalChat.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("list_portal_services_39", portalJson.GetProperty("toolExecuted").GetString());
        Assert.Contains("39", portalJson.GetProperty("reply").GetString());
        var portalTableRows = portalJson.GetProperty("table").GetProperty("rows").GetArrayLength();
        Assert.True(portalTableRows >= 10);

        var salesBlocked = await salesClient.PostAsJsonAsync("/api/v1/copilot/chat", new
        {
            message = "Thu hồi toàn bộ phiên của admin@minisso.dev",
            role = "Admin"
        });
        Assert.Equal(HttpStatusCode.Forbidden, salesBlocked.StatusCode);

        // Existing native ConsentController Admin guard stays intact
        var salesRecordsResp = await salesClient.GetAsync("/api/v1/consent/records");
        Assert.Equal(HttpStatusCode.Forbidden, salesRecordsResp.StatusCode);
    }

    [Fact]
    public async Task SsoAdminCopilot_Admin_Runs_All_Four_Tools_And_ConfirmCard_Revokes_Session()
    {
        using var factory = new SsoCopilotTestFactory();
        using var salesClient = CreateClient(factory);
        using var adminClient = CreateClient(factory);
        await factory.WaitSeededAsync();

        // Create an active SSO session for sales@minisso.dev
        await LoginAsync(salesClient, "sales@minisso.dev", "Sales@123");
        await LoginAsync(adminClient, "admin@minisso.dev", "Admin@123");

        // Admin meta includes all 4 tools
        var adminMeta = await (await adminClient.GetAsync("/api/v1/copilot/meta")).Content.ReadFromJsonAsync<JsonElement>();
        var adminTools = adminMeta.GetProperty("allowedTools").EnumerateArray()
            .Select(x => x.GetProperty("name").GetString()).ToHashSet();
        Assert.Contains("list_portal_services_39", adminTools);
        Assert.Contains("search_sso_users_and_sessions", adminTools);
        Assert.Contains("get_consent_compliance_summary", adminTools);
        Assert.Contains("revoke_user_sessions_draft", adminTools);

        // Tool 2: Search users & sessions
        var userResp = await adminClient.PostAsJsonAsync("/api/v1/copilot/chat", new
        {
            message = "Tra cứu tài khoản sales@minisso.dev và phiên đăng nhập SSO hiện tại"
        });
        Assert.Equal(HttpStatusCode.OK, userResp.StatusCode);
        var userBody = await userResp.Content.ReadAsStringAsync();
        var userJson = JsonDocument.Parse(userBody).RootElement;
        Assert.Equal("search_sso_users_and_sessions", userJson.GetProperty("toolExecuted").GetString());
        Assert.Contains("sales@minisso.dev", userBody);
        Assert.DoesNotContain("PasswordHash", userBody, StringComparison.OrdinalIgnoreCase);

        // Tool 3: NĐ 13/2023 compliance summary
        var consentResp = await adminClient.PostAsJsonAsync("/api/v1/copilot/chat", new
        {
            message = "Báo cáo tuân thủ đồng thuận NĐ 13/2023 v2026.1"
        });
        Assert.Equal(HttpStatusCode.OK, consentResp.StatusCode);
        var consentJson = await consentResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("get_consent_compliance_summary", consentJson.GetProperty("toolExecuted").GetString());
        Assert.Contains("NĐ 13/2023", consentJson.GetProperty("reply").GetString());
        Assert.Contains("sales@minisso.dev", consentJson.GetProperty("reply").GetString());

        // Verify sales has at least 1 active session before Confirm Card
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var salesUser = await db.Users.FirstAsync(u => u.Email == "sales@minisso.dev");
            var beforeActive = await db.UserSessions.CountAsync(s => s.UserId == salesUser.Id && s.IsActive);
            Assert.True(beforeActive >= 1);
        }

        // Tool 4: Revoke sessions -> must issue PendingAction (no DB mutation yet)
        var draftResp = await adminClient.PostAsJsonAsync("/api/v1/copilot/chat", new
        {
            message = "Thu hồi toàn bộ phiên của sales@minisso.dev lý do Kiểm tra bảo mật"
        });
        Assert.Equal(HttpStatusCode.OK, draftResp.StatusCode);
        var draftJson = await draftResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(draftJson.TryGetProperty("pendingAction", out var pendingEl) && pendingEl.ValueKind == JsonValueKind.Object);
        var actionId = pendingEl.GetProperty("actionId").GetString()!;
        Assert.False(string.IsNullOrWhiteSpace(actionId));

        // Still active prior to confirm
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var salesUser = await db.Users.FirstAsync(u => u.Email == "sales@minisso.dev");
            Assert.True(await db.UserSessions.AnyAsync(s => s.UserId == salesUser.Id && s.IsActive));
        }

        // Owner mismatch blocked (sales cannot confirm admin's action)
        var mismatchResp = await salesClient.PostAsync($"/api/v1/copilot/confirm/{actionId}", null);
        Assert.Equal(HttpStatusCode.Forbidden, mismatchResp.StatusCode);

        // Confirm by admin executes real revocation + audit log
        var confirmResp = await adminClient.PostAsync($"/api/v1/copilot/confirm/{actionId}", null);
        Assert.Equal(HttpStatusCode.OK, confirmResp.StatusCode);
        var confirmJson = await confirmResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("revoke_user_sessions_draft", confirmJson.GetProperty("toolExecuted").GetString());
        Assert.StartsWith("SSO-REV-", confirmJson.GetProperty("entityCode").GetString());

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var salesUser = await db.Users.FirstAsync(u => u.Email == "sales@minisso.dev");
            Assert.False(await db.UserSessions.AnyAsync(s => s.UserId == salesUser.Id && s.IsActive));
            Assert.True(await db.SecurityAuditLogs.AnyAsync(a => a.Action == "COPILOT_REVOKE_ALL_SESSIONS" && a.TargetId == salesUser.Id.ToString()));
        }

        // Cancel flow works without mutating
        var draft2 = await (await adminClient.PostAsJsonAsync("/api/v1/copilot/chat", new
        {
            message = "Thu hồi toàn bộ phiên của dealer@minisso.dev"
        })).Content.ReadFromJsonAsync<JsonElement>();
        var cancelId = draft2.GetProperty("pendingAction").GetProperty("actionId").GetString()!;
        var cancelResp = await adminClient.PostAsync($"/api/v1/copilot/cancel/{cancelId}", null);
        Assert.Equal(HttpStatusCode.OK, cancelResp.StatusCode);

        // Native ConsentController admin endpoint remains 200 OK for Admin
        var recordsResp = await adminClient.GetAsync("/api/v1/consent/records");
        Assert.Equal(HttpStatusCode.OK, recordsResp.StatusCode);

        // Regression: "quét cho tôi có bao nhiều user active" MUST invoke search_sso_users_and_sessions (NEVER system/notifications!) + return dynamic follow-up prompts
        var activeScanResp = await adminClient.PostAsJsonAsync("/api/v1/copilot/chat", new { message = "quét cho tôi có bao nhiều user active" });
        Assert.Equal(HttpStatusCode.OK, activeScanResp.StatusCode);
        var activeScanJson = await activeScanResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("search_sso_users_and_sessions", activeScanJson.GetProperty("toolExecuted").GetString());
        var activeReply = activeScanJson.GetProperty("reply").GetString() ?? "";
        Assert.Contains("đang hoạt động (active)", activeReply);
        Assert.DoesNotContain("notifications", activeReply, StringComparison.OrdinalIgnoreCase);
        Assert.True(activeScanJson.GetProperty("table").GetProperty("rows").GetArrayLength() >= 1);
        var followUps = activeScanJson.GetProperty("suggestedPrompts").EnumerateArray().Select(x => x.GetString()).ToList();
        Assert.True(followUps.Count >= 3);
        Assert.All(followUps, f => Assert.False(string.IsNullOrWhiteSpace(f)));
        Assert.DoesNotContain(followUps, f => f != null && f.Contains("notifications", StringComparison.OrdinalIgnoreCase));
        Assert.Contains(followUps, f => f != null && (
            f.Contains("tài khoản", StringComparison.OrdinalIgnoreCase) ||
            f.Contains("scopes", StringComparison.OrdinalIgnoreCase) ||
            f.Contains("tenant", StringComparison.OrdinalIgnoreCase) ||
            f.Contains("MFA", StringComparison.OrdinalIgnoreCase)));
    }
}
