using ClosedXML.Excel;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using MiniSSO.Controllers;
using MiniSSO.Data;
using MiniSSO.Domain;
using MiniSSO.Services;
using Xunit;

namespace MiniSSO.Tests;

public class ExportServiceTests
{
    private const string RawPasswordSecret = "SuperSecretPass@999!";
    private const string RawClientSecret = "UltraSecretClientKey_XYZ";

    private static (AppDbContext db, SsoExportService svc, SqliteConnection conn) CreateFixture()
    {
        var conn = new SqliteConnection("DataSource=:memory:");
        conn.Open();
        var opt = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(conn).Options;
        var db = new AppDbContext(opt);
        db.Database.EnsureCreated();

        var hashedPwd = PasswordHasher.Hash(RawPasswordSecret);
        var hashedClient = PasswordHasher.Hash(RawClientSecret);

        db.Users.Add(new AppUser
        {
            Email = "admin@minisso.dev",
            FullName = "Admin User",
            Roles = "Admin",
            PasswordHash = hashedPwd,
            IsActive = true
        });
        db.Clients.Add(new Client
        {
            ClientId = "fleet-service",
            Name = "Fleet Service",
            ClientSecretHash = hashedClient,
            AllowedGrants = "client_credentials",
            AllowedScopes = "api",
            RequirePkce = false,
            IsActive = true
        });
        db.Licenses.Add(new AppLicense
        {
            LicenseKey = "FLEET-SECRET-2026",
            OwnerName = "System Owner",
            IsActive = true
        });
        db.LicenseCheckLogs.Add(new LicenseCheckLog
        {
            LicenseKey = "FLEET-SECRET-2026",
            AppSlug = "minigate",
            InstanceHost = "minigate.local",
            Result = true,
            Message = "OK."
        });
        db.SaveChanges();

        return (db, new SsoExportService(db), conn);
    }

    [Fact]
    public async Task ExportExcel_ProducesValidXlsx_AndNeverExposesSecretsOrHashes()
    {
        var (db, svc, conn) = CreateFixture();
        using (conn)
        {
            await using (db)
            {
                var userHash = await db.Users.Select(u => u.PasswordHash).FirstAsync();
                var clientHash = await db.Clients.Select(c => c.ClientSecretHash).FirstAsync();

                var bytes = await svc.ExportExcelAsync();
                Assert.True(bytes.Length > 4);
                Assert.Equal((byte)'P', bytes[0]);
                Assert.Equal((byte)'K', bytes[1]);
                Assert.Equal(0x03, bytes[2]);
                Assert.Equal(0x04, bytes[3]);

                using var ms = new MemoryStream(bytes);
                using var wb = new XLWorkbook(ms);
                Assert.True(wb.Worksheets.Count >= 3);

                foreach (var ws in wb.Worksheets)
                {
                    foreach (var cell in ws.CellsUsed())
                    {
                        var val = cell.GetString();
                        Assert.DoesNotContain(RawPasswordSecret, val);
                        Assert.DoesNotContain(RawClientSecret, val);
                        Assert.DoesNotContain(userHash, val);
                        if (!string.IsNullOrEmpty(clientHash))
                            Assert.DoesNotContain(clientHash, val);
                    }
                }

                var usersWs = wb.Worksheet("Người dùng (Đã che)");
                Assert.Contains("***@", usersWs.Cell(2, 1).GetString());
            }
        }
    }

    [Fact]
    public async Task ExportPdf_ProducesValidPdfHeader_ViaController()
    {
        var (db, svc, conn) = CreateFixture();
        using (conn)
        {
            await using (db)
            {
                var ctrl = new ExportController(svc);
                var result = await ctrl.ExportPdf(CancellationToken.None) as FileContentResult;
                Assert.NotNull(result);
                Assert.Equal("application/pdf", result!.ContentType);
                var bytes = result.FileContents;
                Assert.True(bytes.Length > 100);
                var header = System.Text.Encoding.ASCII.GetString(bytes, 0, 5);
                Assert.Equal("%PDF-", header);
            }
        }
    }
}
