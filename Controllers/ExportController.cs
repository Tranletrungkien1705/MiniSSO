using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MiniSSO.Services;

namespace MiniSSO.Controllers;

/// <summary>
/// Xuất báo cáo định danh SSO theo từng màn hình (portal, users, clients, licenses, security, consents, sso) ra Excel (.xlsx) và PDF (.pdf).
/// </summary>
[ApiController]
[Route("api/v1/export")]
[Authorize(Roles = "Admin,SuperAdmin")]
public class ExportController(ISsoExportService exportService) : ControllerBase
{
    [HttpGet("sso.xlsx")]
    [Produces("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")]
    public async Task<IActionResult> ExportExcel(CancellationToken ct)
    {
        var bytes = await exportService.ExportExcelAsync(ct);
        var fileName = $"minisso-report-{DateTime.UtcNow:yyyyMMdd}.xlsx";
        return File(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", fileName);
    }

    [HttpGet("sso.pdf")]
    [Produces("application/pdf")]
    public async Task<IActionResult> ExportPdf(CancellationToken ct)
    {
        var bytes = await exportService.ExportPdfAsync(ct);
        var fileName = $"minisso-report-{DateTime.UtcNow:yyyyMMdd}.pdf";
        return File(bytes, "application/pdf", fileName);
    }

    [HttpGet("portal.xlsx")]
    [AllowAnonymous]
    [Produces("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")]
    public async Task<IActionResult> ExportPortalExcel(CancellationToken ct)
    {
        var bytes = await exportService.ExportScopedExcelAsync("portal", ct);
        return File(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", $"vinacore-portal-apps-{DateTime.UtcNow:yyyyMMdd}.xlsx");
    }

    [HttpGet("portal.pdf")]
    [AllowAnonymous]
    [Produces("application/pdf")]
    public async Task<IActionResult> ExportPortalPdf(CancellationToken ct)
    {
        var bytes = await exportService.ExportScopedPdfAsync("portal", ct);
        return File(bytes, "application/pdf", $"vinacore-portal-apps-{DateTime.UtcNow:yyyyMMdd}.pdf");
    }

    [HttpGet("{scope}.xlsx")]
    [Produces("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")]
    public async Task<IActionResult> ExportScopedExcel(string scope, CancellationToken ct)
    {
        if (!IsValidScope(scope)) return BadRequest(new { error = "invalid_scope", message = "Phạm vi báo cáo không hợp lệ." });
        var safe = NormalizeScope(scope);
        var bytes = await exportService.ExportScopedExcelAsync(safe, ct);
        return File(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", $"minisso-{safe}-{DateTime.UtcNow:yyyyMMdd}.xlsx");
    }

    [HttpGet("{scope}.pdf")]
    [Produces("application/pdf")]
    public async Task<IActionResult> ExportScopedPdf(string scope, CancellationToken ct)
    {
        if (!IsValidScope(scope)) return BadRequest(new { error = "invalid_scope", message = "Phạm vi báo cáo không hợp lệ." });
        var safe = NormalizeScope(scope);
        var bytes = await exportService.ExportScopedPdfAsync(safe, ct);
        return File(bytes, "application/pdf", $"minisso-{safe}-{DateTime.UtcNow:yyyyMMdd}.pdf");
    }

    private static bool IsValidScope(string? scope) => (scope ?? "").Trim().ToLowerInvariant() is
        "sso" or "users" or "clients" or "licenses" or "security" or "consents" or "portal";

    private static string NormalizeScope(string? scope) => (scope ?? "sso").Trim().ToLowerInvariant() switch
    {
        "users" or "clients" or "licenses" or "security" or "consents" or "portal" => scope!.Trim().ToLowerInvariant(),
        _ => "sso"
    };
}
