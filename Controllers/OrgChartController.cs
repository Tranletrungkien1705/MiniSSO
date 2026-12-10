using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniSSO.Data;
using MiniSSO.Domain;
using MiniSSO.Services;

namespace MiniSSO.Controllers;

/// <summary>Sơ đồ tổ chức theo thời điểm (effective dating). Đọc: mọi user đã đăng nhập; ghi: Admin.</summary>
[ApiController]
[Route("api/v1/org-units")]
[Produces("application/json")]
[Authorize]
public class OrgChartController(AppDbContext db, AuditService audit) : ControllerBase
{
    public record OrgUnitReq(string? Code, string? Name, string? ShortName, Guid? ParentId, string? Classification, string? OfficeGroup,
        string? CostCenterCode, string? TaxCode, string? Address, Guid? HeadUserId, string? HeadName, string? HeadJobTitle,
        string? HeadState, int? SeatCount, DateTime? EffectiveDate, string? DecisionNo, string? Reason,
        string? LegalName = null, string? Phone = null, string? Email = null, string? Website = null,
        string? RepresentativeName = null, string? OrgType = null, Guid? NetworkId = null);
    public record DissolveReq(DateTime? EffectiveDate, string? DecisionNo, string? Reason);
    public record AssignReq(Guid[]? Add, Guid[]? Remove);

    private string Actor => User.FindFirst("email")?.Value ?? User.Identity?.Name ?? "system";

    [HttpGet("chart")]
    public async Task<IActionResult> Chart([FromQuery] DateTime? asOfDate, [FromQuery] bool includePlanned = true, [FromQuery] bool includeDissolved = true)
    {
        var d = (asOfDate ?? DateTime.UtcNow).Date;
        var versions = await db.OrgUnitHistories.AsNoTracking()
            .Where(h => h.EffectiveDate <= d && (h.ExpireDate == null || h.ExpireDate > d)).ToListAsync();
        var users = await db.Users.AsNoTracking().Where(u => u.OrgUnitId != null && u.IsActive)
            .Select(u => new { u.Id, u.FullName, u.Email, u.JobTitle, u.EmployeeCode, u.OrgUnitId }).ToListAsync();
        var byUnit = users.ToLookup(u => u.OrgUnitId);
        var orgMeta = await db.OrgUnits.AsNoTracking().ToDictionaryAsync(o => o.Id);
        var netNames = await db.OrgNetworks.AsNoTracking().ToDictionaryAsync(n => n.Id, n => n.Name);
        var units = versions
            .Where(v => (includePlanned || v.Classification != "FTE_PLAN") && (includeDissolved || v.LifecycleState != "Dissolved"))
            .Select(v =>
            {
                orgMeta.TryGetValue(v.OrgUnitId, out var meta);
                return new
                {
                    id = v.OrgUnitId,
                    logoUrl = meta?.LogoUrl,
                    legalName = meta?.LegalName,
                    taxCode = meta?.TaxCode,
                    address = meta?.Address,
                    phone = meta?.Phone,
                    email = meta?.Email,
                    website = meta?.Website,
                    representativeName = meta?.RepresentativeName,
                    orgType = meta?.OrgType,
                    networkId = meta?.NetworkId,
                    networkName = meta?.NetworkId != null ? netNames.GetValueOrDefault(meta.NetworkId.Value) : null,
                    v.Code, v.Name, v.ShortName, v.ParentId, v.OrgLevel, v.Classification, v.LifecycleState,
                    v.HeadUserId, v.HeadName, v.HeadJobTitle, v.HeadState, v.CostCenterCode, v.SeatCount, v.VersionNo, v.EffectiveDate,
                    members = byUnit[v.OrgUnitId].Select(u => new { u.Id, u.FullName, u.Email, u.JobTitle, u.EmployeeCode }).ToList()
                };
            }).OrderBy(x => x.OrgLevel).ThenBy(x => x.Code).ToList();
        var unassigned = await db.Users.AsNoTracking().Where(u => u.OrgUnitId == null && u.IsActive)
            .Select(u => new { u.Id, u.FullName, u.Email, u.JobTitle, u.EmployeeCode }).Take(200).ToListAsync();
        return Ok(new { asOfDate = d.ToString("yyyy-MM-dd"), units, unassigned });
    }

    [HttpGet]
    public async Task<IActionResult> List() =>
        Ok(await db.OrgUnits.AsNoTracking().OrderBy(o => o.OrgLevel).ThenBy(o => o.Code).ToListAsync());

    [HttpPost, Authorize(Roles = "Admin,SuperAdmin")]
    public async Task<IActionResult> Create([FromBody] OrgUnitReq r)
    {
        var code = (r.Code ?? "").Trim().ToUpperInvariant();
        if (code.Length == 0 || string.IsNullOrWhiteSpace(r.Name)) return BadRequest(new { error = "Mã và tên đơn vị là bắt buộc." });
        if (await db.OrgUnits.AnyAsync(o => o.Code == code)) return BadRequest(new { error = $"Mã đơn vị «{code}» đã tồn tại." });
        var level = 1;
        if (r.ParentId != null)
        {
            var p = await db.OrgUnits.FindAsync(r.ParentId);
            if (p == null) return BadRequest(new { error = "Đơn vị cấp trên không tồn tại." });
            level = p.OrgLevel + 1;
        }
        var eff = (r.EffectiveDate ?? DateTime.UtcNow).Date;
        var u = new OrgUnit { Code = code, EffectiveDate = eff, OrgLevel = level, ParentId = r.ParentId };
        Apply(u, r);
        if (eff > DateTime.UtcNow.Date) u.LifecycleState = "Scheduled";
        db.OrgUnits.Add(u);
        db.OrgUnitHistories.Add(Seeder.Snap(u, 1, "ESTABLISH", r.DecisionNo, eff, r.Reason ?? "Thành lập đơn vị", null, Actor));
        audit.Add("ORG_UNIT_CREATED", "OrgUnit", u.Id.ToString(), "INFO", $"Tạo đơn vị {u.Code} - {u.Name}.");
        await db.SaveChangesAsync();
        return Ok(u);
    }

    [HttpPut("{id:guid}"), Authorize(Roles = "Admin,SuperAdmin")]
    public async Task<IActionResult> Update(Guid id, [FromBody] OrgUnitReq r)
    {
        var u = await db.OrgUnits.FindAsync(id);
        if (u == null) return NotFound(new { error = "Không tìm thấy đơn vị." });
        if (u.LifecycleState == "Dissolved") return BadRequest(new { error = "Đơn vị đã giải thể, không thể sửa." });
        var prev = Seeder.Snap(u, 0, "", null, default, null, null, null);
        var prevExtra = (u.LegalName, u.TaxCode, u.Address, u.Phone, u.Email, u.Website, u.RepresentativeName, u.OrgType, u.NetworkId);
        if (r.ParentId != null && r.ParentId != u.ParentId)
        {
            if (!await CanReparentAsync(u.Id, r.ParentId.Value)) return BadRequest(new { error = "Đơn vị cấp trên không hợp lệ (trùng chính nó hoặc là đơn vị con)." });
            var p = await db.OrgUnits.FindAsync(r.ParentId);
            u.ParentId = r.ParentId; u.OrgLevel = p!.OrgLevel + 1;
        }
        Apply(u, r);
        var eff = (r.EffectiveDate ?? DateTime.UtcNow).Date;
        var diffs = Diff(prev, u);
        void CE(string label, object? x, object? y) { if (!Equals(x ?? "", y ?? "")) diffs.Add($"{label}: «{x ?? "—"}» → «{y ?? "—"}»"); }
        CE("Tên pháp nhân", prevExtra.LegalName, u.LegalName);
        CE("Mã số thuế", prevExtra.TaxCode, u.TaxCode);
        CE("Địa chỉ", prevExtra.Address, u.Address);
        CE("SĐT", prevExtra.Phone, u.Phone);
        CE("Email", prevExtra.Email, u.Email);
        CE("Website", prevExtra.Website, u.Website);
        CE("Người đại diện PL", prevExtra.RepresentativeName, u.RepresentativeName);
        CE("Loại hình", prevExtra.OrgType, u.OrgType);
        CE("Mạng lưới", prevExtra.NetworkId, u.NetworkId);
        if (diffs.Count == 0) return BadRequest(new { error = "Không có thay đổi nào để ghi nhận." });
        var type = prev.ParentId != u.ParentId ? "REPARENT" : prev.Name != u.Name ? "RENAME"
            : (prev.HeadUserId != u.HeadUserId || prev.HeadName != u.HeadName) ? "CHANGE_HEAD" : "UPDATE_INFO";
        var last = await db.OrgUnitHistories.Where(h => h.OrgUnitId == id).OrderByDescending(h => h.VersionNo).FirstOrDefaultAsync();
        if (last != null)
        {
            if (eff < last.EffectiveDate) eff = last.EffectiveDate;
            last.ExpireDate = eff;
        }
        u.EffectiveDate = eff;
        db.OrgUnitHistories.Add(Seeder.Snap(u, (last?.VersionNo ?? 0) + 1, type, r.DecisionNo, eff, r.Reason, string.Join("; ", diffs), Actor));
        audit.Add("ORG_UNIT_UPDATED", "OrgUnit", id.ToString(), "INFO", $"{type} {u.Code}: {string.Join("; ", diffs)}");
        await db.SaveChangesAsync();
        return Ok(u);
    }

    [HttpPost("{id:guid}/dissolve"), Authorize(Roles = "Admin,SuperAdmin")]
    public async Task<IActionResult> Dissolve(Guid id, [FromBody] DissolveReq r)
    {
        var u = await db.OrgUnits.FindAsync(id);
        if (u == null) return NotFound(new { error = "Không tìm thấy đơn vị." });
        if (u.LifecycleState == "Dissolved") return BadRequest(new { error = "Đơn vị đã giải thể." });
        if (await db.OrgUnits.AnyAsync(o => o.ParentId == id && o.LifecycleState != "Dissolved"))
            return BadRequest(new { error = "Còn đơn vị con đang hoạt động, hãy giải thể hoặc chuyển chúng trước." });
        var eff = (r.EffectiveDate ?? DateTime.UtcNow).Date;
        var last = await db.OrgUnitHistories.Where(h => h.OrgUnitId == id).OrderByDescending(h => h.VersionNo).FirstOrDefaultAsync();
        if (last != null)
        {
            if (eff <= last.EffectiveDate) return BadRequest(new { error = "Ngày hiệu lực phải sau ngày hiệu lực của phiên bản trước." });
            last.ExpireDate = eff;
        }
        u.LifecycleState = "Dissolved"; u.DissolvedDate = eff; u.EffectiveDate = eff;
        // Nhân sự thuộc đơn vị được trả về trạng thái chưa gán.
        foreach (var m in await db.Users.Where(x => x.OrgUnitId == id).ToListAsync()) m.OrgUnitId = null;
        db.OrgUnitHistories.Add(Seeder.Snap(u, (last?.VersionNo ?? 0) + 1, "DISSOLVE", r.DecisionNo, eff, r.Reason, "Trạng thái: «Đang hoạt động» → «Đã giải thể»", Actor));
        audit.Add("ORG_UNIT_DISSOLVED", "OrgUnit", id.ToString(), "WARN", $"Giải thể đơn vị {u.Code} hiệu lực {eff:yyyy-MM-dd}.");
        await db.SaveChangesAsync();
        return Ok(u);
    }

    [HttpGet("{id:guid}/history")]
    public async Task<IActionResult> History(Guid id) =>
        Ok(await db.OrgUnitHistories.AsNoTracking().Where(h => h.OrgUnitId == id).OrderByDescending(h => h.VersionNo).ToListAsync());

    [HttpPut("{id:guid}/users"), Authorize(Roles = "Admin,SuperAdmin")]
    public async Task<IActionResult> AssignUsers(Guid id, [FromBody] AssignReq r)
    {
        var u = await db.OrgUnits.FindAsync(id);
        if (u == null) return NotFound(new { error = "Không tìm thấy đơn vị." });
        if (u.LifecycleState == "Dissolved") return BadRequest(new { error = "Không thể gán user vào đơn vị đã giải thể." });
        var add = r.Add ?? [];
        var rem = r.Remove ?? [];
        foreach (var x in await db.Users.Where(x => add.Contains(x.Id)).ToListAsync()) { x.OrgUnitId = id; x.NetworkId = u.NetworkId ?? x.NetworkId; }
        foreach (var x in await db.Users.Where(x => rem.Contains(x.Id) && x.OrgUnitId == id).ToListAsync()) x.OrgUnitId = null;
        audit.Add("ORG_UNIT_USERS", "OrgUnit", id.ToString(), "INFO", $"{u.Code}: gán {add.Length}, gỡ {rem.Length} user.");
        await db.SaveChangesAsync();
        return Ok(new { ok = true });
    }

    private static void Apply(OrgUnit u, OrgUnitReq r)
    {
        if (!string.IsNullOrWhiteSpace(r.Name)) u.Name = r.Name.Trim();
        if (r.ShortName != null) u.ShortName = r.ShortName;
        if (r.Classification is "STANDARD" or "FTE_PLAN") u.Classification = r.Classification;
        if (r.OfficeGroup != null) u.OfficeGroup = r.OfficeGroup;
        if (r.CostCenterCode != null) u.CostCenterCode = r.CostCenterCode;
        if (r.TaxCode != null) u.TaxCode = r.TaxCode.Trim();
        if (r.Address != null) u.Address = r.Address.Trim();
        if (r.LegalName != null) u.LegalName = r.LegalName.Trim();
        if (r.Phone != null) u.Phone = r.Phone.Trim();
        if (r.Email != null) u.Email = r.Email.Trim();
        if (r.Website != null) u.Website = r.Website.Trim();
        if (r.RepresentativeName != null) u.RepresentativeName = r.RepresentativeName.Trim();
        if (r.OrgType != null) u.OrgType = r.OrgType.Trim();
        if (r.NetworkId.HasValue) u.NetworkId = r.NetworkId;
        if (r.HeadName != null || r.HeadUserId != null) { u.HeadUserId = r.HeadUserId; u.HeadName = r.HeadName; }
        if (r.HeadJobTitle != null) u.HeadJobTitle = r.HeadJobTitle;
        if (r.HeadState is "Stable" or "Concurrent" or "Interim" or "Vacant") u.HeadState = r.HeadState;
        if (r.SeatCount is >= 0) u.SeatCount = r.SeatCount.Value;
    }

    private static List<string> Diff(OrgUnitHistory a, OrgUnit b)
    {
        var d = new List<string>();
        void C(string label, object? x, object? y) { if (!Equals(x ?? "", y ?? "")) d.Add($"{label}: «{x ?? "—"}» → «{y ?? "—"}»"); }
        C("Tên", a.Name, b.Name); C("Tên viết tắt", a.ShortName, b.ShortName); C("Cấp trên", a.ParentId, b.ParentId);
        C("Phân loại", a.Classification, b.Classification); C("Trưởng đơn vị", a.HeadName, b.HeadName);
        C("Chức danh trưởng", a.HeadJobTitle, b.HeadJobTitle); C("Trạng thái trưởng", a.HeadState, b.HeadState);
        C("Mã TTCP", a.CostCenterCode, b.CostCenterCode); C("Định biên", a.SeatCount, b.SeatCount);
        return d;
    }

    private async Task<bool> CanReparentAsync(Guid id, Guid newParent)
    {
        // Đi ngược từ cấp trên mới lên gốc; gặp chính đơn vị ⇒ tạo vòng.
        for (Guid? cur = newParent; cur != null; cur = (await db.OrgUnits.AsNoTracking().FirstOrDefaultAsync(o => o.Id == cur))?.ParentId)
            if (cur == id) return false;
        return true;
    }
}
