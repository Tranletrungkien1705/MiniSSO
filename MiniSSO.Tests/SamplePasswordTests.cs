using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using MiniSSO.Data;
using MiniSSO.Domain;
using MiniSSO.Services;
using Xunit;

namespace MiniSSO.Tests;

/// <summary>Mật khẩu mẫu của Seeder nằm công khai trong mã nguồn: ở Production không vào được bằng đường nào, môi trường thử vẫn dùng được.</summary>
[Collection("VinaProcessEnvironment")]
public class SamplePasswordTests : IDisposable
{
    private readonly string? _oldEnv = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT");
    public void Dispose() => Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", _oldEnv);

    private static readonly (string Email, string Password)[] Samples =
    [
        ("admin@minisso.dev", "Admin@123"), ("sales@minisso.dev", "Sales@123"), ("dealer@minisso.dev", "Dealer@123"), ("staff.vinacore@vinacore.vn", "Staff@123")
    ];

    [Fact]
    public async Task Production_ChanMatKhauMau_MoiTruongThuVanVao_MatKhauRiengVanVao()
    {
        using var factory = new MiniSsoFactory();
        await factory.WaitSeededAsync();
        HttpClient New() => factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        async Task<(HttpStatusCode Status, string Body)> Login(string email, string password)
        {
            using var client = New();
            var r = await client.PostAsJsonAsync("/api/auth/login", new { email, password });
            return (r.StatusCode, await r.Content.ReadAsStringAsync());
        }
        async Task<HttpResponseMessage> Grant(string email, string password)
        {
            using var client = New();
            return await client.PostAsync("/oauth/token", new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "password", ["client_id"] = "fleet-service", ["client_secret"] = "service-secret-demo", ["username"] = email, ["password"] = password, ["scope"] = "openid profile"
            }));
        }

        async Task<(HttpStatusCode Status, string Body)> Service(string clientId, string secret)
        {
            using var client = New();
            var r = await client.PostAsync("/oauth/token", new FormUrlEncodedContent(new Dictionary<string, string> { ["grant_type"] = "client_credentials", ["client_id"] = clientId, ["client_secret"] = secret }));
            return (r.StatusCode, await r.Content.ReadAsStringAsync());
        }

        Assert.Equal(HttpStatusCode.OK, (await Service("fleet-service", "service-secret-demo")).Status);
        foreach (var (email, password) in Samples) Assert.Equal(HttpStatusCode.OK, (await Login(email, password)).Status);
        Assert.Equal(HttpStatusCode.OK, (await Grant("sales@minisso.dev", "Sales@123")).StatusCode);

        using var admin = New();
        var session = await (await admin.PostAsJsonAsync("/api/auth/login", new { email = "admin@minisso.dev", password = "Admin@123" })).Content.ReadFromJsonAsync<JsonElement>();
        admin.DefaultRequestHeaders.Authorization = new("Bearer", session.GetProperty("accessToken").GetString());

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Users.Add(new AppUser { Email = "rieng@thu.vn", FullName = "Mật khẩu riêng", Roles = "User", Tenant = "VinaCore", PasswordHash = PasswordHasher.Hash("Rieng-Mk-9x") });
        db.Clients.Add(new Client { ClientId = "dich-vu-rieng", Name = "Khóa riêng", ClientSecretHash = PasswordHasher.Hash("khoa-rieng-1"), AllowedGrants = "client_credentials", AllowedScopes = "api", RedirectUris = "", IsActive = true });
        // Bật xác thực 2 lớp cũng phải bị chặn từ bước mật khẩu, không được cấp mã thử thách.
        var dealer = await db.Users.FirstAsync(u => u.Email == "dealer@minisso.dev");
        db.UserMfaSettings.Add(new UserMfaSetting { UserId = dealer.Id, IsEnabled = true, TotpSecretBase32 = "JBSWY3DPEHPK3PXP" });
        await db.SaveChangesAsync();
        Task<List<string>> Rows() => db.Users.AsNoTracking().OrderBy(u => u.Email).Select(u => u.Email + u.PasswordHash + u.Roles + u.IsActive + u.FailedLoginCount + u.LockoutEndUtc + u.LastLoginAt).ToListAsync();
        var before = await Rows();

        Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", "Production");
        foreach (var (email, password) in Samples)
            foreach (var typed in new[] { password, $" {password} " })
            {
                var (status, body) = await Login(email, typed);
                Assert.Equal(HttpStatusCode.Forbidden, status);
                Assert.Contains("sample_password", body);
                Assert.DoesNotContain("accessToken", body);
                Assert.DoesNotContain("challengeToken", body);
            }
        Assert.Equal(HttpStatusCode.BadRequest, (await Grant("sales@minisso.dev", "Sales@123")).StatusCode);
        Assert.Equal(before, await Rows()); // chỉ từ chối, không khóa hay sửa tài khoản
        Assert.Equal(9, await db.SecurityAuditLogs.CountAsync(l => l.Action == "LOGIN_BLOCKED_SAMPLE_PASSWORD" && l.Severity == "CRITICAL"));

        // Sai mật khẩu không được lộ là tài khoản đang dùng mật khẩu mẫu.
        Assert.Equal(HttpStatusCode.Unauthorized, (await Login("admin@minisso.dev", "Sales@123")).Status);
        Assert.Equal(HttpStatusCode.OK, (await Login("rieng@thu.vn", "Rieng-Mk-9x")).Status);
        Assert.Equal(HttpStatusCode.OK, (await Grant("rieng@thu.vn", "Rieng-Mk-9x")).StatusCode);

        // Khóa client mẫu: không lấy được token vai service; đăng nhập bằng mật khẩu qua khóa này vẫn chạy (Grant ở trên).
        var service = await Service("fleet-service", "service-secret-demo");
        Assert.Equal(HttpStatusCode.BadRequest, service.Status);
        Assert.Contains("invalid_client", service.Body);
        Assert.Equal(1, await db.SecurityAuditLogs.CountAsync(l => l.Action == "TOKEN_BLOCKED_SAMPLE_SECRET" && l.Severity == "CRITICAL"));
        Assert.Equal(HttpStatusCode.OK, (await Service("dich-vu-rieng", "khoa-rieng-1")).Status);

        static async Task Rejected(HttpResponseMessage r)
        {
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
            Assert.Equal(PasswordHasher.SampleRejected, (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString());
        }
        foreach (var (_, password) in Samples)
        {
            await Rejected(await admin.PostAsJsonAsync($"/api/v1/users/{dealer.Id}/reset-password", new { newPassword = password }));
            await Rejected(await admin.PostAsJsonAsync("/api/v1/users", new { email = "moi1@thu.vn", password, fullName = "A", roles = "User" }));
            await Rejected(await New().PostAsJsonAsync("/api/auth/register", new { email = "moi2@thu.vn", password, fullName = "A", consentProfileAndLogin = true }));
        }

        // Quản trị đặt mật khẩu mới thì tài khoản mẫu dùng lại được.
        var sales = await db.Users.AsNoTracking().FirstAsync(u => u.Email == "sales@minisso.dev");
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsJsonAsync($"/api/v1/users/{sales.Id}/reset-password", new { newPassword = "Sales-Moi-77" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Login("sales@minisso.dev", "Sales-Moi-77")).Status);
    }
}
