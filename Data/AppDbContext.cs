using Microsoft.EntityFrameworkCore;
using MiniSSO.Domain;

namespace MiniSSO.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<AppUser> Users => Set<AppUser>();
    public DbSet<Client> Clients => Set<Client>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<AuthCode> AuthCodes => Set<AuthCode>();
    public DbSet<SigningKey> SigningKeys => Set<SigningKey>();
    public DbSet<AppLicense> Licenses => Set<AppLicense>();
    public DbSet<LicenseCheckLog> LicenseCheckLogs => Set<LicenseCheckLog>();
    public DbSet<UserSession> UserSessions => Set<UserSession>();
    public DbSet<SecurityAuditLog> SecurityAuditLogs => Set<SecurityAuditLog>();
    public DbSet<EcosystemApp> EcosystemApps => Set<EcosystemApp>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        if (Database.IsNpgsql()) b.HasDefaultSchema("minisso");
        b.Entity<AppUser>(e =>
        {
            e.HasIndex(x => x.Email).IsUnique();
            e.Ignore(x => x.RoleList);
        });
        b.Entity<Client>(e =>
        {
            e.HasIndex(x => x.ClientId).IsUnique();
            e.Ignore(x => x.Redirects);
            e.Ignore(x => x.PostLogoutRedirects);
            e.Ignore(x => x.Grants);
            e.Ignore(x => x.Scopes);
        });
        b.Entity<RefreshToken>(e =>
        {
            e.HasIndex(x => x.Token).IsUnique();
            e.HasIndex(x => x.FamilyId);
            e.HasIndex(x => x.SessionId);
        });
        b.Entity<AuthCode>().HasIndex(x => x.Code).IsUnique();
        b.Entity<AppLicense>().HasIndex(x => x.LicenseKey).IsUnique();
        b.Entity<UserSession>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.IsActive });
        });
        b.Entity<SecurityAuditLog>(e =>
        {
            e.HasIndex(x => x.CreatedAt);
            e.HasIndex(x => x.Severity);
        });
        b.Entity<EcosystemApp>(e =>
        {
            e.HasIndex(x => x.Slug).IsUnique();
        });
    }
}
