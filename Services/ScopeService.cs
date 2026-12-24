using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using MiniSSO.Data;
using MiniSSO.Domain;

namespace MiniSSO.Services;

/// <summary>Danh mục vai trò/quyền/phạm vi + mặc định cho ma trận phân quyền.</summary>
public static class RbacCatalog
{
    public static readonly string[] Roles = ["SuperAdmin", "Admin", "NetworkAdmin", "CompanyAdmin", "User"];
    public static readonly string[] Scopes = ["NONE", "SELF", "ORG", "NETWORK", "ALL"]; // thứ tự = mức tăng dần
    public static readonly (string Key, string Label)[] Permissions =
    [
        ("users.view", "Xem tài khoản"), ("users.manage", "Quản trị tài khoản"),
        ("orgs.view", "Xem tổ chức"), ("orgs.manage", "Quản trị tổ chức"),
        ("networks.view", "Xem mạng lưới"), ("networks.manage", "Quản trị mạng lưới & quan hệ"),
        ("rbac.manage", "Cấu hình phân quyền")
    ];

    public static readonly (string Role, (string, string)[] Grants)[] Defaults =
    [
        ("SuperAdmin", Permissions.Select(p => (p.Key, "ALL")).ToArray()),
        ("Admin", Permissions.Select(p => (p.Key, "ALL")).ToArray()),
        ("NetworkAdmin", [("users.view", "NETWORK"), ("orgs.view", "NETWORK"), ("networks.view", "NETWORK")]),
        ("CompanyAdmin", [("users.view", "ORG"), ("orgs.view", "ORG"), ("networks.view", "NETWORK")]),
        ("User", [("users.view", "SELF"), ("orgs.view", "SELF")])
    ];
}

/// <summary>Xác định phạm vi dữ liệu người gọi được xem (ALL / NETWORK / ORG / SELF / NONE) từ ma trận RoleGrants.</summary>
public class ScopeService(AppDbContext db)
{
    /// <summary>Lọc "pending" = đang chờ gán tổ chức; "selfreg" = tự đăng ký trước đây, vẫn ở công ty mẹ VinaCore với vai User (để quản trị rà lại).</summary>
    public static IQueryable<AppUser> ByAssignment(IQueryable<AppUser> q, AppDbContext db, string? status) => status switch
    {
        "pending" => q.Where(u => u.Tenant == AppUser.UnassignedTenant),
        "selfreg" => q.Where(u => u.Tenant == "VinaCore" && u.Roles == "User" && db.SecurityAuditLogs.Any(a => a.Action == "USER_REGISTERED" && a.ActorUserId == u.Id)),
        _ => q
    };

    public static bool IsSystemAdmin(ClaimsPrincipal p) => p.IsInRole("Admin") || p.IsInRole("SuperAdmin");

    public Task<AppUser?> MeAsync(ClaimsPrincipal p)
    {
        var email = (p.FindFirst("email")?.Value ?? "").ToLowerInvariant();
        return db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Email.ToLower() == email);
    }

    public async Task<string> LevelAsync(ClaimsPrincipal p, string permission)
    {
        if (IsSystemAdmin(p)) return "ALL"; // admin hệ thống luôn toàn quyền, tránh tự khóa mình
        var roles = p.FindAll(c => c.Type is ClaimTypes.Role or "role").Select(c => c.Value).Append("User").Distinct().ToArray();
        var scopes = await db.RoleGrants.AsNoTracking().Where(g => g.Permission == permission && roles.Contains(g.Role)).Select(g => g.Scope).ToListAsync();
        return scopes.OrderByDescending(s => Array.IndexOf(RbacCatalog.Scopes, s)).FirstOrDefault() ?? "NONE";
    }

    public async Task<HashSet<Guid>> SubtreeAsync(Guid root)
    {
        var edges = await db.OrgUnits.AsNoTracking().Select(o => new { o.Id, o.ParentId }).ToListAsync();
        var set = new HashSet<Guid> { root };
        for (var grew = true; grew;)
        {
            grew = false;
            foreach (var e in edges) if (e.ParentId != null && set.Contains(e.ParentId.Value) && set.Add(e.Id)) grew = true;
        }
        return set;
    }

    /// <summary>Lọc danh sách tài khoản theo phạm vi của người gọi.</summary>
    public async Task<IQueryable<AppUser>> UsersInScopeAsync(IQueryable<AppUser> q, string level, AppUser me)
    {
        switch (level)
        {
            case "ALL": return q;
            case "NETWORK": return me.NetworkId == null ? q.Where(u => u.Id == me.Id) : q.Where(u => u.NetworkId == me.NetworkId);
            case "ORG":
                if (me.OrgUnitId == null) return q.Where(u => u.Id == me.Id);
                var ids = (await SubtreeAsync(me.OrgUnitId.Value)).Select(g => (Guid?)g).ToList();
                return q.Where(u => ids.Contains(u.OrgUnitId));
            case "SELF": return q.Where(u => u.Id == me.Id);
            default: return q.Where(_ => false);
        }
    }

    public async Task<bool> CanSeeOrgAsync(string level, AppUser? me, OrgUnit o) => level switch
    {
        "ALL" => true,
        "NETWORK" => me?.NetworkId != null && o.NetworkId == me.NetworkId,
        "ORG" => me?.OrgUnitId != null && (await SubtreeAsync(me.OrgUnitId.Value)).Contains(o.Id),
        "SELF" => me?.OrgUnitId == o.Id,
        _ => false
    };
}
