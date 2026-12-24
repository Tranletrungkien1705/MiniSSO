using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniSSO.Data;
using MiniSSO.Domain;
using MiniSSO.Services;

namespace MiniSSO.Controllers;

/// <summary>
/// API JSON cho SPA React (Admin IdP). Bảo vệ bởi [Authorize(Roles = "Admin")].
/// Chỉ /api/v1/license/check và /api/v1/portal/* là công khai cho fleet &amp; cổng portal.
/// </summary>
[ApiController]
[Route("api/v1")]
[Produces("application/json")]
[Authorize(Roles = "Admin,SuperAdmin")]
public class ApiV1Controller(AppDbContext db, ICache cache, AuthService auth, AuditService audit, IHttpClientFactory httpFactory) : ControllerBase
{
    // ── Dashboard ──────────────────────────────────────────────────────────────
    [HttpGet("dashboard")]
    public async Task<IActionResult> Dashboard()
    {
        const string key = "sso:dash:v2";
        var hit = await cache.GetAsync<DashDto>(key);
        if (hit != null) { Response.Headers["X-Cache"] = "HIT"; return Ok(hit); }

        var now = DateTime.UtcNow;
        var since24h = now.AddHours(-24);
        var dto = new DashDto(
            await db.Users.CountAsync(),
            await db.Users.CountAsync(u => u.IsActive),
            await db.Clients.CountAsync(),
            await db.Clients.CountAsync(c => c.IsActive),
            await db.RefreshTokens.CountAsync(t => !t.Revoked && t.ExpiresAt > now),
            await db.UserSessions.CountAsync(s => s.IsActive && s.ExpiresAt > now),
            await db.Licenses.CountAsync(),
            await db.Licenses.CountAsync(l => l.IsActive && (l.ExpiresAt == null || l.ExpiresAt > now)),
            await db.LicenseCheckLogs.CountAsync(l => l.CheckedAt >= since24h),
            await db.SecurityAuditLogs.CountAsync(a => a.CreatedAt >= since24h && a.Severity != "INFO"),
            $"{Request.Scheme}://{Request.Host}",
            await db.UserConsents.CountAsync(c => c.RevokedAtUtc == null && c.ConsentProfileAndLogin),
            await db.UserMfaSettings.CountAsync(m => m.IsEnabled),
            await db.Tenants.CountAsync(t => t.IsActive),
            await db.OAuthScopes.CountAsync(s => s.IsActive),
            await db.EcosystemApps.CountAsync(a => a.IsActive),
            await db.OrgUnits.CountAsync(o => o.LifecycleState != "Dissolved"),
            await db.OrgNetworks.CountAsync(n => n.Status == "Active"),
            await db.OrgUnits.CountAsync(o => o.LifecycleState != "Dissolved" && o.OrgType != "PhongBan"));
        await cache.SetAsync(key, dto, TimeSpan.FromSeconds(15));
        Response.Headers["X-Cache"] = "MISS";
        return Ok(dto);
    }

    // ── Users CRUD (Tìm kiếm + Lọc + Phân trang 15/25/50) ──────────────────────
    [HttpGet("users")]
    public async Task<IActionResult> Users(
        [FromQuery] string? q,
        [FromQuery] string? status,
        [FromQuery] string? tenant,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 15)
    {
        page = Math.Max(1, page);
        pageSize = NormalizePageSize(pageSize);

        var query = db.Users.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(u =>
                u.Email.ToLower().Contains(term) ||
                u.FullName.ToLower().Contains(term) ||
                (u.Tenant != null && u.Tenant.ToLower().Contains(term)) ||
                u.Roles.ToLower().Contains(term));
        }
        if (string.Equals(status, "active", StringComparison.OrdinalIgnoreCase))
            query = query.Where(u => u.IsActive);
        else if (string.Equals(status, "inactive", StringComparison.OrdinalIgnoreCase))
            query = query.Where(u => !u.IsActive);
        else if (string.Equals(status, "locked", StringComparison.OrdinalIgnoreCase))
            query = query.Where(u => u.LockoutEndUtc != null && u.LockoutEndUtc > DateTime.UtcNow);
        else query = ScopeService.ByAssignment(query, db, status);

        if (!string.IsNullOrWhiteSpace(tenant))
            query = query.Where(u => u.Tenant == tenant.Trim());

        var total = await query.CountAsync();
        var list = await query.AsNoTracking().OrderBy(u => u.Email).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        var items = list.Select(u => new
        {
            u.Id,
            u.Email,
            u.FullName,
            roles = u.RoleList,
            rolesCsv = u.Roles,
            u.Tenant,
            u.AvatarUrl,
            u.IsActive,
            u.FailedLoginCount,
            isLockedOut = u.LockoutEndUtc != null && u.LockoutEndUtc > DateTime.UtcNow,
            u.LastLoginAt,
            u.LastLoginIp,
            u.CreatedAt
        });
        return Ok(new { items, total, page, pageSize });
    }

    [HttpPost("users")]
    public async Task<IActionResult> CreateUser([FromBody] UserReq r)
    {
        if (string.IsNullOrWhiteSpace(r.Email) || string.IsNullOrWhiteSpace(r.Password))
            return BadRequest(new { error = "Cần email và mật khẩu." });
        if (r.Password.Trim().Length < 6)
            return BadRequest(new { error = "Mật khẩu tối thiểu 6 ký tự." });
        if (PasswordHasher.IsBlockedSample(r.Password))
            return BadRequest(new { error = PasswordHasher.SampleRejected });

        var email = r.Email.Trim().ToLowerInvariant();
        if (await db.Users.AnyAsync(u => u.Email.ToLower() == email))
            return BadRequest(new { error = "Email đã tồn tại." });

        if (await BadPlace(r.NetworkId, r.OrgUnitId) is { } bad) return bad;

        var u = new AppUser
        {
            Email = email,
            EmailVerified = true,
            FullName = (r.FullName ?? "").Trim(),
            Phone = string.IsNullOrWhiteSpace(r.Phone) ? null : r.Phone.Trim(),
            EmployeeCode = string.IsNullOrWhiteSpace(r.EmployeeCode) ? null : r.EmployeeCode.Trim(),
            JobTitle = string.IsNullOrWhiteSpace(r.JobTitle) ? null : r.JobTitle.Trim(),
            Roles = (r.Roles ?? "").Trim(),
            Tenant = string.IsNullOrWhiteSpace(r.Tenant) ? AppUser.UnassignedTenant : r.Tenant.Trim(),
            NetworkId = r.NetworkId.HasValue && r.NetworkId.Value != Guid.Empty ? r.NetworkId : null,
            OrgUnitId = r.OrgUnitId.HasValue && r.OrgUnitId.Value != Guid.Empty ? r.OrgUnitId : null,
            PasswordHash = PasswordHasher.Hash(r.Password),
            IsActive = r.IsActive ?? true
        };
        if (u.OrgUnitId != null && u.NetworkId == null)
            u.NetworkId = (await db.OrgUnits.FindAsync(u.OrgUnitId))?.NetworkId;
        db.Users.Add(u);
        audit.Add("USER_CREATED", "AppUser", u.Id.ToString(), "INFO", $"Tạo tài khoản {u.Email} (Roles: {u.Roles}).");
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(new { id = u.Id });
    }

    private async Task<IActionResult?> BadPlace(Guid? networkId, Guid? orgUnitId)
    {
        if (networkId is { } n && n != Guid.Empty && !await db.OrgNetworks.AnyAsync(x => x.Id == n)) return BadRequest(new { error = "Mạng lưới không tồn tại." });
        if (orgUnitId is { } o && o != Guid.Empty && !await db.OrgUnits.AnyAsync(x => x.Id == o)) return BadRequest(new { error = "Đơn vị không tồn tại." });
        return null;
    }

    [HttpPut("users/{id:guid}")]
    public async Task<IActionResult> UpdateUser(Guid id, [FromBody] UserUpdateReq r)
    {
        var u = await db.Users.FirstOrDefaultAsync(x => x.Id == id);
        if (u == null) return NotFound(new { error = "Không tìm thấy người dùng." });

        if (await BadPlace(r.NetworkId, r.OrgUnitId) is { } bad) return bad;
        if (!string.IsNullOrWhiteSpace(r.Email))
        {
            var newEmail = r.Email.Trim().ToLowerInvariant();
            if (newEmail != u.Email && await db.Users.AnyAsync(x => x.Email.ToLower() == newEmail && x.Id != id))
                return BadRequest(new { error = "Email đã được sử dụng bởi tài khoản khác." });
            u.Email = newEmail;
        }
        if (r.FullName != null) u.FullName = r.FullName.Trim();
        if (r.Phone != null) u.Phone = string.IsNullOrWhiteSpace(r.Phone) ? null : r.Phone.Trim();
        if (r.EmployeeCode != null) u.EmployeeCode = string.IsNullOrWhiteSpace(r.EmployeeCode) ? null : r.EmployeeCode.Trim();
        var (oldRoles, oldTenant) = (u.Roles, u.Tenant);
        if (r.Roles != null) u.Roles = r.Roles.Trim();
        if (IsCurrentUser(u) && !u.RoleList.Any(x => x is "Admin" or "SuperAdmin"))
            return BadRequest(new { error = "Không thể tự gỡ quyền quản trị của tài khoản đang đăng nhập." });
        // Để trống là "chờ gán"; tài khoản cũ vốn trống và tài khoản đang đăng nhập thì giữ nguyên.
        if (r.Tenant != null) u.Tenant = !string.IsNullOrWhiteSpace(r.Tenant) ? r.Tenant.Trim() : string.IsNullOrWhiteSpace(oldTenant) || IsCurrentUser(u) ? oldTenant : AppUser.UnassignedTenant;
        // Vai trò và công ty nằm trong token đã cấp cho mọi app: đổi là phải thu hồi phiên để token cũ hết hiệu lực.
        if (!IsCurrentUser(u) && oldTenant != AppUser.UnassignedTenant && (u.Roles != oldRoles || u.Tenant != oldTenant)) await auth.RevokeAllUserSessionsAsync(u.Id, "RolesOrTenantChanged");
        if (r.JobTitle != null) u.JobTitle = string.IsNullOrWhiteSpace(r.JobTitle) ? null : r.JobTitle.Trim();
        if (r.NetworkId.HasValue) u.NetworkId = r.NetworkId == Guid.Empty ? null : r.NetworkId;
        if (r.OrgUnitId.HasValue)
        {
            u.OrgUnitId = r.OrgUnitId == Guid.Empty ? null : r.OrgUnitId;
            if (u.OrgUnitId != null && !r.NetworkId.HasValue) u.NetworkId = (await db.OrgUnits.FindAsync(u.OrgUnitId))?.NetworkId ?? u.NetworkId;
        }
        if (r.IsActive.HasValue)
        {
            if (!r.IsActive.Value && IsCurrentUser(u))
                return BadRequest(new { error = "Không thể tự khóa tài khoản đang đăng nhập." });
            u.IsActive = r.IsActive.Value;
            if (!u.IsActive) await auth.RevokeAllUserSessionsAsync(u.Id, "UserDeactivated");
        }

        audit.Add("USER_UPDATED", "AppUser", u.Id.ToString(), "INFO", $"Cập nhật người dùng {u.Email}.");
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(new { ok = true });
    }

    [HttpDelete("users/{id:guid}")]
    public async Task<IActionResult> DeleteUser(Guid id)
    {
        var u = await db.Users.FirstOrDefaultAsync(x => x.Id == id);
        if (u == null) return NotFound(new { error = "Không tìm thấy người dùng." });

        if (string.Equals(u.Email, User.FindFirst("email")?.Value, StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { error = "Không thể tự xóa tài khoản đang đăng nhập." });

        await auth.RevokeAllUserSessionsAsync(u.Id, "UserDeleted");
        db.Users.Remove(u);
        audit.Add("USER_DELETED", "AppUser", id.ToString(), "WARN", $"Xóa tài khoản {u.Email}.");
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(new { ok = true });
    }

    [HttpPost("users/{id:guid}/toggle")]
    public async Task<IActionResult> ToggleUser(Guid id)
    {
        var u = await db.Users.FirstOrDefaultAsync(x => x.Id == id);
        if (u == null) return NotFound(new { error = "Không tìm thấy." });
        if (u.IsActive && IsCurrentUser(u))
            return BadRequest(new { error = "Không thể tự khóa tài khoản đang đăng nhập." });
        u.IsActive = !u.IsActive;
        if (!u.IsActive)
        {
            await auth.RevokeAllUserSessionsAsync(u.Id, "AdminLockedUser");
            audit.Add("USER_LOCKED", "AppUser", u.Id.ToString(), "WARN", $"Khóa tài khoản {u.Email} và thu hồi toàn bộ phiên.");
        }
        else
        {
            u.FailedLoginCount = 0;
            u.LockoutEndUtc = null;
            audit.Add("USER_UNLOCKED", "AppUser", u.Id.ToString(), "INFO", $"Mở khóa tài khoản {u.Email}.");
        }
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(new { ok = true, isActive = u.IsActive });
    }

    [HttpPost("users/{id:guid}/reset-password")]
    public async Task<IActionResult> ResetPassword(Guid id, [FromBody] ResetPwdReq r)
    {
        if (string.IsNullOrWhiteSpace(r.NewPassword) || r.NewPassword.Trim().Length < 6)
            return BadRequest(new { error = "Mật khẩu mới tối thiểu 6 ký tự." });
        if (PasswordHasher.IsBlockedSample(r.NewPassword))
            return BadRequest(new { error = PasswordHasher.SampleRejected });

        var u = await db.Users.FirstOrDefaultAsync(x => x.Id == id);
        if (u == null) return NotFound(new { error = "Không tìm thấy người dùng." });

        u.PasswordHash = PasswordHasher.Hash(r.NewPassword);
        u.FailedLoginCount = 0;
        u.LockoutEndUtc = null;
        await auth.RevokeAllUserSessionsAsync(u.Id, "PasswordReset");
        audit.Add("USER_PASSWORD_RESET", "AppUser", u.Id.ToString(), "WARN", $"Đặt lại mật khẩu và thu hồi phiên cho {u.Email}.");
        await db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    [HttpPost("users/{id:guid}/unlock")]
    public async Task<IActionResult> UnlockUser(Guid id)
    {
        var u = await db.Users.FirstOrDefaultAsync(x => x.Id == id);
        if (u == null) return NotFound(new { error = "Không tìm thấy người dùng." });
        u.FailedLoginCount = 0;
        u.LockoutEndUtc = null;
        u.IsActive = true;
        audit.Add("USER_BRUTEFORCE_UNLOCKED", "AppUser", u.Id.ToString(), "INFO", $"Mở khóa brute-force cho {u.Email}.");
        await db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    [HttpPost("users/{id:guid}/mfa/disable")]
    public async Task<IActionResult> AdminDisableUserMfa(Guid id)
    {
        var u = await db.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id);
        if (u == null) return NotFound(new { error = "Không tìm thấy người dùng." });
        var mfa = await db.UserMfaSettings.FirstOrDefaultAsync(m => m.UserId == id);
        if (mfa == null || !mfa.IsEnabled)
            return BadRequest(new { error = "Tài khoản chưa bật MFA 2 lớp." });

        mfa.IsEnabled = false;
        var oldCodes = await db.UserRecoveryCodes.Where(c => c.UserId == id).ToListAsync();
        db.UserRecoveryCodes.RemoveRange(oldCodes);
        audit.Add("ADMIN_MFA_DISABLED", "UserMfaSetting", id.ToString(), "WARN", $"Admin tắt MFA 2 lớp cho {u.Email}.", u.Id, u.Email);
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(new { ok = true });
    }

    [HttpPost("users/{id:guid}/tokens/{tokenId:guid}/revoke")]
    public async Task<IActionResult> AdminRevokeUserToken(Guid id, Guid tokenId)
    {
        var pat = await db.PersonalApiTokens.FirstOrDefaultAsync(t => t.Id == tokenId && t.UserId == id);
        if (pat == null) return NotFound(new { error = "Không tìm thấy Personal API Token." });
        pat.IsActive = false;
        pat.RevokedAtUtc = DateTime.UtcNow;
        audit.Add("ADMIN_PAT_REVOKED", "PersonalApiToken", tokenId.ToString(), "WARN", $"Admin thu hồi PAT '{pat.TokenName}' của {pat.UserEmail}.", pat.UserId, pat.UserEmail);
        await db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    [HttpGet("users/{id:guid}/app-access")]
    public async Task<IActionResult> GetUserAppAccess(Guid id)
    {
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == id);
        if (user == null) return NotFound(new { error = "Không tìm thấy người dùng." });
        var grants = await db.UserAppGrants.AsNoTracking()
            .Where(g => g.UserId == id && g.IsActive)
            .OrderBy(g => g.AppCode)
            .Select(g => new { g.AppCode, g.GrantedBy, g.UpdatedAtUtc })
            .ToListAsync();
        return Ok(new
        {
            userId = user.Id,
            email = user.Email,
            roles = user.RoleList,
            appCodes = grants.Select(g => g.AppCode).ToArray(),
            grants
        });
    }

    public sealed record UpdateUserAppAccessReq(string[]? AppCodes);

    [HttpPut("users/{id:guid}/app-access")]
    public async Task<IActionResult> PutUserAppAccess(Guid id, [FromBody] UpdateUserAppAccessReq? req)
    {
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == id);
        if (user == null) return NotFound(new { error = "Không tìm thấy người dùng." });
        var normalized = (req?.AppCodes ?? [])
            .Select(c => VinaCore.Core.Security.VinaScreenRbacEndpoints.NormalizeAppCode(c))
            .Where(c => c.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        var existing = await db.UserAppGrants.Where(g => g.UserId == id).ToListAsync();
        db.UserAppGrants.RemoveRange(existing);
        // Danh sách app nằm trong token đã cấp: phải đăng nhập lại thì thay đổi mới có hiệu lực.
        if (!IsCurrentUser(user) && !existing.Where(g => g.IsActive).Select(g => g.AppCode).ToHashSet(StringComparer.OrdinalIgnoreCase).SetEquals(normalized))
            await auth.RevokeAllUserSessionsAsync(id, "AppAccessChanged");
        var actor = User.FindFirst("email")?.Value ?? User.Identity?.Name ?? "admin";
        var now = DateTime.UtcNow;
        foreach (var code in normalized)
        {
            db.UserAppGrants.Add(new UserAppGrant
            {
                UserId = id,
                AppCode = code,
                IsActive = true,
                GrantedBy = actor,
                UpdatedAtUtc = now
            });
        }
        audit.Add("ADMIN_APP_ACCESS_UPDATED", "UserAppGrant", id.ToString(), "INFO",
            $"Cập nhật quyền AppCode cho {user.Email}: [{string.Join(", ", normalized)}].", user.Id, user.Email);
        await db.SaveChangesAsync();
        return Ok(new { ok = true, userId = id, email = user.Email, appCodes = normalized });
    }

    // ── Clients CRUD (Tìm kiếm + Lọc + Phân trang + Rotate Secret) ─────────────
    [HttpGet("clients")]
    public async Task<IActionResult> Clients(
        [FromQuery] string? q,
        [FromQuery] string? status,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 15)
    {
        page = Math.Max(1, page);
        pageSize = NormalizePageSize(pageSize);

        var query = db.Clients.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(c =>
                c.ClientId.ToLower().Contains(term) ||
                c.Name.ToLower().Contains(term) ||
                c.AllowedGrants.ToLower().Contains(term) ||
                c.AllowedScopes.ToLower().Contains(term));
        }
        if (string.Equals(status, "active", StringComparison.OrdinalIgnoreCase))
            query = query.Where(c => c.IsActive);
        else if (string.Equals(status, "inactive", StringComparison.OrdinalIgnoreCase))
            query = query.Where(c => !c.IsActive);

        var total = await query.CountAsync();
        var list = await query.AsNoTracking().OrderBy(c => c.ClientId).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        var items = list.Select(c => new
        {
            c.Id,
            c.ClientId,
            c.Name,
            c.OwnerTenantCode,
            c.AccessTokenTtlMinutes,
            c.AppCategory,
            c.ClientType,
            redirectUris = c.RedirectUris,
            redirects = c.Redirects,
            postLogoutRedirectUris = c.PostLogoutRedirectUris,
            allowedGrants = c.AllowedGrants,
            grants = c.Grants,
            allowedScopes = c.AllowedScopes,
            scopes = c.Scopes,
            c.RequirePkce,
            isPublic = c.ClientSecretHash == null,
            c.IsActive,
            c.CreatedAt,
            c.UpdatedAt
        });
        return Ok(new { items, total, page, pageSize });
    }

    [HttpGet("clients/{id:guid}")]
    public async Task<IActionResult> ClientDetail(Guid id)
    {
        var c = await db.Clients.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id);
        if (c == null) return NotFound(new { error = "Không tìm thấy ứng dụng OIDC." });

        var now = DateTime.UtcNow;
        var tokensRaw = await db.RefreshTokens.AsNoTracking()
            .Where(t => t.ClientId == c.ClientId)
            .OrderByDescending(t => t.CreatedAt)
            .Take(30)
            .ToListAsync();
        var userIds = tokensRaw.Select(t => t.UserId).Distinct().ToList();
        var userEmails = userIds.Count == 0
            ? new Dictionary<Guid, string>()
            : await db.Users.AsNoTracking().Where(u => userIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.Email);

        var activeTokens = await db.RefreshTokens.AsNoTracking().CountAsync(t => t.ClientId == c.ClientId && !t.Revoked && t.ExpiresAt > now);
        var totalTokens = await db.RefreshTokens.AsNoTracking().CountAsync(t => t.ClientId == c.ClientId);
        var auditLogs = await db.SecurityAuditLogs.AsNoTracking()
            .Where(a => a.TargetId == c.ClientId || a.TargetId == c.Id.ToString())
            .OrderByDescending(a => a.CreatedAt)
            .Take(30)
            .ToListAsync();
        var scopesCatalog = await db.OAuthScopes.AsNoTracking()
            .Where(s => s.IsActive)
            .OrderBy(s => s.ScopeName)
            .Select(s => new { s.ScopeName, s.DisplayNameVi, s.SensitivityLevel, s.IsDefault })
            .ToListAsync();

        return Ok(new
        {
            client = new
            {
                c.Id,
                c.ClientId,
                c.Name,
                c.OwnerTenantCode,
                c.AccessTokenTtlMinutes,
                c.AppCategory,
                c.ClientType,
                redirectUris = c.RedirectUris,
                redirects = c.Redirects,
                postLogoutRedirectUris = c.PostLogoutRedirectUris,
                postLogoutRedirects = c.PostLogoutRedirects,
                allowedGrants = c.AllowedGrants,
                grants = c.Grants,
                allowedScopes = c.AllowedScopes,
                scopes = c.Scopes,
                c.RequirePkce,
                isPublic = c.ClientSecretHash == null,
                c.IsActive,
                c.CreatedAt,
                c.UpdatedAt
            },
            usage = new
            {
                activeRefreshTokens = activeTokens,
                totalRefreshTokens = totalTokens,
                distinctUsers = userIds.Count
            },
            recentTokens = tokensRaw.Select(t => new
            {
                t.Id,
                t.TokenPrefix,
                t.UserId,
                userEmail = userEmails.GetValueOrDefault(t.UserId, "—"),
                t.Scope,
                t.CreatedAt,
                t.ExpiresAt,
                t.Revoked,
                t.RevokedAt,
                t.RevokedReason,
                isExpired = t.ExpiresAt <= now
            }),
            scopesCatalog,
            auditLogs
        });
    }

    [HttpPost("clients")]
    public async Task<IActionResult> CreateClient([FromBody] ClientReq r)
    {
        if (string.IsNullOrWhiteSpace(r.ClientId)) return BadRequest(new { error = "Cần Client ID." });
        var cid = r.ClientId.Trim();
        if (await db.Clients.AnyAsync(c => c.ClientId == cid)) return BadRequest(new { error = "Client ID đã tồn tại." });

        var c = new Client
        {
            ClientId = cid,
            Name = string.IsNullOrWhiteSpace(r.Name) ? cid : r.Name.Trim(),
            OwnerTenantCode = string.IsNullOrWhiteSpace(r.OwnerTenantCode) ? null : r.OwnerTenantCode.Trim().ToUpperInvariant(),
            AccessTokenTtlMinutes = Math.Clamp(r.AccessTokenTtlMinutes ?? 15, 5, 1440),
            AppCategory = r.AppCategory,
            ClientType = string.IsNullOrWhiteSpace(r.ClientType) ? (string.IsNullOrWhiteSpace(r.Secret) ? "SPA_PKCE" : "Confidential_Web") : r.ClientType,
            RedirectUris = r.RedirectUris ?? "",
            PostLogoutRedirectUris = r.PostLogoutRedirectUris ?? "",
            AllowedGrants = string.IsNullOrWhiteSpace(r.Grants) ? "authorization_code,refresh_token" : r.Grants!,
            AllowedScopes = string.IsNullOrWhiteSpace(r.Scopes) ? "openid,profile,email" : r.Scopes!,
            RequirePkce = r.RequirePkce,
            IsActive = r.IsActive ?? true,
            ClientSecretHash = string.IsNullOrWhiteSpace(r.Secret) ? null : PasswordHasher.Hash(r.Secret!)
        };
        db.Clients.Add(c);
        audit.Add("CLIENT_CREATED", "Client", c.ClientId, "INFO", $"Đăng ký client {c.ClientId} ({c.Name}).");
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(new { id = c.Id });
    }

    [HttpPut("clients/{id:guid}")]
    public async Task<IActionResult> UpdateClient(Guid id, [FromBody] ClientUpdateReq r)
    {
        var c = await db.Clients.FirstOrDefaultAsync(x => x.Id == id);
        if (c == null) return NotFound(new { error = "Không tìm thấy client." });

        if (!string.IsNullOrWhiteSpace(r.Name)) c.Name = r.Name.Trim();
        if (r.OwnerTenantCode != null) c.OwnerTenantCode = string.IsNullOrWhiteSpace(r.OwnerTenantCode) ? null : r.OwnerTenantCode.Trim().ToUpperInvariant();
        if (r.AccessTokenTtlMinutes.HasValue) c.AccessTokenTtlMinutes = Math.Clamp(r.AccessTokenTtlMinutes.Value, 5, 1440);
        if (r.AppCategory != null) c.AppCategory = r.AppCategory;
        if (!string.IsNullOrWhiteSpace(r.ClientType)) c.ClientType = r.ClientType;
        if (r.RedirectUris != null) c.RedirectUris = r.RedirectUris;
        if (r.PostLogoutRedirectUris != null) c.PostLogoutRedirectUris = r.PostLogoutRedirectUris;
        if (!string.IsNullOrWhiteSpace(r.Grants)) c.AllowedGrants = r.Grants;
        if (!string.IsNullOrWhiteSpace(r.Scopes)) c.AllowedScopes = r.Scopes;
        if (r.RequirePkce.HasValue) c.RequirePkce = r.RequirePkce.Value;
        if (r.IsActive.HasValue) c.IsActive = r.IsActive.Value;
        c.UpdatedAt = DateTime.UtcNow;

        audit.Add("CLIENT_UPDATED", "Client", c.ClientId, "INFO", $"Cập nhật cấu hình client {c.ClientId}.");
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(new { ok = true });
    }

    [HttpDelete("clients/{id:guid}")]
    public async Task<IActionResult> DeleteClient(Guid id)
    {
        var c = await db.Clients.FirstOrDefaultAsync(x => x.Id == id);
        if (c == null) return NotFound(new { error = "Không tìm thấy client." });
        db.Clients.Remove(c);
        audit.Add("CLIENT_DELETED", "Client", c.ClientId, "WARN", $"Xóa client {c.ClientId}.");
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(new { ok = true });
    }

    [HttpPost("clients/{id:guid}/toggle")]
    public async Task<IActionResult> ToggleClient(Guid id)
    {
        var c = await db.Clients.FirstOrDefaultAsync(x => x.Id == id);
        if (c == null) return NotFound(new { error = "Không tìm thấy." });
        c.IsActive = !c.IsActive;
        c.UpdatedAt = DateTime.UtcNow;
        audit.Add("CLIENT_TOGGLED", "Client", c.ClientId, "INFO", $"Đổi trạng thái client {c.ClientId} -> {(c.IsActive ? "Bật" : "Tắt")}.");
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(new { ok = true, isActive = c.IsActive });
    }

    [HttpPost("clients/{id:guid}/rotate-secret")]
    public async Task<IActionResult> RotateClientSecret(Guid id)
    {
        var c = await db.Clients.FirstOrDefaultAsync(x => x.Id == id);
        if (c == null) return NotFound(new { error = "Không tìm thấy client." });

        var newSecret = $"sec_{TokenService.NewOpaque()[..28]}";
        c.ClientSecretHash = PasswordHasher.Hash(newSecret);
        c.ClientType = "Confidential_Web";
        c.UpdatedAt = DateTime.UtcNow;
        audit.Add("CLIENT_SECRET_ROTATED", "Client", c.ClientId, "WARN", $"Xoay Client Secret cho {c.ClientId}.");
        await db.SaveChangesAsync();
        return Ok(new { ok = true, clientId = c.ClientId, newSecret });
    }

    // ── App Licenses & License Check Audit Logs ────────────────────────────────
    [HttpGet("licenses")]
    public async Task<IActionResult> Licenses(
        [FromQuery] string? q,
        [FromQuery] string? status,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 15)
    {
        page = Math.Max(1, page);
        pageSize = NormalizePageSize(pageSize);

        var now = DateTime.UtcNow;
        var query = db.Licenses.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(l =>
                l.OwnerName.ToLower().Contains(term) ||
                l.PlanName.ToLower().Contains(term) ||
                l.KeyPrefix.ToLower().Contains(term) ||
                l.AllowedAppSlugs.ToLower().Contains(term));
        }
        if (string.Equals(status, "active", StringComparison.OrdinalIgnoreCase))
            query = query.Where(l => l.IsActive && (l.ExpiresAt == null || l.ExpiresAt > now));
        else if (string.Equals(status, "expired", StringComparison.OrdinalIgnoreCase))
            query = query.Where(l => l.IsActive && l.ExpiresAt != null && l.ExpiresAt <= now);
        else if (string.Equals(status, "revoked", StringComparison.OrdinalIgnoreCase))
            query = query.Where(l => !l.IsActive);

        var total = await query.CountAsync();
        var list = await query.AsNoTracking().OrderByDescending(l => l.CreatedAt).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        var items = list.Select(l =>
        {
            var expired = l.ExpiresAt.HasValue && l.ExpiresAt.Value <= now;
            return new
            {
                l.Id,
                licenseKeyMasked = SsoExportService.MaskKey(l.LicenseKey),
                l.KeyPrefix,
                l.OwnerName,
                l.PlanName,
                l.MaxSeats,
                l.AllowedAppSlugs,
                l.AllowedHosts,
                l.Notes,
                l.IsActive,
                isExpired = expired,
                statusLabel = !l.IsActive ? "Đã thu hồi" : expired ? "Hết hạn" : "Hợp lệ",
                l.CreatedAt,
                l.UpdatedAt,
                l.ExpiresAt
            };
        });
        return Ok(new { items, total, page, pageSize });
    }

    [HttpGet("licenses/{id:guid}")]
    public async Task<IActionResult> LicenseDetail(Guid id)
    {
        var l = await db.Licenses.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id);
        if (l == null) return NotFound(new { error = "Không tìm thấy bản quyền." });

        var now = DateTime.UtcNow;
        var expired = l.ExpiresAt.HasValue && l.ExpiresAt.Value <= now;
        var logsQ = db.LicenseCheckLogs.AsNoTracking().Where(x => x.LicenseKey == l.LicenseKey);
        var totalChecks = await logsQ.CountAsync();
        var deniedChecks = await logsQ.CountAsync(x => !x.Result);
        var overSeatChecks = await logsQ.CountAsync(x => x.AlertFlag == "OverSeat");
        var shadowHostChecks = await logsQ.CountAsync(x => x.AlertFlag == "ShadowHost");
        var maxReportedSeats = await logsQ.Where(x => x.ReportedSeats != null).MaxAsync(x => (int?)x.ReportedSeats) ?? 0;

        var checkLogs = await logsQ
            .OrderByDescending(x => x.CheckedAt)
            .Take(50)
            .Select(log => new
            {
                log.Id,
                log.AppSlug,
                licenseKeyMasked = SsoExportService.MaskKey(log.LicenseKey),
                log.InstanceHost,
                log.RemoteIp,
                log.ReportedSeats,
                log.AlertFlag,
                log.Result,
                log.Message,
                log.CheckedAt
            })
            .AsNoTracking()
            .ToListAsync();

        var lidStr = l.Id.ToString();
        var auditLogs = await db.SecurityAuditLogs.AsNoTracking()
            .Where(a => a.TargetId == lidStr)
            .OrderByDescending(a => a.CreatedAt)
            .Take(30)
            .ToListAsync();

        return Ok(new
        {
            license = new
            {
                l.Id,
                licenseKeyMasked = SsoExportService.MaskKey(l.LicenseKey),
                l.KeyPrefix,
                l.OwnerName,
                l.PlanName,
                l.MaxSeats,
                l.AllowedAppSlugs,
                l.AllowedHosts,
                l.Notes,
                l.IsActive,
                isExpired = expired,
                statusLabel = !l.IsActive ? "Đã thu hồi" : expired ? "Hết hạn" : "Hợp lệ",
                l.CreatedAt,
                l.UpdatedAt,
                l.ExpiresAt
            },
            metrics = new
            {
                totalChecks,
                deniedChecks,
                overSeatChecks,
                shadowHostChecks,
                maxReportedSeats,
                seatOverage = maxReportedSeats > l.MaxSeats ? maxReportedSeats - l.MaxSeats : 0
            },
            checkLogs,
            auditLogs
        });
    }

    [HttpPost("licenses")]
    public async Task<IActionResult> IssueLicense([FromBody] LicenseReq r)
    {
        if (string.IsNullOrWhiteSpace(r.OwnerName))
            return BadRequest(new { error = "Cần tên chủ sở hữu / tổ chức." });

        var rawKey = string.IsNullOrWhiteSpace(r.LicenseKey)
            ? $"MINI-{Guid.NewGuid().ToString("N")[..4].ToUpperInvariant()}-{Guid.NewGuid().ToString("N")[..4].ToUpperInvariant()}-{DateTime.UtcNow:yyyy}"
            : r.LicenseKey.Trim().ToUpperInvariant();

        if (await db.Licenses.AnyAsync(l => l.LicenseKey == rawKey))
            return BadRequest(new { error = "License key đã tồn tại." });

        var lic = new AppLicense
        {
            LicenseKey = rawKey,
            KeyPrefix = rawKey.Length >= 4 ? rawKey[..4] : rawKey,
            OwnerName = r.OwnerName.Trim(),
            PlanName = string.IsNullOrWhiteSpace(r.PlanName) ? "Standard" : r.PlanName.Trim(),
            MaxSeats = Math.Max(1, r.MaxSeats ?? 50),
            AllowedAppSlugs = (r.AllowedAppSlugs ?? "").Trim().ToLowerInvariant(),
            AllowedHosts = (r.AllowedHosts ?? "").Trim().ToLowerInvariant(),
            Notes = r.Notes,
            IsActive = true,
            ExpiresAt = r.ExpiresAt
        };
        db.Licenses.Add(lic);
        audit.Add("LICENSE_ISSUED", "AppLicense", lic.Id.ToString(), "INFO",
            $"Cấp bản quyền {SsoExportService.MaskKey(rawKey)} cho {lic.OwnerName} ({lic.PlanName}, {lic.MaxSeats} seats).");
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(new { id = lic.Id, licenseKey = rawKey, licenseKeyMasked = SsoExportService.MaskKey(rawKey) });
    }

    [HttpPut("licenses/{id:guid}")]
    public async Task<IActionResult> UpdateLicense(Guid id, [FromBody] LicenseReq r)
    {
        var lic = await db.Licenses.FirstOrDefaultAsync(l => l.Id == id);
        if (lic == null) return NotFound(new { error = "Không tìm thấy license." });

        if (!string.IsNullOrWhiteSpace(r.OwnerName)) lic.OwnerName = r.OwnerName.Trim();
        if (!string.IsNullOrWhiteSpace(r.PlanName)) lic.PlanName = r.PlanName.Trim();
        if (r.MaxSeats.HasValue) lic.MaxSeats = Math.Max(1, r.MaxSeats.Value);
        if (r.AllowedAppSlugs != null) lic.AllowedAppSlugs = r.AllowedAppSlugs.Trim().ToLowerInvariant();
        if (r.AllowedHosts != null) lic.AllowedHosts = r.AllowedHosts.Trim().ToLowerInvariant();
        if (r.Notes != null) lic.Notes = r.Notes;
        if (r.ExpiresAt.HasValue || r.ClearExpiry == true) lic.ExpiresAt = r.ClearExpiry == true ? null : r.ExpiresAt;
        lic.UpdatedAt = DateTime.UtcNow;

        audit.Add("LICENSE_UPDATED", "AppLicense", lic.Id.ToString(), "INFO", $"Cập nhật bản quyền {SsoExportService.MaskKey(lic.LicenseKey)}.");
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(new { ok = true });
    }

    [HttpPost("licenses/{id:guid}/renew")]
    public async Task<IActionResult> RenewLicense(Guid id, [FromBody] RenewLicenseReq r)
    {
        var lic = await db.Licenses.FirstOrDefaultAsync(l => l.Id == id);
        if (lic == null) return NotFound(new { error = "Không tìm thấy license." });

        var days = Math.Clamp(r.Days ?? 365, 1, 3650);
        var baseDate = lic.ExpiresAt.HasValue && lic.ExpiresAt.Value > DateTime.UtcNow ? lic.ExpiresAt.Value : DateTime.UtcNow;
        lic.ExpiresAt = baseDate.AddDays(days);
        lic.IsActive = true;
        lic.UpdatedAt = DateTime.UtcNow;

        audit.Add("LICENSE_RENEWED", "AppLicense", lic.Id.ToString(), "INFO",
            $"Gia hạn bản quyền {SsoExportService.MaskKey(lic.LicenseKey)} thêm {days} ngày tới {lic.ExpiresAt:yyyy-MM-dd}.");
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(new { ok = true, expiresAt = lic.ExpiresAt });
    }

    [HttpPost("licenses/{id:guid}/revoke")]
    public async Task<IActionResult> RevokeLicense(Guid id)
    {
        var lic = await db.Licenses.FirstOrDefaultAsync(l => l.Id == id);
        if (lic == null) return NotFound(new { error = "Không tìm thấy license." });

        lic.IsActive = !lic.IsActive;
        lic.UpdatedAt = DateTime.UtcNow;
        audit.Add(lic.IsActive ? "LICENSE_RESTORED" : "LICENSE_REVOKED", "AppLicense", lic.Id.ToString(),
            lic.IsActive ? "INFO" : "WARN",
            $"{(lic.IsActive ? "Khôi phục" : "Thu hồi")} bản quyền {SsoExportService.MaskKey(lic.LicenseKey)}.");
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(new { ok = true, isActive = lic.IsActive });
    }

    [HttpDelete("licenses/{id:guid}")]
    public async Task<IActionResult> DeleteLicense(Guid id)
    {
        var lic = await db.Licenses.FirstOrDefaultAsync(l => l.Id == id);
        if (lic == null) return NotFound(new { error = "Không tìm thấy license." });

        db.Licenses.Remove(lic);
        audit.Add("LICENSE_DELETED", "AppLicense", id.ToString(), "WARN", $"Xóa bản quyền {SsoExportService.MaskKey(lic.LicenseKey)}.");
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(new { ok = true });
    }

    // Public: fleet apps call this on startup
    [HttpPost("license/check")]
    [AllowAnonymous]
    public async Task<IActionResult> LicenseCheck([FromBody] LicenseCheckReq request)
    {
        var licenseKey = (request.LicenseKey ?? "").Trim();
        var appSlug = (request.AppSlug ?? "").Trim().ToLowerInvariant();
        var host = (request.InstanceHost ?? "").Trim().ToLowerInvariant();
        var license = string.IsNullOrWhiteSpace(licenseKey)
            ? null
            : await db.Licenses.FirstOrDefaultAsync(lic => lic.LicenseKey == licenseKey);

        var alertFlag = "Normal";
        string resultMessage;
        bool isValid;

        if (license == null)
        {
            isValid = false;
            resultMessage = "License key không tồn tại.";
            alertFlag = "InvalidKey";
        }
        else if (!license.IsActive)
        {
            isValid = false;
            resultMessage = "License đã bị khoá.";
            alertFlag = "Revoked";
        }
        else if (license.ExpiresAt.HasValue && license.ExpiresAt <= DateTime.UtcNow)
        {
            isValid = false;
            resultMessage = "License đã hết hạn.";
            alertFlag = "Expired";
        }
        else if (!string.IsNullOrWhiteSpace(license.AllowedAppSlugs) &&
                 !license.AllowedAppSlugs.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                     .Contains(appSlug, StringComparer.OrdinalIgnoreCase))
        {
            isValid = false;
            resultMessage = $"License không cấp phép cho ứng dụng '{appSlug}'.";
            alertFlag = "AppNotAllowed";
        }
        else if (!string.IsNullOrWhiteSpace(license.AllowedHosts) &&
                 (string.IsNullOrWhiteSpace(host) ||
                  !license.AllowedHosts.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                      .Contains(host, StringComparer.OrdinalIgnoreCase)))
        {
            isValid = false;
            resultMessage = string.IsNullOrWhiteSpace(host)
                ? "Thiếu instanceHost cho license có giới hạn AllowedHosts."
                : $"Host '{host}' không nằm trong danh sách được cấp phép.";
            alertFlag = "ShadowHost";
        }
        else if (request.ReportedSeats.HasValue && request.ReportedSeats.Value > license.MaxSeats)
        {
            isValid = true;
            resultMessage = $"OK (Cảnh báo vượt Seat: {request.ReportedSeats}/{license.MaxSeats}).";
            alertFlag = "OverSeat";
        }
        else
        {
            isValid = true;
            resultMessage = "OK.";
        }

        db.LicenseCheckLogs.Add(new LicenseCheckLog
        {
            LicenseKey = licenseKey,
            AppSlug = appSlug,
            InstanceHost = request.InstanceHost,
            RemoteIp = HttpContext.Connection.RemoteIpAddress?.ToString(),
            ReportedSeats = request.ReportedSeats,
            AlertFlag = alertFlag,
            Result = isValid,
            Message = resultMessage
        });
        await db.SaveChangesAsync();

        return Ok(new
        {
            valid = isValid,
            message = resultMessage,
            owner = isValid ? license!.OwnerName : null,
            plan = isValid ? license!.PlanName : null,
            maxSeats = isValid ? license!.MaxSeats : (int?)null,
            alertFlag
        });
    }

    [HttpGet("license/logs")]
    public async Task<IActionResult> LicenseLogs(
        [FromQuery] string? appSlug,
        [FromQuery] string? result,
        [FromQuery] string? q,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 15)
    {
        page = Math.Max(1, page);
        pageSize = NormalizePageSize(pageSize);

        var query = db.LicenseCheckLogs.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(appSlug))
            query = query.Where(log => log.AppSlug == appSlug.Trim().ToLowerInvariant());
        if (string.Equals(result, "valid", StringComparison.OrdinalIgnoreCase))
            query = query.Where(log => log.Result);
        else if (string.Equals(result, "invalid", StringComparison.OrdinalIgnoreCase))
            query = query.Where(log => !log.Result);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(log =>
                log.AppSlug.ToLower().Contains(term) ||
                (log.InstanceHost != null && log.InstanceHost.ToLower().Contains(term)) ||
                (log.RemoteIp != null && log.RemoteIp.ToLower().Contains(term)) ||
                (log.Message != null && log.Message.ToLower().Contains(term)));
        }

        var total = await query.CountAsync();
        var logs = await query.AsNoTracking().OrderByDescending(log => log.CheckedAt).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        var items = logs.Select(log => new
        {
            log.Id,
            log.AppSlug,
            licenseKeyMasked = SsoExportService.MaskKey(log.LicenseKey),
            log.InstanceHost,
            log.RemoteIp,
            log.ReportedSeats,
            log.AlertFlag,
            log.Result,
            log.Message,
            log.CheckedAt
        });
        return Ok(new { items, total, page, pageSize });
    }

    // ── Active Sessions & Security Audit Trail ─────────────────────────────────
    [HttpGet("sessions")]
    public async Task<IActionResult> Sessions(
        [FromQuery] string? q,
        [FromQuery] bool activeOnly = false,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 15)
    {
        page = Math.Max(1, page);
        pageSize = NormalizePageSize(pageSize);

        var now = DateTime.UtcNow;
        var query = db.UserSessions.AsNoTracking().AsQueryable();
        if (activeOnly) query = query.Where(s => s.IsActive && s.ExpiresAt > now);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(s =>
                s.UserEmail.ToLower().Contains(term) ||
                s.IpAddress.ToLower().Contains(term) ||
                s.UserAgent.ToLower().Contains(term));
        }

        var total = await query.CountAsync();
        var sessions = await query.AsNoTracking().OrderByDescending(s => s.LastActivityAt).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        var sids = sessions.Select(s => s.Id).ToList();
        var tokenCounts = await db.RefreshTokens.AsNoTracking()
            .Where(t => t.SessionId != null && sids.Contains(t.SessionId.Value) && !t.Revoked && t.ExpiresAt > now)
            .GroupBy(t => t.SessionId!.Value)
            .Select(g => new { SessionId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.SessionId, x => x.Count);

        var items = sessions.Select(s => new
        {
            s.Id,
            s.UserId,
            s.UserEmail,
            s.IpAddress,
            s.UserAgent,
            deviceOsBrowser = string.IsNullOrWhiteSpace(s.DeviceOsBrowser) ? TotpHelper.DescribeDevice(s.UserAgent) : s.DeviceOsBrowser,
            geoLocation = string.IsNullOrWhiteSpace(s.GeoLocation) ? TotpHelper.InferGeo(s.IpAddress) : s.GeoLocation,
            s.MfaVerified,
            s.CreatedAt,
            s.LastActivityAt,
            s.ExpiresAt,
            s.RevokedAt,
            s.RevokedReason,
            s.IsActive,
            isExpired = s.ExpiresAt <= now,
            activeRefreshTokens = tokenCounts.TryGetValue(s.Id, out var c) ? c : 0
        });
        return Ok(new { items, total, page, pageSize });
    }

    [HttpPost("sessions/{id:guid}/revoke")]
    public async Task<IActionResult> RevokeSession(Guid id)
    {
        var session = await db.UserSessions.FirstOrDefaultAsync(s => s.Id == id);
        if (session == null) return NotFound(new { error = "Không tìm thấy phiên." });

        await auth.RevokeSessionAndTokensAsync(id, "AdminRevokedSession");
        audit.Add("SESSION_REVOKED", "UserSession", id.ToString(), "WARN",
            $"Admin thu hồi phiên của {session.UserEmail} (IP: {session.IpAddress}).", session.UserId, session.UserEmail);
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(new { ok = true });
    }

    [HttpPost("sessions/user/{userId:guid}/revoke-all")]
    public async Task<IActionResult> RevokeAllUserSessions(Guid userId)
    {
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId);
        if (user == null) return NotFound(new { error = "Không tìm thấy người dùng." });

        await auth.RevokeAllUserSessionsAsync(userId, "AdminRevokedAllUserSessions");
        audit.Add("USER_ALL_SESSIONS_REVOKED", "AppUser", userId.ToString(), "WARN",
            $"Admin thu hồi toàn bộ phiên & refresh token của {user.Email}.", userId, user.Email);
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(new { ok = true });
    }

    [HttpGet("audit-logs")]
    public async Task<IActionResult> AuditLogs(
        [FromQuery] string? q,
        [FromQuery] string? severity,
        [FromQuery] string? action,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 15)
    {
        page = Math.Max(1, page);
        pageSize = NormalizePageSize(pageSize);

        var query = db.SecurityAuditLogs.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(severity))
            query = query.Where(a => a.Severity == severity.Trim().ToUpperInvariant());
        if (!string.IsNullOrWhiteSpace(action))
            query = query.Where(a => a.Action.Contains(action.Trim().ToUpperInvariant()));
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(a =>
                a.ActorEmail.ToLower().Contains(term) ||
                a.Action.ToLower().Contains(term) ||
                a.TargetType.ToLower().Contains(term) ||
                a.TargetId.ToLower().Contains(term) ||
                a.Detail.ToLower().Contains(term) ||
                a.IpAddress.ToLower().Contains(term));
        }

        var total = await query.CountAsync();
        var items = await query.AsNoTracking().OrderByDescending(a => a.CreatedAt).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        return Ok(new { items, total, page, pageSize });
    }

    // ── Multi-Tenant Management & OAuth Scopes ─────────────────────────────────
    [HttpGet("tenants")]
    public async Task<IActionResult> Tenants([FromQuery] string? q, [FromQuery] int page = 1, [FromQuery] int pageSize = 15)
    {
        page = Math.Max(1, page);
        pageSize = NormalizePageSize(pageSize);
        var query = db.Tenants.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(t => t.TenantCode.ToLower().Contains(term) || t.Name.ToLower().Contains(term) || (t.TaxCode != null && t.TaxCode.ToLower().Contains(term)));
        }
        var total = await query.CountAsync();
        var items = await query.AsNoTracking().OrderBy(t => t.TenantCode).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        return Ok(new { items, total, page, pageSize });
    }

    [HttpPost("tenants")]
    public async Task<IActionResult> CreateTenant([FromBody] TenantReq r)
    {
        if (string.IsNullOrWhiteSpace(r?.TenantCode) || string.IsNullOrWhiteSpace(r.Name))
            return BadRequest(new { error = "Cần TenantCode và Tên tổ chức." });
        var code = r.TenantCode.Trim().ToUpperInvariant();
        if (code == AppUser.UnassignedTenant || await db.Tenants.AnyAsync(t => t.TenantCode == code))
            return BadRequest(new { error = "Mã Tenant đã tồn tại." });

        var t = new TenantRecord
        {
            TenantCode = code,
            Name = r.Name.Trim(),
            TaxCode = r.TaxCode?.Trim(),
            TenantType = string.IsNullOrWhiteSpace(r.TenantType) ? "Enterprise" : r.TenantType.Trim(),
            AllowedDomains = (r.AllowedDomains ?? "").Trim().ToLowerInvariant(),
            DefaultRole = string.IsNullOrWhiteSpace(r.DefaultRole) ? "User" : r.DefaultRole.Trim(),
            IsActive = r.IsActive ?? true
        };
        db.Tenants.Add(t);
        audit.Add("TENANT_CREATED", "Tenant", code, "INFO", $"Tạo tổ chức {t.Name} ({code}).");
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(t);
    }

    [HttpPut("tenants/{id:guid}")]
    public async Task<IActionResult> UpdateTenant(Guid id, [FromBody] TenantReq r)
    {
        var t = await db.Tenants.FirstOrDefaultAsync(x => x.Id == id);
        if (t == null) return NotFound(new { error = "Không tìm thấy tổ chức." });
        if (!string.IsNullOrWhiteSpace(r.Name)) t.Name = r.Name.Trim();
        if (r.TaxCode != null) t.TaxCode = r.TaxCode.Trim();
        if (!string.IsNullOrWhiteSpace(r.TenantType)) t.TenantType = r.TenantType.Trim();
        if (r.AllowedDomains != null) t.AllowedDomains = r.AllowedDomains.Trim().ToLowerInvariant();
        if (!string.IsNullOrWhiteSpace(r.DefaultRole)) t.DefaultRole = r.DefaultRole.Trim();
        if (r.IsActive.HasValue) t.IsActive = r.IsActive.Value;
        audit.Add("TENANT_UPDATED", "Tenant", t.TenantCode, "INFO", $"Cập nhật tổ chức {t.Name}.");
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(t);
    }

    [HttpDelete("tenants/{id:guid}")]
    public async Task<IActionResult> DeleteTenant(Guid id)
    {
        var t = await db.Tenants.FirstOrDefaultAsync(x => x.Id == id);
        if (t == null) return NotFound(new { error = "Không tìm thấy tổ chức." });
        db.Tenants.Remove(t);
        audit.Add("TENANT_DELETED", "Tenant", t.TenantCode, "WARN", $"Xóa tổ chức {t.Name}.");
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(new { ok = true });
    }

    [HttpGet("scopes")]
    public async Task<IActionResult> Scopes([FromQuery] string? q, [FromQuery] int page = 1, [FromQuery] int pageSize = 15)
    {
        page = Math.Max(1, page);
        pageSize = NormalizePageSize(pageSize);
        var query = db.OAuthScopes.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(s => s.ScopeName.ToLower().Contains(term) || s.DisplayNameVi.ToLower().Contains(term) || s.MappedClaims.ToLower().Contains(term));
        }
        var total = await query.CountAsync();
        var items = await query.AsNoTracking().OrderBy(s => s.ScopeName).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        return Ok(new { items, total, page, pageSize });
    }

    [HttpPost("scopes")]
    public async Task<IActionResult> CreateScope([FromBody] ScopeReq r)
    {
        if (string.IsNullOrWhiteSpace(r?.ScopeName))
            return BadRequest(new { error = "Cần ScopeName." });
        var name = r.ScopeName.Trim().ToLowerInvariant();
        if (await db.OAuthScopes.AnyAsync(s => s.ScopeName == name))
            return BadRequest(new { error = "Scope đã tồn tại." });

        var s = new OAuthScopeDef
        {
            ScopeName = name,
            DisplayNameVi = string.IsNullOrWhiteSpace(r.DisplayNameVi) ? name : r.DisplayNameVi.Trim(),
            DescriptionVi = r.DescriptionVi?.Trim() ?? "",
            MappedClaims = r.MappedClaims?.Trim() ?? "",
            SensitivityLevel = string.IsNullOrWhiteSpace(r.SensitivityLevel) ? "Standard" : r.SensitivityLevel.Trim(),
            IsDefault = r.IsDefault ?? false,
            IsActive = r.IsActive ?? true
        };
        db.OAuthScopes.Add(s);
        audit.Add("SCOPE_CREATED", "OAuthScope", name, "INFO", $"Thêm OIDC Scope '{name}'.");
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(s);
    }

    [HttpPut("scopes/{id:guid}")]
    public async Task<IActionResult> UpdateScope(Guid id, [FromBody] ScopeReq r)
    {
        var s = await db.OAuthScopes.FirstOrDefaultAsync(x => x.Id == id);
        if (s == null) return NotFound(new { error = "Không tìm thấy Scope." });
        if (!string.IsNullOrWhiteSpace(r.DisplayNameVi)) s.DisplayNameVi = r.DisplayNameVi.Trim();
        if (r.DescriptionVi != null) s.DescriptionVi = r.DescriptionVi.Trim();
        if (r.MappedClaims != null) s.MappedClaims = r.MappedClaims.Trim();
        if (!string.IsNullOrWhiteSpace(r.SensitivityLevel)) s.SensitivityLevel = r.SensitivityLevel.Trim();
        if (r.IsDefault.HasValue) s.IsDefault = r.IsDefault.Value;
        if (r.IsActive.HasValue) s.IsActive = r.IsActive.Value;
        audit.Add("SCOPE_UPDATED", "OAuthScope", s.ScopeName, "INFO", $"Cập nhật Scope '{s.ScopeName}'.");
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(s);
    }

    [HttpDelete("scopes/{id:guid}")]
    public async Task<IActionResult> DeleteScope(Guid id)
    {
        var s = await db.OAuthScopes.FirstOrDefaultAsync(x => x.Id == id);
        if (s == null) return NotFound(new { error = "Không tìm thấy Scope." });
        db.OAuthScopes.Remove(s);
        audit.Add("SCOPE_DELETED", "OAuthScope", s.ScopeName, "WARN", $"Xóa Scope '{s.ScopeName}'.");
        await db.SaveChangesAsync();
        await cache.RemoveByPrefixAsync("sso:dash");
        return Ok(new { ok = true });
    }

    // ── OIDC Integration Info ──────────────────────────────────────────────────
    [HttpGet("oidc-info")]
    public IActionResult OidcInfo()
    {
        var iss = $"{Request.Scheme}://{Request.Host}";
        return Ok(new
        {
            issuer = iss,
            discovery = $"{iss}/.well-known/openid-configuration",
            jwks = $"{iss}/.well-known/jwks.json",
            token = $"{iss}/oauth/token",
            authorize = $"{iss}/oauth/authorize",
            userinfo = $"{iss}/oauth/userinfo",
            revoke = $"{iss}/oauth/revoke",
            logout = $"{iss}/oauth/logout"
        });
    }

    // ── Public Portal Apps (KHÔNG lộ mật khẩu mẫu) ────────────────────────────
    [HttpGet("portal/apps")]
    [AllowAnonymous]
    public async Task<IActionResult> PortalApps([FromQuery] string? scope)
    {
        var query = db.EcosystemApps.AsNoTracking().Where(a => a.IsActive);
        if (string.Equals(scope, "customer", StringComparison.OrdinalIgnoreCase))
            query = query.Where(a => a.PortalScope == "Customer" || a.PortalScope == "Both");

        var apps = await query.OrderBy(a => a.SortOrder).ThenBy(a => a.Name).ToListAsync();
        var currentOrigin = $"{Request.Scheme}://{Request.Host}";
        var isLocalHost = string.Equals(Request.Host.Host, "localhost", StringComparison.OrdinalIgnoreCase)
            || string.Equals(Request.Host.Host, "127.0.0.1", StringComparison.OrdinalIgnoreCase);
        return Ok(apps.Select(a =>
        {
            var vercelUrl = BuildVercelUrl(a.Slug, a.Url);
            var renderUrl = a.Url;
            var useRenderFallback = string.Equals(a.LastHealthStatus, "FallbackRender", StringComparison.OrdinalIgnoreCase);
            var primaryUrl = a.Slug == "minisso" && isLocalHost
                ? currentOrigin
                : (useRenderFallback ? renderUrl : vercelUrl);
            return new
            {
                a.Id,
                a.Slug,
                a.Name,
                a.Cat,
                a.CatLabel,
                url = primaryUrl,
                vercelUrl,
                renderUrl,
                preferredHost = useRenderFallback ? "render" : "vercel",
                a.HealthPath,
                a.Description,
                a.PortalScope,
                a.LastHealthStatus,
                a.LastLatencyMs,
                a.LastCheckedAt
            };
        }));
    }

    public sealed record UpdatePortalAppRequest(string? Url, string? HealthPath, string? Name, string? Description);

    [HttpPut("portal/apps/{id:guid}")]
    public async Task<IActionResult> UpdatePortalApp(Guid id, [FromBody] UpdatePortalAppRequest req, CancellationToken ct)
    {
        if (!User.IsInRole("Admin") && !User.Claims.Any(c => c.Type is "role" or System.Security.Claims.ClaimTypes.Role && c.Value.Contains("Admin", StringComparison.OrdinalIgnoreCase)))
            return Forbid();

        var app = await db.EcosystemApps.FirstOrDefaultAsync(a => a.Id == id && a.IsActive, ct);
        if (app == null) return NotFound(new { error = "Không tìm thấy ứng dụng." });

        if (!string.IsNullOrWhiteSpace(req.Url))
        {
            var trimmed = req.Url.Trim().TrimEnd('/');
            if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var uri) || (uri.Scheme != "https" && !(uri.Scheme == "http" && uri.Host == "localhost")))
                return BadRequest(new { error = "URL phải bắt đầu bằng https:// (hoặc http://localhost)." });
            app.Url = trimmed;
            app.LastHealthStatus = null;
            app.LastLatencyMs = null;
        }
        if (!string.IsNullOrWhiteSpace(req.HealthPath)) app.HealthPath = req.HealthPath.Trim();
        if (!string.IsNullOrWhiteSpace(req.Name)) app.Name = req.Name.Trim();
        if (!string.IsNullOrWhiteSpace(req.Description)) app.Description = req.Description.Trim();

        await db.SaveChangesAsync(ct);
        return Ok(new { app.Id, app.Slug, app.Name, url = app.Url, app.HealthPath, app.Description });
    }

    private static string BuildVercelUrl(string? slug, string fallbackUrl)
    {
        var raw = (slug ?? string.Empty).Trim().ToLowerInvariant();
        var sb = new System.Text.StringBuilder(raw.Length);
        foreach (var ch in raw)
        {
            if ((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9')) sb.Append(ch);
        }
        var clean = sb.ToString();
        return clean.Length > 0 ? $"https://vinacore-{clean}.vercel.app" : fallbackUrl;
    }

    [HttpPost("portal/apps/{id:guid}/ping")]
    [AllowAnonymous]
    public async Task<IActionResult> PingPortalApp(Guid id, CancellationToken ct)
    {
        var app = await db.EcosystemApps.FirstOrDefaultAsync(a => a.Id == id && a.IsActive, ct);
        if (app == null) return NotFound(new { error = "Không tìm thấy ứng dụng." });

        var vercelUrl = BuildVercelUrl(app.Slug, app.Url);
        var renderUrl = app.Url.TrimEnd('/');
        var isPendingDeploy = false;
        if (app.LastCheckedAt.HasValue
            && (DateTime.UtcNow - app.LastCheckedAt.Value) < TimeSpan.FromSeconds(30)
            && !string.IsNullOrWhiteSpace(app.LastHealthStatus))
        {
            var cachedStatus = app.LastHealthStatus!;
            var cachedNorm = cachedStatus.Trim().ToLowerInvariant();
            var cachedFallback = cachedNorm.Contains("fallbackrender") || cachedNorm.Contains("dự phòng render");
            var cachedOk = cachedNorm.Contains("healthy") || cachedNorm is "ok" or "ổn định" || cachedFallback;
            var cachedPending = isPendingDeploy || cachedStatus == "Chờ deploy Render";
            var cachedSleeping = !cachedOk && !cachedPending && (cachedStatus.Contains("Đang", StringComparison.OrdinalIgnoreCase) || cachedStatus.Contains("ngủ", StringComparison.OrdinalIgnoreCase));
            var activeTarget = cachedFallback ? "render" : "vercel";
            return Ok(new
            {
                ok = cachedOk,
                activeTarget,
                activeUrl = activeTarget == "render" ? renderUrl : vercelUrl,
                vercelUrl,
                renderUrl,
                fallbackUsed = cachedFallback,
                status = cachedStatus,
                statusCode = cachedOk ? 200 : 0,
                ms = app.LastLatencyMs ?? 0,
                pendingDeploy = cachedPending,
                sleeping = cachedSleeping,
                waking = cachedSleeping,
                cached = true
            });
        }

        if (app.Slug == "minisso")
        {
            var sw = System.Diagnostics.Stopwatch.StartNew();
            bool okSelf;
            int codeSelf;
            try
            {
                var selfClient = httpFactory.CreateClient("PortalHealth");
                using var selfCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                selfCts.CancelAfter(TimeSpan.FromSeconds(3));
                using var selfResp = await selfClient.GetAsync($"{Request.Scheme}://{Request.Host}/healthz", selfCts.Token);
                sw.Stop();
                codeSelf = (int)selfResp.StatusCode;
                okSelf = codeSelf is >= 200 and < 400;
            }
            catch
            {
                sw.Restart();
                okSelf = await db.Database.CanConnectAsync(ct);
                sw.Stop();
                codeSelf = okSelf ? 200 : 503;
            }
            var realMs = (int)sw.ElapsedMilliseconds;
            app.LastHealthStatus = okSelf ? "Healthy (Vercel Edge)" : $"HTTP {codeSelf}";
            app.LastLatencyMs = realMs;
            app.LastCheckedAt = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);
            return Ok(new
            {
                ok = okSelf,
                activeTarget = "vercel",
                activeUrl = vercelUrl,
                vercelUrl,
                renderUrl,
                fallbackUsed = false,
                status = app.LastHealthStatus,
                statusCode = codeSelf,
                ms = realMs,
                pendingDeploy = false,
                sleeping = false
            });
        }

        var healthPath = string.IsNullOrWhiteSpace(app.HealthPath) ? "/healthz" : app.HealthPath;
        var targetUrl = $"{renderUrl}{healthPath}";
        var edgeProbeUrl = Environment.GetEnvironmentVariable("EDGE_PORTAL_PING_URL") ?? string.Empty;

        // 1. Prioritize probing Vercel Edge frontend (< 3.5s); fallback cleanly to Render if unreachable/failing
        var vercelOk = false;
        var vercelCode = 0;
        var vercelMs = 0;
        var vSw = System.Diagnostics.Stopwatch.StartNew();
        try
        {
            var vClient = httpFactory.CreateClient("PortalHealth");
            using var vCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            vCts.CancelAfter(TimeSpan.FromMilliseconds(3500));
            using var vResp = await vClient.GetAsync($"{vercelUrl}/", vCts.Token);
            vSw.Stop();
            vercelMs = (int)vSw.ElapsedMilliseconds;
            vercelCode = (int)vResp.StatusCode;
            vercelOk = vercelCode is >= 200 and < 400;
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            vSw.Stop();
            vercelMs = (int)vSw.ElapsedMilliseconds;
            vercelOk = false;
        }

        var started = System.Diagnostics.Stopwatch.StartNew();
        var renderOk = false;
        var renderSleeping = false;
        var renderCode = 0;
        var renderMs = 0;
        string? via = null;
        try
        {
            var client = httpFactory.CreateClient("PortalHealth");
            if (targetUrl.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
                && targetUrl.Contains(".onrender.com", StringComparison.OrdinalIgnoreCase)
                && !string.IsNullOrWhiteSpace(edgeProbeUrl))
            {
                using var edgeReq = new HttpRequestMessage(HttpMethod.Post, edgeProbeUrl)
                {
                    Content = new StringContent(
                        System.Text.Json.JsonSerializer.Serialize(new { url = targetUrl }),
                        System.Text.Encoding.UTF8,
                        "application/json")
                };
                using var edgeResp = await client.SendAsync(edgeReq, ct);
                if (edgeResp.IsSuccessStatusCode)
                {
                    var json = await edgeResp.Content.ReadAsStringAsync(ct);
                    using var doc = System.Text.Json.JsonDocument.Parse(json);
                    var root = doc.RootElement;
                    renderOk = root.TryGetProperty("ok", out var okEl) && okEl.GetBoolean();
                    renderSleeping = (root.TryGetProperty("sleeping", out var slEl) && slEl.GetBoolean())
                        || (root.TryGetProperty("waking", out var wkEl) && wkEl.GetBoolean());
                    renderCode = root.TryGetProperty("statusCode", out var scEl) ? scEl.GetInt32() : 0;
                    renderMs = root.TryGetProperty("ms", out var msEl) ? msEl.GetInt32() : (int)started.ElapsedMilliseconds;
                    via = root.TryGetProperty("via", out var viaEl) ? viaEl.GetString() : "cloudflare-edge";
                }
            }

            if (!renderOk && !renderSleeping && renderCode == 0)
            {
                using var resp = await client.GetAsync(targetUrl, ct);
                started.Stop();
                renderMs = (int)started.ElapsedMilliseconds;
                renderCode = (int)resp.StatusCode;
                renderOk = renderCode is >= 200 and < 400;
                renderSleeping = renderCode is 429 or 502 or 503 or 504;
            }
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            started.Stop();
            renderMs = (int)started.ElapsedMilliseconds;
            renderSleeping = true;
            via = ex.GetType().Name;
        }

        if (vercelOk)
        {
            app.LastHealthStatus = renderOk ? "Healthy (Vercel Edge)" : "Healthy (Vercel Edge · Render Waking)";
            app.LastLatencyMs = vercelMs;
            app.LastCheckedAt = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);
            return Ok(new
            {
                ok = true,
                activeTarget = "vercel",
                activeUrl = vercelUrl,
                vercelUrl,
                renderUrl,
                vercelOk = true,
                renderOk,
                fallbackUsed = false,
                status = app.LastHealthStatus,
                statusCode = vercelCode,
                ms = vercelMs,
                renderMs,
                pendingDeploy = false,
                sleeping = false,
                waking = !renderOk && renderSleeping,
                via
            });
        }

        // Vercel unreachable/error -> fail over to Render
        var fallbackStatus = renderOk ? "FallbackRender" : (renderSleeping ? "Đang ngủ (Render Free)" : $"HTTP {renderCode}");
        app.LastHealthStatus = fallbackStatus;
        app.LastLatencyMs = renderMs;
        app.LastCheckedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return Ok(new
        {
            ok = renderOk,
            activeTarget = "render",
            activeUrl = renderUrl,
            vercelUrl,
            renderUrl,
            vercelOk = false,
            renderOk,
            fallbackUsed = true,
            status = renderOk ? "Dự phòng Render (Vercel lỗi)" : fallbackStatus,
            statusCode = renderCode,
            ms = renderMs,
            pendingDeploy = false,
            sleeping = !renderOk && renderSleeping,
            waking = !renderOk && renderSleeping,
            via
        });
    }

    private bool IsCurrentUser(AppUser u)
    {
        var currentEmail = User.FindFirst("email")?.Value ?? User.FindFirst(System.Security.Claims.ClaimTypes.Email)?.Value;
        var currentSub = User.FindFirst("sub")?.Value ?? User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        return (!string.IsNullOrWhiteSpace(currentEmail) && string.Equals(u.Email, currentEmail, StringComparison.OrdinalIgnoreCase))
            || (!string.IsNullOrWhiteSpace(currentSub) && Guid.TryParse(currentSub, out var curId) && curId == u.Id);
    }

    private static int NormalizePageSize(int pageSize) => pageSize switch
    {
        25 => 25,
        50 => 50,
        _ => 15
    };
}

public record DashDto(
    int Users,
    int ActiveUsers,
    int Clients,
    int ActiveClients,
    int ActiveTokens,
    int ActiveSessions,
    int TotalLicenses,
    int ActiveLicenses,
    int LicenseChecks24h,
    int SecurityAlerts24h,
    string Issuer,
    int ConsentsCount = 0,
    int MfaUsersCount = 0,
    int TenantsCount = 0,
    int ScopesCount = 0,
    int EcosystemAppsCount = 39,
    int OrgUnitsCount = 0,
    int OrgNetworksCount = 0,
    int LegalOrgsCount = 0);

public class TenantReq
{
    public string? TenantCode { get; set; }
    public string? Name { get; set; }
    public string? TaxCode { get; set; }
    public string? TenantType { get; set; }
    public string? AllowedDomains { get; set; }
    public string? DefaultRole { get; set; }
    public bool? IsActive { get; set; }
}

public class ScopeReq
{
    public string? ScopeName { get; set; }
    public string? DisplayNameVi { get; set; }
    public string? DescriptionVi { get; set; }
    public string? MappedClaims { get; set; }
    public string? SensitivityLevel { get; set; }
    public bool? IsDefault { get; set; }
    public bool? IsActive { get; set; }
}

public class UserReq
{
    public string Email { get; set; } = "";
    public string Password { get; set; } = "";
    public string? FullName { get; set; }
    public string? Phone { get; set; }
    public string? EmployeeCode { get; set; }
    public string? JobTitle { get; set; }
    public string? Roles { get; set; }
    public string? Tenant { get; set; }
    public Guid? NetworkId { get; set; }
    public Guid? OrgUnitId { get; set; }
    public bool? IsActive { get; set; }
}

public class UserUpdateReq
{
    public string? Email { get; set; }
    public string? FullName { get; set; }
    public string? Phone { get; set; }
    public string? EmployeeCode { get; set; }
    public string? Roles { get; set; }
    public string? Tenant { get; set; }
    public bool? IsActive { get; set; }
    public string? JobTitle { get; set; }
    public Guid? NetworkId { get; set; }   // Guid.Empty = gỡ
    public Guid? OrgUnitId { get; set; }   // Guid.Empty = gỡ
}

public class ResetPwdReq
{
    public string NewPassword { get; set; } = "";
}

public class ClientReq
{
    public string ClientId { get; set; } = "";
    public string? Name { get; set; }
    public string? OwnerTenantCode { get; set; }
    public int? AccessTokenTtlMinutes { get; set; }
    public string? AppCategory { get; set; }
    public string? ClientType { get; set; }
    public string? RedirectUris { get; set; }
    public string? PostLogoutRedirectUris { get; set; }
    public string? Grants { get; set; }
    public string? Scopes { get; set; }
    public string? Secret { get; set; }
    public bool RequirePkce { get; set; } = true;
    public bool? IsActive { get; set; }
}

public class ClientUpdateReq
{
    public string? Name { get; set; }
    public string? OwnerTenantCode { get; set; }
    public int? AccessTokenTtlMinutes { get; set; }
    public string? AppCategory { get; set; }
    public string? ClientType { get; set; }
    public string? RedirectUris { get; set; }
    public string? PostLogoutRedirectUris { get; set; }
    public string? Grants { get; set; }
    public string? Scopes { get; set; }
    public bool? RequirePkce { get; set; }
    public bool? IsActive { get; set; }
}

public class LicenseReq
{
    public string? LicenseKey { get; set; }
    public string OwnerName { get; set; } = "";
    public string? PlanName { get; set; }
    public int? MaxSeats { get; set; }
    public string? AllowedAppSlugs { get; set; }
    public string? AllowedHosts { get; set; }
    public string? Notes { get; set; }
    public DateTime? ExpiresAt { get; set; }
    public bool? ClearExpiry { get; set; }
}

public class RenewLicenseReq
{
    public int? Days { get; set; }
}

public class LicenseCheckReq
{
    public string? LicenseKey { get; set; }
    public string? AppSlug { get; set; }
    public string? InstanceHost { get; set; }
    public int? ReportedSeats { get; set; }
}
