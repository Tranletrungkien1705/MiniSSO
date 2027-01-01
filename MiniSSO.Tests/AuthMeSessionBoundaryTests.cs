using System.Security.Claims;
using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using MiniSSO.Controllers;
using MiniSSO.Data;
using MiniSSO.Domain;
using MiniSSO.Services;
using Xunit;

namespace MiniSSO.Tests;

// Actual controller/EF path after authentication, using only in-memory SQLite and
// synthetic principals. Not a substitute for native JWT/cookie/PAT middleware tests.
[Collection("VinaProcessEnvironment")]
public sealed class AuthMeSessionBoundaryTests
{
    private static readonly Guid Actor = Guid.Parse("02000000-0000-4000-8000-000000000001");
    private static readonly Guid Other = Guid.Parse("02000000-0000-4000-8000-000000000002");
    private static readonly Guid Session = Guid.Parse("02000000-0000-4000-8000-000000000003");
    private static readonly Guid Missing = Guid.Parse("02000000-0000-4000-8000-000000000004");
    private static readonly Guid OtherSession = Guid.Parse("02000000-0000-4000-8000-000000000005");

    [Fact]
    public void Native_me_and_session_aliases_share_one_get_action()
    {
        var action = typeof(AuthController).GetMethod(nameof(AuthController.Me))!;
        Assert.Equal(new[] { "me", "session" }, action.GetCustomAttributes(typeof(HttpGetAttribute), false)
            .Cast<HttpGetAttribute>().Select(x => x.Template).OrderBy(x => x).ToArray());
        Assert.Single(action.GetCustomAttributes(typeof(AllowAnonymousAttribute), false));
    }

    [Theory]
    [InlineData("own", true, true, 0)]
    [InlineData("own-pending-cookie", true, true, 0)]
    [InlineData("other-owner", false, false, 0)]
    [InlineData("missing", false, false, 0)]
    [InlineData("inactive", false, false, 1)]
    [InlineData("expired", false, false, 1)]
    [InlineData("active-revoked", false, false, 0)]
    [InlineData("malformed", false, false, 0)]
    [InlineData("empty", false, false, 0)]
    [InlineData("zero", false, false, 0)]
    [InlineData("padded", false, false, 0)]
    [InlineData("compact-n", false, false, 0)]
    [InlineData("duplicate", false, false, 0)]
    [InlineData("duplicate-different", false, false, 0)]
    [InlineData("sidless-oauth", true, false, 0)]
    [InlineData("sidless-pat", true, false, 0)]
    [InlineData("sidless-handoff-cookie", true, false, 0)]
    [InlineData("service-empty-sub", false, false, 0)]
    [InlineData("anonymous", false, false, 0)]
    public async Task Read_boundary_never_turns_invalid_supplied_sid_into_identity_only(
        string scenario, bool authenticated, bool hasSession, int signouts)
    {
        await using var conn = new SqliteConnection("Data Source=:memory:");
        await conn.OpenAsync();
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseSqlite(conn).Options);
        await db.Database.EnsureCreatedAsync();
        var now = DateTime.UtcNow;
        var actor = new AppUser { Id = Actor, Email = "zz-actor@fixture.invalid", FullName = "ZZ actor",
            Roles = "Employee", Tenant = scenario == "own-pending-cookie" ? AppUser.UnassignedTenant : "ZZ-DEALER-A" };
        var other = new AppUser { Id = Other, Email = "zz-other@fixture.invalid", FullName = "ZZ other",
            Roles = "Employee", Tenant = "ZZ-DEALER-B" };
        db.Users.AddRange(actor, other);
        db.UserSessions.AddRange(
            new UserSession { Id = Session, UserId = Actor, UserEmail = actor.Email,
                IsActive = scenario != "inactive",
                ExpiresAt = scenario == "expired" ? now.AddMinutes(-5) : now.AddMinutes(5),
                RevokedAt = scenario == "active-revoked" ? now.AddMinutes(-1) : null },
            new UserSession { Id = OtherSession, UserId = Other, UserEmail = other.Email, IsActive = true, ExpiresAt = now.AddMinutes(5) });
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();

        var authType = scenario switch {
            "sidless-pat" => "PersonalApiToken",
            "sidless-handoff-cookie" or "own-pending-cookie" => "Cookies",
            _ => "Bearer"
        };
        var claims = new List<Claim>();
        if (scenario != "anonymous")
        {
            claims.Add(new Claim(authType == "Cookies" ? ClaimTypes.NameIdentifier : "sub",
                (scenario == "service-empty-sub" ? Guid.Empty : Actor).ToString("D")));
            if (scenario == "sidless-oauth") {
                claims.Add(new Claim("client_id", "zz-client"));
                claims.Add(new Claim("scope", "openid profile email"));
            }
            if (scenario == "sidless-pat") {
                claims.Add(new Claim(ClaimTypes.NameIdentifier, Actor.ToString("D")));
                claims.Add(new Claim("auth_method", "pat"));
                claims.Add(new Claim("scope", "openid profile email"));
            }
            if (!scenario.StartsWith("sidless-", StringComparison.Ordinal) && scenario != "service-empty-sub")
            {
                var supplied = scenario switch {
                    "other-owner" => OtherSession.ToString("D"), "missing" => Missing.ToString("D"),
                    "malformed" => "not-a-guid", "empty" => "", "zero" => Guid.Empty.ToString("D"),
                    "padded" => " " + Session.ToString("D") + " ", "compact-n" => Session.ToString("N"),
                    _ => Session.ToString("D")
                };
                claims.Add(new Claim("sid", supplied));
                if (scenario == "duplicate") claims.Add(new Claim("sid", supplied));
                if (scenario == "duplicate-different") claims.Add(new Claim("sid", OtherSession.ToString("D")));
            }
        }

        var recorder = new SignOutRecorder();
        using var services = new ServiceCollection().AddSingleton<IAuthenticationService>(recorder).BuildServiceProvider();
        var http = new DefaultHttpContext { RequestServices = services,
            User = new ClaimsPrincipal(new ClaimsIdentity(claims, scenario == "anonymous" ? null : authType)) };
        http.Request.Scheme = "https";
        http.Request.Host = new HostString("native.fixture.invalid");
        var keys = new SigningKeyStore();
        var tokens = new TokenService(keys, db);
        var audit = new AuditService(db, new HttpContextAccessor { HttpContext = http });
        using var cache = new MemoryCache(new MemoryCacheOptions());
        var controller = new AuthController(db, new AuthService(db, tokens, keys, audit), tokens, keys, audit,
            new EphemeralDataProtectionProvider(), cache) { ControllerContext = new ControllerContext { HttpContext = http } };
        var response = Assert.IsType<OkObjectResult>(await controller.Me());
        var json = JsonSerializer.SerializeToElement(response.Value);
        Assert.Equal(authenticated, json.GetProperty("authenticated").GetBoolean());
        Assert.Contains("no-store", http.Response.Headers.CacheControl.ToString());
        Assert.Equal(signouts, recorder.Calls);
        if (authenticated)
        {
            var user = json.GetProperty("user");
            Assert.Equal(Actor, user.GetProperty("id").GetGuid());
            Assert.Equal("ZZ actor", user.GetProperty("fullName").GetString());
            Assert.Equal("Employee", user.GetProperty("roles")[0].GetString());
            Assert.Equal(scenario == "own-pending-cookie", user.GetProperty("pendingAccess").GetBoolean());
            if (hasSession) Assert.Equal(Session, user.GetProperty("sessionId").GetGuid());
            else Assert.Equal(JsonValueKind.Null, user.GetProperty("sessionId").ValueKind);
        }
        else Assert.Equal(JsonValueKind.Null, json.GetProperty("user").ValueKind);
        Assert.False(db.ChangeTracker.HasChanges());
        var persisted = await db.UserSessions.AsNoTracking().OrderBy(x => x.Id).ToArrayAsync();
        Assert.Equal(2, persisted.Length);
        Assert.Equal(Actor, persisted[0].UserId);
        Assert.Equal(Other, persisted[1].UserId);
        Assert.Equal(scenario != "inactive", persisted[0].IsActive);
        Assert.Equal(scenario == "active-revoked", persisted[0].RevokedAt.HasValue);
        Assert.True(persisted[1].IsActive);
        Assert.Null(persisted[1].RevokedAt);
        Assert.Equal(0, await db.SecurityAuditLogs.CountAsync());
    }

    // Actual native Program/TestServer and native token/cookie/PAT middleware.
    // The fake request origin equals synthetic SSO_AUTHORITY, exercising the
    // vendor self-call skip; an outbound factory denies every actual send.
    [Fact]
    public async Task Native_me_aliases_keep_selected_synthetic_profile_and_session_owner()
    {
        const string authority = "https://native-me.fixture.invalid";
        Assert.Null(Environment.GetEnvironmentVariable("CONNECTION_STRING"));
        Assert.Null(Environment.GetEnvironmentVariable("SSO_AUTHORITY"));
        var previousAsp = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT");
        var tempRoot = Directory.CreateTempSubdirectory("minisso-me-native-").FullName;
        var dbFile = Path.Combine(tempRoot, "native-me.db");
        var connection = "Data Source=" + dbFile;
        var outbound = new DenyOutboundFactory();
        Environment.SetEnvironmentVariable("CONNECTION_STRING", connection);
        Environment.SetEnvironmentVariable("SSO_AUTHORITY", authority);

        try
        {
            using var factory = new NativeMeFactory(outbound);
            using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
                { BaseAddress = new Uri(authority), AllowAutoRedirect = false, HandleCookies = false });
            Assert.IsType<TestServer>(factory.Server);
            await factory.Services.GetRequiredService<SeedHostedService>().ReadyTask.WaitAsync(TimeSpan.FromSeconds(90));

            var actorId = Guid.NewGuid();
            var foreignId = Guid.NewGuid();
            var pendingId = Guid.NewGuid();
            var own = Guid.NewGuid();
            var foreign = Guid.NewGuid();
            var inactive = Guid.NewGuid();
            var expired = Guid.NewGuid();
            var revoked = Guid.NewGuid();
            var pending = Guid.NewGuid();
            var missing = Guid.NewGuid();
            var patId = Guid.NewGuid();
            var rawPat = "pat_" + Guid.NewGuid().ToString("N");
            var now = DateTime.UtcNow;
            var actor = new AppUser { Id = actorId, Email = "zz-me-actor@fixture.invalid", FullName = "ZZ native actor",
                Roles = "Employee", Tenant = "ZZ-DEALER-A" };
            var other = new AppUser { Id = foreignId, Email = "zz-me-other@fixture.invalid", FullName = "ZZ foreign actor",
                Roles = "Employee", Tenant = "ZZ-DEALER-B" };
            var waiting = new AppUser { Id = pendingId, Email = "zz-me-wait@fixture.invalid", FullName = "ZZ pending actor",
                Roles = "Employee", Tenant = AppUser.UnassignedTenant };

            string boundBearer, sidlessBearer, serviceBearer, ownCookie, pendingCookie, sidlessCookie;
            string beforeSessions, beforeGrants;
            int beforeRefresh, beforeAudit;
            using (var scope = factory.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                Assert.True(db.Database.IsSqlite());
                Assert.Equal(dbFile, db.Database.GetDbConnection().DataSource);
                db.Users.AddRange(actor, other, waiting);
                UserSession Row(Guid id, AppUser u, bool active = true, DateTime? ends = null, DateTime? revokedAt = null)
                    => new() { Id = id, UserId = u.Id, UserEmail = u.Email, IsActive = active,
                        ExpiresAt = ends ?? now.AddMinutes(10), RevokedAt = revokedAt };
                db.UserSessions.AddRange(Row(own, actor), Row(foreign, other), Row(inactive, actor, false),
                    Row(expired, actor, ends: now.AddMinutes(-5)), Row(revoked, actor, revokedAt: now.AddMinutes(-1)), Row(pending, waiting));
                db.PersonalApiTokens.Add(new PersonalApiToken { Id = patId, UserId = actorId, UserEmail = actor.Email,
                    TokenName = "ZZ native fixture", TokenPrefix = "pat_", TokenHash = TokenService.Sha256Hex(rawPat),
                    IsActive = true, ExpiresAtUtc = now.AddMinutes(10) });
                await db.SaveChangesAsync();

                var tokenService = scope.ServiceProvider.GetRequiredService<TokenService>();
                boundBearer = tokenService.IssueAccessToken(actor, authority, "zz-local-client", "openid profile email", own, 10);
                sidlessBearer = tokenService.IssueAccessToken(actor, authority, "zz-local-client", "openid profile email", null, 10);
                serviceBearer = tokenService.IssueAccessToken(new AppUser { Id = Guid.Empty, Roles = "service", Email = "zz-service@fixture.invalid" },
                    authority, "zz-local-client", "api", null, 10);

                var options = scope.ServiceProvider.GetRequiredService<IOptionsMonitor<CookieAuthenticationOptions>>()
                    .Get(CookieAuthenticationDefaults.AuthenticationScheme);
                Assert.Equal("minisso.sid", options.Cookie.Name);
                string Cookie(AppUser u, Guid? sid)
                {
                    var claims = new List<Claim> { new(ClaimTypes.NameIdentifier, u.Id.ToString("D")),
                        new(ClaimTypes.Email, u.Email), new(ClaimTypes.Name, u.FullName) };
                    if (sid.HasValue) claims.Add(new Claim("sid", sid.Value.ToString("D")));
                    var identity = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);
                    return options.TicketDataFormat.Protect(new AuthenticationTicket(new ClaimsPrincipal(identity),
                        new AuthenticationProperties { IssuedUtc = now.AddMinutes(-1), ExpiresUtc = now.AddMinutes(10) },
                        CookieAuthenticationDefaults.AuthenticationScheme));
                }
                ownCookie = Cookie(actor, own);
                pendingCookie = Cookie(waiting, pending);
                sidlessCookie = Cookie(actor, null);
                beforeSessions = await Sessions(db);
                beforeGrants = await Grants(db);
                beforeRefresh = await db.RefreshTokens.CountAsync();
                beforeAudit = await db.SecurityAuditLogs.CountAsync();
            }

            var keys = factory.Services.GetRequiredService<SigningKeyStore>();
            string Signed(AppUser u, bool self, params string[] supplied)
            {
                var claims = new List<Claim> { new("sub", u.Id.ToString("D")), new("email", u.Email), new("role", "Employee") };
                foreach (var sid in supplied) claims.Add(new Claim("sid", sid));
                var credentials = self
                    ? new SigningCredentials(keys.SelfKey, SecurityAlgorithms.HmacSha256)
                    : new SigningCredentials(keys.GetSecurityKey(), SecurityAlgorithms.RsaSha256);
                return new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(authority, "zz-local-client", claims,
                    now.AddMinutes(-1), now.AddMinutes(10), credentials));
            }
            var cases = new (string Name, string? Bearer, string? Cookie, Guid? User, Guid? Sid, bool Pending)[]
            {
                ("own-bearer", boundBearer, null, actorId, own, false),
                ("foreign-active", Signed(actor, false, foreign.ToString("D")), null, null, null, false),
                ("active-revoked", Signed(actor, false, revoked.ToString("D")), null, null, null, false),
                ("missing", Signed(actor, false, missing.ToString("D")), null, null, null, false),
                ("inactive", Signed(actor, false, inactive.ToString("D")), null, null, null, false),
                ("expired", Signed(actor, false, expired.ToString("D")), null, null, null, false),
                ("malformed", Signed(actor, false, "not-a-guid"), null, null, null, false),
                ("empty", Signed(actor, false, ""), null, null, null, false),
                ("zero", Signed(actor, false, Guid.Empty.ToString("D")), null, null, null, false),
                ("duplicate", Signed(actor, false, own.ToString("D"), own.ToString("D")), null, null, null, false),
                ("different-duplicate", Signed(actor, false, own.ToString("D"), foreign.ToString("D")), null, null, null, false),
                ("padded", Signed(actor, false, " " + own.ToString("D") + " "), null, null, null, false),
                ("compact-n", Signed(actor, false, own.ToString("N")), null, null, null, false),
                ("sidless-native-oauth", sidlessBearer, null, actorId, null, false),
                ("empty-service", serviceBearer, null, null, null, false),
                ("own-native-cookie", null, "minisso.sid=" + ownCookie, actorId, own, false),
                ("pending-native-cookie", null, "minisso.sid=" + pendingCookie, pendingId, pending, true),
                ("sidless-handoff-cookie", null, "minisso.sid=" + sidlessCookie, actorId, null, false),
                ("native-pat", rawPat, null, actorId, null, false),
                ("anonymous", null, null, null, null, false),
                ("own-hot-cookie", null, "vc_sso_session=" + boundBearer, actorId, own, false),
                ("pending-hot-self-cookie", null, "vc_sso_session=" + Signed(waiting, true, pending.ToString("D")), pendingId, pending, true)
            };
            Assert.Equal(22, cases.Length);
            var actual = 0;
            foreach (var row in cases)
                foreach (var path in new[] { "/api/auth/me", "/api/auth/session" })
                {
                    using var request = new HttpRequestMessage(HttpMethod.Get, path);
                    if (row.Bearer != null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", row.Bearer);
                    if (row.Cookie != null) Assert.True(request.Headers.TryAddWithoutValidation("Cookie", row.Cookie));
                    using var response = await client.SendAsync(request);
                    Assert.True(response.StatusCode == HttpStatusCode.OK, row.Name + " " + path + " status");
                    Assert.True(response.Headers.CacheControl?.NoStore == true, row.Name + " " + path + " no-store");
                    var json = await response.Content.ReadFromJsonAsync<JsonElement>();
                    Assert.True(json.GetProperty("authenticated").GetBoolean() == row.User.HasValue, row.Name + " " + path + " auth");
                    var user = json.GetProperty("user");
                    if (row.User.HasValue)
                    {
                        Assert.True(user.GetProperty("id").GetGuid() == row.User.Value, row.Name + " actor");
                        Assert.True(user.GetProperty("pendingAccess").GetBoolean() == row.Pending, row.Name + " pending");
                        if (row.Sid.HasValue) Assert.True(user.GetProperty("sessionId").GetGuid() == row.Sid.Value, row.Name + " SID");
                        else Assert.Equal(JsonValueKind.Null, user.GetProperty("sessionId").ValueKind);
                    }
                    else Assert.Equal(JsonValueKind.Null, user.ValueKind);
                    actual++;
                }
            Assert.Equal(44, actual);
            Assert.Equal(0, outbound.Sends);
            using (var scope = factory.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                Assert.Equal(beforeSessions, await Sessions(db));
                Assert.Equal(beforeGrants, await Grants(db));
                Assert.Equal(beforeRefresh, await db.RefreshTokens.CountAsync());
                Assert.Equal(beforeAudit, await db.SecurityAuditLogs.CountAsync());
                var pat = await db.PersonalApiTokens.AsNoTracking().SingleAsync(x => x.Id == patId);
                Assert.True(pat.LastUsedAtUtc.HasValue); // inherited native PAT bookkeeping, synthetic only
                Assert.True(pat.IsActive);
                Assert.Null(pat.RevokedAtUtc);
            }
        }
        finally
        {
            Environment.SetEnvironmentVariable("CONNECTION_STRING", null);
            Environment.SetEnvironmentVariable("SSO_AUTHORITY", null);
            Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", previousAsp);
            SqliteConnection.ClearAllPools();
            foreach (var suffix in new[] { "", "-wal", "-shm", "-journal" })
                File.Delete(dbFile + suffix);
            Directory.Delete(tempRoot, recursive: false);
        }
    }

    private static async Task<string> Sessions(AppDbContext db) => JsonSerializer.Serialize(
        await db.UserSessions.AsNoTracking().OrderBy(x => x.Id).ToArrayAsync());
    private static async Task<string> Grants(AppDbContext db) => JsonSerializer.Serialize(
        await db.UserAppGrants.AsNoTracking().OrderBy(x => x.Id).ToArrayAsync());

    private sealed class NativeMeFactory(DenyOutboundFactory outbound) : WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Testing");
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<IHttpClientFactory>();
                services.AddSingleton<IHttpClientFactory>(outbound);
            });
        }
    }
    private sealed class DenyOutboundFactory : IHttpClientFactory
    {
        private int _sends;
        public int Sends => Volatile.Read(ref _sends);
        public HttpClient CreateClient(string name) => new(new DenyHandler(this));
        private sealed class DenyHandler(DenyOutboundFactory owner) : HttpMessageHandler
        {
            protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            {
                Interlocked.Increment(ref owner._sends);
                throw new InvalidOperationException("Unexpected external HTTP blocked");
            }
        }
    }

    private sealed class SignOutRecorder : IAuthenticationService
    {
        public int Calls { get; private set; }
        public Task<AuthenticateResult> AuthenticateAsync(HttpContext context, string? scheme) => throw new InvalidOperationException("Unexpected authentication");
        public Task ChallengeAsync(HttpContext context, string? scheme, AuthenticationProperties? properties) => throw new InvalidOperationException("Unexpected challenge");
        public Task ForbidAsync(HttpContext context, string? scheme, AuthenticationProperties? properties) => throw new InvalidOperationException("Unexpected forbid");
        public Task SignInAsync(HttpContext context, string? scheme, ClaimsPrincipal principal, AuthenticationProperties? properties) => throw new InvalidOperationException("Unexpected sign-in");
        public Task SignOutAsync(HttpContext context, string? scheme, AuthenticationProperties? properties)
        {
            Assert.Equal("Cookies", scheme);
            Calls++;
            return Task.CompletedTask;
        }
    }
}
