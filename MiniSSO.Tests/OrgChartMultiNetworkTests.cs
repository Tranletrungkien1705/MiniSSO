using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using MiniSSO.Data;
using Xunit;

namespace MiniSSO.Tests;

public class OrgChartMultiNetworkTests(MiniSsoFactory factory) : IClassFixture<MiniSsoFactory>
{
    private async Task<HttpClient> CreateAdminClientAsync()
    {
        await factory.WaitSeededAsync();
        var client = factory.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = true
        });
        var resp = await client.PostAsJsonAsync("/api/auth/login", new { email = "admin@minisso.dev", password = "Admin@123" });
        resp.EnsureSuccessStatusCode();
        return client;
    }

    [Fact]
    public async Task Five_Networks_LegalOrgs_Vs_Departments_And_Staff_Presence_Work()
    {
        using var admin = await CreateAdminClientAsync();

        // 1. All 5 OrgNetworks exist with legalOrgCount, departmentCount & userCount
        var netResp = await admin.GetAsync("/api/org-chart/networks");
        Assert.Equal(HttpStatusCode.OK, netResp.StatusCode);
        var nets = await netResp.Content.ReadFromJsonAsync<JsonElement>();
        var netList = nets.EnumerateArray().ToList();
        Assert.True(netList.Count >= 5);

        var expectedCodes = new[] { "NET-VINACORE", "NET-PARTNER", "NET-MFG-WMS", "NET-RETAIL-ECOM", "NET-FIN-TAX" };
        foreach (var code in expectedCodes)
        {
            var net = netList.FirstOrDefault(n => n.GetProperty("code").GetString() == code);
            Assert.Equal(JsonValueKind.Object, net.ValueKind);
            Assert.True(net.GetProperty("legalOrgCount").GetInt32() >= 2, $"Network {code} must have >= 2 legal orgs");
            Assert.True(net.GetProperty("userCount").GetInt32() >= 1, $"Network {code} must have >= 1 staff user");
        }

        // 2. Legal Orgs ONLY mode (includeDepartments=false) hides all PhongBan units
        var legalResp = await admin.GetAsync("/api/v1/org-units/chart?includeDepartments=false");
        Assert.Equal(HttpStatusCode.OK, legalResp.StatusCode);
        var legalJson = await legalResp.Content.ReadFromJsonAsync<JsonElement>();
        var legalUnits = legalJson.GetProperty("units").EnumerateArray().ToList();
        Assert.NotEmpty(legalUnits);
        Assert.All(legalUnits, u =>
        {
            Assert.False(u.GetProperty("isDepartment").GetBoolean());
            Assert.NotEqual("PhongBan", u.GetProperty("orgType").GetString());
        });
        var summary = legalJson.GetProperty("summary");
        Assert.True(summary.GetProperty("networkCount").GetInt32() >= 5);
        Assert.True(summary.GetProperty("legalOrgCount").GetInt32() == legalUnits.Count);
        Assert.True(summary.GetProperty("departmentCount").GetInt32() >= 8);

        // 3. Include departments mode (includeDepartments=true) includes PhongBan units
        var allResp = await admin.GetAsync("/api/v1/org-units/chart?includeDepartments=true");
        Assert.Equal(HttpStatusCode.OK, allResp.StatusCode);
        var allJson = await allResp.Content.ReadFromJsonAsync<JsonElement>();
        var allUnits = allJson.GetProperty("units").EnumerateArray().ToList();
        Assert.Contains(allUnits, u => u.GetProperty("isDepartment").GetBoolean() && u.GetProperty("orgType").GetString() == "PhongBan");
        Assert.Equal(summary.GetProperty("legalOrgCount").GetInt32() + summary.GetProperty("departmentCount").GetInt32(), allUnits.Count);

        // 4. Filtering by specific NetworkId (NET-MFG-WMS) returns only its units + scoped users filter works
        var mfgNet = netList.First(n => n.GetProperty("code").GetString() == "NET-MFG-WMS");
        var mfgNetId = mfgNet.GetProperty("id").GetString()!;
        var mfgChart = await (await admin.GetAsync($"/api/v1/org-units/chart?networkId={mfgNetId}&includeDepartments=false")).Content.ReadFromJsonAsync<JsonElement>();
        var mfgUnits = mfgChart.GetProperty("units").EnumerateArray().ToList();
        Assert.NotEmpty(mfgUnits);
        Assert.All(mfgUnits, u => Assert.Equal("NET-MFG-WMS", u.GetProperty("networkCode").GetString()));

        var mfgUsers = await (await admin.GetAsync($"/api/rbac/users?networkId={mfgNetId}&page=1&pageSize=15")).Content.ReadFromJsonAsync<JsonElement>();
        var mfgUserItems = mfgUsers.GetProperty("items").EnumerateArray().ToList();
        Assert.True(mfgUserItems.Count >= 2);
        Assert.All(mfgUserItems, u => Assert.Equal(mfgNetId, u.GetProperty("networkId").GetString()));

        // 5. i18n disambiguation between /org-chart and /clients
        var vi = await (await admin.GetAsync("/api/v1/i18n/vi")).Content.ReadFromJsonAsync<JsonElement>();
        var msgs = vi.GetProperty("messages");
        Assert.DoesNotContain("Mạng lưới", msgs.GetProperty("menu.clients").GetString() ?? "");
        Assert.Contains("Mạng lưới", msgs.GetProperty("menu.org_chart").GetString() ?? "");
    }

    [Fact]
    public async Task Seeder_Heals_Legacy_Null_OrgTypes_And_Expands_Networks_Idempotently()
    {
        await factory.WaitSeededAsync();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        // Simulate legacy Neon DB state: OrgType is null on KVH and VINACORE, and NET-MFG-WMS was missing
        var kvh = await db.OrgUnits.FirstAsync(o => o.Code == "KVH");
        var vcRoot = await db.OrgUnits.FirstAsync(o => o.Code == "VINACORE");
        kvh.OrgType = null;
        vcRoot.OrgType = null;
        var pn = await db.OrgNetworks.FirstAsync(n => n.Code == "NET-PARTNER");
        pn.Name = "Mạng lưới Đại lý Liên kết";
        await db.SaveChangesAsync();

        await Seeder.SeedAsync(db);

        var healedKvh = await db.OrgUnits.AsNoTracking().FirstAsync(o => o.Code == "KVH");
        var healedVc = await db.OrgUnits.AsNoTracking().FirstAsync(o => o.Code == "VINACORE");
        var healedPn = await db.OrgNetworks.AsNoTracking().FirstAsync(n => n.Code == "NET-PARTNER");
        Assert.Equal("PhongBan", healedKvh.OrgType);
        Assert.Equal("TapDoan", healedVc.OrgType);
        Assert.Equal("Đại lý Phân phối Ô tô", healedPn.Name);
        Assert.True(await db.OrgNetworks.CountAsync() >= 5);
    }
}
