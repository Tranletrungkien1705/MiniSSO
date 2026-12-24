namespace MiniSSO.Domain;

/// <summary>Người dùng định danh. Mật khẩu băm PBKDF2-SHA256.</summary>
public class AppUser
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Email { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public string FullName { get; set; } = "";
    public string? Phone { get; set; }
    public string Roles { get; set; } = "";      // csv, vd "Admin,Sales"
    public string? Tenant { get; set; }           // tổ chức/đại lý (claim cho app downstream)
    /// <summary>Mã "chưa gán tổ chức": chưa được cấp vé, token hay phiên sang app khác. Khác null (tài khoản cũ để trống tổ chức).</summary>
    public const string UnassignedTenant = "CHUA-GAN";
    public bool IsPendingTenant => Tenant == UnassignedTenant;
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    /// <summary>Do quản trị nhập hoặc đã xác minh; tài khoản tự đăng ký và tài khoản có trước khi thêm cột là false.</summary>
    public bool EmailVerified { get; set; }
    public DateTime? LastLoginAt { get; set; }
    public string? LastLoginIp { get; set; }
    public int FailedLoginCount { get; set; }
    public DateTime? LockoutEndUtc { get; set; }
    public Guid? OrgUnitId { get; set; }
    public string? JobTitle { get; set; }
    public string? EmployeeCode { get; set; }
    public string? AvatarUrl { get; set; }
    public Guid? NetworkId { get; set; }

    public string[] RoleList => string.IsNullOrWhiteSpace(Roles)
        ? []
        : Roles.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
}

/// <summary>Phân quyền cô lập theo từng hệ thống (AppCode) cho từng người dùng — nhúng vào claim app_access của JWT.</summary>
public class UserAppGrant
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public string AppCode { get; set; } = "";   // Chuẩn hóa không dấu gạch, chữ hoa: MINIDMS, MINIPROMO, MINIHR...
    public bool IsActive { get; set; } = true;
    public string GrantedBy { get; set; } = "system";
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Hồ sơ đồng thuận dữ liệu cá nhân 2 mức theo NĐ 13/2023/NĐ-CP.</summary>
public class UserConsentRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid? UserId { get; set; }
    public string Email { get; set; } = "";
    public string FullName { get; set; } = "";
    public string? Phone { get; set; }
    public string? Role { get; set; }
    public string SystemCode { get; set; } = "MiniSSO";
    public bool ConsentProfileAndLogin { get; set; }
    public bool ConsentPreferencesAndAiHistory { get; set; }
    public string PolicyVersion { get; set; } = "2026.1";
    public DateTime AcceptedAtUtc { get; set; } = DateTime.UtcNow;
    public string? IpAddress { get; set; }
    public string? UserAgent { get; set; }
    public DateTime? RevokedAtUtc { get; set; }
}

/// <summary>Cấu hình MFA / TOTP RFC 6238 cho tài khoản.</summary>
public class UserMfaSetting
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public bool IsEnabled { get; set; }
    public string TotpSecretBase32 { get; set; } = "";
    public string FriendlyName { get; set; } = "Authenticator App";
    public DateTime? EnrolledAtUtc { get; set; }
    public DateTime? LastVerifiedAtUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Mã khôi phục MFA 1 lần (lưu SHA-256 hash).</summary>
public class UserRecoveryCode
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public string CodeHash { get; set; } = "";
    public string CodePrefix { get; set; } = "";
    public bool IsUsed { get; set; }
    public DateTime? UsedAtUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Kho Personal API Token cá nhân (lưu SHA-256 hash).</summary>
public class PersonalApiToken
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public string UserEmail { get; set; } = "";
    public string TokenName { get; set; } = "";
    public string TokenPrefix { get; set; } = "";
    public string TokenHash { get; set; } = "";
    public string Scopes { get; set; } = "openid profile email";
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? ExpiresAtUtc { get; set; }
    public DateTime? LastUsedAtUtc { get; set; }
    public DateTime? RevokedAtUtc { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>Tổ chức / Tenant đa khách hàng cho phân lập OIDC.</summary>
public class TenantRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string TenantCode { get; set; } = "";
    public string Name { get; set; } = "";
    public string? TaxCode { get; set; }
    public string TenantType { get; set; } = "Enterprise";
    public string AllowedDomains { get; set; } = "";
    public string DefaultRole { get; set; } = "User";
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public string? LogoUrl { get; set; }
}

/// <summary>Ảnh (avatar/logo) lưu bền vững trong DB dưới dạng base64.</summary>
public class MediaAsset
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public string OwnerType { get; set; } = "";   // user | org | tenant
    public string OwnerId { get; set; } = "";
    public string ContentType { get; set; } = "image/png";
    public string Base64Data { get; set; } = "";
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Định nghĩa Scope &amp; Claim Mapping OIDC.</summary>
public class OAuthScopeDef
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string ScopeName { get; set; } = "";
    public string DisplayNameVi { get; set; } = "";
    public string DescriptionVi { get; set; } = "";
    public string MappedClaims { get; set; } = "";
    public string SensitivityLevel { get; set; } = "Standard"; // Standard | Sensitive_PII | Privileged
    public bool IsDefault { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Ứng dụng client (relying party) — mỗi app trong fleet là 1 client.</summary>
public class Client
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string ClientId { get; set; } = "";
    public string? ClientSecretHash { get; set; }   // null = public client (PKCE)
    public string Name { get; set; } = "";
    public string? OwnerTenantCode { get; set; }
    public int AccessTokenTtlMinutes { get; set; } = 15;
    public string RedirectUris { get; set; } = "";  // csv
    public string AllowedGrants { get; set; } = "authorization_code,refresh_token";  // csv
    public string AllowedScopes { get; set; } = "openid,profile,email";              // csv
    public bool RequirePkce { get; set; } = true;
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string? AppCategory { get; set; }
    public string ClientType { get; set; } = "SPA_PKCE";
    public string PostLogoutRedirectUris { get; set; } = "";
    public DateTime? UpdatedAt { get; set; }

    public string[] Redirects => Split(RedirectUris);
    public string[] PostLogoutRedirects => Split(PostLogoutRedirectUris);
    public string[] Grants => Split(AllowedGrants);
    public string[] Scopes => Split(AllowedScopes);
    private static string[] Split(string s) => string.IsNullOrWhiteSpace(s)
        ? []
        : s.Split(new[] { ',', ' ', '\n', '\r' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
}

/// <summary>Refresh token (lưu SHA-256 hash trong Token).</summary>
public class RefreshToken
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Token { get; set; } = "";        // SHA-256 hex (64 chars)
    public string TokenPrefix { get; set; } = "";  // 8 chars đầu để đối soát không lộ token
    public Guid UserId { get; set; }
    public string ClientId { get; set; } = "";
    public string Scope { get; set; } = "";
    public Guid FamilyId { get; set; } = Guid.NewGuid();
    public Guid? SessionId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime ExpiresAt { get; set; }
    public bool Revoked { get; set; }
    public DateTime? RevokedAt { get; set; }
    public string? RevokedReason { get; set; }
}

/// <summary>Authorization code (luồng authorization_code + PKCE S256) — lưu SHA-256 hash, dùng 1 lần.</summary>
public class AuthCode
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Code { get; set; } = "";         // SHA-256 hex (64 chars)
    public string ClientId { get; set; } = "";
    public Guid UserId { get; set; }
    public string RedirectUri { get; set; } = "";
    public string Scope { get; set; } = "";
    public string? CodeChallenge { get; set; }
    public string? CodeChallengeMethod { get; set; }
    public Guid? SessionId { get; set; }
    public string? Nonce { get; set; }
    public DateTime ExpiresAt { get; set; }
    public bool Consumed { get; set; }
}

/// <summary>Khóa ký JWT (RSA) — lưu để token sống qua các lần khởi động lại.</summary>
public class SigningKey
{
    public int Id { get; set; }
    public string Kid { get; set; } = "";
    public string PrivateKeyPkcs8 { get; set; } = "";   // base64 PKCS#8
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public bool IsActive { get; set; } = true;
}

/// <summary>Bản quyền phần mềm cấp cho 1 chủ sở hữu / tenant — fleet app gọi /api/v1/license/check khi khởi động.</summary>
public class AppLicense
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string LicenseKey { get; set; } = "";
    public string KeyPrefix { get; set; } = "";
    public string OwnerName { get; set; } = "";
    public string PlanName { get; set; } = "Standard";
    public int MaxSeats { get; set; } = 50;
    public string AllowedAppSlugs { get; set; } = "";   // csv; rỗng = tất cả app
    public string AllowedHosts { get; set; } = "";      // csv; rỗng = không khóa host
    public string? Notes { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }
    public DateTime? ExpiresAt { get; set; }
}

/// <summary>Lịch sử mỗi lần 1 instance app gọi về xác thực license.</summary>
public class LicenseCheckLog
{
    public long Id { get; set; }
    public string LicenseKey { get; set; } = "";
    public string AppSlug { get; set; } = "";
    public string? InstanceHost { get; set; }
    public string? RemoteIp { get; set; }
    public int? ReportedSeats { get; set; }
    public string AlertFlag { get; set; } = "Normal";
    public bool Result { get; set; }
    public string? Message { get; set; }
    public DateTime CheckedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>Phiên đăng nhập SSO — hỗ trợ theo dõi địa lý/thiết bị và thu hồi phiên từ xa.</summary>
public class UserSession
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public string UserEmail { get; set; } = "";
    public string IpAddress { get; set; } = "";
    public string UserAgent { get; set; } = "";
    public string? DeviceOsBrowser { get; set; }
    public string? GeoLocation { get; set; }
    public bool MfaVerified { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime LastActivityAt { get; set; } = DateTime.UtcNow;
    public DateTime ExpiresAt { get; set; } = DateTime.UtcNow.AddHours(12);
    public DateTime? RevokedAt { get; set; }
    public string? RevokedReason { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>Nhật ký kiểm toán bảo mật (Audit Trail).</summary>
public class SecurityAuditLog
{
    public long Id { get; set; }
    public string CorrelationId { get; set; } = "";
    public Guid? ActorUserId { get; set; }
    public string ActorEmail { get; set; } = "";
    public string Action { get; set; } = "";
    public string TargetType { get; set; } = "";
    public string TargetId { get; set; } = "";
    public string IpAddress { get; set; } = "";
    public string Severity { get; set; } = "INFO";    // INFO | WARN | CRITICAL
    public string Detail { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>Danh mục ứng dụng trong hệ sinh thái phục vụ Cổng Portal &amp; Khách hàng.</summary>
public class EcosystemApp
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Slug { get; set; } = "";
    public string Name { get; set; } = "";
    public string Cat { get; set; } = "";
    public string CatLabel { get; set; } = "";
    public string Url { get; set; } = "";
    public string HealthPath { get; set; } = "/healthz";
    public string Description { get; set; } = "";
    public string PortalScope { get; set; } = "Internal"; // Internal | Customer | Both
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public string? LastHealthStatus { get; set; }
    public int? LastLatencyMs { get; set; }
    public DateTime? LastCheckedAt { get; set; }
}


/// <summary>Đơn vị tổ chức (cây không giới hạn cấp) – trạng thái hiện hành.</summary>
public class OrgUnit
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string? ShortName { get; set; }
    public Guid? ParentId { get; set; }
    public int OrgLevel { get; set; } = 1;
    public string Classification { get; set; } = "STANDARD";   // STANDARD | FTE_PLAN
    public string LifecycleState { get; set; } = "Active";      // Active | Dissolved | Scheduled
    public string? OfficeGroup { get; set; }                    // Front | Middle | Back
    public string? CostCenterCode { get; set; }
    public string? TaxCode { get; set; }
    public string? Address { get; set; }
    public Guid? HeadUserId { get; set; }
    public string? HeadName { get; set; }
    public string? HeadJobTitle { get; set; }
    public string HeadState { get; set; } = "Vacant";           // Stable | Concurrent | Interim | Vacant
    public int SeatCount { get; set; }
    public DateTime EffectiveDate { get; set; } = DateTime.UtcNow.Date;
    public DateTime? DissolvedDate { get; set; }
    public string? LogoUrl { get; set; }
    public Guid? NetworkId { get; set; }
    public string? LegalName { get; set; }
    public string? Phone { get; set; }
    public string? Email { get; set; }
    public string? Website { get; set; }
    public string? RepresentativeName { get; set; }
    public string? OrgType { get; set; }                        // TapDoan | CongTyCon | ChiNhanh | DaiLy | PhongBan
}

/// <summary>Lịch sử đơn vị theo thời điểm (effective dating) – lưu full snapshot mỗi phiên bản.</summary>
public class OrgUnitHistory
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrgUnitId { get; set; }
    public int VersionNo { get; set; }
    public string ChangeType { get; set; } = "ESTABLISH";       // ESTABLISH|RENAME|REPARENT|CHANGE_HEAD|UPDATE_INFO|MERGE|DISSOLVE
    public string? DecisionNo { get; set; }
    public DateTime EffectiveDate { get; set; }
    public DateTime? ExpireDate { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string? ShortName { get; set; }
    public Guid? ParentId { get; set; }
    public int OrgLevel { get; set; } = 1;
    public string Classification { get; set; } = "STANDARD";
    public Guid? HeadUserId { get; set; }
    public string? HeadName { get; set; }
    public string? HeadJobTitle { get; set; }
    public string HeadState { get; set; } = "Vacant";
    public string? CostCenterCode { get; set; }
    public int SeatCount { get; set; }
    public string LifecycleState { get; set; } = "Active";
    public string? Reason { get; set; }
    public string? DiffSummary { get; set; }
    public string? ChangedBy { get; set; }
    public DateTime ChangedAt { get; set; } = DateTime.UtcNow;
}


/// <summary>Mạng lưới tổ chức (tập đoàn, mạng đại lý liên kết...).</summary>
public class OrgNetwork
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    public string Status { get; set; } = "Active";
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Quan hệ giữa hai tổ chức trong một network: PARENT_SUBSIDIARY | DISTRIBUTOR | JOINT_VENTURE.</summary>
public class OrgRelationship
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid NetworkId { get; set; }
    public Guid SourceOrgId { get; set; }
    public Guid TargetOrgId { get; set; }
    public string RelationType { get; set; } = "PARENT_SUBSIDIARY";
    public decimal? OwnershipPercent { get; set; }
    public DateTime EffectiveDate { get; set; } = DateTime.UtcNow.Date;
    public DateTime? ExpireDate { get; set; }
    public string? Note { get; set; }
}

/// <summary>Ma trận phân quyền: vai trò × quyền → phạm vi (SELF | ORG | NETWORK | ALL).</summary>
public class RoleGrant
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Role { get; set; } = "";
    public string Permission { get; set; } = "";
    public string Scope { get; set; } = "SELF";
}
