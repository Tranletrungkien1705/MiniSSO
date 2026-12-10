using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;

namespace MiniSSO.Tests;

public class PlatformConfigTests(MiniSsoFactory factory) : IClassFixture<MiniSsoFactory>
{
    [Fact]
    public async Task Public_I18n_Vi_And_En_And_SystemConfig_And_Notifications_Work()
    {
        var client = factory.CreateClient();

        // 1. VI dictionary from DB
        var viRes = await client.GetAsync("/api/v1/i18n/vi");
        Assert.Equal(HttpStatusCode.OK, viRes.StatusCode);
        var viJson = await viRes.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("vi", viJson.GetProperty("lang").GetString());
        Assert.True(viJson.GetProperty("count").GetInt32() >= 30);
        Assert.Equal("Tổng quan", viJson.GetProperty("messages").GetProperty("menu.overview").GetString());

        // 2. EN dictionary from DB
        var enRes = await client.GetAsync("/api/v1/i18n/en");
        Assert.Equal(HttpStatusCode.OK, enRes.StatusCode);
        var enJson = await enRes.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("en", enJson.GetProperty("lang").GetString());
        Assert.Equal("Overview", enJson.GetProperty("messages").GetProperty("menu.overview").GetString());

        // 3. Public System Settings from DB
        var cfgRes = await client.GetAsync("/api/v1/system/config");
        Assert.Equal(HttpStatusCode.OK, cfgRes.StatusCode);
        var cfgJson = await cfgRes.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("VinaCore Group", cfgJson.GetProperty("config").GetProperty("branding.company_name").GetString());

        // 4. Active System Notifications from DB (clean default — no fake seeded notifications)
        var notifRes = await client.GetAsync("/api/v1/system/notifications");
        Assert.Equal(HttpStatusCode.OK, notifRes.StatusCode);
        var notifList = await notifRes.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(JsonValueKind.Array, notifList.ValueKind);
    }
}
