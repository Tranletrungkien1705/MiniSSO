using System.Text.Json;

namespace MiniSSO.Services;

/// <summary>
/// Danh sách máy chủ của 40 app, dùng chung cho cấp vé đăng nhập, OAuth và CORS; serverless/sso-hot.mjs đọc cùng tệp serverless/fleet-hosts.json.
/// Phải khớp đúng tên: ai cũng đăng ký được tên bắt đầu bằng "mini" hay "vinacore-" trên onrender.com, vercel.app, github.io.
/// Thêm địa chỉ mới bằng biến môi trường CORS_ORIGINS (dạng https://ten-may-chu, cách nhau dấu phẩy).
/// </summary>
public static class FleetHosts
{
    private sealed record HostFile(string[] Live, string[] Retired);

    private static readonly HostFile Data = Load();

    public static readonly IReadOnlySet<string> Live = Data.Live.ToHashSet(StringComparer.OrdinalIgnoreCase);

    /// <summary>Tên cũ đã bỏ trống: người khác có thể đăng ký lại nên không tin dù còn nằm trong bảng ứng dụng.</summary>
    public static readonly IReadOnlySet<string> Retired = Data.Retired.ToHashSet(StringComparer.OrdinalIgnoreCase);

    // Program.cs ghi tên môi trường thật vào biến này, nên thiếu biến thì là Production.
    public static bool IsProduction =>
        string.Equals(Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT"), "Production", StringComparison.OrdinalIgnoreCase);

    public static bool IsTrusted(Uri uri)
    {
        if (uri.Scheme is not ("http" or "https")) return false;
        if (!IsProduction && uri.Host is ("localhost" or "127.0.0.1")) return true;
        var extra = Environment.GetEnvironmentVariable("CORS_ORIGINS") ?? "";
        if (extra.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Any(o => string.Equals(o.TrimEnd('/'), uri.GetLeftPart(UriPartial.Authority), StringComparison.OrdinalIgnoreCase))) return true;
        return uri.Scheme == "https" && uri.IsDefaultPort && Live.Contains(uri.Host);
    }

    private static HostFile Load()
    {
        using var stream = typeof(FleetHosts).Assembly.GetManifestResourceStream("fleet-hosts.json")!;
        return JsonSerializer.Deserialize<HostFile>(stream, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
    }
}
