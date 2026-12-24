using System.Xml.Linq;
using Microsoft.AspNetCore.DataProtection.Repositories;
using Microsoft.EntityFrameworkCore;
using MiniSSO.Data;

namespace MiniSSO.Services;

/// <summary>
/// Lưu ASP.NET Core DataProtection Keys bền vững trong PostgreSQL/SQLite
/// để cookie đăng nhập minisso.sid KHÔNG bị mất mỗi khi Render restart hoặc redeploy container.
/// </summary>
public sealed class DbDataProtectionKeyRepository(IServiceScopeFactory scopeFactory) : IXmlRepository
{
    private static void EnsureTable(AppDbContext db)
    {
        var conn = db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) conn.Open();
        // Bộ chạy DDL chung có khóa: hai tiến trình cùng tạo bảng trên PostgreSQL không lỗi trùng.
        VinaCore.Core.Data.VinaSafeMigrator.ExecuteDdlAsync(conn, """
            CREATE TABLE IF NOT EXISTS "DataProtectionKeys" (
                "Id" TEXT PRIMARY KEY,
                "FriendlyName" TEXT NOT NULL,
                "Xml" TEXT NOT NULL,
                "CreatedAtUtc" TEXT NOT NULL
            );
            """).GetAwaiter().GetResult();
    }

    public IReadOnlyCollection<XElement> GetAllElements()
    {
        try
        {
            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            EnsureTable(db);
            var conn = db.Database.GetDbConnection();
            if (conn.State != System.Data.ConnectionState.Open) conn.Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = """SELECT "Xml" FROM "DataProtectionKeys" ORDER BY "CreatedAtUtc" ASC""";
            var list = new List<XElement>();
            using var reader = cmd.ExecuteReader();
            while (reader.Read())
            {
                if (!reader.IsDBNull(0))
                {
                    list.Add(XElement.Parse(reader.GetString(0)));
                }
            }
            return list;
        }
        catch
        {
            return Array.Empty<XElement>();
        }
    }

    public void StoreElement(XElement element, string friendlyName)
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        EnsureTable(db);
        var conn = db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open) conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            INSERT INTO "DataProtectionKeys" ("Id", "FriendlyName", "Xml", "CreatedAtUtc")
            VALUES (@id, @name, @xml, @ts)
            """;
        var pId = cmd.CreateParameter(); pId.ParameterName = "@id"; pId.Value = Guid.NewGuid().ToString("N"); cmd.Parameters.Add(pId);
        var pName = cmd.CreateParameter(); pName.ParameterName = "@name"; pName.Value = friendlyName ?? "key"; cmd.Parameters.Add(pName);
        var pXml = cmd.CreateParameter(); pXml.ParameterName = "@xml"; pXml.Value = element.ToString(SaveOptions.DisableFormatting); cmd.Parameters.Add(pXml);
        var pTs = cmd.CreateParameter(); pTs.ParameterName = "@ts"; pTs.Value = DateTimeOffset.UtcNow.ToString("O"); cmd.Parameters.Add(pTs);
        cmd.ExecuteNonQuery();
    }
}
