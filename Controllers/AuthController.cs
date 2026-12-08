using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniSSO.Data;
using MiniSSO.Domain;
using MiniSSO.Services;

namespace MiniSSO.Controllers;

[ApiController]
[Route("api/auth")]
[Produces("application/json")]
public class AuthController(
    AppDbContext db,
    AuthService auth,
    TokenService tokens,
    SigningKeyStore keys,
    AuditService audit) : ControllerBase
{
    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<IActionResult> Login([FromBody] LoginReq req)
    {
        await keys.EnsureLoadedAsync(db);
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "";
        var check = await auth.ValidateUserWithLockoutAsync(req.Email, req.Password, ip);
        if (!check.Ok || check.User == null)
        {
            var code = check.ErrorCode == "account_locked" ? 423 : check.ErrorCode == "account_disabled" ? 403 : 401;
            return StatusCode(code, new { error = check.Message, errorCode = check.ErrorCode });
        }

        var user = check.User;
        var session = new UserSession
        {
            UserId = user.Id,
            UserEmail = user.Email,
            IpAddress = ip,
            UserAgent = (Request.Headers.UserAgent.ToString() ?? "")[..Math.Min(Request.Headers.UserAgent.ToString().Length, 240)],
            CreatedAt = DateTime.UtcNow,
            LastActivityAt = DateTime.UtcNow,
            ExpiresAt = DateTime.UtcNow.AddHours(12),
            IsActive = true
        };
        db.UserSessions.Add(session);
        audit.Add("LOGIN_SUCCESS", "UserSession", session.Id.ToString(), "INFO",
            $"Đăng nhập thành công ({string.Join(",", user.RoleList)}).", user.Id, user.Email, ip);
        await db.SaveChangesAsync();

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClaimTypes.Email, user.Email),
            new(ClaimTypes.Name, user.FullName),
            new("email", user.Email),
            new("name", user.FullName),
            new("sid", session.Id.ToString())
        };
        if (!string.IsNullOrWhiteSpace(user.Tenant)) claims.Add(new Claim("tenant", user.Tenant));
        foreach (var r in user.RoleList) claims.Add(new Claim(ClaimTypes.Role, r));

        var identity = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);
        await HttpContext.SignInAsync(
            CookieAuthenticationDefaults.AuthenticationScheme,
            new ClaimsPrincipal(identity),
            new AuthenticationProperties { IsPersistent = true, ExpiresUtc = session.ExpiresAt });

        var issuer = $"{Request.Scheme}://{Request.Host}";
        var accessToken = tokens.IssueAccessToken(user, issuer, "minisso-spa", "openid profile email roles", session.Id);

        return Ok(new
        {
            ok = true,
            accessToken,
            user = new
            {
                id = user.Id,
                email = user.Email,
                fullName = user.FullName,
                roles = user.RoleList,
                tenant = user.Tenant,
                isActive = user.IsActive,
                sessionId = session.Id
            }
        });
    }

    [HttpPost("logout")]
    [AllowAnonymous]
    public async Task<IActionResult> Logout()
    {
        if (Guid.TryParse(User.FindFirstValue("sid"), out var sid))
        {
            await auth.RevokeSessionAndTokensAsync(sid, "UserLogout");
            audit.Add("LOGOUT", "UserSession", sid.ToString(), "INFO", "Người dùng đăng xuất.");
            await db.SaveChangesAsync();
        }
        await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return Ok(new { ok = true });
    }

    [HttpGet("me")]
    [AllowAnonymous]
    public async Task<IActionResult> Me()
    {
        if (User.Identity?.IsAuthenticated != true)
            return Ok(new { authenticated = false, user = (object?)null });

        var idStr = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (!Guid.TryParse(idStr, out var uid))
            return Ok(new { authenticated = false, user = (object?)null });

        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == uid && u.IsActive);
        if (user == null)
        {
            await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return Ok(new { authenticated = false, user = (object?)null });
        }

        Guid? sessionId = null;
        if (Guid.TryParse(User.FindFirstValue("sid"), out var sid))
        {
            var session = await db.UserSessions.AsNoTracking().FirstOrDefaultAsync(s => s.Id == sid);
            if (session != null && (!session.IsActive || session.ExpiresAt < DateTime.UtcNow))
            {
                await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
                return Ok(new { authenticated = false, user = (object?)null });
            }
            sessionId = sid;
        }

        return Ok(new
        {
            authenticated = true,
            user = new
            {
                id = user.Id,
                email = user.Email,
                fullName = user.FullName,
                roles = user.RoleList,
                tenant = user.Tenant,
                isActive = user.IsActive,
                sessionId
            }
        });
    }
}

public class LoginReq
{
    public string Email { get; set; } = "";
    public string Password { get; set; } = "";
}
