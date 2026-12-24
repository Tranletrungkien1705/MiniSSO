using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniSSO.Data;
using MiniSSO.Domain;
using MiniSSO.Services;

namespace MiniSSO.Controllers;

/// <summary>Network đa tổ chức, quan hệ giữa tổ chức, chi tiết tổ chức và ma trận phân quyền. Ghi: Admin/SuperAdmin; đọc: theo phạm vi RBAC.</summary>
[ApiController]
[Produces("application/json")]
[Authorize]
public class NetworkController(AppDbContext db, ScopeService scope, AuditService audit) : ControllerBase
{
    public record NetworkReq(string? Code, string? Name, string? Description, string? Status);
    public record RelationReq(Guid NetworkId, Guid SourceOrgId, Guid TargetOrgId, string? RelationType, decimal? OwnershipPercent, DateTime? EffectiveDate, DateTime? ExpireDate, string? Note);
    public record GrantReq(string Role, string Permission, string Scope);
    public record MatrixReq(List<GrantReq>? Grants);

    private static readonly string[] RelTypes = ["PARENT_SUBSIDIARY", "DISTRIBUTOR", "JOINT_VENTURE"];
    private const string AdminRoles = "Admin,SuperAdmin";

    [HttpGet("api/org-chart/networks")]
    public async Task<IActionResult> Networks()
    {
        var level = await scope.LevelAsync(User, "networks.view");
        if (level == "NONE") return Ok(Array.Empty<object>());
        var me = await scope.MeAsync(User);
        if (level != "ALL" && me?.NetworkId == null) return Ok(Array.Empty<object>());
        var q = db.OrgNetworks.AsNoTracking().AsQueryable();
        if (level != "ALL") { var nid = me!.NetworkId; q = q.Where(n => n.Id == nid); }
        var list = await q.OrderBy(n => n.Code).ToListAsync();
        var orgStats = await db.OrgUnits.AsNoTracking()
            .Where(o => o.NetworkId != null)
            .GroupBy(o => o.NetworkId!.Value)
            .Select(g => new
            {
                NetworkId = g.Key,
                Total = g.Count(),
                Legal = g.Count(o => o.LifecycleState != "Dissolved" && o.OrgType != "PhongBan"),
                Depts = g.Count(o => o.LifecycleState != "Dissolved" && o.OrgType == "PhongBan")
            })
            .ToDictionaryAsync(x => x.NetworkId);
        var userCnt = await db.Users.AsNoTracking().Where(u => u.NetworkId != null).GroupBy(u => u.NetworkId).Select(g => new { g.Key, c = g.Count() }).ToDictionaryAsync(x => x.Key!.Value, x => x.c);
        var relCnt = await db.OrgRelationships.AsNoTracking().GroupBy(r => r.NetworkId).Select(g => new { g.Key, c = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.c);
        return Ok(list.Select(n =>
        {
            orgStats.TryGetValue(n.Id, out var st);
            return new
            {
                n.Id, n.Code, n.Name, n.Description, n.Status, n.CreatedAtUtc,
                orgCount = st?.Total ?? 0,
                legalOrgCount = st?.Legal ?? 0,
                departmentCount = st?.Depts ?? 0,
                userCount = userCnt.GetValueOrDefault(n.Id),
                relationCount = relCnt.GetValueOrDefault(n.Id)
            };
        }));
    }

    [HttpPost("api/org-chart/networks"), Authorize(Roles = AdminRoles)]
    public async Task<IActionResult> CreateNetwork([FromBody] NetworkReq r)
    {
        var code = (r.Code ?? "").Trim().ToUpperInvariant();
        if (code.Length == 0 || string.IsNullOrWhiteSpace(r.Name)) return BadRequest(new { error = "Mã và tên mạng lưới là bắt buộc." });
        if (await db.OrgNetworks.AnyAsync(n => n.Code == code)) return BadRequest(new { error = $"Mã mạng lưới «{code}» đã tồn tại." });
        var n = new OrgNetwork { Code = code, Name = r.Name.Trim(), Description = r.Description, Status = r.Status is "Inactive" ? "Inactive" : "Active" };
        db.OrgNetworks.Add(n);
        audit.Add("NETWORK_CREATED", "OrgNetwork", n.Id.ToString(), "INFO", $"Tạo mạng lưới {n.Code} - {n.Name}.");
        await db.SaveChangesAsync();
        return Ok(n);
    }

    [HttpPut("api/org-chart/networks/{id:guid}"), Authorize(Roles = AdminRoles)]
    public async Task<IActionResult> UpdateNetwork(Guid id, [FromBody] NetworkReq r)
    {
        var n = await db.OrgNetworks.FindAsync(id);
        if (n == null) return NotFound(new { error = "Không tìm thấy mạng lưới." });
        if (!string.IsNullOrWhiteSpace(r.Name)) n.Name = r.Name.Trim();
        if (r.Description != null) n.Description = r.Description.Trim();
        if (r.Status is "Active" or "Inactive") n.Status = r.Status;
        audit.Add("NETWORK_UPDATED", "OrgNetwork", n.Id.ToString(), "INFO", $"Cập nhật mạng lưới {n.Code} - {n.Name}.");
        await db.SaveChangesAsync();
        return Ok(n);
    }

    [HttpGet("api/org-chart/relationships")]
    public async Task<IActionResult> Relationships([FromQuery] Guid? networkId)
    {
        var level = await scope.LevelAsync(User, "networks.view");
        if (level == "NONE") return Ok(Array.Empty<object>());
        var me = await scope.MeAsync(User);
        if (level != "ALL" && me?.NetworkId == null) return Ok(Array.Empty<object>());
        var q = db.OrgRelationships.AsNoTracking().AsQueryable();
        if (level != "ALL") { var nid = me!.NetworkId; q = q.Where(r => r.NetworkId == nid); }
        if (networkId != null) q = q.Where(r => r.NetworkId == networkId);
        var rows = await q.OrderBy(r => r.EffectiveDate).ToListAsync();
        var names = await db.OrgUnits.AsNoTracking().ToDictionaryAsync(o => o.Id, o => o.Name);
        return Ok(rows.Select(r => new { r.Id, r.NetworkId, r.SourceOrgId, sourceName = names.GetValueOrDefault(r.SourceOrgId), r.TargetOrgId, targetName = names.GetValueOrDefault(r.TargetOrgId), r.RelationType, r.OwnershipPercent, r.EffectiveDate, r.ExpireDate, r.Note }));
    }

    [HttpPost("api/org-chart/relationships"), Authorize(Roles = AdminRoles)]
    public async Task<IActionResult> CreateRelationship([FromBody] RelationReq r)
    {
        var type = (r.RelationType ?? "").ToUpperInvariant();
        if (!RelTypes.Contains(type)) return BadRequest(new { error = "Loại quan hệ không hợp lệ." });
        if (r.SourceOrgId == r.TargetOrgId) return BadRequest(new { error = "Hai tổ chức của một quan hệ phải khác nhau." });
        if (r.OwnershipPercent is < 0 or > 100) return BadRequest(new { error = "Tỷ lệ sở hữu phải từ 0 đến 100." });
        if (r.ExpireDate != null && r.ExpireDate <= (r.EffectiveDate ?? DateTime.UtcNow.Date)) return BadRequest(new { error = "Ngày hết hạn phải sau ngày hiệu lực." });
        if (!await db.OrgNetworks.AnyAsync(n => n.Id == r.NetworkId)) return BadRequest(new { error = "Mạng lưới không tồn tại." });
        if (await db.OrgUnits.CountAsync(o => o.Id == r.SourceOrgId || o.Id == r.TargetOrgId) != 2) return BadRequest(new { error = "Tổ chức nguồn/đích không tồn tại." });
        if (await db.OrgRelationships.AnyAsync(x => x.NetworkId == r.NetworkId && x.SourceOrgId == r.SourceOrgId && x.TargetOrgId == r.TargetOrgId && x.RelationType == type && x.ExpireDate == null))
            return BadRequest(new { error = "Quan hệ này đã tồn tại." });
        var rel = new OrgRelationship { NetworkId = r.NetworkId, SourceOrgId = r.SourceOrgId, TargetOrgId = r.TargetOrgId, RelationType = type, OwnershipPercent = r.OwnershipPercent, EffectiveDate = (r.EffectiveDate ?? DateTime.UtcNow).Date, ExpireDate = r.ExpireDate, Note = r.Note };
        db.OrgRelationships.Add(rel);
        audit.Add("ORG_REL_CREATED", "OrgRelationship", rel.Id.ToString(), "INFO", $"Tạo quan hệ {type} {r.SourceOrgId} → {r.TargetOrgId}.");
        await db.SaveChangesAsync();
        return Ok(rel);
    }

    [HttpPut("api/org-chart/relationships/{id:guid}"), Authorize(Roles = AdminRoles)]
    public async Task<IActionResult> UpdateRelationship(Guid id, [FromBody] RelationReq r)
    {
        var rel = await db.OrgRelationships.FindAsync(id);
        if (rel == null) return NotFound(new { error = "Không tìm thấy quan hệ." });
        var nextNetId = r.NetworkId != Guid.Empty ? r.NetworkId : rel.NetworkId;
        var nextSourceId = r.SourceOrgId != Guid.Empty ? r.SourceOrgId : rel.SourceOrgId;
        var nextTargetId = r.TargetOrgId != Guid.Empty ? r.TargetOrgId : rel.TargetOrgId;
        var nextType = !string.IsNullOrWhiteSpace(r.RelationType) ? r.RelationType.Trim().ToUpperInvariant() : rel.RelationType;
        if (!RelTypes.Contains(nextType)) return BadRequest(new { error = "Loại quan hệ không hợp lệ." });
        if (nextSourceId == nextTargetId) return BadRequest(new { error = "Hai tổ chức của một quan hệ phải khác nhau." });
        if (r.OwnershipPercent is < 0 or > 100) return BadRequest(new { error = "Tỷ lệ sở hữu phải từ 0 đến 100." });
        var eff = (r.EffectiveDate ?? rel.EffectiveDate).Date;
        if (r.ExpireDate != null && r.ExpireDate <= eff) return BadRequest(new { error = "Ngày hết hạn phải sau ngày hiệu lực." });
        if (nextNetId != rel.NetworkId && !await db.OrgNetworks.AnyAsync(n => n.Id == nextNetId))
            return BadRequest(new { error = "Mạng lưới không tồn tại." });
        if ((nextSourceId != rel.SourceOrgId || nextTargetId != rel.TargetOrgId) &&
            await db.OrgUnits.CountAsync(o => o.Id == nextSourceId || o.Id == nextTargetId) != 2)
            return BadRequest(new { error = "Tổ chức nguồn/đích không tồn tại." });
        if (r.ExpireDate == null && await db.OrgRelationships.AnyAsync(x => x.Id != id && x.NetworkId == nextNetId && x.SourceOrgId == nextSourceId && x.TargetOrgId == nextTargetId && x.RelationType == nextType && x.ExpireDate == null))
            return BadRequest(new { error = "Quan hệ này đã tồn tại." });
        rel.NetworkId = nextNetId;
        rel.SourceOrgId = nextSourceId;
        rel.TargetOrgId = nextTargetId;
        rel.RelationType = nextType;
        rel.OwnershipPercent = r.OwnershipPercent;
        rel.EffectiveDate = eff;
        rel.ExpireDate = r.ExpireDate;
        rel.Note = r.Note;
        audit.Add("ORG_REL_UPDATED", "OrgRelationship", id.ToString(), "INFO", $"Cập nhật quan hệ {nextType} {nextSourceId} → {nextTargetId}.");
        await db.SaveChangesAsync();
        return Ok(rel);
    }

    [HttpDelete("api/org-chart/relationships/{id:guid}"), Authorize(Roles = AdminRoles)]
    public async Task<IActionResult> DeleteRelationship(Guid id)
    {
        var rel = await db.OrgRelationships.FindAsync(id);
        if (rel == null) return NotFound(new { error = "Không tìm thấy quan hệ." });
        db.OrgRelationships.Remove(rel);
        audit.Add("ORG_REL_DELETED", "OrgRelationship", id.ToString(), "WARN", "Xóa quan hệ tổ chức.");
        await db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    [HttpGet("api/org-chart/units/{id:guid}/detail")]
    public async Task<IActionResult> UnitDetail(Guid id)
    {
        var o = await db.OrgUnits.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id);
        if (o == null) return NotFound(new { error = "Không tìm thấy tổ chức." });
        var me = await scope.MeAsync(User);
        if (me == null) return Unauthorized();
        if (!await scope.CanSeeOrgAsync(await scope.LevelAsync(User, "orgs.view"), me, o)) return Forbid();

        var net = o.NetworkId == null ? null : await db.OrgNetworks.AsNoTracking().FirstOrDefaultAsync(n => n.Id == o.NetworkId);
        var parent = o.ParentId == null ? null : await db.OrgUnits.AsNoTracking().Where(p => p.Id == o.ParentId).Select(p => new { p.Id, p.Code, p.Name }).FirstOrDefaultAsync();
        var children = await db.OrgUnits.AsNoTracking().Where(c => c.ParentId == id).OrderBy(c => c.Code)
            .Select(c => new { c.Id, c.Code, c.Name, c.LogoUrl, c.LifecycleState, c.TaxCode }).ToListAsync();
        var rels = await db.OrgRelationships.AsNoTracking().Where(r => r.SourceOrgId == id || r.TargetOrgId == id).ToListAsync();
        var names = await db.OrgUnits.AsNoTracking().ToDictionaryAsync(x => x.Id, x => x.Name);
        var netNames = await db.OrgNetworks.AsNoTracking().ToDictionaryAsync(n => n.Id, n => n.Name);
        var usersQ = await scope.UsersInScopeAsync(db.Users.AsNoTracking().Where(u => u.OrgUnitId == id), await scope.LevelAsync(User, "users.view"), me);
        var users = await usersQ.OrderBy(u => u.FullName).Select(u => new { u.Id, u.FullName, u.Email, u.JobTitle, u.EmployeeCode, u.AvatarUrl, u.IsActive, u.Roles }).ToListAsync();
        var history = await db.OrgUnitHistories.AsNoTracking().Where(h => h.OrgUnitId == id).OrderByDescending(h => h.VersionNo).ToListAsync();
        return Ok(new
        {
            unit = o,
            network = net == null ? null : new { net.Id, net.Code, net.Name },
            parent,
            children,
            relationships = rels.Select(r => new
            {
                r.Id, r.NetworkId, networkName = netNames.GetValueOrDefault(r.NetworkId), r.RelationType, r.OwnershipPercent, r.EffectiveDate, r.ExpireDate, r.Note,
                direction = r.SourceOrgId == id ? "OUT" : "IN",
                otherId = r.SourceOrgId == id ? r.TargetOrgId : r.SourceOrgId,
                otherName = names.GetValueOrDefault(r.SourceOrgId == id ? r.TargetOrgId : r.SourceOrgId)
            }),
            users,
            history
        });
    }

    // ── RBAC ───────────────────────────────────────────────────────────────────
    [HttpGet("api/rbac/matrix"), Authorize(Roles = AdminRoles)]
    public async Task<IActionResult> Matrix() => Ok(new
    {
        roles = RbacCatalog.Roles,
        scopes = RbacCatalog.Scopes,
        permissions = RbacCatalog.Permissions.Select(p => new { key = p.Key, label = p.Label }),
        grants = await db.RoleGrants.AsNoTracking().Select(g => new { g.Role, g.Permission, g.Scope }).ToListAsync()
    });

    [HttpPost("api/rbac/matrix"), Authorize(Roles = AdminRoles)]
    public async Task<IActionResult> SaveMatrix([FromBody] MatrixReq r)
    {
        var grants = r.Grants ?? [];
        if (grants.Any(g => !RbacCatalog.Roles.Contains(g.Role) || !RbacCatalog.Permissions.Any(p => p.Key == g.Permission) || !RbacCatalog.Scopes.Contains(g.Scope)))
            return BadRequest(new { error = "Ma trận chứa vai trò, quyền hoặc phạm vi không hợp lệ." });
        var existing = await db.RoleGrants.ToListAsync();
        foreach (var g in grants.GroupBy(g => (g.Role, g.Permission)).Select(x => x.Last()))
        {
            var row = existing.FirstOrDefault(e => e.Role == g.Role && e.Permission == g.Permission);
            if (row == null) db.RoleGrants.Add(new RoleGrant { Role = g.Role, Permission = g.Permission, Scope = g.Scope });
            else row.Scope = g.Scope;
        }
        audit.Add("RBAC_MATRIX_SAVED", "RoleGrant", "matrix", "WARN", $"Cập nhật ma trận phân quyền ({grants.Count} ô).");
        await db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    /// <summary>Danh sách tài khoản theo phạm vi: Admin hệ thống = tất cả; Admin Network/Công ty = trong phạm vi; User = chính mình.</summary>
    [HttpGet("api/rbac/users")]
    public async Task<IActionResult> ScopedUsers(
        [FromQuery] string? q,
        [FromQuery] string? status,
        [FromQuery] string? tenant,
        [FromQuery] Guid? networkId = null,
        [FromQuery] Guid? orgUnitId = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 15)
    {
        var me = await scope.MeAsync(User);
        if (me == null) return Unauthorized();
        var level = await scope.LevelAsync(User, "users.view");
        var query = await scope.UsersInScopeAsync(db.Users.AsNoTracking(), level, me);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var t = q.Trim().ToLowerInvariant();
            query = query.Where(u => u.Email.ToLower().Contains(t) || u.FullName.ToLower().Contains(t) || u.Roles.ToLower().Contains(t) || (u.Tenant != null && u.Tenant.ToLower().Contains(t)) || (u.JobTitle != null && u.JobTitle.ToLower().Contains(t)) || (u.EmployeeCode != null && u.EmployeeCode.ToLower().Contains(t)));
        }
        if (string.Equals(status, "active", StringComparison.OrdinalIgnoreCase)) query = query.Where(u => u.IsActive);
        else if (string.Equals(status, "inactive", StringComparison.OrdinalIgnoreCase)) query = query.Where(u => !u.IsActive);
        else if (string.Equals(status, "locked", StringComparison.OrdinalIgnoreCase)) query = query.Where(u => u.LockoutEndUtc != null && u.LockoutEndUtc > DateTime.UtcNow);
        else query = ScopeService.ByAssignment(query, db, status);
        if (!string.IsNullOrWhiteSpace(tenant)) query = query.Where(u => u.Tenant == tenant.Trim());
        if (networkId.HasValue && networkId.Value != Guid.Empty) query = query.Where(u => u.NetworkId == networkId.Value);
        if (orgUnitId.HasValue && orgUnitId.Value != Guid.Empty) query = query.Where(u => u.OrgUnitId == orgUnitId.Value);

        page = Math.Max(1, page);
        pageSize = pageSize is 15 or 25 or 50 ? pageSize : 15;
        var total = await query.CountAsync();
        var list = await query.AsNoTracking().OrderBy(u => u.Email).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        var nets = await db.OrgNetworks.AsNoTracking().ToDictionaryAsync(n => n.Id, n => n.Name);
        var orgs = await db.OrgUnits.AsNoTracking().ToDictionaryAsync(o => o.Id, o => o.Name);
        var items = list.Select(u => new
        {
            u.Id, u.Email, u.FullName, roles = u.RoleList, rolesCsv = u.Roles, tenant = u.IsPendingTenant ? null : u.Tenant, pendingAccess = u.IsPendingTenant, u.AvatarUrl, u.IsActive, u.FailedLoginCount,
            isLockedOut = u.LockoutEndUtc != null && u.LockoutEndUtc > DateTime.UtcNow, u.LastLoginAt, u.LastLoginIp, u.CreatedAt,
            u.JobTitle, u.EmployeeCode, u.NetworkId, networkName = u.NetworkId == null ? null : nets.GetValueOrDefault(u.NetworkId.Value),
            u.OrgUnitId, orgUnitName = u.OrgUnitId == null ? null : orgs.GetValueOrDefault(u.OrgUnitId.Value)
        });
        return Ok(new { items, total, page, pageSize, level, canManage = ScopeService.IsSystemAdmin(User) });
    }

    /// <summary>Hồ sơ 360° chi tiết tài khoản (tôn trọng phạm vi RBAC): hồ sơ, RoleGrants, phiên SSO, MFA, PAT, Đồng thuận NĐ 13 &amp; Nhật ký bảo mật.</summary>
    [HttpGet("api/rbac/users/{id:guid}/detail")]
    public async Task<IActionResult> UserDetail360(Guid id)
    {
        var me = await scope.MeAsync(User);
        if (me == null) return Unauthorized();
        var level = await scope.LevelAsync(User, "users.view");
        var u = await (await scope.UsersInScopeAsync(db.Users.AsNoTracking().Where(x => x.Id == id), level, me)).FirstOrDefaultAsync();
        if (u == null) return NotFound(new { error = "Không tìm thấy tài khoản hoặc ngoài phạm vi truy cập." });

        var now = DateTime.UtcNow;
        var since24h = now.AddHours(-24);
        var net = u.NetworkId == null ? null : await db.OrgNetworks.AsNoTracking().FirstOrDefaultAsync(n => n.Id == u.NetworkId.Value);
        var org = u.OrgUnitId == null ? null : await db.OrgUnits.AsNoTracking().FirstOrDefaultAsync(o => o.Id == u.OrgUnitId.Value);

        var effectiveRoles = u.RoleList.Length > 0 ? u.RoleList : ["User"];
        var roleGrants = await db.RoleGrants.AsNoTracking()
            .Where(g => effectiveRoles.Contains(g.Role))
            .OrderBy(g => g.Role).ThenBy(g => g.Permission)
            .Select(g => new { g.Id, g.Role, g.Permission, g.Scope })
            .ToListAsync();

        var sessionsRaw = await db.UserSessions.AsNoTracking()
            .Where(s => s.UserId == u.Id)
            .OrderByDescending(s => s.LastActivityAt)
            .Take(50)
            .ToListAsync();
        var sids = sessionsRaw.Select(s => s.Id).ToList();
        var tokenCounts = sids.Count == 0
            ? new Dictionary<Guid, int>()
            : await db.RefreshTokens.AsNoTracking()
                .Where(t => t.SessionId != null && sids.Contains(t.SessionId.Value) && !t.Revoked && t.ExpiresAt > now)
                .GroupBy(t => t.SessionId!.Value)
                .Select(g => new { SessionId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.SessionId, x => x.Count);
        var sessions = sessionsRaw.Select(s => new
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
        }).ToList();

        var mfaRow = await db.UserMfaSettings.AsNoTracking().FirstOrDefaultAsync(m => m.UserId == u.Id);
        var unusedRecovery = await db.UserRecoveryCodes.AsNoTracking().CountAsync(c => c.UserId == u.Id && !c.IsUsed);

        var patsRaw = await db.PersonalApiTokens.AsNoTracking()
            .Where(t => t.UserId == u.Id)
            .OrderByDescending(t => t.CreatedAtUtc)
            .Take(50)
            .ToListAsync();
        var tokens = patsRaw.Select(t => new
        {
            t.Id,
            t.TokenName,
            tokenMasked = $"{t.TokenPrefix}••••••••••••",
            t.Scopes,
            t.CreatedAtUtc,
            t.ExpiresAtUtc,
            t.LastUsedAtUtc,
            t.RevokedAtUtc,
            t.IsActive,
            isExpired = t.ExpiresAtUtc.HasValue && t.ExpiresAtUtc.Value <= now
        }).ToList();

        var consents = await db.UserConsents.AsNoTracking()
            .Where(c => c.UserId == u.Id || c.Email.ToLower() == u.Email.ToLower())
            .OrderByDescending(c => c.AcceptedAtUtc)
            .Take(50)
            .ToListAsync();
        var latestConsent = consents.FirstOrDefault();
        var consentRevoked = latestConsent?.RevokedAtUtc.HasValue == true;
        var hasTier1 = latestConsent != null && !consentRevoked && latestConsent.ConsentProfileAndLogin;
        var hasTier2 = hasTier1 && latestConsent!.ConsentPreferencesAndAiHistory;
        var policyVersion = await ConsentController.ResolvePolicyVersionAsync(db);

        var uidStr = u.Id.ToString();
        var emailLower = u.Email.ToLower();
        var auditLogs = await db.SecurityAuditLogs.AsNoTracking()
            .Where(a => a.ActorUserId == u.Id || a.ActorEmail.ToLower() == emailLower || a.TargetId == uidStr)
            .OrderByDescending(a => a.CreatedAt)
            .Take(50)
            .ToListAsync();

        var activeSessionCount = sessions.Count(s => s.IsActive && !s.isExpired);
        var securityAlertsCount = auditLogs.Count(a => a.Severity != "INFO" && a.CreatedAt >= since24h);
        var totalSecurityAlerts = auditLogs.Count(a => a.Severity != "INFO");
        var activePatCount = tokens.Count(t => t.IsActive && !t.isExpired);

        return Ok(new
        {
            canManage = ScopeService.IsSystemAdmin(User),
            level,
            user = new
            {
                u.Id,
                u.Email,
                u.FullName,
                u.Phone,
                u.EmployeeCode,
                u.JobTitle,
                roles = u.RoleList,
                rolesCsv = u.Roles,
                tenant = u.IsPendingTenant ? null : u.Tenant, pendingAccess = u.IsPendingTenant,
                u.AvatarUrl,
                u.IsActive,
                u.FailedLoginCount,
                isLockedOut = u.LockoutEndUtc != null && u.LockoutEndUtc > now,
                u.LockoutEndUtc,
                u.LastLoginAt,
                u.LastLoginIp,
                u.CreatedAt,
                u.NetworkId,
                networkName = net?.Name,
                networkCode = net?.Code,
                u.OrgUnitId,
                orgUnitName = org?.Name,
                orgUnitCode = org?.Code
            },
            kpis = new
            {
                activeSessions = activeSessionCount,
                totalSessions = sessions.Count,
                mfaEnabled = mfaRow?.IsEnabled ?? false,
                consentTier1 = hasTier1,
                consentTier2 = hasTier2,
                consentPolicyVersion = latestConsent?.PolicyVersion ?? policyVersion,
                securityAlerts24h = securityAlertsCount,
                totalSecurityAlerts,
                activePats = activePatCount
            },
            permissionsCatalog = RbacCatalog.Permissions.Select(p => new { key = p.Key, label = p.Label }),
            roleGrants,
            sessions,
            mfa = new
            {
                isEnabled = mfaRow?.IsEnabled ?? false,
                friendlyName = mfaRow?.FriendlyName ?? "Authenticator App",
                enrolledAtUtc = mfaRow?.EnrolledAtUtc,
                lastVerifiedAtUtc = mfaRow?.LastVerifiedAtUtc,
                unusedRecoveryCodesCount = unusedRecovery
            },
            tokens,
            consent = new
            {
                hasAcceptedTier1 = hasTier1,
                hasAcceptedTier2 = hasTier2,
                isRevoked = consentRevoked,
                policyVersion = latestConsent?.PolicyVersion ?? policyVersion,
                currentPolicyVersion = policyVersion,
                latestRecord = latestConsent,
                history = consents
            },
            auditLogs
        });
    }
}
