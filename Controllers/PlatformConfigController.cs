using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniSSO.Data;
using MiniSSO.Domain;
using MiniSSO.Services;

namespace MiniSSO.Controllers;

/// <summary>
/// API nền tảng DB-driven tập trung cho toàn hệ sinh thái 39 ứng dụng:
/// - Từ điển đa ngôn ngữ (I18nEntries: VI/EN/mở rộng)
/// - Cấu hình hệ thống & thương hiệu (SystemSettings)
/// - Thông báo toàn hệ thống (SystemNotifications)
/// </summary>
[ApiController]
[Route("api/v1")]
[Produces("application/json")]
public class PlatformConfigController(AppDbContext db, AutoTranslateService autoTranslate) : ControllerBase
{
    private bool IsAdmin() =>
        User.IsInRole("Admin") || User.IsInRole("SuperAdmin") ||
        User.Claims.Any(c =>
            (c.Type is "role" or System.Security.Claims.ClaimTypes.Role) &&
            (c.Value.Equals("Admin", StringComparison.OrdinalIgnoreCase) ||
             c.Value.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase)));

    private string ActorName() =>
        User.Claims.FirstOrDefault(c => c.Type is "email" or System.Security.Claims.ClaimTypes.Email)?.Value
        ?? User.Identity?.Name
        ?? "Admin";

    // ── 1. ĐA NGÔN NGỮ (I18N) ────────────────────────────────────────────────

    [HttpGet("i18n/languages")]
    [AllowAnonymous]
    [EnableCors("PublicI18n")]
    public async Task<IActionResult> GetLanguages(CancellationToken ct)
    {
        var configured = await db.SystemSettings.AsNoTracking()
            .Where(s => s.SettingKey == "i18n.supported_langs")
            .Select(s => s.SettingValue)
            .FirstOrDefaultAsync(ct);

        var dbLangs = await db.I18nEntries.AsNoTracking()
            .Select(x => x.LangCode)
            .Distinct()
            .ToListAsync(ct);

        var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (!string.IsNullOrWhiteSpace(configured))
        {
            foreach (var part in configured.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                if (part.Length is >= 2 and <= 10) set.Add(part.ToLowerInvariant());
        }
        foreach (var l in dbLangs)
            if (!string.IsNullOrWhiteSpace(l)) set.Add(l.Trim().ToLowerInvariant());
        if (set.Count == 0) { set.Add("vi"); set.Add("en"); }

        var ordered = set.OrderBy(x => x == "vi" ? 0 : x == "en" ? 1 : 2).ThenBy(x => x).ToList();
        Response.Headers.CacheControl = "public, max-age=60";
        return Ok(new { languages = ordered, defaultLang = ordered.Contains("vi") ? "vi" : ordered[0] });
    }

    [HttpGet("i18n/{lang}")]
    [AllowAnonymous]
    [EnableCors("PublicI18n")]
    public async Task<IActionResult> GetDictionary(string lang, [FromQuery] string? ns, CancellationToken ct)
    {
        var code = string.IsNullOrWhiteSpace(lang) ? "vi" : lang.Trim().ToLowerInvariant();
        var q = db.I18nEntries.AsNoTracking().Where(x => x.LangCode == code);
        if (!string.IsNullOrWhiteSpace(ns))
            q = q.Where(x => x.Namespace == ns.Trim().ToLowerInvariant());
        else
            q = q.Where(x => x.Namespace != AutoTranslateService.AutoNamespace);

        var rows = await q.AsNoTracking().OrderBy(x => x.Namespace).ThenBy(x => x.Key).ToListAsync(ct);
        var dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var r in rows) dict[r.Key] = r.Value;

        Response.Headers.CacheControl = "public, max-age=60";
        return Ok(new { lang = code, count = dict.Count, messages = dict });
    }

    public sealed record TranslateBatchRequest(string TargetLang, List<string> Texts);

    [HttpPost("i18n/translate-batch")]
    [AllowAnonymous]
    [EnableCors("PublicI18n")]
    public async Task<IActionResult> TranslateBatch([FromBody] TranslateBatchRequest req, CancellationToken ct)
    {
        if (req == null || !AutoTranslateService.IsValidLangCode(req.TargetLang))
            return BadRequest(new { error = "Mã ngôn ngữ đích (targetLang) không hợp lệ." });

        if (req.Texts == null || req.Texts.Count == 0)
            return Ok(new { lang = AutoTranslateService.NormalizeLang(req.TargetLang), translations = new Dictionary<string, string>() });

        if (req.Texts.Count > 60)
            return BadRequest(new { error = "Tối đa 60 chuỗi mỗi lượt gọi translate-batch." });

        var lang = AutoTranslateService.NormalizeLang(req.TargetLang);
        var translations = await autoTranslate.TranslateBatchAsync(db, lang, req.Texts, ct);
        return Ok(new { lang, translations });
    }

    [HttpPost("i18n/auto-translate/{lang}")]
    public async Task<IActionResult> AutoTranslateDictionary(string lang, CancellationToken ct)
    {
        if (!IsAdmin()) return Forbid();
        if (!AutoTranslateService.IsValidLangCode(lang))
            return BadRequest(new { error = "Mã ngôn ngữ không hợp lệ (vd: en, ko, ja, zh, fr, th)." });

        var code = AutoTranslateService.NormalizeLang(lang);
        var res = await autoTranslate.AutoTranslateDictionaryAsync(db, code, ct);
        return Ok(new { lang = res.Lang, translated = res.Translated, total = res.Total, alreadyExisted = res.AlreadyExisted });
    }

    [HttpGet("i18n/entries")]
    public async Task<IActionResult> ListEntries([FromQuery] string? lang, [FromQuery] string? ns, [FromQuery] string? q, CancellationToken ct)
    {
        if (!IsAdmin()) return Forbid();
        var query = db.I18nEntries.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(lang)) query = query.Where(x => x.LangCode == lang.Trim().ToLowerInvariant());
        if (!string.IsNullOrWhiteSpace(ns)) query = query.Where(x => x.Namespace == ns.Trim().ToLowerInvariant());
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(x => x.Key.ToLower().Contains(term) || x.Value.ToLower().Contains(term));
        }

        var items = await query.AsNoTracking().OrderBy(x => x.Namespace).ThenBy(x => x.Key).ThenBy(x => x.LangCode).ToListAsync(ct);
        return Ok(items);
    }

    public sealed record UpsertI18nRequest(string LangCode, string Namespace, string Key, string Value);

    [HttpPut("i18n/entries")]
    public async Task<IActionResult> UpsertEntry([FromBody] UpsertI18nRequest req, CancellationToken ct)
    {
        if (!IsAdmin()) return Forbid();
        if (string.IsNullOrWhiteSpace(req.Key) || string.IsNullOrWhiteSpace(req.LangCode))
            return BadRequest(new { error = "Cần nhập đủ mã ngôn ngữ (LangCode) và khóa (Key)." });

        var lang = req.LangCode.Trim().ToLowerInvariant();
        var ns = string.IsNullOrWhiteSpace(req.Namespace) ? "common" : req.Namespace.Trim().ToLowerInvariant();
        var key = req.Key.Trim();
        var val = req.Value ?? "";

        var cur = await db.I18nEntries.FirstOrDefaultAsync(x => x.LangCode == lang && x.Namespace == ns && x.Key == key, ct);
        if (cur == null)
        {
            cur = new I18nEntry { LangCode = lang, Namespace = ns, Key = key, Value = val, UpdatedAtUtc = DateTime.UtcNow, UpdatedBy = ActorName() };
            db.I18nEntries.Add(cur);
        }
        else
        {
            cur.Value = val;
            cur.UpdatedAtUtc = DateTime.UtcNow;
            cur.UpdatedBy = ActorName();
        }
        await db.SaveChangesAsync(ct);
        return Ok(cur);
    }

    [HttpDelete("i18n/entries/{id:guid}")]
    public async Task<IActionResult> DeleteEntry(Guid id, CancellationToken ct)
    {
        if (!IsAdmin()) return Forbid();
        var cur = await db.I18nEntries.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (cur == null) return NotFound(new { error = "Không tìm thấy bản ghi ngôn ngữ." });
        db.I18nEntries.Remove(cur);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    // ── 2. CẤU HÌNH HỆ THỐNG (SYSTEM SETTINGS) ───────────────────────────────

    [HttpGet("system/config")]
    [AllowAnonymous]
    [EnableCors("PublicI18n")]
    public async Task<IActionResult> PublicConfig(CancellationToken ct)
    {
        var rows = await db.SystemSettings.AsNoTracking().Where(x => x.IsPublic).OrderBy(x => x.GroupCode).ThenBy(x => x.SettingKey).ToListAsync(ct);
        var map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var r in rows) map[r.SettingKey] = r.SettingValue;
        Response.Headers.CacheControl = "public, max-age=60";
        return Ok(new { count = map.Count, config = map });
    }

    [HttpGet("system/settings")]
    public async Task<IActionResult> ListSettings([FromQuery] string? group, CancellationToken ct)
    {
        if (!IsAdmin()) return Forbid();
        var q = db.SystemSettings.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(group)) q = q.Where(x => x.GroupCode == group.Trim().ToLowerInvariant());
        var list = await q.OrderBy(x => x.GroupCode).ThenBy(x => x.SettingKey).ToListAsync(ct);
        return Ok(list);
    }

    public sealed record UpsertSettingRequest(string GroupCode, string SettingKey, string SettingValue, string? Description, bool? IsPublic);

    [HttpPut("system/settings")]
    public async Task<IActionResult> UpsertSetting([FromBody] UpsertSettingRequest req, CancellationToken ct)
    {
        if (!IsAdmin()) return Forbid();
        if (string.IsNullOrWhiteSpace(req.SettingKey))
            return BadRequest(new { error = "SettingKey không được để trống." });

        var key = req.SettingKey.Trim();
        var grp = string.IsNullOrWhiteSpace(req.GroupCode) ? "branding" : req.GroupCode.Trim().ToLowerInvariant();
        var cur = await db.SystemSettings.FirstOrDefaultAsync(x => x.SettingKey == key, ct);
        if (cur == null)
        {
            cur = new SystemSetting
            {
                GroupCode = grp,
                SettingKey = key,
                SettingValue = req.SettingValue ?? "",
                Description = req.Description ?? "",
                IsPublic = req.IsPublic ?? true,
                UpdatedAtUtc = DateTime.UtcNow,
                UpdatedBy = ActorName()
            };
            db.SystemSettings.Add(cur);
        }
        else
        {
            cur.GroupCode = grp;
            cur.SettingValue = req.SettingValue ?? "";
            if (req.Description != null) cur.Description = req.Description;
            if (req.IsPublic.HasValue) cur.IsPublic = req.IsPublic.Value;
            cur.UpdatedAtUtc = DateTime.UtcNow;
            cur.UpdatedBy = ActorName();
        }
        await db.SaveChangesAsync(ct);
        return Ok(cur);
    }

    // ── 3. THÔNG BÁO TOÀN HỆ THỐNG (SYSTEM NOTIFICATIONS) ────────────────────

    [HttpGet("system/notifications")]
    [AllowAnonymous]
    public async Task<IActionResult> ListNotifications([FromQuery] bool all = false, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var q = db.SystemNotifications.AsNoTracking().AsQueryable();
        if (!all || !IsAdmin())
            q = q.Where(x => x.IsActive && (x.ExpiresAtUtc == null || x.ExpiresAtUtc > now));

        var list = await q.OrderByDescending(x => x.CreatedAtUtc).Take(50).ToListAsync(ct);
        return Ok(list);
    }

    public sealed record UpsertNotificationRequest(string Title, string Body, string? Level, string? Href, string? TargetApps, bool? IsActive, DateTime? ExpiresAtUtc);

    [HttpPost("system/notifications")]
    public async Task<IActionResult> CreateNotification([FromBody] UpsertNotificationRequest req, CancellationToken ct)
    {
        if (!IsAdmin()) return Forbid();
        if (string.IsNullOrWhiteSpace(req.Title))
            return BadRequest(new { error = "Tiêu đề thông báo không được để trống." });

        var item = new SystemNotification
        {
            Title = req.Title.Trim(),
            Body = req.Body?.Trim() ?? "",
            Level = string.IsNullOrWhiteSpace(req.Level) ? "info" : req.Level.Trim().ToLowerInvariant(),
            Href = string.IsNullOrWhiteSpace(req.Href) ? "/portal" : req.Href.Trim(),
            TargetApps = string.IsNullOrWhiteSpace(req.TargetApps) ? "*" : req.TargetApps.Trim(),
            IsActive = req.IsActive ?? true,
            ExpiresAtUtc = req.ExpiresAtUtc,
            CreatedAtUtc = DateTime.UtcNow,
            CreatedBy = ActorName()
        };
        db.SystemNotifications.Add(item);
        await db.SaveChangesAsync(ct);
        return Ok(item);
    }

    [HttpPut("system/notifications/{id:guid}")]
    public async Task<IActionResult> UpdateNotification(Guid id, [FromBody] UpsertNotificationRequest req, CancellationToken ct)
    {
        if (!IsAdmin()) return Forbid();
        var cur = await db.SystemNotifications.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (cur == null) return NotFound(new { error = "Không tìm thấy thông báo." });

        if (!string.IsNullOrWhiteSpace(req.Title)) cur.Title = req.Title.Trim();
        if (req.Body != null) cur.Body = req.Body.Trim();
        if (!string.IsNullOrWhiteSpace(req.Level)) cur.Level = req.Level.Trim().ToLowerInvariant();
        if (!string.IsNullOrWhiteSpace(req.Href)) cur.Href = req.Href.Trim();
        if (!string.IsNullOrWhiteSpace(req.TargetApps)) cur.TargetApps = req.TargetApps.Trim();
        if (req.IsActive.HasValue) cur.IsActive = req.IsActive.Value;
        cur.ExpiresAtUtc = req.ExpiresAtUtc;

        await db.SaveChangesAsync(ct);
        return Ok(cur);
    }

    [HttpDelete("system/notifications/{id:guid}")]
    public async Task<IActionResult> DeleteNotification(Guid id, CancellationToken ct)
    {
        if (!IsAdmin()) return Forbid();
        var cur = await db.SystemNotifications.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (cur == null) return NotFound(new { error = "Không tìm thấy thông báo." });
        db.SystemNotifications.Remove(cur);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }
}
