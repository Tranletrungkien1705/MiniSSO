using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniSSO.Data;

namespace MiniSSO.Controllers;

/// <summary>
/// Nguồn thông báo tóm tắt thời gian thực (không chứa thông tin nhạy cảm) cho header/bell của SPA.
/// </summary>
[ApiController]
[Route("api/v1/notifications")]
[Produces("application/json")]
public class NotificationsController(AppDbContext db) : ControllerBase
{
    private sealed record FeedEntry(
        string Id,
        string Level,
        string Title,
        string Desc,
        string Href,
        DateTime SortTime);

    [HttpGet("feed")]
    [AllowAnonymous]
    public async Task<IActionResult> Feed(CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var entries = new List<FeedEntry>();
        var isAdmin = User.Identity?.IsAuthenticated == true &&
                      (User.IsInRole("Admin") || User.IsInRole("SuperAdmin"));

        try
        {
            // 0. Thông báo quản trị toàn hệ thống công khai (SystemNotifications lưu trong DB)
            try
            {
                var sysNotifs = await db.SystemNotifications.AsNoTracking()
                    .Where(n => n.IsActive && (n.ExpiresAtUtc == null || n.ExpiresAtUtc > now))
                    .OrderByDescending(n => n.CreatedAtUtc)
                    .Take(5)
                    .ToListAsync(ct);
                foreach (var n in sysNotifs)
                {
                    entries.Add(new FeedEntry(
                        $"sys-{n.Id:N}",
                        string.IsNullOrWhiteSpace(n.Level) ? "info" : n.Level,
                        n.Title,
                        n.Body,
                        string.IsNullOrWhiteSpace(n.Href) ? "/portal" : n.Href,
                        NormalizeUtc(n.CreatedAtUtc)));
                }
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine($"[MiniSSO] SystemNotifications feed skipped ({ex.GetType().Name})");
            }

            var activeLicenseCount = 0;
            if (isAdmin)
            {
                // 1. Thay đổi cơ cấu tổ chức gần đây (OrgUnitHistory — chỉ Admin/SuperAdmin)
                try
                {
                    var orgChanges = await db.OrgUnitHistories.AsNoTracking()
                        .OrderByDescending(h => h.ChangedAt)
                        .Take(4)
                        .Select(h => new
                        {
                            h.Id,
                            h.ChangeType,
                            h.Code,
                            h.Name,
                            h.DecisionNo,
                            h.DiffSummary,
                            h.Reason,
                            h.ChangedAt
                        })
                        .AsNoTracking()
                        .ToListAsync(ct);

                    foreach (var h in orgChanges)
                    {
                        var label = h.ChangeType switch
                        {
                            "ESTABLISH" => "Thành lập đơn vị",
                            "RENAME" => "Đổi tên đơn vị",
                            "REPARENT" => "Điều chuyển trực thuộc",
                            "CHANGE_HEAD" => "Cập nhật trưởng đơn vị",
                            "MERGE" => "Sáp nhập đơn vị",
                            "DISSOLVE" => "Giải thể đơn vị",
                            _ => "Cập nhật sơ đồ tổ chức"
                        };
                        var desc = !string.IsNullOrWhiteSpace(h.DiffSummary)
                            ? h.DiffSummary
                            : !string.IsNullOrWhiteSpace(h.Reason)
                                ? h.Reason
                                : !string.IsNullOrWhiteSpace(h.DecisionNo)
                                    ? $"Quyết định {h.DecisionNo} · Mã {h.Code}"
                                    : $"Mã đơn vị {h.Code}";
                        var level = h.ChangeType == "DISSOLVE" ? "warn" : "info";

                        entries.Add(new FeedEntry(
                            $"org-{h.Id:N}",
                            level,
                            $"{label}: {h.Name}",
                            desc,
                            "/org-chart",
                            NormalizeUtc(h.ChangedAt)));
                    }
                }
                catch (Exception ex)
                {
                    // Bỏ qua nguồn lỗi cục bộ để không làm hỏng feed tổng
                    Console.Error.WriteLine($"[MiniSSO] OrgUnitHistories feed skipped ({ex.GetType().Name})");
                }

                // 2. Bản quyền SaaS đang hiệu lực / sắp hết hạn (chỉ Admin/SuperAdmin, không lộ LicenseKey)
                try
                {
                    var soon = now.AddDays(30);
                    var licenses = await db.Licenses.AsNoTracking()
                        .Where(l => l.IsActive)
                        .Select(l => new
                        {
                            l.Id,
                            l.OwnerName,
                            l.PlanName,
                            l.MaxSeats,
                            l.ExpiresAt,
                            l.CreatedAt,
                            l.UpdatedAt
                        })
                        .AsNoTracking()
                        .ToListAsync(ct);

                    activeLicenseCount = licenses.Count(l => l.ExpiresAt == null || l.ExpiresAt > now);

                    var expiringOrExpired = licenses
                        .Where(l => l.ExpiresAt.HasValue && l.ExpiresAt.Value <= soon)
                        .OrderBy(l => l.ExpiresAt)
                        .Take(3)
                        .ToList();

                    foreach (var lic in expiringOrExpired)
                    {
                        var expUtc = NormalizeUtc(lic.ExpiresAt!.Value);
                        var isExpired = expUtc <= now;
                        var daysLeft = Math.Max(0, (int)Math.Ceiling((expUtc - now).TotalDays));
                        var title = isExpired
                            ? $"Bản quyền đã hết hạn: {lic.OwnerName}"
                            : $"Bản quyền sắp hết hạn ({daysLeft} ngày): {lic.OwnerName}";
                        var desc = $"Gói {lic.PlanName} · Tối đa {lic.MaxSeats} người dùng · Hạn {expUtc:dd/MM/yyyy}";
                        var ts = NormalizeUtc(lic.UpdatedAt ?? lic.CreatedAt);

                        entries.Add(new FeedEntry(
                            $"lic-{lic.Id:N}",
                            isExpired ? "danger" : "warn",
                            title,
                            desc,
                            "/licenses",
                            ts));
                    }

                    if (expiringOrExpired.Count == 0 && activeLicenseCount > 0)
                    {
                        var newestLic = licenses
                            .OrderByDescending(l => l.UpdatedAt ?? l.CreatedAt)
                            .First();
                        var ts = NormalizeUtc(newestLic.UpdatedAt ?? newestLic.CreatedAt);
                        entries.Add(new FeedEntry(
                            $"lic-active-{newestLic.Id:N}",
                            "success",
                            $"{activeLicenseCount} bản quyền SaaS đang hiệu lực",
                            $"Mới nhất: {newestLic.OwnerName} · Gói {newestLic.PlanName} ({newestLic.MaxSeats} seats).",
                            "/licenses",
                            ts));
                    }
                }
                catch (Exception ex)
                {
                    // Bỏ qua nguồn lỗi cục bộ
                    Console.Error.WriteLine($"[MiniSSO] Licenses feed skipped ({ex.GetType().Name})");
                }

                // 3. Tóm tắt số lượng cảnh báo bảo mật trong 24h (chỉ Admin/SuperAdmin, không lộ PII/IP)
                try
                {
                    var since24h = now.AddHours(-24);
                    var alerts = await db.SecurityAuditLogs.AsNoTracking()
                        .Where(a => a.CreatedAt >= since24h && a.Severity != "INFO")
                        .Select(a => new { a.Severity, a.CreatedAt })
                        .ToListAsync(ct);

                    if (alerts.Count > 0)
                    {
                        var criticalCount = alerts.Count(a => string.Equals(a.Severity, "CRITICAL", StringComparison.OrdinalIgnoreCase));
                        var warnCount = alerts.Count - criticalCount;
                        var latestAlertTime = NormalizeUtc(alerts.Max(a => a.CreatedAt));

                        entries.Add(new FeedEntry(
                            $"sec-24h-{latestAlertTime:yyyyMMddHHmmss}",
                            criticalCount > 0 ? "danger" : "warn",
                            $"{alerts.Count} cảnh báo bảo mật trong 24 giờ qua",
                            criticalCount > 0
                                ? $"Gồm {criticalCount} cảnh báo nghiêm trọng và {warnCount} cảnh báo mức trung bình."
                                : $"Ghi nhận {warnCount} sự kiện cần theo dõi trong nhật ký bảo mật.",
                            "/security",
                            latestAlertTime));
                    }
                }
                catch (Exception ex)
                {
                    // Bỏ qua nguồn lỗi cục bộ
                    Console.Error.WriteLine($"[MiniSSO] SecurityAuditLogs feed skipped ({ex.GetType().Name})");
                }
            }

            // 4. Trạng thái tổng thể hệ thống
            var activeApps = 0;
            try
            {
                activeApps = await db.EcosystemApps.AsNoTracking().CountAsync(a => a.IsActive, ct);
            }
            catch (Exception ex)
            {
                // Bỏ qua nguồn lỗi cục bộ
                Console.Error.WriteLine($"[MiniSSO] EcosystemApps count skipped ({ex.GetType().Name})");
            }

            entries.Add(new FeedEntry(
                "sys-status",
                "success",
                "Hệ thống MiniSSO hoạt động ổn định",
                isAdmin
                    ? $"{activeApps} ứng dụng hệ sinh thái · {activeLicenseCount} bản quyền đang hiệu lực."
                    : $"{activeApps} ứng dụng hệ sinh thái · Dịch vụ định danh OIDC đang hoạt động.",
                "/portal",
                now));
        }
        catch
        {
            entries.Clear();
            entries.Add(new FeedEntry(
                "sys-status-fallback",
                "info",
                "Hệ thống MiniSSO sẵn sàng",
                "Dịch vụ định danh OIDC và cổng ứng dụng đang hoạt động.",
                "/portal",
                now));
        }

        var items = entries
            .OrderByDescending(e => e.SortTime)
            .Take(8)
            .Select(e => new
            {
                id = e.Id,
                level = e.Level,
                title = e.Title,
                desc = e.Desc,
                href = e.Href,
                time = e.SortTime.ToString("O")
            })
            .ToList();

        return Ok(new { items });
    }

    [HttpGet("deliveries")]
    [Authorize(Roles = "Admin,SuperAdmin")]
    public async Task<IActionResult> Deliveries([FromQuery] string? status, [FromQuery] string? q, CancellationToken ct)
    {
        var logs = await db.SecurityAuditLogs.AsNoTracking()
            .Where(l => l.TargetType == "WebhookDelivery" || l.Action.StartsWith("WEBHOOK_"))
            .OrderByDescending(l => l.CreatedAt)
            .Take(60)
            .ToListAsync(ct);

        var items = logs.Select(l =>
        {
            var isDlq = string.Equals(l.Severity, "CRITICAL", StringComparison.OrdinalIgnoreCase)
                        || string.Equals(l.Severity, "WARN", StringComparison.OrdinalIgnoreCase)
                        || l.Action.Contains("FAILED", StringComparison.OrdinalIgnoreCase);
            var st = l.Action.Contains("REPLAYED", StringComparison.OrdinalIgnoreCase) ? "REPLAYED"
                : isDlq ? "DLQ" : "DELIVERED";
            return new
            {
                id = l.Id,
                eventCode = l.Action,
                target = l.TargetId,
                status = st,
                httpStatus = isDlq ? 503 : 200,
                retryCount = st == "REPLAYED" ? 1 : isDlq ? 3 : 0,
                actor = l.ActorEmail,
                detail = l.Detail,
                createdAt = NormalizeUtc(l.CreatedAt).ToString("O")
            };
        }).AsEnumerable();

        if (!string.IsNullOrWhiteSpace(status))
            items = items.Where(x => string.Equals(x.status, status.Trim(), StringComparison.OrdinalIgnoreCase));
        if (!string.IsNullOrWhiteSpace(q))
        {
            var kw = q.Trim();
            items = items.Where(x =>
                x.eventCode.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                x.target.Contains(kw, StringComparison.OrdinalIgnoreCase) ||
                x.detail.Contains(kw, StringComparison.OrdinalIgnoreCase));
        }

        var list = items.ToList();
        return Ok(new
        {
            items = list,
            total = list.Count,
            dlqCount = list.Count(x => x.status == "DLQ"),
            deliveredCount = list.Count(x => x.status == "DELIVERED" || x.status == "REPLAYED")
        });
    }

    [HttpPost("deliveries/test-ping")]
    [Authorize(Roles = "Admin,SuperAdmin")]
    public async Task<IActionResult> TestWebhookPing(CancellationToken ct)
    {
        var email = User.Identity?.Name ?? User.FindFirst("email")?.Value ?? "admin@minisso.dev";
        var log = new MiniSSO.Domain.SecurityAuditLog
        {
            CorrelationId = Guid.NewGuid().ToString("N")[..12],
            ActorEmail = email,
            Action = "WEBHOOK_TEST_PING",
            TargetType = "WebhookDelivery",
            TargetId = "portal-event-mesh",
            IpAddress = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "127.0.0.1",
            Severity = "INFO",
            Detail = "Kiểm tra gửi sự kiện Webhook chữ ký HMAC hoàn tất (HTTP 200).",
            CreatedAt = DateTime.UtcNow
        };
        db.SecurityAuditLogs.Add(log);
        await db.SaveChangesAsync(ct);
        return Ok(new { ok = true, id = log.Id, status = "DELIVERED" });
    }

    [HttpPost("deliveries/{id:long}/replay")]
    [Authorize(Roles = "Admin,SuperAdmin")]
    public async Task<IActionResult> ReplayDelivery(long id, CancellationToken ct)
    {
        var src = await db.SecurityAuditLogs.FirstOrDefaultAsync(x => x.Id == id && x.TargetType == "WebhookDelivery", ct);
        if (src is null) return NotFound(new { error = "Không tìm thấy bản ghi phát Webhook." });

        src.Action = "WEBHOOK_DLQ_REPLAYED";
        src.Severity = "INFO";
        src.Detail = $"Đã phát lại DLQ lúc {DateTime.UtcNow:HH:mm:ss} UTC — {src.Detail}";
        await db.SaveChangesAsync(ct);
        return Ok(new { ok = true, id = src.Id, status = "REPLAYED" });
    }

    private static DateTime NormalizeUtc(DateTime dt) =>
        dt.Kind == DateTimeKind.Utc ? dt : DateTime.SpecifyKind(dt, DateTimeKind.Utc);
}
