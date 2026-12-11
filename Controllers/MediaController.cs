using System.Security.Claims;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniSSO.Data;

namespace MiniSSO.Controllers;

/// <summary>Avatar user / logo tổ chức lưu base64 trong DB (SQLite/PostgreSQL).</summary>
[ApiController]
[Route("api/v1/media")]
[Authorize]
public partial class MediaController(AppDbContext db) : ControllerBase
{
    public record UploadReq(string? OwnerType, string? OwnerId, string? FileName, string? DataUrl);

    private const int MaxBytes = 2 * 1024 * 1024;
    private static readonly string[] Allowed = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];

    [GeneratedRegex(@"^data:(?<ct>[\w.+/-]+);base64,(?<b>[A-Za-z0-9+/=\s]+)$")]
    private static partial Regex DataUrlRx();

    [HttpPost("upload")]
    public async Task<IActionResult> Upload([FromBody] UploadReq r)
    {
        var type = (r.OwnerType ?? "").Trim().ToLowerInvariant();
        var m = DataUrlRx().Match(r.DataUrl ?? "");
        if (!m.Success || !Allowed.Contains(m.Groups["ct"].Value.ToLowerInvariant()))
            return BadRequest(new { error = "Chỉ nhận ảnh PNG/JPEG/WebP/SVG dạng data URL." });
        var b64 = Regex.Replace(m.Groups["b"].Value, @"\s+", "");
        if (b64.Length > MaxBytes * 4 / 3) return BadRequest(new { error = "Ảnh vượt quá 2MB." });
        var ct = m.Groups["ct"].Value.ToLowerInvariant();

        var isAdmin = User.IsInRole("Admin") || User.IsInRole("SuperAdmin");
        var me = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        var ownerId = (r.OwnerId ?? "").Trim();
        string url;
        var id = Guid.NewGuid().ToString("N");
        url = "/api/v1/media/" + id;

        switch (type)
        {
            case "user":
            {
                if (!Guid.TryParse(ownerId, out var uid)) return BadRequest(new { error = "ownerId user không hợp lệ." });
                if (!isAdmin && !string.Equals(me, uid.ToString(), StringComparison.OrdinalIgnoreCase)) return Forbid();
                var u = await db.Users.FirstOrDefaultAsync(x => x.Id == uid);
                if (u is null) return NotFound(new { error = "Không tìm thấy người dùng." });
                u.AvatarUrl = url;
                break;
            }
            case "org":
            {
                if (!isAdmin) return Forbid();
                if (!Guid.TryParse(ownerId, out var oid)) return BadRequest(new { error = "ownerId đơn vị không hợp lệ." });
                var o = await db.OrgUnits.FirstOrDefaultAsync(x => x.Id == oid);
                if (o is null) return NotFound(new { error = "Không tìm thấy đơn vị." });
                o.LogoUrl = url;
                break;
            }
            case "tenant":
            {
                if (!isAdmin) return Forbid();
                if (!Guid.TryParse(ownerId, out var tid)) return BadRequest(new { error = "ownerId tenant không hợp lệ." });
                var t = await db.Tenants.FirstOrDefaultAsync(x => x.Id == tid);
                if (t is null) return NotFound(new { error = "Không tìm thấy tenant." });
                t.LogoUrl = url;
                break;
            }
            default:
                return BadRequest(new { error = "ownerType phải là user | org | tenant." });
        }

        // Mỗi owner chỉ giữ 1 ảnh: xóa ảnh cũ do upload (không đụng seed-* đang được tham chiếu bởi owner khác).
        db.MediaAssets.RemoveRange(db.MediaAssets.Where(x => x.OwnerType == type && x.OwnerId == ownerId));
        db.MediaAssets.Add(new Domain.MediaAsset { Id = id, OwnerType = type, OwnerId = ownerId, ContentType = ct, Base64Data = b64 });
        await db.SaveChangesAsync();
        return Ok(new { id, url });
    }

    /// <summary>Xóa ảnh: quyền theo chủ sở hữu ghi trong MediaAssets (user tự xóa của mình, Admin xóa mọi loại), rồi null URL ở owner.</summary>
    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(string id)
    {
        var a = await db.MediaAssets.FirstOrDefaultAsync(x => x.Id == id);
        if (a is null) return NotFound(new { error = "Không tìm thấy ảnh." });

        var isAdmin = User.IsInRole("Admin") || User.IsInRole("SuperAdmin");
        var me = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        var url = "/api/v1/media/" + id;
        if (string.Equals(a.OwnerId, "VINACORE", StringComparison.OrdinalIgnoreCase))
        {
            if (!isAdmin) return Forbid();
            foreach (var t in await db.Tenants.Where(x => x.TenantCode == "VINACORE" && x.LogoUrl == url).ToListAsync()) t.LogoUrl = null;
            foreach (var o in await db.OrgUnits.Where(x => x.Code == "VINACORE" && x.LogoUrl == url).ToListAsync()) o.LogoUrl = null;
        }
        else
        {
            if (!Guid.TryParse(a.OwnerId, out var oid)) return BadRequest(new { error = "Ảnh không gắn với chủ sở hữu hợp lệ." });

            switch (a.OwnerType)
            {
                case "user":
                    if (!isAdmin && !string.Equals(me, oid.ToString(), StringComparison.OrdinalIgnoreCase)) return Forbid();
                    foreach (var u in await db.Users.Where(x => x.Id == oid && x.AvatarUrl == url).ToListAsync()) u.AvatarUrl = null;
                    break;
                case "org":
                    if (!isAdmin) return Forbid();
                    foreach (var o in await db.OrgUnits.Where(x => x.Id == oid && x.LogoUrl == url).ToListAsync()) o.LogoUrl = null;
                    break;
                case "tenant":
                    if (!isAdmin) return Forbid();
                    foreach (var t in await db.Tenants.Where(x => x.Id == oid && x.LogoUrl == url).ToListAsync()) t.LogoUrl = null;
                    break;
                default:
                    return BadRequest(new { error = "ownerType phải là user | org | tenant." });
            }
        }

        db.MediaAssets.Remove(a);
        await db.SaveChangesAsync();
        return NoContent();
    }

    [HttpGet("{id}"), AllowAnonymous]
    public async Task<IActionResult> Get(string id) => await Serve(await db.MediaAssets.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id));

    /// <summary>Logo công ty mặc định (tenant VINACORE → đơn vị gốc → logo seed).</summary>
    [HttpGet("branding"), AllowAnonymous]
    public async Task<IActionResult> Branding()
    {
        var url = await db.Tenants.AsNoTracking().Where(t => t.TenantCode == "VINACORE").Select(t => t.LogoUrl).FirstOrDefaultAsync()
                  ?? await db.OrgUnits.AsNoTracking().Where(o => o.ParentId == null && o.LogoUrl != null).Select(o => o.LogoUrl).FirstOrDefaultAsync();
        var id = url?.Split('/').Last() ?? "seed-logo-vinacore";
        return await Serve(await db.MediaAssets.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id));
    }

    private Task<IActionResult> Serve(Domain.MediaAsset? a)
    {
        if (a is null) return Task.FromResult<IActionResult>(NotFound());
        Response.Headers.CacheControl = "public, max-age=86400";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        Response.Headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'; sandbox"; // chặn script trong SVG
        return Task.FromResult<IActionResult>(File(Convert.FromBase64String(a.Base64Data), a.ContentType));
    }
}
