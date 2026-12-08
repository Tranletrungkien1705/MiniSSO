using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MiniSSO.Services;

namespace MiniSSO.Controllers;

/// <summary>
/// Xuất báo cáo định danh SSO, ứng dụng liên kết và bản quyền ra Excel (.xlsx) và PDF (.pdf).
/// </summary>
[ApiController]
[Route("api/v1/export")]
[Authorize(Roles = "Admin")]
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
}
