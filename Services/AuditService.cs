using MiniSSO.Data;
using MiniSSO.Domain;

namespace MiniSSO.Services;

public sealed class AuditService(AppDbContext db, IHttpContextAccessor http)
{
    public void Add(
        string action,
        string targetType,
        string targetId = "",
        string severity = "INFO",
        string detail = "",
        Guid? actorUserId = null,
        string? actorEmail = null,
        string? ipAddress = null)
    {
        var ctx = http.HttpContext;
        var cid = ctx?.Items[CorrelationMiddleware.Header]?.ToString()
                  ?? ctx?.Response.Headers[CorrelationMiddleware.Header].ToString()
                  ?? "";
        var ip = ipAddress ?? ctx?.Connection.RemoteIpAddress?.ToString() ?? "";
        var email = actorEmail
                    ?? ctx?.User.FindFirst("email")?.Value
                    ?? ctx?.User.Identity?.Name
                    ?? "";
        if (!actorUserId.HasValue && Guid.TryParse(ctx?.User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value, out var uid))
            actorUserId = uid;

        db.SecurityAuditLogs.Add(new SecurityAuditLog
        {
            CorrelationId = cid,
            ActorUserId = actorUserId,
            ActorEmail = email,
            Action = action,
            TargetType = targetType,
            TargetId = targetId,
            IpAddress = ip,
            Severity = severity,
            Detail = detail,
            CreatedAt = DateTime.UtcNow
        });
    }
}
