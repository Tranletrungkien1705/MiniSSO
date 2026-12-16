using Microsoft.EntityFrameworkCore;
using MiniSSO.Domain;

namespace MiniSSO.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<AppUser> Users => Set<AppUser>();
    public DbSet<UserAppGrant> UserAppGrants => Set<UserAppGrant>();
    public DbSet<UserConsentRecord> UserConsents => Set<UserConsentRecord>();
    public DbSet<UserMfaSetting> UserMfaSettings => Set<UserMfaSetting>();
    public DbSet<UserRecoveryCode> UserRecoveryCodes => Set<UserRecoveryCode>();
    public DbSet<PersonalApiToken> PersonalApiTokens => Set<PersonalApiToken>();
    public DbSet<TenantRecord> Tenants => Set<TenantRecord>();
    public DbSet<OAuthScopeDef> OAuthScopes => Set<OAuthScopeDef>();
    public DbSet<Client> Clients => Set<Client>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<AuthCode> AuthCodes => Set<AuthCode>();
    public DbSet<SigningKey> SigningKeys => Set<SigningKey>();
    public DbSet<AppLicense> Licenses => Set<AppLicense>();
    public DbSet<LicenseCheckLog> LicenseCheckLogs => Set<LicenseCheckLog>();
    public DbSet<UserSession> UserSessions => Set<UserSession>();
    public DbSet<SecurityAuditLog> SecurityAuditLogs => Set<SecurityAuditLog>();
    public DbSet<EcosystemApp> EcosystemApps => Set<EcosystemApp>();

    public DbSet<MediaAsset> MediaAssets => Set<MediaAsset>();
    public DbSet<OrgUnit> OrgUnits => Set<OrgUnit>();
    public DbSet<OrgUnitHistory> OrgUnitHistories => Set<OrgUnitHistory>();
    public DbSet<OrgNetwork> OrgNetworks => Set<OrgNetwork>();
    public DbSet<OrgRelationship> OrgRelationships => Set<OrgRelationship>();
    public DbSet<RoleGrant> RoleGrants => Set<RoleGrant>();
    public DbSet<I18nEntry> I18nEntries => Set<I18nEntry>();
    public DbSet<SystemSetting> SystemSettings => Set<SystemSetting>();
    public DbSet<SystemNotification> SystemNotifications => Set<SystemNotification>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        if (Database.IsNpgsql()) b.HasDefaultSchema("minisso");
        b.Entity<AppUser>(e =>
        {
            e.HasIndex(x => x.Email).IsUnique();
            e.Ignore(x => x.RoleList);
        });
        b.Entity<UserAppGrant>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.AppCode }).IsUnique();
            e.HasIndex(x => x.UserId);
        });
        b.Entity<UserConsentRecord>(e =>
        {
            e.HasIndex(x => x.UserId);
            e.HasIndex(x => x.Email);
            e.HasIndex(x => x.AcceptedAtUtc);
        });
        b.Entity<UserMfaSetting>(e =>
        {
            e.HasIndex(x => x.UserId).IsUnique();
        });
        b.Entity<UserRecoveryCode>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.IsUsed });
        });
        b.Entity<PersonalApiToken>(e =>
        {
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.HasIndex(x => new { x.UserId, x.IsActive });
        });
        b.Entity<MediaAsset>(e => e.HasIndex(x => new { x.OwnerType, x.OwnerId }));
        b.Entity<TenantRecord>(e =>
        {
            e.HasIndex(x => x.TenantCode).IsUnique();
        });
        b.Entity<OAuthScopeDef>(e =>
        {
            e.HasIndex(x => x.ScopeName).IsUnique();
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
        b.Entity<OrgUnit>(e => e.HasIndex(x => x.Code).IsUnique());
        b.Entity<OrgUnitHistory>(e => e.HasIndex(x => new { x.OrgUnitId, x.VersionNo }));
        b.Entity<OrgNetwork>(e => e.HasIndex(x => x.Code).IsUnique());
        b.Entity<OrgRelationship>(e => e.HasIndex(x => x.NetworkId));
        b.Entity<RoleGrant>(e => e.HasIndex(x => new { x.Role, x.Permission }).IsUnique());
        b.Entity<I18nEntry>(e => e.HasIndex(x => new { x.LangCode, x.Namespace, x.Key }).IsUnique());
        b.Entity<SystemSetting>(e => e.HasIndex(x => x.SettingKey).IsUnique());
        b.Entity<SystemNotification>(e => e.HasIndex(x => new { x.IsActive, x.CreatedAtUtc }));
        b.Entity<EcosystemApp>(e =>
        {
            e.HasIndex(x => x.Slug).IsUnique();
        });
    }
}
