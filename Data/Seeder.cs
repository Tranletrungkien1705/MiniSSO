using Microsoft.EntityFrameworkCore;
using MiniSSO.Domain;
using MiniSSO.Services;

namespace MiniSSO.Data;

public static class Seeder
{
    public static async Task SeedAsync(AppDbContext db, CancellationToken ct = default)
    {
        await db.Database.EnsureCreatedAsync(ct);

        await VinaCore.Data.VinaEfSchemaHealer.EnsureSchemaAsync(db, ct);
        if (db.Database.IsNpgsql())
        {
            await EnsurePostgresSchemaAsync(db, ct);
        }
        else if (db.Database.IsSqlite())
        {
            await EnsureSqliteSchemaAsync(db, ct);
        }
        await SeedOrgAsync(db, ct);

        if (!await db.Licenses.AnyAsync(ct))
        {
            db.Licenses.Add(new AppLicense
            {
                LicenseKey = "FLEET-DEFAULT-2026",
                KeyPrefix = "FLEE",
                OwnerName = "Hệ sinh thái nội bộ (Fleet 2026)",
                PlanName = "Enterprise Fleet",
                MaxSeats = 500,
                AllowedAppSlugs = "",
                AllowedHosts = "",
                IsActive = true
            });
            await db.SaveChangesAsync(ct);
        }

        if (!await db.Tenants.AnyAsync(ct))
        {
            db.Tenants.AddRange(
                new TenantRecord { TenantCode = "VINACORE", Name = "Tập đoàn VinaCore Việt Nam", TaxCode = "0108991234", TenantType = "Enterprise", AllowedDomains = "minisso.dev,vinacore.vn", DefaultRole = "User" },
                new TenantRecord { TenantCode = "DEMO", Name = "Khối Kinh doanh Demo", TaxCode = "0108992200", TenantType = "Branch", AllowedDomains = "demo.vinacore.vn", DefaultRole = "Sales" },
                new TenantRecord { TenantCode = "DONGDO", Name = "Đại lý Ô tô Đông Đô", TaxCode = "0108995588", TenantType = "Dealer", AllowedDomains = "dongdo.vn", DefaultRole = "Dealer" }
            );
            await db.SaveChangesAsync(ct);
        }

        if (!await db.OAuthScopes.AnyAsync(ct))
        {
            db.OAuthScopes.AddRange(
                new OAuthScopeDef { ScopeName = "openid", DisplayNameVi = "Định danh duy nhất (OIDC)", DescriptionVi = "Xác thực danh tính định danh duy nhất (sub) của bạn", MappedClaims = "sub,auth_time", SensitivityLevel = "Standard", IsDefault = true },
                new OAuthScopeDef { ScopeName = "profile", DisplayNameVi = "Hồ sơ cơ bản", DescriptionVi = "Đọc họ tên và thông tin hồ sơ cơ bản", MappedClaims = "name", SensitivityLevel = "Standard", IsDefault = true },
                new OAuthScopeDef { ScopeName = "email", DisplayNameVi = "Địa chỉ Email", DescriptionVi = "Đọc địa chỉ email của tài khoản", MappedClaims = "email,email_verified", SensitivityLevel = "Sensitive_PII", IsDefault = true },
                new OAuthScopeDef { ScopeName = "roles", DisplayNameVi = "Vai trò & Phân quyền", DescriptionVi = "Đọc vai trò và phân quyền của bạn trong tổ chức", MappedClaims = "role", SensitivityLevel = "Standard", IsDefault = true },
                new OAuthScopeDef { ScopeName = "tenant", DisplayNameVi = "Tổ chức / Đại lý", DescriptionVi = "Đọc mã tổ chức (Tenant) của bạn", MappedClaims = "tenant", SensitivityLevel = "Standard", IsDefault = false },
                new OAuthScopeDef { ScopeName = "api", DisplayNameVi = "Truy cập API Hệ sinh thái", DescriptionVi = "Gọi API hệ sinh thái thay mặt bạn", MappedClaims = "scope,client_id", SensitivityLevel = "Privileged", IsDefault = false },
                new OAuthScopeDef { ScopeName = "consent:read", DisplayNameVi = "Trạng thái Đồng thuận NĐ 13/2023", DescriptionVi = "Kiểm tra đồng thuận dữ liệu cá nhân theo NĐ 13/2023/NĐ-CP", MappedClaims = "consent_version", SensitivityLevel = "Standard", IsDefault = false }
            );
            await db.SaveChangesAsync(ct);
        }

        var isProd = string.Equals(Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT"), "Production", StringComparison.OrdinalIgnoreCase);
        var allowDemoSeed = !isProd || Environment.GetEnvironmentVariable("ALLOW_DEMO_SEED") == "1";
        if (allowDemoSeed && !await db.Users.AnyAsync(ct))
        {
            db.Users.AddRange(
                new AppUser
                {
                    Email = "admin@minisso.dev",
                    FullName = "Quản trị hệ thống",
                    Phone = "0901000001",
                    Roles = "Admin",
                    Tenant = "VinaCore",
                    PasswordHash = PasswordHasher.Hash(Environment.GetEnvironmentVariable("SEED_ADMIN_PASSWORD") ?? "Admin@123")
                },
                new AppUser
                {
                    Email = "sales@minisso.dev",
                    FullName = "Nhân viên Kinh doanh",
                    Phone = "0901000002",
                    Roles = "Sales",
                    Tenant = "Demo",
                    PasswordHash = PasswordHasher.Hash(Environment.GetEnvironmentVariable("SEED_SALES_PASSWORD") ?? "Sales@123")
                },
                new AppUser
                {
                    Email = "dealer@minisso.dev",
                    FullName = "Đại lý Đông Đô",
                    Phone = "0901000003",
                    Roles = "Dealer",
                    Tenant = "DongDo",
                    PasswordHash = PasswordHasher.Hash(Environment.GetEnvironmentVariable("SEED_DEALER_PASSWORD") ?? "Dealer@123")
                });
            await db.SaveChangesAsync(ct);
        }

        await UpsertGlobalAdminsAsync(db, ct);
        await SeedMediaAsync(db, ct);
        await SeedNetworksAsync(db, ct);
        await SeedPlatformConfigAsync(db, ct);

        // Seed initial NĐ 13/2023 consent records ONLY in non-Production (never fabricate consent on Production)
        if (allowDemoSeed && !await db.UserConsents.AnyAsync(ct))
        {
            var admin = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Email == "admin@minisso.dev", ct);
            var dealer = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Email == "dealer@minisso.dev", ct);
            if (admin != null)
            {
                db.UserConsents.Add(new UserConsentRecord
                {
                    UserId = admin.Id,
                    Email = admin.Email,
                    FullName = admin.FullName,
                    Phone = admin.Phone ?? "0901000001",
                    Role = admin.Roles,
                    SystemCode = "MiniSSO",
                    ConsentProfileAndLogin = true,
                    ConsentPreferencesAndAiHistory = true,
                    PolicyVersion = "2026.1",
                    AcceptedAtUtc = DateTime.UtcNow.AddDays(-7),
                    IpAddress = "10.10.0.1",
                    UserAgent = "MiniSSO Seeder"
                });
            }
            if (dealer != null)
            {
                db.UserConsents.Add(new UserConsentRecord
                {
                    UserId = dealer.Id,
                    Email = dealer.Email,
                    FullName = dealer.FullName,
                    Phone = dealer.Phone ?? "0901000003",
                    Role = dealer.Roles,
                    SystemCode = "MiniSSO",
                    ConsentProfileAndLogin = true,
                    ConsentPreferencesAndAiHistory = false,
                    PolicyVersion = "2026.1",
                    AcceptedAtUtc = DateTime.UtcNow.AddDays(-3),
                    IpAddress = "10.10.0.5",
                    UserAgent = "MiniSSO Seeder"
                });
            }
            await db.SaveChangesAsync(ct);
        }

        if (!await db.Clients.AnyAsync(ct))
        {
            db.Clients.AddRange(
                new Client
                {
                    ClientId = "fleet-web",
                    Name = "Fleet Web App",
                    OwnerTenantCode = "VINACORE",
                    AppCategory = "Hạ tầng & SSO",
                    ClientType = "SPA_PKCE",
                    RequirePkce = true,
                    ClientSecretHash = null,
                    RedirectUris = "http://localhost:5000/callback,https://oidcdebugger.com/debug",
                    PostLogoutRedirectUris = "http://localhost:5000/",
                    AllowedGrants = "authorization_code,refresh_token",
                    AllowedScopes = "openid,profile,email,roles"
                },
                new Client
                {
                    ClientId = "fleet-service",
                    Name = "Fleet Service (M2M)",
                    OwnerTenantCode = "VINACORE",
                    AppCategory = "Hạ tầng & SSO",
                    ClientType = "M2M_Service",
                    RequirePkce = false,
                    ClientSecretHash = PasswordHasher.Hash(
                        Environment.GetEnvironmentVariable("SSO_CLIENT_SECRET")
                        ?? (isProd ? Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(24)) : "service-secret-demo")),
                    RedirectUris = "",
                    AllowedGrants = "password,client_credentials,refresh_token",
                    AllowedScopes = "openid,profile,email,roles,api"
                });
            await db.SaveChangesAsync(ct);
        }

        // Ensure first-party centralized Fleet SSO client exists for all VinaCore apps
        if (!await db.Clients.AnyAsync(c => c.ClientId == "vinacore-fleet-sso", ct))
        {
            db.Clients.Add(new Client
            {
                ClientId = "vinacore-fleet-sso",
                Name = "Hệ sinh thái VinaCore Cloud (SSO Tập trung)",
                OwnerTenantCode = "VINACORE",
                AppCategory = "Hạ tầng & SSO",
                ClientType = "FirstParty_Fleet_PKCE",
                RequirePkce = true,
                ClientSecretHash = null,
                RedirectUris = "https://*.onrender.com/auth/callback,https://vinacore-portal.pages.dev/auth/callback,http://localhost/auth/callback",
                PostLogoutRedirectUris = "https://*.onrender.com/,https://vinacore-portal.pages.dev/,http://localhost/",
                AllowedGrants = "authorization_code,refresh_token",
                AllowedScopes = "openid,profile,email,roles,tenant,api",
                AccessTokenTtlMinutes = 480,
                IsActive = true
            });
            await db.SaveChangesAsync(ct);
        }

        // Seed or synchronize ecosystem app catalog & auto-heal retired Render URLs in Neon DB
        // (Preserves any custom domain/URL manually edited by Admin via PUT /api/v1/portal/apps/{id})
        var retiredUrls = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "https://minisso.onrender.com",
            "https://miniparts.onrender.com",
            "https://miniservice-hytf.onrender.com",
            "https://miniwms.onrender.com",
            "https://minipim.onrender.com",
            "https://minitrace.onrender.com",
            "https://ministamp.onrender.com",
            "https://minihtc.onrender.com",
            "https://minicskh-4pir.onrender.com",
            "https://miniloyalty-pj9w.onrender.com",
            "https://minihr-kz1i.onrender.com",
            "https://minirbac.onrender.com",
            "https://minigate-pasj.onrender.com",
            "https://minisales.onrender.com",
            "https://minipricing.onrender.com",
            "https://miniform.onrender.com",
            "https://minibooking.onrender.com",
            "https://minivehicle.onrender.com",
            "https://minipay-mje6.onrender.com",
            "https://minipay.onrender.com",
            "https://minireconcile.onrender.com",
            "https://miniinsurance.onrender.com",
            "https://minishowroom.onrender.com",
            "https://minitvan-tk.onrender.com",
            "https://miniaccounting.onrender.com",
            "https://minigeo-fz3y.onrender.com",
            "https://minisign-9tjk.onrender.com",
            "https://minipromo-zoq3.onrender.com",
            "https://miniveloca.onrender.com",
            "https://minihcc.onrender.com",
            "https://minidevhub.onrender.com"
        };
        var defaults = DefaultEcosystemApps();
        var existingApps = await db.EcosystemApps.ToListAsync(ct);
        var bySlug = existingApps.ToDictionary(a => a.Slug, StringComparer.OrdinalIgnoreCase);
        var appsChanged = false;
        foreach (var def in defaults)
        {
            if (!bySlug.TryGetValue(def.Slug, out var cur))
            {
                db.EcosystemApps.Add(def);
                appsChanged = true;
            }
            else
            {
                var curTrim = (cur.Url ?? "").Trim().TrimEnd('/');
                if (string.IsNullOrWhiteSpace(curTrim) || (retiredUrls.Contains(curTrim) && !string.Equals(curTrim, def.Url.TrimEnd('/'), StringComparison.OrdinalIgnoreCase)))
                {
                    cur.Url = def.Url;
                    cur.LastHealthStatus = null;
                    appsChanged = true;
                }
                if (def.Slug is "miniveloca" or "minihcc" or "minidevhub")
                {
                    if (cur.Description != def.Description || cur.CatLabel != def.CatLabel || cur.Cat != def.Cat)
                    {
                        cur.Description = def.Description;
                        cur.Cat = def.Cat;
                        cur.CatLabel = def.CatLabel;
                        appsChanged = true;
                    }
                    if (cur.LastHealthStatus == "Chờ deploy Render")
                    {
                        cur.LastHealthStatus = null;
                        appsChanged = true;
                    }
                }
                else if (cur.LastHealthStatus == "HTTP 429")
                {
                    cur.LastHealthStatus = null;
                    appsChanged = true;
                }
            }
        }
        if (appsChanged)
        {
            await db.SaveChangesAsync(ct);
        }
    }

    /// <summary>Seed cây tổ chức 3 cấp (Tổng Công ty → 3 Khối → 4 Phòng ban) + 2 bản ghi lịch sử mẫu. Chỉ chạy khi bảng trống.</summary>
    private static async Task SeedOrgAsync(AppDbContext db, CancellationToken ct)
    {
        if (await db.OrgUnits.AnyAsync(ct)) return;
        var t0 = new DateTime(2024, 1, 1);
        OrgUnit U(string code, string name, int lvl, Guid? parent, string head, string title, int seats, string og, string orgType) => new()
        {
            Code = code, Name = name, ShortName = code, OrgLevel = lvl, ParentId = parent, OfficeGroup = og, OrgType = orgType,
            HeadName = head, HeadJobTitle = title, HeadState = "Stable", SeatCount = seats, CostCenterCode = "CC-" + code, EffectiveDate = t0
        };
        var root = U("VINACORE", "Tổng Công ty VinaCore", 1, null, "Nguyễn Văn An", "Tổng Giám đốc", 3, "Middle", "TapDoan");
        root.LegalName = "Tổng Công ty Cổ phần VinaCore";
        root.TaxCode = "0108991234";
        root.Address = "Tòa nhà VinaCore, Cầu Giấy, Hà Nội";
        root.RepresentativeName = "Nguyễn Văn An";
        root.Phone = "024-3999-1234";
        root.Email = "contact@vinacore.vn";
        root.Website = "https://vinacore.vn";
        var kdv = U("KVH", "Khối Vận hành", 2, root.Id, "Trần Thị Bình", "Giám đốc Khối", 6, "Back", "PhongBan");
        var kkd = U("KKD", "Khối Kinh doanh", 2, root.Id, "Lê Minh Cường", "Giám đốc Khối", 8, "Front", "PhongBan");
        var kns = U("KNS", "Khối Nhân sự & Hành chính", 2, root.Id, "Phạm Thu Dung", "Giám đốc Khối", 5, "Back", "PhongBan");
        var p1 = U("CNTT", "Phòng Công nghệ thông tin", 3, kdv.Id, "Hoàng Quốc Huy", "Trưởng phòng", 6, "Back", "PhongBan");
        var p2 = U("CSKH", "Phòng Chăm sóc khách hàng", 3, kkd.Id, "Vũ Ngọc Lan", "Trưởng phòng", 8, "Front", "PhongBan");
        var p3 = U("BANHANG", "Phòng Bán hàng", 3, kkd.Id, "Đặng Hữu Nghĩa", "Trưởng phòng", 8, "Front", "PhongBan");
        var p4 = U("NHANSU", "Phòng Nhân sự", 3, kns.Id, "Bùi Thanh Mai", "Trưởng phòng", 4, "Back", "PhongBan");
        // Đơn vị đã đổi tên (v1 → v2) & đổi trưởng đơn vị (v1 → v2) để demo timeline.
        var all = new[] { root, kdv, kkd, kns, p1, p2, p3, p4 };
        db.OrgUnits.AddRange(all);
        foreach (var u in all) db.OrgUnitHistories.Add(Snap(u, 1, "ESTABLISH", "QĐ-2024/001", t0, "Thành lập đơn vị", null, "Hệ thống"));
        // p2: v1 tên cũ "Phòng Dịch vụ khách hàng" (2024-01-01 → 2025-06-30), v2 đổi tên từ 2025-07-01.
        var h1 = db.OrgUnitHistories.Local.First(h => h.OrgUnitId == p2.Id);
        h1.Name = "Phòng Dịch vụ khách hàng"; h1.ExpireDate = new DateTime(2025, 7, 1);
        db.OrgUnitHistories.Add(Snap(p2, 2, "RENAME", "QĐ-2025/045", new DateTime(2025, 7, 1), "Chuẩn hóa tên theo mô hình CSKH", "Tên: «Phòng Dịch vụ khách hàng» → «Phòng Chăm sóc khách hàng»", "Hệ thống"));
        // p3: v1 trưởng cũ, v2 đổi trưởng từ 2026-03-01.
        var h3 = db.OrgUnitHistories.Local.First(h => h.OrgUnitId == p3.Id);
        h3.HeadName = "Ngô Văn Phúc"; h3.ExpireDate = new DateTime(2026, 3, 1);
        db.OrgUnitHistories.Add(Snap(p3, 2, "CHANGE_HEAD", "QĐ-2026/012", new DateTime(2026, 3, 1), "Luân chuyển nhân sự quản lý", "Trưởng đơn vị: «Ngô Văn Phúc» → «Đặng Hữu Nghĩa»", "Hệ thống"));
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Seed logo SVG VinaCore Group + avatar SVG cho 3 admin (chỉ khi chưa có ảnh).</summary>
    private static async Task SeedMediaAsync(AppDbContext db, CancellationToken ct)
    {
        const string logoId = "seed-logo-vinacore";
        const string logoSvg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 128 128'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#00a35a'/><stop offset='1' stop-color='#00532d'/></linearGradient></defs><rect width='128' height='128' rx='28' fill='url(#g)'/><path d='M28 38l36 58 36-58h-16l-20 33-20-33z' fill='#fff'/><circle cx='64' cy='28' r='7' fill='#ffd166'/></svg>";
        string Put(string id, string ownerType, string ownerId, string svg)
        {
            if (!db.MediaAssets.Any(m => m.Id == id))
                db.MediaAssets.Add(new MediaAsset { Id = id, OwnerType = ownerType, OwnerId = ownerId, ContentType = "image/svg+xml", Base64Data = Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(svg)) });
            return "/api/v1/media/" + id;
        }
        var logoUrl = Put(logoId, "tenant", "VINACORE", logoSvg);
        var tenant = await db.Tenants.FirstOrDefaultAsync(t => t.TenantCode == "VINACORE", ct);
        if (tenant is { LogoUrl: null }) tenant.LogoUrl = logoUrl;
        var org = await db.OrgUnits.FirstOrDefaultAsync(o => o.Code == "VINACORE", ct);
        if (org is { LogoUrl: null }) org.LogoUrl = logoUrl;

        var colors = new[] { ("#00703c", "#0e223d"), ("#1d4ed8", "#0e223d"), ("#b45309", "#0e223d") };
        var emails = new[] { "admin@minisso.dev", "kientlt59@gmail.com", "tltkien1705@gmail.com" };
        for (var i = 0; i < emails.Length; i++)
        {
            var e = emails[i];
            var u = await db.Users.FirstOrDefaultAsync(x => x.Email == e, ct);
            if (u is null || u.AvatarUrl != null) continue;
            var ini = System.Security.SecurityElement.Escape((string.IsNullOrWhiteSpace(u.FullName) ? e : u.FullName).Trim()[..1].ToUpperInvariant());
            var svg = $"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 96 96'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='{colors[i].Item1}'/><stop offset='1' stop-color='{colors[i].Item2}'/></linearGradient></defs><circle cx='48' cy='48' r='48' fill='url(#g)'/><text x='48' y='62' font-family='Arial,sans-serif' font-size='44' font-weight='700' fill='#fff' text-anchor='middle'>{ini}</text></svg>";
            u.AvatarUrl = Put("seed-avatar-" + u.Id.ToString("N"), "user", u.Id.ToString(), svg);
        }
        await db.SaveChangesAsync(ct);
    }


    /// <summary>Đồng bộ idempotent 5 Mạng lưới (OrgNetworks), cây Pháp nhân vs Khối/Phòng ban (OrgType), quan hệ liên kết, nhân sự đại diện &amp; ma trận RBAC.</summary>
    private static async Task SeedNetworksAsync(AppDbContext db, CancellationToken ct)
    {
        var t0 = new DateTime(2025, 1, 1);
        var nets = await db.OrgNetworks.ToListAsync(ct);
        var netByCode = nets.ToDictionary(n => n.Code, StringComparer.OrdinalIgnoreCase);

        OrgNetwork EnsureNet(string code, string name, string desc, string? legacyName = null)
        {
            if (netByCode.TryGetValue(code, out var cur))
            {
                if (legacyName != null && string.Equals(cur.Name, legacyName, StringComparison.OrdinalIgnoreCase))
                {
                    cur.Name = name;
                    cur.Description = desc;
                }
                else if (string.IsNullOrWhiteSpace(cur.Description))
                {
                    cur.Description = desc;
                }
                return cur;
            }
            var created = new OrgNetwork { Code = code, Name = name, Description = desc, Status = "Active" };
            db.OrgNetworks.Add(created);
            nets.Add(created);
            netByCode[code] = created;
            return created;
        }

        var vc = EnsureNet("NET-VINACORE", "Tập đoàn VinaCore", "Công ty mẹ, các công ty công nghệ thành viên, chi nhánh và khối nghiệp vụ thuộc Tập đoàn VinaCore.");
        var pn = EnsureNet("NET-PARTNER", "Đại lý Phân phối Ô tô", "Hệ thống đại lý ủy quyền, showroom và đối tác liên doanh phân phối ô tô.", "Mạng lưới Đại lý Liên kết");
        var mfg = EnsureNet("NET-MFG-WMS", "Nhà máy Sản xuất & Kho vận", "Chuỗi nhà máy lắp ráp, trung tâm logistics, kho phụ tùng và điều vận.");
        var ret = EnsureNet("NET-RETAIL-ECOM", "Chuỗi Bán lẻ & TMĐT", "Hệ thống bán lẻ đa kênh, sàn TMĐT, Dropshipping và chăm sóc khách hàng.");
        var fin = EnsureNet("NET-FIN-TAX", "Tài chính – Kế toán – HĐĐT", "Khối tài chính doanh nghiệp, kế toán tổng hợp, cổng thuế T-VAN và thanh toán.");

        var allUnits = await db.OrgUnits.ToListAsync(ct);
        var unitByCode = allUnits.ToDictionary(o => o.Code, StringComparer.OrdinalIgnoreCase);

        // Chuẩn hóa OrgType + NetworkId cho 8 đơn vị gốc nếu DB cũ chưa có
        var legacyTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["VINACORE"] = "TapDoan",
            ["KVH"] = "PhongBan",
            ["KKD"] = "PhongBan",
            ["KNS"] = "PhongBan",
            ["CNTT"] = "PhongBan",
            ["CSKH"] = "PhongBan",
            ["BANHANG"] = "PhongBan",
            ["NHANSU"] = "PhongBan"
        };
        foreach (var o in allUnits)
        {
            if (o.NetworkId == null) o.NetworkId = vc.Id;
            if (string.IsNullOrWhiteSpace(o.OrgType) && legacyTypes.TryGetValue(o.Code, out var mappedType))
                o.OrgType = mappedType;
        }

        var root = unitByCode.GetValueOrDefault("VINACORE");
        if (root != null)
        {
            root.OrgType ??= "TapDoan";
            root.LegalName ??= "Tổng Công ty Cổ phần VinaCore";
            root.TaxCode ??= "0108991234";
            root.Address ??= "Tòa nhà VinaCore, Cầu Giấy, Hà Nội";
            root.RepresentativeName ??= "Nguyễn Văn An";
            root.Phone ??= "024-3999-1234";
            root.Email ??= "contact@vinacore.vn";
            root.Website ??= "https://vinacore.vn";
        }

        OrgUnit EnsureUnit(string code, string name, string orgType, string? legal, string? tax, string? addr,
            string head, string headTitle, OrgUnit? parent, OrgNetwork net, int seats = 10, string og = "Middle")
        {
            if (unitByCode.TryGetValue(code, out var existing))
            {
                if (string.IsNullOrWhiteSpace(existing.OrgType)) existing.OrgType = orgType;
                if (existing.NetworkId == null) existing.NetworkId = net.Id;
                if (!string.IsNullOrWhiteSpace(legal) && string.IsNullOrWhiteSpace(existing.LegalName)) existing.LegalName = legal;
                if (!string.IsNullOrWhiteSpace(tax) && string.IsNullOrWhiteSpace(existing.TaxCode)) existing.TaxCode = tax;
                if (!string.IsNullOrWhiteSpace(addr) && string.IsNullOrWhiteSpace(existing.Address)) existing.Address = addr;
                if (string.IsNullOrWhiteSpace(existing.RepresentativeName) && orgType != "PhongBan") existing.RepresentativeName = head;
                return existing;
            }
            var u = new OrgUnit
            {
                Code = code, Name = name, ShortName = code, OrgType = orgType,
                LegalName = legal, TaxCode = tax, Address = addr,
                RepresentativeName = orgType != "PhongBan" ? head : null,
                HeadName = head, HeadJobTitle = headTitle, HeadState = "Stable",
                ParentId = parent?.Id, OrgLevel = (parent?.OrgLevel ?? 0) + 1,
                NetworkId = net.Id, EffectiveDate = t0, SeatCount = seats,
                OfficeGroup = og, CostCenterCode = "CC-" + code
            };
            allUnits.Add(u);
            unitByCode[code] = u;
            db.OrgUnits.Add(u);
            db.OrgUnitHistories.Add(Snap(u, 1, "ESTABLISH", "QĐ-2025/001", t0, "Thành lập đơn vị theo mô hình đa mạng lưới", null, "Hệ thống"));
            return u;
        }

        // 1) NET-VINACORE (Tập đoàn & các pháp nhân công nghệ thành viên)
        var soft = EnsureUnit("VC-SOFT", "Công ty Phần mềm VinaCore", "CongTyCon", "Công ty CP Phần mềm VinaCore", "0108991001", "Quận 1, TP.HCM", "Lê Quang Vinh", "Giám đốc", root, vc, 15, "Front");
        var logi = EnsureUnit("VC-LOG", "Công ty Logistics VinaCore", "CongTyCon", "Công ty TNHH Logistics VinaCore", "0108991002", "Hải Phòng", "Trần Đức Long", "Giám đốc", root, vc, 12, "Back");
        var hcm = EnsureUnit("VC-HCM", "Chi nhánh TP.HCM", "ChiNhanh", "Chi nhánh TP.HCM - Tổng Công ty VinaCore", "0108991234-001", "Quận 3, TP.HCM", "Phạm Minh Tuấn", "Giám đốc Chi nhánh", root, vc, 10, "Front");

        // 2) NET-PARTNER (Đại lý Phân phối Ô tô & Liên doanh)
        var dd = EnsureUnit("DL-DONGDO", "Đại lý Ô tô Đông Đô", "DaiLy", "Công ty TNHH Ô tô Đông Đô", "0108995588", "Đống Đa, Hà Nội", "Nguyễn Hữu Đông", "Giám đốc Đại lý", null, pn, 12, "Front");
        var sm = EnsureUnit("DL-SAOMAI", "Đại lý Sao Mai", "DaiLy", "Công ty CP Thương mại Sao Mai", "0108995599", "Hải Châu, Đà Nẵng", "Võ Thị Mai", "Giám đốc Đại lý", null, pn, 10, "Front");
        var lv = EnsureUnit("LD-VINAGREEN", "Liên doanh VinaGreen", "CongTyCon", "Công ty Liên doanh VinaGreen", "0108996600", "Thuận An, Bình Dương", "Kim Jae-won", "Tổng Giám đốc", null, pn, 14, "Middle");
        var nsg = EnsureUnit("DL-NAMSAIGON", "Đại lý Ô tô Nam Sài Gòn", "DaiLy", "Công ty TNHH Ô tô Nam Sài Gòn", "0108995611", "Quận 7, TP.HCM", "Trương Quốc Bảo", "Giám đốc Showroom", null, pn, 10, "Front");
        EnsureUnit("DD-KD", "Phòng Kinh doanh Xe Đông Đô", "PhongBan", null, null, "Đống Đa, Hà Nội", "Nguyễn Tuấn Kiệt", "Trưởng phòng Kinh doanh", dd, pn, 8, "Front");
        EnsureUnit("DD-DV", "Xưởng Dịch vụ & Bảo hành Đông Đô", "PhongBan", null, null, "Đống Đa, Hà Nội", "Lê Thành Đạt", "Quản đốc Xưởng", dd, pn, 8, "Middle");

        // 3) NET-MFG-WMS (Nhà máy Sản xuất & Kho vận)
        var mfgFactory = EnsureUnit("MFG-VINAFACTORY", "Nhà máy Lắp ráp VinaFactory", "CongTyCon", "Công ty TNHH Sản xuất VinaFactory", "0108997100", "KCN Quế Võ, Bắc Ninh", "Phạm Văn Hùng", "Giám đốc Nhà máy", null, mfg, 25, "Middle");
        var wmsBn = EnsureUnit("WMS-BACNINH", "Trung tâm Kho vận Bắc Ninh", "ChiNhanh", "Chi nhánh Kho vận VinaCore Bắc Ninh", "0108997100-001", "Từ Sơn, Bắc Ninh", "Đỗ Thị Hạnh", "Giám đốc Kho vận", mfgFactory, mfg, 16, "Back");
        EnsureUnit("WMS-CHULAI", "Tổng kho Phụ tùng Miền Trung", "ChiNhanh", "Chi nhánh Tổng kho Chu Lai - VinaFactory", "0108997100-002", "Núi Thành, Quảng Nam", "Huỳnh Tấn Tài", "Trưởng Chi nhánh Kho", mfgFactory, mfg, 12, "Back");
        EnsureUnit("MFG-SANXUAT", "Khối Sản xuất & Kiểm định QC", "PhongBan", null, null, "KCN Quế Võ, Bắc Ninh", "Nguyễn Văn Toàn", "Giám đốc Khối QC", mfgFactory, mfg, 15, "Middle");
        EnsureUnit("WMS-DIEUVAN", "Phòng Điều vận & Xuất nhập kho", "PhongBan", null, null, "Từ Sơn, Bắc Ninh", "Đỗ Thị Hạnh", "Trưởng phòng Điều vận", wmsBn, mfg, 10, "Back");

        // 4) NET-RETAIL-ECOM (Chuỗi Bán lẻ & TMĐT)
        var rtRetail = EnsureUnit("RT-VINARETAIL", "Công ty CP Bán lẻ VinaRetail", "CongTyCon", "Công ty Cổ phần Bán lẻ VinaRetail", "0108998200", "Hai Bà Trưng, Hà Nội", "Trần Ngọc Linh", "Tổng Giám đốc", null, ret, 18, "Front");
        var rtDrop = EnsureUnit("RT-DROPSHIP", "Công ty TMĐT DropshipOps VN", "CongTyCon", "Công ty TNHH Thương mại Điện tử DropshipOps VN", "0108998201", "Bình Thạnh, TP.HCM", "Bùi Gia Khánh", "Giám đốc TMĐT", rtRetail, ret, 14, "Front");
        EnsureUnit("RT-SHOWROOM-HN", "Trung tâm Bán lẻ Hà Nội", "ChiNhanh", "Chi nhánh Bán lẻ Hà Nội - VinaRetail", "0108998200-001", "Hoàn Kiếm, Hà Nội", "Đào Minh Châu", "Giám đốc Cửa hàng", rtRetail, ret, 10, "Front");
        EnsureUnit("RT-SANTMDT", "Khối Vận hành Sàn TMĐT & KOC", "PhongBan", null, null, "Bình Thạnh, TP.HCM", "Bùi Gia Khánh", "Giám đốc Khối TMĐT", rtDrop, ret, 12, "Front");

        // 5) NET-FIN-TAX (Tài chính – Kế toán – HĐĐT)
        var finPay = EnsureUnit("FIN-VINAPAY", "Công ty CP Thanh toán VinaPay", "CongTyCon", "Công ty Cổ phần Dịch vụ Thanh toán VinaPay", "0108999300", "Ba Đình, Hà Nội", "Ngô Thu Trang", "Giám đốc Tài chính", null, fin, 12, "Back");
        EnsureUnit("FIN-QINVOICE", "Công ty Giải pháp HĐĐT Qinvoice", "CongTyCon", "Công ty TNHH Giải pháp Hóa đơn Qinvoice & T-VAN", "0108999301", "Cầu Giấy, Hà Nội", "Phan Thanh Tùng", "Giám đốc Sản phẩm Thuế", finPay, fin, 10, "Middle");
        EnsureUnit("FIN-KETOAN", "Khối Tài chính – Kế toán Tập đoàn", "PhongBan", null, null, "Ba Đình, Hà Nội", "Ngô Thu Trang", "Kế toán trưởng", finPay, fin, 10, "Back");

        // Đồng bộ quan hệ liên kết giữa tổ chức trên 5 Network
        var existingRels = await db.OrgRelationships.ToListAsync(ct);
        var relKeys = existingRels.Select(r => $"{r.NetworkId}|{r.SourceOrgId}|{r.TargetOrgId}|{r.RelationType}").ToHashSet(StringComparer.Ordinal);
        void EnsureRel(OrgNetwork n, OrgUnit? s, OrgUnit? t, string type, decimal? pct, string note)
        {
            if (s == null || t == null) return;
            var k = $"{n.Id}|{s.Id}|{t.Id}|{type}";
            if (!relKeys.Add(k)) return;
            db.OrgRelationships.Add(new OrgRelationship
            {
                NetworkId = n.Id, SourceOrgId = s.Id, TargetOrgId = t.Id,
                RelationType = type, OwnershipPercent = pct, EffectiveDate = t0, Note = note
            });
        }
        if (root != null)
        {
            EnsureRel(vc, root, soft, "PARENT_SUBSIDIARY", 100, "Công ty mẹ – con (sở hữu 100%)");
            EnsureRel(vc, root, logi, "PARENT_SUBSIDIARY", 70, "Công ty mẹ – con (sở hữu 70%)");
            EnsureRel(pn, root, dd, "DISTRIBUTOR", null, "Đại lý phân phối khu vực Hà Nội");
            EnsureRel(pn, root, sm, "DISTRIBUTOR", null, "Đại lý phân phối khu vực miền Trung");
            EnsureRel(pn, root, nsg, "DISTRIBUTOR", null, "Đại lý phân phối khu vực Nam Sài Gòn");
            EnsureRel(pn, root, lv, "JOINT_VENTURE", 49, "Liên doanh VinaGreen – góp vốn 49%");
            EnsureRel(mfg, root, mfgFactory, "PARENT_SUBSIDIARY", 85, "Công ty mẹ – Nhà máy VinaFactory (85%)");
            EnsureRel(ret, root, rtRetail, "PARENT_SUBSIDIARY", 80, "Công ty mẹ – Chuỗi Bán lẻ VinaRetail (80%)");
            EnsureRel(fin, root, finPay, "PARENT_SUBSIDIARY", 100, "Công ty mẹ – Thanh toán VinaPay (100%)");
        }
        EnsureRel(mfg, mfgFactory, wmsBn, "PARENT_SUBSIDIARY", 100, "Nhà máy trực tiếp vận hành Kho Bắc Ninh");
        EnsureRel(ret, rtRetail, rtDrop, "PARENT_SUBSIDIARY", 100, "VinaRetail sở hữu 100% DropshipOps VN");

        // Đồng bộ liên kết nhân sự (AppUser <-> NetworkId + OrgUnitId + Employees roles)
        var banHang = unitByCode.GetValueOrDefault("BANHANG");
        var cntt = unitByCode.GetValueOrDefault("CNTT");
        var qinvoice = unitByCode.GetValueOrDefault("FIN-QINVOICE");
        var allUsers = await db.Users.ToListAsync(ct);
        var usersByEmail = allUsers.ToDictionary(u => u.Email.ToLowerInvariant(), StringComparer.OrdinalIgnoreCase);

        foreach (var u in allUsers)
        {
            var em = u.Email.ToLowerInvariant();
            if (em == "dealer@minisso.dev")
            {
                u.NetworkId ??= pn.Id;
                u.OrgUnitId ??= dd.Id;
                u.EmployeeCode ??= "EMP-DL-001";
                u.JobTitle ??= "Giám đốc Đại lý Đông Đô";
            }
            else if (em == "sales@minisso.dev")
            {
                u.NetworkId ??= vc.Id;
                u.OrgUnitId ??= banHang?.Id;
                u.EmployeeCode ??= "EMP-VC-102";
                u.JobTitle ??= "Chuyên viên Kinh doanh";
            }
            else if (em == "admin@minisso.dev" || em is "kientlt59@mmail.com" or "kientlt59@gmail.com" or "tltkien1705@gmail.com" or "vun75584@gmail.com")
            {
                u.NetworkId ??= vc.Id;
                u.OrgUnitId ??= root?.Id;
                u.EmployeeCode ??= em == "admin@minisso.dev" ? "EMP-VC-001" : null;
                u.JobTitle ??= "Quản trị Hệ thống Tập đoàn";
            }
            else if (u.NetworkId == null)
            {
                u.NetworkId = vc.Id;
            }
        }

        // Seed nhân sự đại diện cho cả 5 Network (email bắt đầu bằng staff.* để không làm lệch danh sách cảnh báo test)
        var isProd = string.Equals(Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT"), "Production", StringComparison.OrdinalIgnoreCase);
        var defaultStaffPwd = Environment.GetEnvironmentVariable("SEED_STAFF_PASSWORD")
            ?? (isProd ? Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(24)) : "Staff@123");
        var staffHash = PasswordHasher.Hash(defaultStaffPwd);

        var staffSeeds = new (string Email, string FullName, string Roles, string Tenant, OrgNetwork Net, OrgUnit? Unit, string EmpCode, string JobTitle)[]
        {
            ("staff.vinacore@vinacore.vn", "Nguyễn Minh Anh", "NetworkAdmin,HR", "VINACORE", vc, root, "EMP-VC-002", "Trưởng ban Nhân sự Tập đoàn"),
            ("staff.soft@vinacore.vn", "Lê Quang Vinh", "CompanyAdmin,User", "VINACORE", vc, soft, "EMP-VC-003", "Giám đốc Công ty Phần mềm"),
            ("staff.cntt@vinacore.vn", "Hoàng Quốc Huy", "Manager,User", "VINACORE", vc, cntt, "EMP-VC-004", "Trưởng phòng CNTT"),
            ("staff.saomai@vinacore.vn", "Võ Thị Mai", "Dealer,CompanyAdmin", "DONGDO", pn, sm, "EMP-DL-002", "Giám đốc Đại lý Sao Mai"),
            ("staff.namsaigon@vinacore.vn", "Trương Quốc Bảo", "Dealer,Sales", "DONGDO", pn, nsg, "EMP-DL-003", "Quản lý Showroom Nam Sài Gòn"),
            ("staff.factory@vinacore.vn", "Phạm Văn Hùng", "NetworkAdmin,Manager", "VINACORE", mfg, mfgFactory, "EMP-MFG-001", "Giám đốc Nhà máy VinaFactory"),
            ("staff.wms@vinacore.vn", "Đỗ Thị Hạnh", "Warehouse,User", "VINACORE", mfg, wmsBn, "EMP-WMS-002", "Trưởng Kho vận Bắc Ninh"),
            ("staff.retail@vinacore.vn", "Trần Ngọc Linh", "NetworkAdmin,Sales", "DEMO", ret, rtRetail, "EMP-RT-001", "Giám đốc Chuỗi Bán lẻ"),
            ("staff.dropship@vinacore.vn", "Bùi Gia Khánh", "DropshipManager,Sales", "DEMO", ret, rtDrop, "EMP-RT-002", "Quản lý Vận hành TMĐT"),
            ("staff.fintax@vinacore.vn", "Ngô Thu Trang", "NetworkAdmin,Accountant", "VINACORE", fin, finPay, "EMP-FIN-001", "Kế toán trưởng Tập đoàn"),
            ("staff.qinvoice@vinacore.vn", "Phan Thanh Tùng", "Accountant,User", "VINACORE", fin, qinvoice, "EMP-FIN-002", "Chuyên viên HĐĐT & T-VAN")
        };

        foreach (var s in staffSeeds)
        {
            if (usersByEmail.TryGetValue(s.Email, out var existingUser))
            {
                existingUser.NetworkId ??= s.Net.Id;
                existingUser.OrgUnitId ??= s.Unit?.Id;
                existingUser.EmployeeCode ??= s.EmpCode;
                existingUser.JobTitle ??= s.JobTitle;
                continue;
            }
            var createdUser = new AppUser
            {
                Email = s.Email,
                FullName = s.FullName,
                Roles = s.Roles,
                Tenant = s.Tenant,
                NetworkId = s.Net.Id,
                OrgUnitId = s.Unit?.Id,
                EmployeeCode = s.EmpCode,
                JobTitle = s.JobTitle,
                IsActive = true,
                PasswordHash = staffHash
            };
            db.Users.Add(createdUser);
            usersByEmail[s.Email] = createdUser;
        }

        await db.SaveChangesAsync(ct);

        if (!await db.RoleGrants.AnyAsync(ct))
        {
            foreach (var (role, scopes) in RbacCatalog.Defaults)
                foreach (var (perm, scope) in scopes) db.RoleGrants.Add(new RoleGrant { Role = role, Permission = perm, Scope = scope });
            await db.SaveChangesAsync(ct);
        }
    }

    internal static OrgUnitHistory Snap(OrgUnit u, int ver, string type, string? decision, DateTime eff, string? reason, string? diff, string? by) => new()
    {
        OrgUnitId = u.Id, VersionNo = ver, ChangeType = type, DecisionNo = decision, EffectiveDate = eff,
        Code = u.Code, Name = u.Name, ShortName = u.ShortName, ParentId = u.ParentId, OrgLevel = u.OrgLevel, Classification = u.Classification,
        HeadUserId = u.HeadUserId, HeadName = u.HeadName, HeadJobTitle = u.HeadJobTitle, HeadState = u.HeadState,
        CostCenterCode = u.CostCenterCode, SeatCount = u.SeatCount, LifecycleState = u.LifecycleState,
        Reason = reason, DiffSummary = diff, ChangedBy = by, ChangedAt = DateTime.UtcNow
    };

    private static async Task UpsertGlobalAdminsAsync(AppDbContext db, CancellationToken ct)
    {
        const string kienAdminHash = "100000.vBr7V9fxjZEmA59zkOvmGA==.p6PSzQq5IdaPwnOJDXqfUoe+lSQE+Agm1+POLorDeqQ=";
        var globalAdmins = new (string Email, string FullName, string PasswordHash)[]
        {
            ("kientlt59@mmail.com", "Kien Admin", kienAdminHash),
            ("kientlt59@gmail.com", "Kien Admin (Gmail)", kienAdminHash),
            ("tltkien1705@gmail.com", "Kien TLT Admin", "100000.fO4YQ1GJgGlHr4ediHH9fw==.l1bdh+oJVpbrUVVhvC7icZZjEiHtpc9YM1W5U7sBZsU="),
            ("vun75584@gmail.com", "Vu Admin", "100000.ZK2zBeSWa+LHjmvDsBB58A==.6NdjF2RtE4uOO3bGcb70qu+qnv4IFWYBUHcpg2A0hVc=")
        };

        var dirty = false;
        foreach (var (email, fullName, passwordHash) in globalAdmins)
        {
            var emailLow = email.ToLowerInvariant();
            var existing = await db.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == emailLow, ct);
            if (existing is null)
            {
                db.Users.Add(new AppUser
                {
                    Email = email,
                    FullName = fullName,
                    Roles = "Admin",
                    Tenant = "VinaCore",
                    IsActive = true,
                    PasswordHash = passwordHash
                });
                dirty = true;
            }
            else
            {
                var roles = existing.RoleList.ToList();
                if (!roles.Any(r => r.Equals("Admin", StringComparison.OrdinalIgnoreCase)))
                {
                    roles.Insert(0, "Admin");
                    existing.Roles = string.Join(",", roles);
                    dirty = true;
                }
                var isProdAdmin = string.Equals(Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT"), "Production", StringComparison.OrdinalIgnoreCase);
                if (!isProdAdmin && !existing.IsActive)
                {
                    existing.IsActive = true;
                    dirty = true;
                }
                if (string.IsNullOrWhiteSpace(existing.PasswordHash))
                {
                    existing.PasswordHash = passwordHash;
                    dirty = true;
                }
                if (string.IsNullOrWhiteSpace(existing.FullName))
                {
                    existing.FullName = fullName;
                    dirty = true;
                }
                if (string.IsNullOrWhiteSpace(existing.Tenant))
                {
                    existing.Tenant = "VinaCore";
                    dirty = true;
                }
            }
        }

        if (dirty) await db.SaveChangesAsync(ct);

        // Không tự động tạo đồng thuận NĐ 13/2023 giả cho Global Admins — xác nhận thật qua FirstLoginConsentBanner.
    }

    private static async Task ExecuteDdlStatementsAsync(AppDbContext db, IEnumerable<string> statements, CancellationToken ct)
    {
        var conn = db.Database.GetDbConnection();
        var wasOpen = conn.State == System.Data.ConnectionState.Open;
        if (!wasOpen) await conn.OpenAsync(ct);
        try
        {
            foreach (var sql in statements)
            {
                await using var cmd = conn.CreateCommand();
                cmd.CommandText = sql;
                await cmd.ExecuteNonQueryAsync(ct);
            }
        }
        finally
        {
            if (!wasOpen) await conn.CloseAsync();
        }
    }

    private static async Task EnsurePostgresSchemaAsync(AppDbContext db, CancellationToken ct)
    {
        var statements = new[]
        {
            // Users columns
            "ALTER TABLE minisso.\"Users\" ADD COLUMN IF NOT EXISTS \"Phone\" text NULL",
            "ALTER TABLE minisso.\"Users\" ADD COLUMN IF NOT EXISTS \"LastLoginAt\" timestamp NULL",
            "ALTER TABLE minisso.\"Users\" ADD COLUMN IF NOT EXISTS \"LastLoginIp\" text NULL",
            "ALTER TABLE minisso.\"Users\" ADD COLUMN IF NOT EXISTS \"FailedLoginCount\" integer NOT NULL DEFAULT 0",
            "ALTER TABLE minisso.\"Users\" ADD COLUMN IF NOT EXISTS \"LockoutEndUtc\" timestamp NULL",
            "ALTER TABLE minisso.\"Users\" ADD COLUMN IF NOT EXISTS \"OrgUnitId\" uuid NULL",
            "ALTER TABLE minisso.\"Users\" ADD COLUMN IF NOT EXISTS \"JobTitle\" text NULL",
            "ALTER TABLE minisso.\"Users\" ADD COLUMN IF NOT EXISTS \"EmployeeCode\" text NULL",
            "CREATE TABLE IF NOT EXISTS minisso.\"OrgUnits\" (\"Id\" uuid PRIMARY KEY, \"Code\" text NOT NULL DEFAULT '', \"Name\" text NOT NULL DEFAULT '', \"ShortName\" text NULL, \"ParentId\" uuid NULL, \"OrgLevel\" integer NOT NULL DEFAULT 1, \"Classification\" text NOT NULL DEFAULT 'STANDARD', \"LifecycleState\" text NOT NULL DEFAULT 'Active', \"OfficeGroup\" text NULL, \"CostCenterCode\" text NULL, \"TaxCode\" text NULL, \"Address\" text NULL, \"HeadUserId\" uuid NULL, \"HeadName\" text NULL, \"HeadJobTitle\" text NULL, \"HeadState\" text NOT NULL DEFAULT 'Vacant', \"SeatCount\" integer NOT NULL DEFAULT 0, \"EffectiveDate\" timestamp NOT NULL DEFAULT now(), \"DissolvedDate\" timestamp NULL)",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_OrgUnits_Code\" ON minisso.\"OrgUnits\" (\"Code\")",
            "CREATE TABLE IF NOT EXISTS minisso.\"OrgUnitHistories\" (\"Id\" uuid PRIMARY KEY, \"OrgUnitId\" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000', \"VersionNo\" integer NOT NULL DEFAULT 1, \"ChangeType\" text NOT NULL DEFAULT 'ESTABLISH', \"DecisionNo\" text NULL, \"EffectiveDate\" timestamp NOT NULL DEFAULT now(), \"ExpireDate\" timestamp NULL, \"Code\" text NOT NULL DEFAULT '', \"Name\" text NOT NULL DEFAULT '', \"ShortName\" text NULL, \"ParentId\" uuid NULL, \"OrgLevel\" integer NOT NULL DEFAULT 1, \"Classification\" text NOT NULL DEFAULT 'STANDARD', \"HeadUserId\" uuid NULL, \"HeadName\" text NULL, \"HeadJobTitle\" text NULL, \"HeadState\" text NOT NULL DEFAULT 'Vacant', \"CostCenterCode\" text NULL, \"SeatCount\" integer NOT NULL DEFAULT 0, \"LifecycleState\" text NOT NULL DEFAULT 'Active', \"Reason\" text NULL, \"DiffSummary\" text NULL, \"ChangedBy\" text NULL, \"ChangedAt\" timestamp NOT NULL DEFAULT now())",
            "CREATE INDEX IF NOT EXISTS \"IX_OrgUnitHistories_OrgUnitId_VersionNo\" ON minisso.\"OrgUnitHistories\" (\"OrgUnitId\", \"VersionNo\")",
            // Clients columns
            "ALTER TABLE minisso.\"Clients\" ADD COLUMN IF NOT EXISTS \"OwnerTenantCode\" text NULL",
            "ALTER TABLE minisso.\"Clients\" ADD COLUMN IF NOT EXISTS \"AccessTokenTtlMinutes\" integer NOT NULL DEFAULT 15",
            "ALTER TABLE minisso.\"Clients\" ADD COLUMN IF NOT EXISTS \"AppCategory\" text NULL",
            "ALTER TABLE minisso.\"Clients\" ADD COLUMN IF NOT EXISTS \"ClientType\" text NOT NULL DEFAULT 'SPA_PKCE'",
            "ALTER TABLE minisso.\"Clients\" ADD COLUMN IF NOT EXISTS \"PostLogoutRedirectUris\" text NOT NULL DEFAULT ''",
            "ALTER TABLE minisso.\"Clients\" ADD COLUMN IF NOT EXISTS \"UpdatedAt\" timestamp NULL",
            // RefreshTokens columns
            "ALTER TABLE minisso.\"RefreshTokens\" ADD COLUMN IF NOT EXISTS \"TokenPrefix\" text NOT NULL DEFAULT ''",
            "ALTER TABLE minisso.\"RefreshTokens\" ADD COLUMN IF NOT EXISTS \"FamilyId\" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000'",
            "ALTER TABLE minisso.\"RefreshTokens\" ADD COLUMN IF NOT EXISTS \"SessionId\" uuid NULL",
            "ALTER TABLE minisso.\"RefreshTokens\" ADD COLUMN IF NOT EXISTS \"CreatedAt\" timestamp NOT NULL DEFAULT now()",
            "ALTER TABLE minisso.\"RefreshTokens\" ADD COLUMN IF NOT EXISTS \"RevokedAt\" timestamp NULL",
            "ALTER TABLE minisso.\"RefreshTokens\" ADD COLUMN IF NOT EXISTS \"RevokedReason\" text NULL",
            // AuthCodes columns
            "ALTER TABLE minisso.\"AuthCodes\" ADD COLUMN IF NOT EXISTS \"SessionId\" uuid NULL",
            "ALTER TABLE minisso.\"AuthCodes\" ADD COLUMN IF NOT EXISTS \"Nonce\" text NULL",
            // Licenses table & columns
            "CREATE TABLE IF NOT EXISTS minisso.\"Licenses\" (\"Id\" uuid PRIMARY KEY, \"LicenseKey\" text NOT NULL DEFAULT '', \"OwnerName\" text NOT NULL DEFAULT '', \"IsActive\" boolean NOT NULL DEFAULT true, \"CreatedAt\" timestamp NOT NULL DEFAULT now(), \"ExpiresAt\" timestamp NULL)",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_Licenses_LicenseKey\" ON minisso.\"Licenses\" (\"LicenseKey\")",
            "ALTER TABLE minisso.\"Licenses\" ADD COLUMN IF NOT EXISTS \"KeyPrefix\" text NOT NULL DEFAULT ''",
            "ALTER TABLE minisso.\"Licenses\" ADD COLUMN IF NOT EXISTS \"PlanName\" text NOT NULL DEFAULT 'Standard'",
            "ALTER TABLE minisso.\"Licenses\" ADD COLUMN IF NOT EXISTS \"MaxSeats\" integer NOT NULL DEFAULT 50",
            "ALTER TABLE minisso.\"Licenses\" ADD COLUMN IF NOT EXISTS \"AllowedAppSlugs\" text NOT NULL DEFAULT ''",
            "ALTER TABLE minisso.\"Licenses\" ADD COLUMN IF NOT EXISTS \"AllowedHosts\" text NOT NULL DEFAULT ''",
            "ALTER TABLE minisso.\"Licenses\" ADD COLUMN IF NOT EXISTS \"Notes\" text NULL",
            "ALTER TABLE minisso.\"Licenses\" ADD COLUMN IF NOT EXISTS \"UpdatedAt\" timestamp NULL",
            // LicenseCheckLogs table & columns
            "CREATE TABLE IF NOT EXISTS minisso.\"LicenseCheckLogs\" (\"Id\" bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, \"LicenseKey\" text NOT NULL DEFAULT '', \"AppSlug\" text NOT NULL DEFAULT '', \"InstanceHost\" text NULL, \"RemoteIp\" text NULL, \"Result\" boolean NOT NULL DEFAULT false, \"Message\" text NULL, \"CheckedAt\" timestamp NOT NULL DEFAULT now())",
            "ALTER TABLE minisso.\"LicenseCheckLogs\" ADD COLUMN IF NOT EXISTS \"ReportedSeats\" integer NULL",
            "ALTER TABLE minisso.\"LicenseCheckLogs\" ADD COLUMN IF NOT EXISTS \"AlertFlag\" text NOT NULL DEFAULT 'Normal'",
            // UserSessions table & columns
            "CREATE TABLE IF NOT EXISTS minisso.\"UserSessions\" (\"Id\" uuid PRIMARY KEY, \"UserId\" uuid NOT NULL, \"UserEmail\" text NOT NULL DEFAULT '', \"IpAddress\" text NOT NULL DEFAULT '', \"UserAgent\" text NOT NULL DEFAULT '', \"CreatedAt\" timestamp NOT NULL DEFAULT now(), \"LastActivityAt\" timestamp NOT NULL DEFAULT now(), \"ExpiresAt\" timestamp NOT NULL, \"RevokedAt\" timestamp NULL, \"RevokedReason\" text NULL, \"IsActive\" boolean NOT NULL DEFAULT true)",
            "ALTER TABLE minisso.\"UserSessions\" ADD COLUMN IF NOT EXISTS \"DeviceOsBrowser\" text NULL",
            "ALTER TABLE minisso.\"UserSessions\" ADD COLUMN IF NOT EXISTS \"GeoLocation\" text NULL",
            "ALTER TABLE minisso.\"UserSessions\" ADD COLUMN IF NOT EXISTS \"MfaVerified\" boolean NOT NULL DEFAULT false",
            "CREATE INDEX IF NOT EXISTS \"IX_UserSessions_UserId_IsActive\" ON minisso.\"UserSessions\" (\"UserId\", \"IsActive\")",
            // SecurityAuditLogs table
            "CREATE TABLE IF NOT EXISTS minisso.\"SecurityAuditLogs\" (\"Id\" bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, \"CorrelationId\" text NOT NULL DEFAULT '', \"ActorUserId\" uuid NULL, \"ActorEmail\" text NOT NULL DEFAULT '', \"Action\" text NOT NULL DEFAULT '', \"TargetType\" text NOT NULL DEFAULT '', \"TargetId\" text NOT NULL DEFAULT '', \"IpAddress\" text NOT NULL DEFAULT '', \"Severity\" text NOT NULL DEFAULT 'INFO', \"Detail\" text NOT NULL DEFAULT '', \"CreatedAt\" timestamp NOT NULL DEFAULT now())",
            "CREATE INDEX IF NOT EXISTS \"IX_SecurityAuditLogs_CreatedAt\" ON minisso.\"SecurityAuditLogs\" (\"CreatedAt\")",
            // EcosystemApps table
            "CREATE TABLE IF NOT EXISTS minisso.\"EcosystemApps\" (\"Id\" uuid PRIMARY KEY, \"Slug\" text NOT NULL, \"Name\" text NOT NULL DEFAULT '', \"Cat\" text NOT NULL DEFAULT '', \"CatLabel\" text NOT NULL DEFAULT '', \"Url\" text NOT NULL DEFAULT '', \"HealthPath\" text NOT NULL DEFAULT '/healthz', \"Description\" text NOT NULL DEFAULT '', \"PortalScope\" text NOT NULL DEFAULT 'Internal', \"SortOrder\" integer NOT NULL DEFAULT 0, \"IsActive\" boolean NOT NULL DEFAULT true, \"LastHealthStatus\" text NULL, \"LastLatencyMs\" integer NULL, \"LastCheckedAt\" timestamp NULL)",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_EcosystemApps_Slug\" ON minisso.\"EcosystemApps\" (\"Slug\")",
            // UserConsents table (ND 13/2023)
            "CREATE TABLE IF NOT EXISTS minisso.\"UserConsents\" (\"Id\" uuid PRIMARY KEY, \"UserId\" uuid NULL, \"Email\" text NOT NULL DEFAULT '', \"FullName\" text NOT NULL DEFAULT '', \"Phone\" text NULL, \"Role\" text NULL, \"SystemCode\" text NOT NULL DEFAULT 'MiniSSO', \"ConsentProfileAndLogin\" boolean NOT NULL DEFAULT false, \"ConsentPreferencesAndAiHistory\" boolean NOT NULL DEFAULT false, \"PolicyVersion\" text NOT NULL DEFAULT '2026.1', \"AcceptedAtUtc\" timestamp NOT NULL DEFAULT now(), \"IpAddress\" text NULL, \"UserAgent\" text NULL, \"RevokedAtUtc\" timestamp NULL)",
            "CREATE INDEX IF NOT EXISTS \"IX_UserConsents_UserId\" ON minisso.\"UserConsents\" (\"UserId\")",
            "CREATE INDEX IF NOT EXISTS \"IX_UserConsents_Email\" ON minisso.\"UserConsents\" (\"Email\")",
            // MFA Settings & Recovery Codes
            "CREATE TABLE IF NOT EXISTS minisso.\"UserMfaSettings\" (\"Id\" uuid PRIMARY KEY, \"UserId\" uuid NOT NULL, \"IsEnabled\" boolean NOT NULL DEFAULT false, \"TotpSecretBase32\" text NOT NULL DEFAULT '', \"FriendlyName\" text NOT NULL DEFAULT 'Authenticator App', \"EnrolledAtUtc\" timestamp NULL, \"LastVerifiedAtUtc\" timestamp NULL, \"CreatedAtUtc\" timestamp NOT NULL DEFAULT now())",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_UserMfaSettings_UserId\" ON minisso.\"UserMfaSettings\" (\"UserId\")",
            "CREATE TABLE IF NOT EXISTS minisso.\"UserRecoveryCodes\" (\"Id\" uuid PRIMARY KEY, \"UserId\" uuid NOT NULL, \"CodeHash\" text NOT NULL DEFAULT '', \"CodePrefix\" text NOT NULL DEFAULT '', \"IsUsed\" boolean NOT NULL DEFAULT false, \"UsedAtUtc\" timestamp NULL, \"CreatedAtUtc\" timestamp NOT NULL DEFAULT now())",
            "CREATE INDEX IF NOT EXISTS \"IX_UserRecoveryCodes_UserId_IsUsed\" ON minisso.\"UserRecoveryCodes\" (\"UserId\", \"IsUsed\")",
            // Personal API Token Vault
            "CREATE TABLE IF NOT EXISTS minisso.\"PersonalApiTokens\" (\"Id\" uuid PRIMARY KEY, \"UserId\" uuid NOT NULL, \"UserEmail\" text NOT NULL DEFAULT '', \"TokenName\" text NOT NULL DEFAULT '', \"TokenPrefix\" text NOT NULL DEFAULT '', \"TokenHash\" text NOT NULL DEFAULT '', \"Scopes\" text NOT NULL DEFAULT 'openid profile email', \"CreatedAtUtc\" timestamp NOT NULL DEFAULT now(), \"ExpiresAtUtc\" timestamp NULL, \"LastUsedAtUtc\" timestamp NULL, \"RevokedAtUtc\" timestamp NULL, \"IsActive\" boolean NOT NULL DEFAULT true)",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_PersonalApiTokens_TokenHash\" ON minisso.\"PersonalApiTokens\" (\"TokenHash\")",
            // Multi-Tenant & OAuth Scopes
            "CREATE TABLE IF NOT EXISTS minisso.\"Tenants\" (\"Id\" uuid PRIMARY KEY, \"TenantCode\" text NOT NULL, \"Name\" text NOT NULL DEFAULT '', \"TaxCode\" text NULL, \"TenantType\" text NOT NULL DEFAULT 'Enterprise', \"AllowedDomains\" text NOT NULL DEFAULT '', \"DefaultRole\" text NOT NULL DEFAULT 'User', \"IsActive\" boolean NOT NULL DEFAULT true, \"CreatedAtUtc\" timestamp NOT NULL DEFAULT now())",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_Tenants_TenantCode\" ON minisso.\"Tenants\" (\"TenantCode\")",
            "CREATE TABLE IF NOT EXISTS minisso.\"OAuthScopes\" (\"Id\" uuid PRIMARY KEY, \"ScopeName\" text NOT NULL, \"DisplayNameVi\" text NOT NULL DEFAULT '', \"DescriptionVi\" text NOT NULL DEFAULT '', \"MappedClaims\" text NOT NULL DEFAULT '', \"SensitivityLevel\" text NOT NULL DEFAULT 'Standard', \"IsDefault\" boolean NOT NULL DEFAULT false, \"IsActive\" boolean NOT NULL DEFAULT true, \"CreatedAtUtc\" timestamp NOT NULL DEFAULT now())",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_OAuthScopes_ScopeName\" ON minisso.\"OAuthScopes\" (\"ScopeName\")",
            // Media (avatar/logo) lưu trong DB
            "CREATE TABLE IF NOT EXISTS minisso.\"MediaAssets\" (\"Id\" text PRIMARY KEY, \"OwnerType\" text NOT NULL DEFAULT '', \"OwnerId\" text NOT NULL DEFAULT '', \"ContentType\" text NOT NULL DEFAULT 'image/png', \"Base64Data\" text NOT NULL DEFAULT '', \"UpdatedAtUtc\" timestamp NOT NULL DEFAULT now())",
            "CREATE INDEX IF NOT EXISTS \"IX_MediaAssets_OwnerType_OwnerId\" ON minisso.\"MediaAssets\" (\"OwnerType\", \"OwnerId\")",
            "ALTER TABLE minisso.\"Users\" ADD COLUMN IF NOT EXISTS \"AvatarUrl\" text NULL",
            "ALTER TABLE minisso.\"OrgUnits\" ADD COLUMN IF NOT EXISTS \"LogoUrl\" text NULL",
            "ALTER TABLE minisso.\"Tenants\" ADD COLUMN IF NOT EXISTS \"LogoUrl\" text NULL",
            // Network & phân quyền
            "CREATE TABLE IF NOT EXISTS minisso.\"OrgNetworks\" (\"Id\" uuid PRIMARY KEY, \"Code\" text NOT NULL DEFAULT '', \"Name\" text NOT NULL DEFAULT '', \"Description\" text NULL, \"Status\" text NOT NULL DEFAULT 'Active', \"CreatedAtUtc\" timestamp NOT NULL DEFAULT now())",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_OrgNetworks_Code\" ON minisso.\"OrgNetworks\" (\"Code\")",
            "CREATE TABLE IF NOT EXISTS minisso.\"OrgRelationships\" (\"Id\" uuid PRIMARY KEY, \"NetworkId\" uuid NOT NULL, \"SourceOrgId\" uuid NOT NULL, \"TargetOrgId\" uuid NOT NULL, \"RelationType\" text NOT NULL DEFAULT 'PARENT_SUBSIDIARY', \"OwnershipPercent\" numeric NULL, \"EffectiveDate\" timestamp NOT NULL DEFAULT now(), \"ExpireDate\" timestamp NULL, \"Note\" text NULL)",
            "CREATE INDEX IF NOT EXISTS \"IX_OrgRelationships_NetworkId\" ON minisso.\"OrgRelationships\" (\"NetworkId\")",
            "CREATE TABLE IF NOT EXISTS minisso.\"RoleGrants\" (\"Id\" uuid PRIMARY KEY, \"Role\" text NOT NULL DEFAULT '', \"Permission\" text NOT NULL DEFAULT '', \"Scope\" text NOT NULL DEFAULT 'SELF')",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_RoleGrants_Role_Permission\" ON minisso.\"RoleGrants\" (\"Role\", \"Permission\")",
            "ALTER TABLE minisso.\"Users\" ADD COLUMN IF NOT EXISTS \"NetworkId\" uuid NULL",
            "ALTER TABLE minisso.\"OrgUnits\" ADD COLUMN IF NOT EXISTS \"NetworkId\" uuid NULL",
            "ALTER TABLE minisso.\"OrgUnits\" ADD COLUMN IF NOT EXISTS \"LegalName\" text NULL",
            "ALTER TABLE minisso.\"OrgUnits\" ADD COLUMN IF NOT EXISTS \"Phone\" text NULL",
            "ALTER TABLE minisso.\"OrgUnits\" ADD COLUMN IF NOT EXISTS \"Email\" text NULL",
            "ALTER TABLE minisso.\"OrgUnits\" ADD COLUMN IF NOT EXISTS \"Website\" text NULL",
            "ALTER TABLE minisso.\"OrgUnits\" ADD COLUMN IF NOT EXISTS \"RepresentativeName\" text NULL",
            "ALTER TABLE minisso.\"OrgUnits\" ADD COLUMN IF NOT EXISTS \"OrgType\" text NULL",
            // Nền tảng DB-driven: Đa ngôn ngữ, Cấu hình hệ thống, Thông báo toàn hệ
            "CREATE TABLE IF NOT EXISTS minisso.\"I18nEntries\" (\"Id\" uuid PRIMARY KEY, \"LangCode\" text NOT NULL DEFAULT 'vi', \"Namespace\" text NOT NULL DEFAULT 'common', \"Key\" text NOT NULL DEFAULT '', \"Value\" text NOT NULL DEFAULT '', \"UpdatedAtUtc\" timestamp NOT NULL DEFAULT now(), \"UpdatedBy\" text NULL)",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_I18nEntries_Lang_Ns_Key\" ON minisso.\"I18nEntries\" (\"LangCode\", \"Namespace\", \"Key\")",
            "CREATE TABLE IF NOT EXISTS minisso.\"SystemSettings\" (\"Id\" uuid PRIMARY KEY, \"GroupCode\" text NOT NULL DEFAULT 'branding', \"SettingKey\" text NOT NULL DEFAULT '', \"SettingValue\" text NOT NULL DEFAULT '', \"Description\" text NOT NULL DEFAULT '', \"IsPublic\" boolean NOT NULL DEFAULT true, \"UpdatedAtUtc\" timestamp NOT NULL DEFAULT now(), \"UpdatedBy\" text NULL)",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_SystemSettings_SettingKey\" ON minisso.\"SystemSettings\" (\"SettingKey\")",
            "CREATE TABLE IF NOT EXISTS minisso.\"SystemNotifications\" (\"Id\" uuid PRIMARY KEY, \"Title\" text NOT NULL DEFAULT '', \"Body\" text NOT NULL DEFAULT '', \"Level\" text NOT NULL DEFAULT 'info', \"Href\" text NOT NULL DEFAULT '/portal', \"TargetApps\" text NOT NULL DEFAULT '*', \"IsActive\" boolean NOT NULL DEFAULT true, \"CreatedAtUtc\" timestamp NOT NULL DEFAULT now(), \"ExpiresAtUtc\" timestamp NULL, \"CreatedBy\" text NULL)",
            "CREATE INDEX IF NOT EXISTS \"IX_SystemNotifications_Active\" ON minisso.\"SystemNotifications\" (\"IsActive\", \"CreatedAtUtc\")"
        };

        await ExecuteDdlStatementsAsync(db, statements, ct);
    }

    private static async Task EnsureSqliteSchemaAsync(AppDbContext db, CancellationToken ct)
    {
        await EnsureSqliteColumnsAsync(db, "Users", new (string, string)[] { ("Phone", "TEXT NULL"), ("OrgUnitId", "TEXT NULL"), ("JobTitle", "TEXT NULL"), ("EmployeeCode", "TEXT NULL") }, ct);
        await EnsureSqliteColumnsAsync(db, "Clients", new (string, string)[] { ("OwnerTenantCode", "TEXT NULL"), ("AccessTokenTtlMinutes", "INTEGER NOT NULL DEFAULT 15") }, ct);
        await EnsureSqliteColumnsAsync(db, "UserSessions", new (string, string)[] { ("DeviceOsBrowser", "TEXT NULL"), ("GeoLocation", "TEXT NULL"), ("MfaVerified", "INTEGER NOT NULL DEFAULT 0") }, ct);

        var createStmts = new[]
        {
            "CREATE TABLE IF NOT EXISTS \"OrgUnits\" (\"Id\" TEXT PRIMARY KEY, \"Code\" TEXT NOT NULL DEFAULT '', \"Name\" TEXT NOT NULL DEFAULT '', \"ShortName\" TEXT NULL, \"ParentId\" TEXT NULL, \"OrgLevel\" INTEGER NOT NULL DEFAULT 1, \"Classification\" TEXT NOT NULL DEFAULT 'STANDARD', \"LifecycleState\" TEXT NOT NULL DEFAULT 'Active', \"OfficeGroup\" TEXT NULL, \"CostCenterCode\" TEXT NULL, \"TaxCode\" TEXT NULL, \"Address\" TEXT NULL, \"HeadUserId\" TEXT NULL, \"HeadName\" TEXT NULL, \"HeadJobTitle\" TEXT NULL, \"HeadState\" TEXT NOT NULL DEFAULT 'Vacant', \"SeatCount\" INTEGER NOT NULL DEFAULT 0, \"EffectiveDate\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, \"DissolvedDate\" TEXT NULL)",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_OrgUnits_Code\" ON \"OrgUnits\" (\"Code\")",
            "CREATE TABLE IF NOT EXISTS \"OrgUnitHistories\" (\"Id\" TEXT PRIMARY KEY, \"OrgUnitId\" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000', \"VersionNo\" INTEGER NOT NULL DEFAULT 1, \"ChangeType\" TEXT NOT NULL DEFAULT 'ESTABLISH', \"DecisionNo\" TEXT NULL, \"EffectiveDate\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, \"ExpireDate\" TEXT NULL, \"Code\" TEXT NOT NULL DEFAULT '', \"Name\" TEXT NOT NULL DEFAULT '', \"ShortName\" TEXT NULL, \"ParentId\" TEXT NULL, \"OrgLevel\" INTEGER NOT NULL DEFAULT 1, \"Classification\" TEXT NOT NULL DEFAULT 'STANDARD', \"HeadUserId\" TEXT NULL, \"HeadName\" TEXT NULL, \"HeadJobTitle\" TEXT NULL, \"HeadState\" TEXT NOT NULL DEFAULT 'Vacant', \"CostCenterCode\" TEXT NULL, \"SeatCount\" INTEGER NOT NULL DEFAULT 0, \"LifecycleState\" TEXT NOT NULL DEFAULT 'Active', \"Reason\" TEXT NULL, \"DiffSummary\" TEXT NULL, \"ChangedBy\" TEXT NULL, \"ChangedAt\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
            "CREATE INDEX IF NOT EXISTS \"IX_OrgUnitHistories_OrgUnitId_VersionNo\" ON \"OrgUnitHistories\" (\"OrgUnitId\", \"VersionNo\")",
            "CREATE TABLE IF NOT EXISTS \"UserConsents\" (\"Id\" TEXT PRIMARY KEY, \"UserId\" TEXT NULL, \"Email\" TEXT NOT NULL DEFAULT '', \"FullName\" TEXT NOT NULL DEFAULT '', \"Phone\" TEXT NULL, \"Role\" TEXT NULL, \"SystemCode\" TEXT NOT NULL DEFAULT 'MiniSSO', \"ConsentProfileAndLogin\" INTEGER NOT NULL DEFAULT 0, \"ConsentPreferencesAndAiHistory\" INTEGER NOT NULL DEFAULT 0, \"PolicyVersion\" TEXT NOT NULL DEFAULT '2026.1', \"AcceptedAtUtc\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, \"IpAddress\" TEXT NULL, \"UserAgent\" TEXT NULL, \"RevokedAtUtc\" TEXT NULL)",
            "CREATE INDEX IF NOT EXISTS \"IX_UserConsents_UserId\" ON \"UserConsents\" (\"UserId\")",
            "CREATE INDEX IF NOT EXISTS \"IX_UserConsents_Email\" ON \"UserConsents\" (\"Email\")",
            "CREATE TABLE IF NOT EXISTS \"UserMfaSettings\" (\"Id\" TEXT PRIMARY KEY, \"UserId\" TEXT NOT NULL, \"IsEnabled\" INTEGER NOT NULL DEFAULT 0, \"TotpSecretBase32\" TEXT NOT NULL DEFAULT '', \"FriendlyName\" TEXT NOT NULL DEFAULT 'Authenticator App', \"EnrolledAtUtc\" TEXT NULL, \"LastVerifiedAtUtc\" TEXT NULL, \"CreatedAtUtc\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_UserMfaSettings_UserId\" ON \"UserMfaSettings\" (\"UserId\")",
            "CREATE TABLE IF NOT EXISTS \"UserRecoveryCodes\" (\"Id\" TEXT PRIMARY KEY, \"UserId\" TEXT NOT NULL, \"CodeHash\" TEXT NOT NULL DEFAULT '', \"CodePrefix\" TEXT NOT NULL DEFAULT '', \"IsUsed\" INTEGER NOT NULL DEFAULT 0, \"UsedAtUtc\" TEXT NULL, \"CreatedAtUtc\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
            "CREATE TABLE IF NOT EXISTS \"PersonalApiTokens\" (\"Id\" TEXT PRIMARY KEY, \"UserId\" TEXT NOT NULL, \"UserEmail\" TEXT NOT NULL DEFAULT '', \"TokenName\" TEXT NOT NULL DEFAULT '', \"TokenPrefix\" TEXT NOT NULL DEFAULT '', \"TokenHash\" TEXT NOT NULL DEFAULT '', \"Scopes\" TEXT NOT NULL DEFAULT 'openid profile email', \"CreatedAtUtc\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, \"ExpiresAtUtc\" TEXT NULL, \"LastUsedAtUtc\" TEXT NULL, \"RevokedAtUtc\" TEXT NULL, \"IsActive\" INTEGER NOT NULL DEFAULT 1)",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_PersonalApiTokens_TokenHash\" ON \"PersonalApiTokens\" (\"TokenHash\")",
            "CREATE TABLE IF NOT EXISTS \"Tenants\" (\"Id\" TEXT PRIMARY KEY, \"TenantCode\" TEXT NOT NULL, \"Name\" TEXT NOT NULL DEFAULT '', \"TaxCode\" TEXT NULL, \"TenantType\" TEXT NOT NULL DEFAULT 'Enterprise', \"AllowedDomains\" TEXT NOT NULL DEFAULT '', \"DefaultRole\" TEXT NOT NULL DEFAULT 'User', \"IsActive\" INTEGER NOT NULL DEFAULT 1, \"CreatedAtUtc\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_Tenants_TenantCode\" ON \"Tenants\" (\"TenantCode\")",
            "CREATE TABLE IF NOT EXISTS \"OAuthScopes\" (\"Id\" TEXT PRIMARY KEY, \"ScopeName\" TEXT NOT NULL, \"DisplayNameVi\" TEXT NOT NULL DEFAULT '', \"DescriptionVi\" TEXT NOT NULL DEFAULT '', \"MappedClaims\" TEXT NOT NULL DEFAULT '', \"SensitivityLevel\" TEXT NOT NULL DEFAULT 'Standard', \"IsDefault\" INTEGER NOT NULL DEFAULT 0, \"IsActive\" INTEGER NOT NULL DEFAULT 1, \"CreatedAtUtc\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_OAuthScopes_ScopeName\" ON \"OAuthScopes\" (\"ScopeName\")"
        };
        await ExecuteDdlStatementsAsync(db, createStmts, ct);
        await ExecuteDdlStatementsAsync(db, new[]
        {
            "CREATE TABLE IF NOT EXISTS \"MediaAssets\" (\"Id\" TEXT PRIMARY KEY, \"OwnerType\" TEXT NOT NULL DEFAULT '', \"OwnerId\" TEXT NOT NULL DEFAULT '', \"ContentType\" TEXT NOT NULL DEFAULT 'image/png', \"Base64Data\" TEXT NOT NULL DEFAULT '', \"UpdatedAtUtc\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
            "CREATE INDEX IF NOT EXISTS \"IX_MediaAssets_OwnerType_OwnerId\" ON \"MediaAssets\" (\"OwnerType\", \"OwnerId\")"
        }, ct);
        await EnsureSqliteColumnsAsync(db, "Users", new (string, string)[] { ("AvatarUrl", "TEXT NULL") }, ct);
        await EnsureSqliteColumnsAsync(db, "OrgUnits", new (string, string)[] { ("LogoUrl", "TEXT NULL") }, ct);
        await EnsureSqliteColumnsAsync(db, "Tenants", new (string, string)[] { ("LogoUrl", "TEXT NULL") }, ct);
        await ExecuteDdlStatementsAsync(db, new[]
        {
            "CREATE TABLE IF NOT EXISTS \"OrgNetworks\" (\"Id\" TEXT PRIMARY KEY, \"Code\" TEXT NOT NULL DEFAULT '', \"Name\" TEXT NOT NULL DEFAULT '', \"Description\" TEXT NULL, \"Status\" TEXT NOT NULL DEFAULT 'Active', \"CreatedAtUtc\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_OrgNetworks_Code\" ON \"OrgNetworks\" (\"Code\")",
            "CREATE TABLE IF NOT EXISTS \"OrgRelationships\" (\"Id\" TEXT PRIMARY KEY, \"NetworkId\" TEXT NOT NULL, \"SourceOrgId\" TEXT NOT NULL, \"TargetOrgId\" TEXT NOT NULL, \"RelationType\" TEXT NOT NULL DEFAULT 'PARENT_SUBSIDIARY', \"OwnershipPercent\" TEXT NULL, \"EffectiveDate\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, \"ExpireDate\" TEXT NULL, \"Note\" TEXT NULL)",
            "CREATE INDEX IF NOT EXISTS \"IX_OrgRelationships_NetworkId\" ON \"OrgRelationships\" (\"NetworkId\")",
            "CREATE TABLE IF NOT EXISTS \"RoleGrants\" (\"Id\" TEXT PRIMARY KEY, \"Role\" TEXT NOT NULL DEFAULT '', \"Permission\" TEXT NOT NULL DEFAULT '', \"Scope\" TEXT NOT NULL DEFAULT 'SELF')",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_RoleGrants_Role_Permission\" ON \"RoleGrants\" (\"Role\", \"Permission\")"
        }, ct);
        await EnsureSqliteColumnsAsync(db, "Users", new (string, string)[] { ("NetworkId", "TEXT NULL") }, ct);
        await EnsureSqliteColumnsAsync(db, "OrgUnits", new (string, string)[] { ("NetworkId", "TEXT NULL"), ("LegalName", "TEXT NULL"), ("Phone", "TEXT NULL"), ("Email", "TEXT NULL"), ("Website", "TEXT NULL"), ("RepresentativeName", "TEXT NULL"), ("OrgType", "TEXT NULL") }, ct);
        await ExecuteDdlStatementsAsync(db, new[]
        {
            "CREATE TABLE IF NOT EXISTS \"I18nEntries\" (\"Id\" TEXT PRIMARY KEY, \"LangCode\" TEXT NOT NULL DEFAULT 'vi', \"Namespace\" TEXT NOT NULL DEFAULT 'common', \"Key\" TEXT NOT NULL DEFAULT '', \"Value\" TEXT NOT NULL DEFAULT '', \"UpdatedAtUtc\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, \"UpdatedBy\" TEXT NULL)",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_I18nEntries_Lang_Ns_Key\" ON \"I18nEntries\" (\"LangCode\", \"Namespace\", \"Key\")",
            "CREATE TABLE IF NOT EXISTS \"SystemSettings\" (\"Id\" TEXT PRIMARY KEY, \"GroupCode\" TEXT NOT NULL DEFAULT 'branding', \"SettingKey\" TEXT NOT NULL DEFAULT '', \"SettingValue\" TEXT NOT NULL DEFAULT '', \"Description\" TEXT NOT NULL DEFAULT '', \"IsPublic\" INTEGER NOT NULL DEFAULT 1, \"UpdatedAtUtc\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, \"UpdatedBy\" TEXT NULL)",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_SystemSettings_SettingKey\" ON \"SystemSettings\" (\"SettingKey\")",
            "CREATE TABLE IF NOT EXISTS \"SystemNotifications\" (\"Id\" TEXT PRIMARY KEY, \"Title\" TEXT NOT NULL DEFAULT '', \"Body\" TEXT NOT NULL DEFAULT '', \"Level\" TEXT NOT NULL DEFAULT 'info', \"Href\" TEXT NOT NULL DEFAULT '/portal', \"TargetApps\" TEXT NOT NULL DEFAULT '*', \"IsActive\" INTEGER NOT NULL DEFAULT 1, \"CreatedAtUtc\" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, \"ExpiresAtUtc\" TEXT NULL, \"CreatedBy\" TEXT NULL)",
            "CREATE INDEX IF NOT EXISTS \"IX_SystemNotifications_Active\" ON \"SystemNotifications\" (\"IsActive\", \"CreatedAtUtc\")"
        }, ct);
    }

    private static async Task SeedPlatformConfigAsync(AppDbContext db, CancellationToken ct)
    {
        if (!await db.SystemSettings.AnyAsync(ct))
        {
            db.SystemSettings.AddRange(
                new SystemSetting { GroupCode = "branding", SettingKey = "branding.company_name", SettingValue = "VinaCore Group", Description = "Tên tập đoàn / thương hiệu hiển thị trên Topbar & App Rail", IsPublic = true },
                new SystemSetting { GroupCode = "branding", SettingKey = "branding.tagline", SettingValue = "Hệ sinh thái Doanh nghiệp 39 Ứng dụng", Description = "Khẩu hiệu hiển thị dưới tên hệ thống", IsPublic = true },
                new SystemSetting { GroupCode = "branding", SettingKey = "branding.logo_url", SettingValue = "/api/v1/media/branding", Description = "Đường dẫn logo công ty dùng chung", IsPublic = true },
                new SystemSetting { GroupCode = "urls", SettingKey = "urls.sso_base", SettingValue = Environment.GetEnvironmentVariable("PUBLIC_BASE_URL") ?? "", Description = "Địa chỉ máy chủ MiniSSO tập trung", IsPublic = true },
                new SystemSetting { GroupCode = "urls", SettingKey = "urls.edge_gateway", SettingValue = Environment.GetEnvironmentVariable("EDGE_GATEWAY_URL") ?? "", Description = "Địa chỉ Cloudflare Edge Gateway (R2 Media + AI + Proxy)", IsPublic = true },
                new SystemSetting { GroupCode = "i18n", SettingKey = "i18n.default_lang", SettingValue = "vi", Description = "Ngôn ngữ mặc định (vi hoặc en)", IsPublic = true },
                new SystemSetting { GroupCode = "i18n", SettingKey = "i18n.supported_langs", SettingValue = "vi,en", Description = "Danh sách mã ngôn ngữ đang bật", IsPublic = true },
                new SystemSetting { GroupCode = "consent", SettingKey = "consent.policy_version", SettingValue = "2026.1", Description = "Phiên bản chính sách bảo vệ dữ liệu cá nhân NĐ 13/2023", IsPublic = true },
                new SystemSetting { GroupCode = "consent", SettingKey = "consent.tier1_vi", SettingValue = "Tôi đồng ý cho hệ thống lưu trữ Họ tên, Email, SĐT, Vai trò và phiên đăng nhập theo Nghị định 13/2023/NĐ-CP.", Description = "Nội dung đồng thuận Mức 1 (Tiếng Việt)", IsPublic = true },
                new SystemSetting { GroupCode = "consent", SettingKey = "consent.tier1_en", SettingValue = "I agree to store my profile and session data for SSO authentication under Decree 13/2023/ND-CP.", Description = "Tier 1 Consent text (English)", IsPublic = true }
            );
            await db.SaveChangesAsync(ct);
        }

        // Xóa các thông báo mẫu tự bịa trước đây (bảng SystemNotifications chỉ chứa thông báo thật do Admin tạo)
        var fakeTitles = new[]
        {
            "Đồng bộ định danh MiniSSO tập trung",
            "Nền tảng Đa ngôn ngữ (VI/EN) & Cấu hình DB đã sẵn sàng"
        };
        var fakeNotifs = await db.SystemNotifications.Where(n => fakeTitles.Contains(n.Title)).ToListAsync(ct);
        if (fakeNotifs.Count > 0)
        {
            db.SystemNotifications.RemoveRange(fakeNotifs);
            await db.SaveChangesAsync(ct);
        }

        // UPSERT: chỉ chèn các key còn thiếu (không ghi đè bản dịch Admin đã chỉnh) → DB đang chạy tự nhận đủ key mới.
        {
            var pairs = new (string Ns, string Key, string Vi, string En)[]
            {
                ("menu", "menu.tier1", "Bước 1 · Tổ chức & Tài khoản", "Step 1 · Organization & Accounts"),
                ("menu", "menu.org_chart", "Sơ đồ Tổ chức & Đa Mạng lưới", "Org Chart & Multi-Network"),
                ("menu", "menu.rbac", "Cấu hình Phân quyền", "RBAC & Permissions"),
                ("menu", "menu.overview", "Tổng quan", "Overview"),
                ("menu", "menu.clients", "Ứng dụng kết nối & Tenant OIDC", "Connected Apps & OIDC Tenants"),
                ("menu", "menu.users", "Người dùng & Đồng thuận NĐ 13", "Users & Privacy Consent"),
                ("menu", "menu.consents", "Nhật ký NĐ 13/2023", "Consent Audit Log"),
                ("menu", "menu.tier2", "Bước 2 · Đăng nhập & Cổng ứng dụng", "Step 2 · SSO & App Portal"),
                ("menu", "menu.identity_hub", "Xác thực SSO, Bảo mật 2 lớp & Khóa truy cập", "SSO Auth, 2FA & API Tokens"),
                ("menu", "menu.privacy", "Quyền riêng tư NĐ 13/2023", "Privacy Center"),
                ("menu", "menu.portal", "Cổng Ứng dụng (39 App)", "App Portal (39 Apps)"),
                ("menu", "menu.customer_portal", "Cổng Khách hàng", "Customer Portal"),
                ("menu", "menu.tier3", "Bước 3 · Giám sát & An ninh", "Step 3 · Security & Sessions"),
                ("menu", "menu.security", "Phiên, Thu hồi Token & Bảo mật", "Sessions & Token Revocation"),
                ("menu", "menu.tier4", "Bước 4 · Bản quyền, Cấu hình & Báo cáo", "Step 4 · Licensing, Config & BI"),
                ("menu", "menu.licenses", "Bản quyền sử dụng & Hạn mức người dùng", "SaaS Licenses & Seat Quotas"),
                ("menu", "menu.oidc", "Báo cáo & Giám sát kết nối", "Connection Reports & Telemetry"),
                ("menu", "menu.system_config", "Cấu hình Hệ thống & Đa ngôn ngữ", "System Config & i18n (VI/EN)"),
                ("common", "common.app_title", "MiniSSO · Quản trị Định danh & Tổ chức", "MiniSSO · Identity & Organization Hub"),
                ("common", "common.filter_menu", "Lọc nhanh menu...", "Quick filter menu..."),
                ("common", "common.logout", "Đăng xuất", "Sign out"),
                ("common", "common.login", "Đăng nhập", "Sign in"),
                ("common", "common.save", "Lưu thay đổi", "Save changes"),
                ("common", "common.cancel", "Hủy", "Cancel"),
                ("common", "common.add", "Thêm mới", "Add new"),
                ("common", "common.delete", "Xóa", "Delete"),
                ("common", "common.search", "Tìm kiếm...", "Search..."),
                ("common", "common.export_excel", "Xuất Excel (.xlsx)", "Export Excel (.xlsx)"),
                ("common", "common.export_pdf", "In / Tải PDF", "Print / Download PDF"),
                ("portal", "portal.title", "VinaCore Cloud · Cổng Ứng dụng Tập trung", "VinaCore Cloud · Central App Portal"),
                ("portal", "portal.subtitle", "Điều hướng một cửa toàn bộ hệ sinh thái ứng dụng quản trị doanh nghiệp & định danh SSO", "One-stop navigation across all enterprise apps & centralized SSO"),
                ("portal", "portal.check_all", "Kiểm tra toàn hệ thống", "Check all services"),
                ("portal", "portal.open_app", "Mở ứng dụng ↗", "Open app ↗"),
                ("portal", "portal.edit_url", "Sửa URL", "Edit URL"),
                ("settings", "settings.title", "Quản trị Cấu hình Tập trung & Đa ngôn ngữ (DB)", "Central Platform Configuration & i18n (DB)"),
                ("settings", "settings.subtitle", "Quản lý từ điển VI/EN, thương hiệu, URL hệ thống và thông báo đẩy tới toàn bộ 39 ứng dụng mà không cần sửa code.", "Manage VI/EN dictionary, branding, system URLs, and fleet-wide announcements directly from DB without code changes."),
                ("settings", "settings.tab_i18n", "Từ điển Đa ngôn ngữ (VI / EN)", "Multi-Language Dictionary (VI / EN)"),
                ("settings", "settings.tab_config", "Cấu hình Hệ thống & Thương hiệu", "System Settings & Branding"),
                ("settings", "settings.tab_notifs", "Thông báo Toàn Hệ thống (39 App)", "Fleet-Wide Announcements (39 Apps)"),
                ("invoice", "invoice.title", "HÓA ĐƠN GIÁ TRỊ GIA TĂNG", "VALUE ADDED TAX INVOICE"),
                ("invoice", "invoice.serial", "Ký hiệu", "Serial"),
                ("invoice", "invoice.number", "Số hóa đơn", "Invoice No."),
                ("invoice", "invoice.date", "Ngày lập", "Issue Date"),
                ("invoice", "invoice.seller", "Đơn vị bán hàng", "Seller"),
                ("invoice", "invoice.buyer", "Đơn vị mua hàng", "Buyer"),
                ("invoice", "invoice.tax_code", "Mã số thuế", "Tax Code"),
                ("invoice", "invoice.address", "Địa chỉ", "Address"),
                ("invoice", "invoice.payment_method", "Hình thức thanh toán", "Payment Method"),
                ("invoice", "invoice.col_no", "STT", "No."),
                ("invoice", "invoice.col_item", "Tên hàng hóa, dịch vụ", "Description of Goods / Services"),
                ("invoice", "invoice.col_unit", "ĐVT", "Unit"),
                ("invoice", "invoice.col_qty", "Số lượng", "Qty"),
                ("invoice", "invoice.col_price", "Đơn giá", "Unit Price"),
                ("invoice", "invoice.col_amount", "Thành tiền", "Amount"),
                ("invoice", "invoice.subtotal", "Cộng tiền hàng", "Subtotal"),
                ("invoice", "invoice.vat", "Tiền thuế GTGT", "VAT Amount"),
                ("invoice", "invoice.grand_total", "Tổng cộng tiền thanh toán", "Grand Total"),
                ("invoice", "invoice.in_words", "Số tiền viết bằng chữ", "Amount in words"),
                ("invoice", "invoice.buyer_sign", "Người mua hàng", "Buyer Signature"),
                ("invoice", "invoice.seller_sign", "Người bán hàng", "Seller Signature"),
                ("invoice", "invoice.signed_note", "Hóa đơn điện tử đã được ký số", "Digitally signed e-invoice"),
                // ===== common.* bổ sung =====
                ("common", "common.close", "Đóng", "Close"),
                ("common", "common.loading", "Đang tải…", "Loading…"),
                ("common", "common.saving", "Đang lưu...", "Saving..."),
                ("common", "common.edit", "Sửa", "Edit"),
                ("common", "common.filter", "Lọc", "Filter"),
                ("common", "common.actions", "Thao tác", "Actions"),
                ("common", "common.no_data", "Không có dữ liệu.", "No data."),
                ("common", "common.detail", "Chi tiết", "Details"),
                ("common", "common.apps", "Ứng dụng", "Apps"),
                ("common", "common.status", "Trạng thái", "Status"),
                ("common", "common.confirm", "Xác nhận", "Confirm"),
                ("common", "common.back", "Quay lại", "Back"),
                // ===== dashboard.* =====
                ("dashboard", "dashboard.title", "Tổng quan hệ thống", "System Overview"),
                ("dashboard", "dashboard.subtitle", "Số liệu định danh, ứng dụng và phiên đăng nhập theo thời gian thực", "Real-time identity, application and session metrics"),
                ("dashboard", "dashboard.users", "Người dùng", "Users"),
                ("dashboard", "dashboard.apps", "Ứng dụng kết nối", "Connected apps"),
                ("dashboard", "dashboard.sessions", "Phiên hoạt động", "Active sessions"),
                ("dashboard", "dashboard.alerts", "Cảnh báo bảo mật", "Security alerts"),
                // ===== portal.* bổ sung =====
                ("portal", "portal.search_app", "Tìm ứng dụng...", "Search apps..."),
                ("portal", "portal.status_online", "Hoạt động", "Online"),
                ("portal", "portal.status_offline", "Không phản hồi", "Offline"),
                // ===== org.* – sơ đồ tổ chức =====
                ("org", "org.title", "Sơ đồ Tổ chức & Lịch sử", "Org Chart & History"),
                ("org", "org.add_unit", "Thêm đơn vị", "Add unit"),
                ("org", "org.zoom_out", "Thu nhỏ", "Zoom out"),
                ("org", "org.zoom_in", "Phóng to", "Zoom in"),
                ("org", "org.reset", "Đặt lại", "Reset"),
                ("org", "org.print", "In sơ đồ", "Print chart"),
                ("org", "org.filters", "Bộ lọc", "Filters"),
                ("org", "org.collapse", "Thu gọn", "Collapse"),
                ("org", "org.as_of", "Ngày xem (asOfDate)", "As-of date"),
                ("org", "org.timeline", "Tua thời gian", "Time travel"),
                ("org", "org.today", "Hôm nay", "Today"),
                ("org", "org.days_ago", "{n} ngày trước", "{n} days ago"),
                ("org", "org.days_ahead", "{n} ngày tới (kế hoạch)", "{n} days ahead (planned)"),
                ("org", "org.back_today", "Về hôm nay", "Back to today"),
                ("org", "org.show_planned", "Hiện cơ cấu kế hoạch", "Show planned structure"),
                ("org", "org.show_dissolved", "Hiện đơn vị đã giải thể", "Show dissolved units"),
                ("org", "org.search_unit", "Tìm đơn vị", "Find unit"),
                ("org", "org.search_ph", "Tên hoặc mã đơn vị...", "Unit name or code..."),
                ("org", "org.no_match", "Không có đơn vị phù hợp.", "No matching units."),
                ("org", "org.loading_chart", "Đang tải sơ đồ...", "Loading chart..."),
                ("org", "org.no_units_at", "Không có đơn vị nào tại ngày {date}.", "No units on {date}."),
                ("org", "org.dblclick_hint", "Nhấp đúp để xem chi tiết", "Double-click for details"),
                ("org", "org.plan", "Kế hoạch", "Planned"),
                ("org", "org.dissolved", "Đã giải thể", "Dissolved"),
                ("org", "org.tax_short", "MST", "Tax ID"),
                ("org", "org.no_head", "Chưa có trưởng đơn vị", "No unit head"),
                ("org", "org.no_members", "Chưa có thành viên", "No members"),
                ("org", "org.seats", "Định biên", "Headcount"),
                ("org", "org.positions", "vị trí", "positions"),
                ("org", "org.menu_actions", "Thao tác đơn vị", "Unit actions"),
                ("org", "org.m_detail", "Xem chi tiết tổ chức", "View organization details"),
                ("org", "org.m_copy", "Sao chép mã", "Copy code"),
                ("org", "org.m_history", "Xem lịch sử thay đổi", "View change history"),
                ("org", "org.m_users", "Quản lý User đơn vị", "Manage unit users"),
                ("org", "org.m_edit", "Sửa & ghi quyết định", "Edit & record decision"),
                ("org", "org.m_add_child", "Thêm đơn vị con", "Add child unit"),
                ("org", "org.m_dissolve", "Giải thể", "Dissolve"),
                ("org", "org.copied", "Đã sao chép mã {code}", "Copied code {code}"),
                ("org", "org.msg_added", "Đã thêm đơn vị và ghi lịch sử v1 (Thành lập).", "Unit added and history v1 (Established) recorded."),
                ("org", "org.msg_updated", "Đã cập nhật đơn vị và ghi phiên bản lịch sử mới.", "Unit updated and a new history version recorded."),
                ("org", "org.msg_dissolved", "Đã giải thể đơn vị.", "Unit dissolved."),
                ("org", "org.msg_user_removed", "Đã gỡ user khỏi đơn vị.", "User removed from unit."),
                ("org", "org.msg_user_assigned", "Đã gán user vào đơn vị.", "User assigned to unit."),
                ("org", "org.form_add_title", "Thêm đơn vị tổ chức", "Add organization unit"),
                ("org", "org.form_edit_title", "Quyết định thay đổi cơ cấu: {name}", "Structure change decision: {name}"),
                ("org", "org.save_history", "Lưu & ghi lịch sử", "Save & record history"),
                ("org", "org.dissolve_title", "Giải thể đơn vị: {name}", "Dissolve unit: {name}"),
                ("org", "org.dissolve_note", "Thành viên của đơn vị sẽ được chuyển về trạng thái chưa gán đơn vị.", "Members of this unit will become unassigned."),
                ("org", "org.dissolve_date", "Ngày hiệu lực giải thể", "Dissolution effective date"),
                ("org", "org.dissolve_reason", "Lý do", "Reason"),
                ("org", "org.dissolve_confirm", "Xác nhận giải thể", "Confirm dissolution"),
                ("org", "org.hist_title", "Lịch sử thay đổi: {name}", "Change history: {name}"),
                ("org", "org.hist_empty", "Chưa có lịch sử.", "No history yet."),
                ("org", "org.hist_effective", "Hiệu lực", "Effective"),
                ("org", "org.hist_current", "hiện tại", "present"),
                ("org", "org.hist_reason", "Lý do", "Reason"),
                ("org", "org.diff_field", "Trường", "Field"),
                ("org", "org.diff_before", "Trước", "Before"),
                ("org", "org.diff_after", "Sau", "After"),
                ("org", "org.users_title", "User đơn vị: {name}", "Unit users: {name}"),
                ("org", "org.users_empty", "Đơn vị chưa có thành viên.", "This unit has no members."),
                ("org", "org.remove", "Gỡ", "Remove"),
                ("org", "org.assign", "Gán", "Assign"),
                ("org", "org.from", "từ", "from"),
                ("org", "org.pick_user", "— Gán / điều chuyển user về đơn vị này —", "— Assign / transfer a user to this unit —"),
                ("org", "org.pick_user_aria", "Chọn user để gán", "Select user to assign"),
                ("org", "org.type.TapDoan", "Tập đoàn / Công ty mẹ", "Group / Parent company"),
                ("org", "org.type.CongTyCon", "Công ty con", "Subsidiary"),
                ("org", "org.type.ChiNhanh", "Chi nhánh", "Branch"),
                ("org", "org.type.DaiLy", "Đại lý / Đối tác", "Agent / Partner"),
                ("org", "org.type.PhongBan", "Phòng ban / Khối", "Department / Division"),
                ("org", "org.head_state.Stable", "Đương nhiệm", "Incumbent"),
                ("org", "org.head_state.Concurrent", "Kiêm nhiệm", "Concurrent"),
                ("org", "org.head_state.Interim", "Tạm quyền", "Interim"),
                ("org", "org.head_state.Vacant", "Khuyết", "Vacant"),
                ("org", "org.change.ESTABLISH", "Thành lập", "Established"),
                ("org", "org.change.RENAME", "Đổi tên", "Renamed"),
                ("org", "org.change.REPARENT", "Đổi cấp trên", "Re-parented"),
                ("org", "org.change.CHANGE_HEAD", "Đổi trưởng đơn vị", "Head changed"),
                ("org", "org.change.UPDATE_INFO", "Cập nhật thông tin", "Info updated"),
                ("org", "org.change.MERGE", "Sáp nhập", "Merged"),
                ("org", "org.change.DISSOLVE", "Giải thể", "Dissolved"),
                ("org", "org.lifecycle.Active", "Đang hoạt động", "Active"),
                ("org", "org.lifecycle.Scheduled", "Sắp hiệu lực", "Scheduled"),
                ("org", "org.lifecycle.Dissolved", "Đã giải thể", "Dissolved"),
                ("org", "org.rel.PARENT_SUBSIDIARY", "Công ty mẹ - con", "Parent - subsidiary"),
                ("org", "org.rel.DISTRIBUTOR", "Đại lý phân phối", "Distributor"),
                ("org", "org.rel.JOINT_VENTURE", "Liên doanh", "Joint venture"),
                // ===== org.f.* – nhãn form =====
                ("org", "org.f.logo", "Logo đơn vị", "Unit logo"),
                ("org", "org.f.org_logo", "Logo tổ chức", "Organization logo"),
                ("org", "org.f.code", "Mã đơn vị", "Unit code"),
                ("org", "org.f.name", "Tên đơn vị", "Unit name"),
                ("org", "org.f.legal_name", "Tên pháp nhân", "Legal name"),
                ("org", "org.f.legal_name_full", "Tên pháp nhân (đầy đủ)", "Legal name (full)"),
                ("org", "org.f.legal_name_ph", "Công ty Cổ phần...", "Joint Stock Company..."),
                ("org", "org.f.short_name", "Tên viết tắt", "Short name"),
                ("org", "org.f.org_type", "Loại hình tổ chức", "Organization type"),
                ("org", "org.f.network", "Mạng lưới tổ chức", "Organization network"),
                ("org", "org.f.network_short", "Mạng lưới", "Network"),
                ("org", "org.f.network_pick", "— Chọn mạng lưới —", "— Select network —"),
                ("org", "org.f.tax_code", "Mã số thuế (MST)", "Tax code (Tax ID)"),
                ("org", "org.f.tax_code_short", "Mã số thuế", "Tax code"),
                ("org", "org.f.representative", "Người đại diện pháp luật", "Legal representative"),
                ("org", "org.f.representative_ph", "Họ tên đại diện PL", "Representative full name"),
                ("org", "org.f.phone", "Số điện thoại", "Phone number"),
                ("org", "org.f.email", "Email liên hệ", "Contact email"),
                ("org", "org.f.website", "Website", "Website"),
                ("org", "org.f.address", "Địa chỉ trụ sở", "Head office address"),
                ("org", "org.f.address_ph", "Số nhà, đường, phường/xã, tỉnh/thành phố", "Street, ward, province/city"),
                ("org", "org.f.parent", "Đơn vị cấp trên", "Parent unit"),
                ("org", "org.f.parent_none", "— Không (đơn vị gốc) —", "— None (root unit) —"),
                ("org", "org.f.parent_company", "Công ty / đơn vị cấp trên", "Parent company / unit"),
                ("org", "org.f.root_unit", "— (đơn vị gốc)", "— (root unit)"),
                ("org", "org.f.classification", "Phân loại", "Classification"),
                ("org", "org.f.cls_standard", "Đơn vị thực tế", "Actual unit"),
                ("org", "org.f.cls_plan", "Cơ cấu kế hoạch", "Planned structure"),
                ("org", "org.f.head", "Trưởng đơn vị", "Unit head"),
                ("org", "org.f.head_title", "Chức danh", "Job title"),
                ("org", "org.f.head_job_title", "Chức danh trưởng đơn vị", "Unit head job title"),
                ("org", "org.f.head_state", "Trạng thái trưởng đơn vị", "Unit head status"),
                ("org", "org.f.cost_center", "Mã trung tâm chi phí", "Cost center code"),
                ("org", "org.f.effective_date", "Ngày hiệu lực", "Effective date"),
                ("org", "org.f.decision_no", "Số quyết định", "Decision No."),
                ("org", "org.f.reason", "Lý do thay đổi", "Reason for change"),
                // ===== org.* – modal chi tiết =====
                ("org", "org.detail_title", "Chi tiết tổ chức", "Organization details"),
                ("org", "org.tab_info", "Thông tin & Logo", "Info & Logo"),
                ("org", "org.tab_rel", "Công ty con & Quan hệ liên kết", "Subsidiaries & Relationships"),
                ("org", "org.tab_staff", "Nhân sự", "Staff"),
                ("org", "org.tab_hist", "Lịch sử Tổ chức", "Organization history"),
                ("org", "org.edit_info", "Sửa thông tin tổ chức", "Edit organization info"),
                ("org", "org.default_reason", "Cập nhật hồ sơ tổ chức", "Organization profile update"),
                ("org", "org.msg_saved", "Đã lưu hồ sơ tổ chức vào DB và ghi nhận lịch sử.", "Organization profile saved and history recorded."),
                ("org", "org.msg_save_failed", "Không thể lưu hồ sơ tổ chức.", "Unable to save organization profile."),
                ("org", "org.save_profile", "Lưu hồ sơ tổ chức", "Save organization profile"),
                ("org", "org.status", "Trạng thái", "Status"),
                ("org", "org.effective_from", "Hiệu lực từ", "Effective from"),
                ("org", "org.children_title", "Công ty con / đơn vị trực thuộc", "Subsidiaries / child units"),
                ("org", "org.children_empty", "Không có đơn vị trực thuộc.", "No child units."),
                ("org", "org.col_code", "Mã", "Code"),
                ("org", "org.col_name", "Tên", "Name"),
                ("org", "org.col_type", "Loại", "Type"),
                ("org", "org.col_direction", "Chiều", "Direction"),
                ("org", "org.col_linked_org", "Tổ chức liên kết", "Linked organization"),
                ("org", "org.col_ownership", "Sở hữu", "Ownership"),
                ("org", "org.col_effective", "Hiệu lực", "Effective"),
                ("org", "org.col_fullname", "Họ tên", "Full name"),
                ("org", "org.col_email", "Email", "Email"),
                ("org", "org.col_emp_code", "Mã NV", "Employee ID"),
                ("org", "org.rel_title", "Quan hệ liên kết", "Relationships"),
                ("org", "org.rel_empty", "Chưa có quan hệ liên kết.", "No relationships yet."),
                ("org", "org.rel_type", "Loại quan hệ", "Relationship type"),
                ("org", "org.add_rel", "Thêm quan hệ", "Add relationship"),
                ("org", "org.save_rel", "Lưu quan hệ", "Save relationship"),
                ("org", "org.dir_to", "Đến →", "To →"),
                ("org", "org.dir_from", "← Từ", "← From"),
                ("org", "org.other_org", "tổ chức khác", "other organization"),
                ("org", "org.other_org_cap", "Tổ chức khác", "Other organization"),
                ("org", "org.pick", "— Chọn —", "— Select —"),
                ("org", "org.ownership_pct", "Tỷ lệ sở hữu (%)", "Ownership (%)"),
                ("org", "org.expire", "Hết hạn", "Expires"),
                ("org", "org.note", "Ghi chú", "Note"),
                ("org", "org.msg_rel_added", "Đã thêm quan hệ liên kết.", "Relationship added."),
                ("org", "org.msg_rel_updated", "Đã cập nhật quan hệ liên kết.", "Relationship updated."),
                ("org", "org.confirm_del_rel", "Xóa quan hệ liên kết này?", "Delete this relationship?"),
                ("org", "org.staff_empty", "Chưa có nhân sự trong phạm vi bạn được xem.", "No staff within your visible scope."),
                ("org", "org.user_active", "Hoạt động", "Active"),
                ("org", "org.user_locked", "Đã khóa", "Locked"),
                // ===== settings.* bổ sung =====
                ("settings", "settings.langs_enabled", "Ngôn ngữ đang bật", "Enabled languages"),
                ("settings", "settings.add_lang", "Thêm ngôn ngữ", "Add language"),
                ("settings", "settings.add_lang_ph", "Thêm mã (vd: zh, ja, ko, fr)", "Add code (e.g. zh, ja, ko, fr)"),
                ("settings", "settings.lang_code", "Mã ngôn ngữ", "Language code"),
                ("settings", "settings.filter_lang", "Lọc ngôn ngữ", "Filter language"),
                ("settings", "settings.all_langs", "Tất cả ngôn ngữ", "All languages"),
                ("settings", "settings.ns_ph", "Namespace (menu/common/invoice)", "Namespace (menu/common/invoice)"),
                ("settings", "settings.namespace", "Nhóm", "Group"),
                ("settings", "settings.key", "Khóa (Key)", "Key"),
                ("settings", "settings.key_ph", "Key (vd: invoice.title)", "Key (e.g. invoice.title)"),
                ("settings", "settings.value", "Giá trị hiển thị", "Display value"),
                ("settings", "settings.value_ph", "Nội dung hiển thị...", "Display text..."),
                ("settings", "settings.col_lang", "Ngôn ngữ", "Language"),
                ("settings", "settings.setting_key", "Khóa cấu hình", "Setting key"),
                ("settings", "settings.setting_key_ph", "Key (vd: branding.company_name)", "Key (e.g. branding.company_name)"),
                ("settings", "settings.setting_value", "Giá trị hiện tại", "Current value"),
                ("settings", "settings.setting_value_ph", "Giá trị...", "Value..."),
                ("settings", "settings.description", "Mô tả", "Description"),
                ("settings", "settings.description_ph", "Mô tả...", "Description..."),
                ("settings", "settings.col_level", "Mức", "Level"),
                ("settings", "settings.col_title", "Tiêu đề", "Title"),
                ("settings", "settings.col_body", "Nội dung", "Content"),
                ("settings", "settings.col_status", "Trạng thái", "Status"),
                ("settings", "settings.level_info", "Thông tin", "Info"),
                ("settings", "settings.level_ok", "Hoàn tất", "OK"),
                ("settings", "settings.level_warn", "Cảnh báo", "Warning"),
                ("settings", "settings.level_critical", "Khẩn cấp", "Critical"),
                ("settings", "settings.notif_title_ph", "Tiêu đề thông báo...", "Announcement title..."),
                ("settings", "settings.notif_body_ph", "Nội dung chi tiết...", "Detailed content..."),
                ("settings", "settings.notif_href", "Link đích", "Target link"),
                ("settings", "settings.notif_href_ph", "Link đích (vd: /portal)", "Target link (e.g. /portal)"),
                ("settings", "settings.broadcast", "Phát thông báo", "Broadcast"),
                ("settings", "settings.status_on", "Đang bật", "Enabled"),
                ("settings", "settings.status_off", "Đã tắt", "Disabled"),
                ("settings", "settings.turn_on", "Bật", "Enable"),
                ("settings", "settings.turn_off", "Tắt", "Disable"),
                ("settings", "settings.msg_lang_invalid", "Mã ngôn ngữ không hợp lệ (vd: zh, ja, ko, fr, th).", "Invalid language code (e.g. zh, ja, ko, fr, th)."),
                ("settings", "settings.msg_lang_added", "Đã thêm ngôn ngữ mới [{code}] vào hệ thống.", "Language [{code}] added to the system."),
                ("settings", "settings.msg_i18n_saved", "Đã lưu bản dịch [{lang}] {key} vào DB.", "Translation [{lang}] {key} saved to DB."),
                ("settings", "settings.msg_setting_saved", "Đã lưu cấu hình {key} vào DB.", "Setting {key} saved to DB."),
                ("settings", "settings.msg_notif_sent", "Đã phát thông báo toàn hệ thống (39 App).", "Fleet-wide announcement broadcast (39 apps)."),
                ("settings", "settings.confirm_del_i18n", "Xóa bản dịch này khỏi DB?", "Delete this translation from DB?"),
                ("settings", "settings.confirm_del_notif", "Xóa thông báo này?", "Delete this announcement?"),
                // ===== 91 keys cho App, Dashboard, Portal & Topbar (100% EN/VI) =====
                ("common", "common.checking_session", "Đang kiểm tra phiên đăng nhập tập trung...", "Checking centralized sign-in session..."),
                ("common", "common.checking_session_short", "Đang kiểm tra phiên đăng nhập…", "Checking session…"),
                ("common", "brand.tagline", "Tài khoản · Tổ chức · Bảo mật", "Accounts · Organization · Security"),
                ("menu", "nav.aria", "Điều hướng MiniSSO", "MiniSSO Navigation"),
                ("menu", "nav.close", "Đóng menu", "Close menu"),
                ("menu", "nav.filter", "Lọc nhanh menu...", "Quick filter menu..."),
                ("menu", "nav.open", "Mở menu", "Open menu"),
                ("menu", "nav.expand", "Mở rộng menu trái", "Expand left sidebar"),
                ("menu", "nav.collapse", "Thu gọn menu trái", "Collapse left sidebar"),
                ("dashboard", "dash.doc_title", "MiniSSO — Bảng điều khiển", "MiniSSO — Dashboard"),
                ("dashboard", "dash.guest_title", "VinaCore MiniSSO — Cổng đăng nhập tập trung", "VinaCore MiniSSO — Central Sign-In Portal"),
                ("dashboard", "dash.guest_desc", "Vui lòng đăng nhập tài khoản quản trị để xem bảng điều khiển, xuất báo cáo Excel/PDF và quản trị hệ sinh thái ứng dụng.", "Please sign in with an administrator account to view the dashboard, export Excel/PDF reports, and manage the application ecosystem."),
                ("dashboard", "dash.login_btn", "Đăng nhập MiniSSO", "Sign in to MiniSSO"),
                ("dashboard", "dash.open_portal", "Mở Cổng Ứng dụng", "Open App Portal"),
                ("dashboard", "dash.loading", "Đang tải dữ liệu điều hành…", "Loading dashboard data…"),
                ("dashboard", "dash.wf_title", "Luồng Định danh Doanh nghiệp & Cổng Ứng dụng", "Enterprise Identity & App Portal Workflow"),
                ("dashboard", "dash.wf_subtitle", "Sơ đồ Tổ chức → Mạng lưới & Công ty → Người dùng NĐ 13 → Đăng nhập & Bảo mật 2 lớp → Cổng Ứng dụng → Giám sát Phiên → Bản quyền sử dụng → Báo cáo & Giám sát kết nối.", "Org Chart → Networks & Companies → Privacy Users → Sign-in & 2FA → App Portal → Session Monitoring → Licenses → Connection Reports."),
                ("dashboard", "dash.wf_title_portal", "Luồng Định danh Doanh nghiệp & Cổng Ứng dụng VinaCore", "VinaCore Identity & Central App Portal Workflow"),
                ("dashboard", "dash.wf_subtitle_portal", "Theo dõi luồng từ Sơ đồ Tổ chức → Mạng lưới & Công ty → Người dùng → Bảo mật 2 lớp → Cổng Ứng dụng → Bảo mật Phiên → Bản quyền → Giám sát kết nối.", "Track workflow from Org Chart → Networks & Companies → Users → 2FA → App Portal → Session Security → Licenses → Connection Reports."),
                ("dashboard", "dash.org_chart_btn", "Sơ đồ Tổ chức", "Org Chart"),
                ("dashboard", "dash.kpi_users", "Người dùng hoạt động", "Active Users"),
                ("dashboard", "dash.kpi_users_sub", "tài khoản đã bật bảo mật 2 lớp", "accounts with 2FA enabled"),
                ("dashboard", "dash.kpi_clients", "Ứng dụng kết nối", "Connected Apps"),
                ("dashboard", "dash.companies", "công ty", "companies"),
                ("dashboard", "dash.scopes", "phạm vi quyền", "permission scopes"),
                ("dashboard", "dash.kpi_sessions", "Phiên SSO đang sống", "Active SSO Sessions"),
                ("dashboard", "dash.kpi_sessions_sub", "refresh token hiệu lực", "valid refresh tokens"),
                ("dashboard", "dash.kpi_consents", "Đồng thuận NĐ 13/2023", "Privacy Consents"),
                ("dashboard", "dash.kpi_consents_sub", "Chính sách v2026.1 hiệu lực", "Policy v2026.1 active"),
                ("dashboard", "dash.kpi_licenses", "Bản quyền sử dụng", "SaaS Licenses"),
                ("dashboard", "dash.apps_unit", "App", "Apps"),
                ("dashboard", "dash.kpi_licenses_sub", "lượt check 24h qua", "checks in last 24h"),
                ("dashboard", "dash.kpi_alerts", "Cảnh báo an ninh (24h)", "Security Alerts (24h)"),
                ("dashboard", "dash.kpi_alerts_sub", "Dò mật khẩu / Dùng lại phiên", "Brute-force / Token reuse"),
                ("dashboard", "dash.system_addr", "Địa chỉ hệ thống & Bảo mật", "System Address & Security"),
                ("dashboard", "dash.system_desc", "Đăng nhập một lần cho toàn hệ sinh thái — chữ ký số bảo vệ phiên, bắt buộc xác minh an toàn, bảo mật 2 lớp, kho khóa truy cập cá nhân, đồng thuận 2 mức NĐ 13/2023/NĐ-CP & Cổng ứng dụng VinaCore.", "Single sign-on for the entire ecosystem — digitally signed sessions, mandatory security verification, 2FA, personal access token vault, 2-tier privacy consent & VinaCore App Portal."),
                ("portal", "portal.sso_idle", "Chưa kiểm tra", "Not checked"),
                ("portal", "portal.sso_idle_sub", "Chữ ký số & kết nối an toàn", "Digital signature & secure connection"),
                ("portal", "portal.sso_checking", "Đang kiểm tra...", "Checking..."),
                ("portal", "portal.sso_checking_sub", "Đang gọi /.well-known/openid-configuration", "Calling /.well-known/openid-configuration"),
                ("portal", "portal.sso_ok", "Kết nối an toàn", "Secure connection"),
                ("portal", "portal.sso_issuer", "Địa chỉ", "Address"),
                ("portal", "portal.sso_fail", "Lỗi kết nối", "Connection error"),
                ("portal", "portal.doc_title", "VinaCore Cloud — Cổng Dịch vụ Doanh nghiệp Tập trung", "VinaCore Cloud — Central Enterprise Service Portal"),
                ("portal", "portal.load_fail", "Không thể tải danh sách ứng dụng.", "Unable to load application list."),
                ("portal", "portal.toast_wake_start", "MiniSSO → Cloudflare Edge → kiểm tra & đánh thức container Render", "MiniSSO → Cloudflare Edge → probing & waking Render containers"),
                ("portal", "portal.toast_round1", "Đợt 1 sẵn sàng", "Round 1 ready"),
                ("portal", "portal.toast_waking", "đang đánh thức container ngủ, tự kiểm tra lại sau 15s", "waking sleeping containers, auto-rechecking in 15s"),
                ("portal", "portal.toast_done", "Hoàn tất kiểm tra qua Cloudflare Edge — dịch vụ live phản hồi Healthy", "Cloudflare Edge probe complete — live services responding Healthy"),
                ("portal", "portal.toast_sso_ok", "MiniSSO hoạt động tốt!", "MiniSSO is healthy!"),
                ("portal", "portal.export_fail", "Không thể xuất báo cáo.", "Unable to export report."),
                ("portal", "portal.heading", "VinaCore Cloud · Cổng Ứng dụng Tập trung", "VinaCore Cloud · Central App Portal"),
                ("portal", "portal.subheading", "Điều hướng một cửa toàn bộ hệ sinh thái ứng dụng quản trị doanh nghiệp & định danh SSO", "One-stop navigation across all enterprise management apps & centralized SSO"),
                ("portal", "portal.customer_center", "Trung tâm Khách hàng", "Customer Center"),
                ("portal", "portal.check_sso", "Kiểm tra MiniSSO", "Check MiniSSO"),
                ("portal", "portal.exporting", "Đang xuất...", "Exporting..."),
                ("portal", "portal.export_xlsx", "Xuất Excel (.xlsx)", "Export Excel (.xlsx)"),
                ("portal", "portal.creating", "Đang tạo...", "Generating..."),
                ("portal", "portal.export_pdf", "In / Tải PDF", "Print / Download PDF"),
                ("portal", "portal.login", "Đăng nhập", "Sign in"),
                ("portal", "portal.kpi_total", "Tổng số dịch vụ", "Total Services"),
                ("portal", "portal.kpi_total_sub", "100% React SPA + MiniSSO", "100% React SPA + MiniSSO"),
                ("portal", "portal.kpi_ready", "Đang sẵn sàng", "Ready"),
                ("portal", "portal.kpi_ready_sub", "HTTP 2xx từ backend health check", "HTTP 2xx from backend health check"),
                ("portal", "portal.kpi_checking", "Đang kiểm tra", "Checking"),
                ("portal", "portal.kpi_checking_sub", "Đồng bộ trạng thái dịch vụ", "Synchronizing service status"),
                ("portal", "portal.kpi_sso", "Đăng nhập tập trung", "Centralized SSO"),
                ("portal", "portal.tip_title", "Hướng dẫn vận hành:", "Operations guide:"),
                ("portal", "portal.tip_body", "Cổng DropshipOpsVN (Public) mở một chiều cho nghiệp vụ Dropshipping TQ → VN và không trỏ ngược về Portal nội bộ. Thông tin đăng nhập nhạy cảm đã được gỡ bỏ khỏi giao diện công khai để đảm bảo an toàn hệ thống.", "DropshipOpsVN (Public) is a one-way portal for CN → VN Dropshipping operations and does not link back to the internal Portal. Sensitive login credentials have been removed from public screens for security."),
                ("portal", "portal.groups_aria", "Nhóm ứng dụng", "Application groups"),
                ("portal", "portal.search_ph", "Tìm nhanh app, nghiệp vụ, URL...", "Search apps, business domain, URL..."),
                ("portal", "portal.search_aria", "Tìm kiếm ứng dụng", "Search applications"),
                ("portal", "portal.no_match", "Không tìm thấy ứng dụng phù hợp.", "No matching applications found."),
                ("portal", "portal.badge_internal", "Sẵn sàng GitHub / Nội bộ", "GitHub / Internal Ready"),
                ("portal", "portal.st_checking", "Đang kiểm tra...", "Checking..."),
                ("portal", "portal.st_ready", "Sẵn sàng", "Ready"),
                ("portal", "portal.st_pending", "Chờ deploy Render", "Pending Render deploy"),
                ("portal", "portal.st_offline", "Offline", "Offline"),
                ("portal", "portal.st_idle", "Chưa kiểm tra", "Not checked"),
                ("portal", "portal.check", "Kiểm tra", "Check"),
                ("portal", "portal.prompt_url", "Cập nhật URL mới trong DB cho", "Update URL in DB for"),
                ("portal", "portal.url_saved", "Đã lưu URL mới vào DB cho", "Saved new URL to DB for"),
                ("portal", "portal.url_fail", "Không thể cập nhật URL.", "Unable to update URL."),
                ("topbar", "topbar.switch_app", "Chuyển ứng dụng", "Switch App"),
                ("topbar", "topbar.ecosystem", "Hệ sinh thái VinaCore", "VinaCore Ecosystem"),
                ("topbar", "topbar.view_all", "Xem tất cả", "View all"),
                ("topbar", "topbar.search_apps", "Tìm nhanh ứng dụng...", "Quick search apps..."),
                ("topbar", "topbar.notifications", "Thông báo", "Notifications"),
                ("topbar", "topbar.notifications_title", "Thông báo hệ thống", "System Notifications"),
                ("topbar", "topbar.mark_read", "Đánh dấu đã đọc", "Mark all read"),
                ("topbar", "topbar.no_notifications", "Chưa có thông báo mới.", "No new notifications."),
                ("topbar", "topbar.notif_this_app", "Hệ thống này", "This system"),
                ("topbar", "topbar.notif_ecosystem", "Toàn hệ sinh thái", "Ecosystem"),
                ("topbar", "topbar.no_app_notifications", "Chưa có thông báo mới trong hệ thống này.", "No new notifications in this system."),
                ("topbar", "topbar.pdf_print", "In ngay", "Print now"),
                ("topbar", "topbar.pdf_open_tab", "Mở tab mới", "Open in new tab"),
                ("topbar", "topbar.pdf_download", "Tải .pdf", "Download .pdf"),
                ("topbar", "topbar.pdf_close", "Đóng", "Close")
            };

            // Upsert theo (LangCode, Namespace, Key): thêm key chưa có & đồng bộ label phân tách Mạng lưới vs OIDC Clients nếu đang giữ giá trị cũ mặc định
            var legacyHealMap = new Dictionary<string, (string OldVal, string NewVal)>(StringComparer.Ordinal)
            {
                ["vi|menu|menu.clients"] = ("Mạng lưới & Ứng dụng kết nối", "Ứng dụng kết nối & Tenant OIDC"),
                ["en|menu|menu.clients"] = ("Tenants & Connected Apps", "Connected Apps & OIDC Tenants"),
                ["vi|clients|clients.title"] = ("Mạng lưới & Công ty, Ứng dụng kết nối & Phạm vi quyền", "Ứng dụng kết nối OIDC, Phạm vi quyền & Tenant"),
                ["en|clients|clients.title"] = ("Network & Companies, Connected Applications & Scopes", "Connected OIDC Apps, Scopes & Tenants"),
                ["vi|clients|clients.subtitle"] = ("Quản lý ứng dụng OAuth, phạm vi quyền và công ty trong mạng lưới", "Quản lý ứng dụng OAuth2/OIDC, phạm vi quyền (Scopes) và danh mục Tenant đăng nhập"),
                ["en|clients|clients.subtitle"] = ("Manage OAuth applications, scopes, and network companies", "Manage OAuth2/OIDC applications, scopes, and login tenants"),
                ["vi|clients|clients.tab_tenants"] = ("Công ty trong mạng lưới", "Tenant / Doanh nghiệp OIDC"),
                ["en|clients|clients.tab_tenants"] = ("Network Companies", "OIDC Tenants"),
                ["vi|wf|wf.sso-b1-clients.title"] = ("Mạng lưới & Công ty", "Ứng dụng kết nối & Tenant OIDC"),
                ["en|wf|wf.sso-b1-clients.title"] = ("Networks & Companies", "Connected Apps & Tenants")
            };

            var existingEntries = await db.I18nEntries.ToListAsync(ct);
            var existing = existingEntries
                .Select(e => $"{e.LangCode}|{e.Namespace}|{e.Key}")
                .ToHashSet(StringComparer.Ordinal);
            var added = 0;
            foreach (var entry in existingEntries)
            {
                var k = $"{entry.LangCode}|{entry.Namespace}|{entry.Key}";
                if (legacyHealMap.TryGetValue(k, out var pair) && string.Equals(entry.Value, pair.OldVal, StringComparison.Ordinal))
                {
                    entry.Value = pair.NewVal;
                    entry.UpdatedAtUtc = DateTime.UtcNow;
                    added++;
                }
            }
            foreach (var (ns, key, vi, en) in pairs.Concat(SeederI18nCatalog.ExtendedPairs))
            {
                if (existing.Add($"vi|{ns}|{key}"))
                {
                    db.I18nEntries.Add(new I18nEntry { LangCode = "vi", Namespace = ns, Key = key, Value = vi, UpdatedBy = "Hệ thống" });
                    added++;
                }
                if (existing.Add($"en|{ns}|{key}"))
                {
                    db.I18nEntries.Add(new I18nEntry { LangCode = "en", Namespace = ns, Key = key, Value = en, UpdatedBy = "System" });
                    added++;
                }
            }
            if (added > 0) await db.SaveChangesAsync(ct);
        }
    }

    private static async Task EnsureSqliteColumnsAsync(AppDbContext db, string table, (string Col, string Def)[] columns, CancellationToken ct)
    {
        var existing = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var conn = db.Database.GetDbConnection();
        var wasOpen = conn.State == System.Data.ConnectionState.Open;
        if (!wasOpen) await conn.OpenAsync(ct);
        try
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = $"PRAGMA table_info(\"{table}\");";
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct)) existing.Add(reader.GetString(1));

            if (existing.Count == 0) return;

            foreach (var (col, def) in columns)
            {
                if (!existing.Contains(col))
                {
                    await using var alterCmd = conn.CreateCommand();
                    alterCmd.CommandText = $"ALTER TABLE \"{table}\" ADD COLUMN \"{col}\" {def};";
                    await alterCmd.ExecuteNonQueryAsync(ct);
                }
            }
        }
        finally
        {
            if (!wasOpen) await conn.CloseAsync();
        }
    }

    private static List<EcosystemApp> DefaultEcosystemApps() =>
    [
        new EcosystemApp
        {
            Slug = "dropshipopsvn", Name = "DropshipOpsVN (Public)", Cat = "dropship", CatLabel = "Dropshipping Public & TMĐT",
            Url = "https://dropshipopsvn.onrender.com", HealthPath = "/api/v1/health",
            Description = "Cổng Public cho User Quản lý Dropshipping TQ → VN (12 khối vận hành, 120 SKU 1688/TikTok/Shopee, Đơn COD, Kho, Video/KOC, TT78 XML/Hilo, Excel & PDF).",
            PortalScope = "Internal", SortOrder = 1
        },
        new EcosystemApp
        {
            Slug = "minidms", Name = "MiniDMS", Cat = "auto", CatLabel = "Ô tô & Đại lý",
            Url = "https://minidms-tk.onrender.com", HealthPath = "/healthz",
            Description = "Quản lý Bán hàng & Đại lý (189 phân hệ, 89/89 Báo cáo Rpt*, SOR/DC/Car-VIN/LXX/Thanh toán/Bảo lãnh).",
            PortalScope = "Internal", SortOrder = 2
        },
        new EcosystemApp
        {
            Slug = "minihtc", Name = "MiniHTC", Cat = "auto", CatLabel = "Ô tô & Đại lý",
            Url = "https://minihtc-vbx1.onrender.com", HealthPath = "/healthz",
            Description = "Hệ thống lõi HTC 7 phân hệ + Operations + 952 màn hình & 107 báo cáo (Bán hàng, Kho, Tài chính, Xưởng, BH).",
            PortalScope = "Internal", SortOrder = 3
        },
        new EcosystemApp
        {
            Slug = "miniservice", Name = "MiniService", Cat = "auto", CatLabel = "Ô tô & Đại lý",
            Url = "https://miniservice-ev12.onrender.com", HealthPath = "/healthz",
            Description = "Dịch vụ Xưởng sửa chữa (110 phân hệ, 52 báo cáo, RO đa dòng CV/PT tới FNS, Kho PT, Đặt hẹn, BCBH NPP).",
            PortalScope = "Internal", SortOrder = 4
        },
        new EcosystemApp
        {
            Slug = "minimobile", Name = "MiniMobile", Cat = "auto", CatLabel = "Ô tô & Đại lý",
            Url = "https://minimobile-tk.onrender.com", HealthPath = "/healthz",
            Description = "Cổng Mobile/Tablet responsive (Đặt hẹn, ĐK Hội viên 39 cột, RO, Điểm thưởng, 14 HTCReport, Showroom 360).",
            PortalScope = "Both", SortOrder = 5
        },
        new EcosystemApp
        {
            Slug = "miniwms", Name = "MiniWMS", Cat = "supply", CatLabel = "Kho & Chuỗi cung ứng",
            Url = "https://miniwms-iegk.onrender.com", HealthPath = "/healthz",
            Description = "Quản lý Kho đa dòng (Nhập/Xuất kiểm tồn live/Chuyển kho/Kiểm kê, Thẻ kho CSV, 21 danh mục, 25 báo cáo).",
            PortalScope = "Internal", SortOrder = 6
        },
        new EcosystemApp
        {
            Slug = "ministamp", Name = "MiniStamp", Cat = "supply", CatLabel = "Kho & Chuỗi cung ứng",
            Url = "https://ministamp-adcz.onrender.com", HealthPath = "/healthz",
            Description = "Tem chống giả InBrand & Bảo hành điện tử (Sinh lô QR, Nhập/Xuất gán QR, Đơn tem, Quét GPS, 19 báo cáo).",
            PortalScope = "Both", SortOrder = 7
        },
        new EcosystemApp
        {
            Slug = "minipim", Name = "MiniPIM", Cat = "supply", CatLabel = "Kho & Chuỗi cung ứng",
            Url = "https://minipim-26na.onrender.com", HealthPath = "/healthz",
            Description = "Quản trị Dữ liệu Sản phẩm (Mst_Product 4 tab, L2PRD, BOM đa dòng, Khách hàng, OrderPO, Import hàng loạt).",
            PortalScope = "Internal", SortOrder = 8
        },
        new EcosystemApp
        {
            Slug = "minitrace", Name = "MiniTrace", Cat = "supply", CatLabel = "Kho & Chuỗi cung ứng",
            Url = "https://minitrace-pfb4.onrender.com", HealthPath = "/healthz",
            Description = "Truy xuất nguồn gốc GS1/InBrand (Lô 8 chặng, Tồn Serial 45 cột, 9 luồng quét, Nhập/Xuất TP, Báo cáo XNT).",
            PortalScope = "Both", SortOrder = 9
        },
        new EcosystemApp
        {
            Slug = "qinvoicelite", Name = "QinvoiceLite", Cat = "finance", CatLabel = "Hóa đơn & Hợp đồng",
            Url = "https://qinvoicelite.onrender.com", HealthPath = "/healthz",
            Description = "Hóa đơn điện tử TT78 (Ký số XAdES-BES, 4 cổng CQT Hilo/EFY/CyberLotus/Mock, PDF, 04/SS, 209 phân hệ EQR).",
            PortalScope = "Both", SortOrder = 10
        },
        new EcosystemApp
        {
            Slug = "minitvan", Name = "MiniTVAN", Cat = "finance", CatLabel = "Hóa đơn & Hợp đồng",
            Url = "https://minitvan.onrender.com", HealthPath = "/healthz",
            Description = "Cổng truyền nhận HĐĐT TVAN (NVAT/1VAT đa dòng, gửi TCT 202, QR/XML/PDF, Mst_NNT, CKS, 24 danh mục).",
            PortalScope = "Both", SortOrder = 11
        },
        new EcosystemApp
        {
            Slug = "minicontract", Name = "MiniContract", Cat = "finance", CatLabel = "Hóa đơn & Hợp đồng",
            Url = "https://minicontract-512u.onrender.com", HealthPath = "/healthz",
            Description = "Hợp đồng điện tử QContract (Đa bên ký, Ký CKS/OTP/ESign, Tạo & Ký hàng loạt, 14 danh mục, 14 báo cáo CSV).",
            PortalScope = "Both", SortOrder = 12
        },
        new EcosystemApp
        {
            Slug = "minicskh", Name = "MiniCSKH", Cat = "crm", CatLabel = "CSKH & Loyalty",
            Url = "https://minicskh-2afa.onrender.com", HealthPath = "/healthz",
            Description = "Chăm sóc khách hàng 360° (210 phân hệ, 35 báo cáo, eTicket V20 SLA, Tổng đài CTI tự tạo Ticket, Chat & Video Call WebRTC).",
            PortalScope = "Both", SortOrder = 13
        },
        new EcosystemApp
        {
            Slug = "miniloyalty", Name = "MiniLoyalty", Cat = "crm", CatLabel = "CSKH & Loyalty",
            Url = "https://miniloyalty-28im.onrender.com", HealthPath = "/healthz",
            Description = "Khách hàng thân thiết & Tích điểm (79 phân hệ, Hội viên 89 cột, CT Ưu đãi đa dòng, Quyết toán RO, CSV).",
            PortalScope = "Both", SortOrder = 14
        },
        new EcosystemApp
        {
            Slug = "minigate", Name = "MiniGate", Cat = "infra", CatLabel = "Hạ tầng & SSO",
            Url = "https://minigate-iskv.onrender.com", HealthPath = "/healthz",
            Description = "API Gateway & MobileGate Hub (Routes, API Keys, Fleet BI, Playground, Kho/InBrand/DMS/QContract).",
            PortalScope = "Internal", SortOrder = 15
        },
        new EcosystemApp
        {
            Slug = "minisso", Name = "MiniSSO", Cat = "infra", CatLabel = "Hạ tầng & SSO",
            Url = "https://minisso-pw2f.onrender.com", HealthPath = "/healthz",
            Description = "Identity Provider OIDC/OAuth2 RS256 dùng chung (User, OAuth Client, License Check, Session, MFA & NĐ 13/2023 Consent).",
            PortalScope = "Internal", SortOrder = 16
        },
        new EcosystemApp
        {
            Slug = "macroflowatlas", Name = "MacroFlowAtlas", Cat = "macro", CatLabel = "Kinh tế Vĩ mô & 10Y",
            Url = "https://macroflowatlas.onrender.com", HealthPath = "/api/v1/health",
            Description = "Bản đồ dòng chảy kinh tế thế giới kiểu Windy (-3000 TCN → 2026 → Dự báo 2027–2036), 74 Sản phẩm, 103 vùng tới cấp Xã/Phường.",
            PortalScope = "Both", SortOrder = 17
        },
        new EcosystemApp
        {
            Slug = "personalopshub", Name = "PersonalOpsHub", Cat = "macro", CatLabel = "Job Cá nhân & TMĐT",
            Url = "https://personalopshub.onrender.com", HealthPath = "/healthz",
            Description = "Trung tâm Tự động hóa Cá nhân: Quản lý Job (Part-time/Remote, Email KH, Quét Kinh tế, Webhook), Dòng tiền đa nguồn, Pipeline Freelance & Tính lãi ròng SKU.",
            PortalScope = "Internal", SortOrder = 18
        },
        new EcosystemApp
        {
            Slug = "miniaccounting", Name = "MiniAccounting", Cat = "finance", CatLabel = "Tài chính & Kế toán",
            Url = "https://miniaccounting-ezw7.onrender.com", HealthPath = "/healthz",
            Description = "Kế toán doanh nghiệp kép TT133/TT200/TT88 (Chứng từ Maker≠Checker, Khóa kỳ, CĐPS 6 cột, KQKD B02-DN, CĐKT B01-DN, AR/AP Aging, VAT 1331/3331).",
            PortalScope = "Internal", SortOrder = 19
        },
        new EcosystemApp
        {
            Slug = "minishowroom", Name = "MiniShowroom", Cat = "auto", CatLabel = "Ô tô & Đại lý",
            Url = "https://minishowroom-b4f4.onrender.com", HealthPath = "/healthz",
            Description = "Quản lý Showroom & Phễu bán xe 7 bước (Walk-in, Lái thử, Báo giá LPTB/Trả góp VN 2026, Đặt cọc, Vay ngân hàng, Checklist bàn giao PDI).",
            PortalScope = "Internal", SortOrder = 20
        },
        new EcosystemApp
        {
            Slug = "miniinsurance", Name = "MiniInsurance", Cat = "auto", CatLabel = "Ô tô & Đại lý",
            Url = "https://miniinsurance-n1vy.onrender.com", HealthPath = "/healthz",
            Description = "Môi giới Bảo hiểm Xe cơ giới (Hợp đồng, Tái tục 30/60 ngày + NCB, Quy trình Bồi thường 5 bước FNOL→Giám định→Duyệt→Chi trả, BI Hoa hồng & Loss-Ratio).",
            PortalScope = "Internal", SortOrder = 21
        },
        new EcosystemApp
        {
            Slug = "minisales", Name = "MiniSales", Cat = "auto", CatLabel = "Ô tô & Đại lý",
            Url = "https://minisales-vy1f.onrender.com", HealthPath = "/healthz",
            Description = "Bán hàng đa kênh Lead-to-Cash (Khóa duyệt chiết khấu >10%, Chặn trùng VIN, Hợp đồng, Lệnh giao xe DO, Hóa đơn TT78 2.1.0 & BI Pipeline).",
            PortalScope = "Internal", SortOrder = 22
        },
        new EcosystemApp
        {
            Slug = "minivehicle", Name = "MiniVehicle", Cat = "auto", CatLabel = "Ô tô & Đại lý",
            Url = "https://minivehicle-x8ln.onrender.com", HealthPath = "/healthz",
            Description = "Vòng đời xe & Số khung VIN 12 trạng thái (PDI Checklist, Chiến dịch Triệu hồi Recall, Giám định Bảo hành, Quản trị Fleet & ODO Guard).",
            PortalScope = "Internal", SortOrder = 23
        },
        new EcosystemApp
        {
            Slug = "minibooking", Name = "MiniBooking", Cat = "auto", CatLabel = "Ô tô & Đại lý",
            Url = "https://minibooking-ufn2.onrender.com", HealthPath = "/healthz",
            Description = "Đặt hẹn & Điều phối Xưởng Dịch vụ (Bảng Gantt khoang/KTV chống trùng đa giờ, Waitlist, Nhắc bảo dưỡng 5k–40k km, BI Công suất khoang).",
            PortalScope = "Internal", SortOrder = 24
        },
        new EcosystemApp
        {
            Slug = "miniparts", Name = "MiniParts", Cat = "supply", CatLabel = "Kho & Chuỗi cung ứng",
            Url = "https://miniparts-yzv3.onrender.com", HealthPath = "/healthz",
            Description = "Chuỗi cung ứng Phụ tùng ô tô (Auto-Reorder Min/Max PO, Giá bình quân gia quyền, Pick-to-RO xưởng, Chuyển kho, Kiểm kê mù & BI ABC/Tồn chết).",
            PortalScope = "Internal", SortOrder = 25
        },
        new EcosystemApp
        {
            Slug = "miniorigin", Name = "MiniOrigin", Cat = "supply", CatLabel = "Kho & Chuỗi cung ứng",
            Url = "https://miniorigin-huug.onrender.com", HealthPath = "/healthz",
            Description = "Chứng nhận Xuất xứ C/O Form E/D 5 bước (Tính RVC ≥40%, Chuỗi hash EPCIS 2.0 SHA-256, Quản lý GLN-13 & Truy xuất QR công khai).",
            PortalScope = "Both", SortOrder = 26
        },
        new EcosystemApp
        {
            Slug = "minipay", Name = "MiniPay", Cat = "finance", CatLabel = "Tài chính & Kế toán",
            Url = "https://minipay-yvvf.onrender.com", HealthPath = "/healthz",
            Description = "Cổng Thanh toán & Thu hộ VietQR EMVCo/VNPay/MoMo (State Machine Thanh toán→Đối soát→Hoàn tiền→Chargeback, Sổ cái kép & BI dòng tiền).",
            PortalScope = "Internal", SortOrder = 27
        },
        new EcosystemApp
        {
            Slug = "minipricing", Name = "MiniPricing", Cat = "finance", CatLabel = "Tài chính & Kế toán",
            Url = "https://minipricing-ktv7.onrender.com", HealthPath = "/healthz",
            Description = "Động cơ Quản trị Giá & Bảo vệ Biên (Khóa kích hoạt biên tối thiểu 422, Maker≠Checker, Simulator kênh/MOQ, Đối thủ & Circuit Breaker).",
            PortalScope = "Internal", SortOrder = 28
        },
        new EcosystemApp
        {
            Slug = "minireconcile", Name = "MiniReconcile", Cat = "finance", CatLabel = "Tài chính & Kế toán",
            Url = "https://minireconcile-tw1x.onrender.com", HealthPath = "/healthz",
            Description = "Đối soát Tự động 3 Chiều (Sao kê Ngân hàng ↔ Sàn/COD ↔ Sổ cái, Công nợ AR/AP Aging TT48/2019 & Xử lý tranh chấp lệch số).",
            PortalScope = "Internal", SortOrder = 29
        },
        new EcosystemApp
        {
            Slug = "minisign", Name = "MiniSign", Cat = "finance", CatLabel = "Hóa đơn & Hợp đồng",
            Url = "https://minisign.onrender.com", HealthPath = "/healthz",
            Description = "Dịch vụ Ký số Tập trung RSA/XAdES-BES/OTP (Đa bên tuần tự/song song, Ký hàng loạt, Giám sát hạn CTS/CRL & Xác thực SHA-256 tại /verify).",
            PortalScope = "Both", SortOrder = 30
        },
        new EcosystemApp
        {
            Slug = "mininotify", Name = "MiniNotify", Cat = "crm", CatLabel = "CSKH & Loyalty",
            Url = "https://mininotify-take.onrender.com", HealthPath = "/healthz",
            Description = "Trung tâm Thông báo Đa kênh ZNS/SMS/Email/Webhook (Versioning mẫu tin, Định tuyến fallback ZNS→SMS→Email, DLQ Retry & BI chi phí).",
            PortalScope = "Internal", SortOrder = 31
        },
        new EcosystemApp
        {
            Slug = "minipromo", Name = "MiniPromo", Cat = "crm", CatLabel = "CSKH & Loyalty",
            Url = "https://minipromo.onrender.com", HealthPath = "/healthz",
            Description = "Động cơ Khuyến mãi, Voucher & Minigame (Duyệt chiến dịch, Tự dừng trần 100% ngân sách, Chống gian lận thiết bị/SĐT & Mô phỏng cộng dồn).",
            PortalScope = "Both", SortOrder = 32
        },
        new EcosystemApp
        {
            Slug = "minihr", Name = "MiniHR", Cat = "infra", CatLabel = "Quản trị & Nhân sự",
            Url = "https://minihr-yukw.onrender.com", HealthPath = "/healthz",
            Description = "Quản trị Nhân sự & Tiền lương VN 2024–2026 (Chấm công, Duyệt Nghỉ phép/OT 2 cấp, Tính lương/BHXH/TNCN 7 bậc, Hoa hồng Sales/KTV & Org Chart).",
            PortalScope = "Internal", SortOrder = 33
        },
        new EcosystemApp
        {
            Slug = "minigeo", Name = "MiniGeo", Cat = "infra", CatLabel = "Hạ tầng & SSO",
            Url = "https://minigeo.onrender.com", HealthPath = "/healthz",
            Description = "Bản đồ Hành chính VN 2025 (Chuyển đổi 2 chiều 63↔34 tỉnh, Quản lý Cửa khẩu Hữu Nghị/Tân Thanh/Móng Cái/Lào Cai & Ước tính cước Logistics).",
            PortalScope = "Both", SortOrder = 34
        },
        new EcosystemApp
        {
            Slug = "miniform", Name = "MiniForm", Cat = "infra", CatLabel = "Quản trị & Nhân sự",
            Url = "https://miniform-kq7n.onrender.com", HealthPath = "/healthz",
            Description = "Trình thiết kế Biểu mẫu động & Phê duyệt đa cấp (Logic điều kiện, Link công khai /f/:slug, Đếm ngược SLA, Audit Hash-Chain & BI TAT).",
            PortalScope = "Both", SortOrder = 35
        },
        new EcosystemApp
        {
            Slug = "minirbac", Name = "MiniRBAC", Cat = "infra", CatLabel = "Hạ tầng & SSO",
            Url = "https://minirbac-0tip.onrender.com", HealthPath = "/healthz",
            Description = "Phân quyền Tập trung RBAC/ABAC (Yêu cầu quyền JIT tự thu hồi, Break-Glass Dual Approval, Phát hiện xung đột SoD, Tái chứng nhận quý & Audit Hash-Chain).",
            PortalScope = "Internal", SortOrder = 36
        },
        new EcosystemApp
        {
            Slug = "miniveloca", Name = "MiniVeloca", Cat = "auto", CatLabel = "Ô tô & Đại lý",
            Url = "https://miniveloca-yyff.onrender.com", HealthPath = "/healthz",
            Description = "Nền tảng VinaCore Veloca · Veloca.iDealer · VelocaPortal (Xe trưng bày, Đặt cọc, Cứu hộ 24/7, Đổi điểm, Thanh toán & Phản hồi Đại lý).",
            PortalScope = "Internal", SortOrder = 37
        },
        new EcosystemApp
        {
            Slug = "minihcc", Name = "MiniHCC", Cat = "crm", CatLabel = "CSKH & Loyalty",
            Url = "https://minihcc-uwy3.onrender.com", HealthPath = "/healthz",
            Description = "Hyundai Care Center (HCC 72h) — Điều phối CSKH 72h, Khảo sát CSI, Ticket Khiếu nại, Zalo MiniApp & Bảo dưỡng Định kỳ.",
            PortalScope = "Both", SortOrder = 38
        },
        new EcosystemApp
        {
            Slug = "minidevhub", Name = "MiniDevHub", Cat = "infra", CatLabel = "Hạ tầng & SSO",
            Url = "https://minidevhub-pxrc.onrender.com", HealthPath = "/healthz",
            Description = "Cổng Tài liệu Kiến trúc & Lịch sử Dev VinaCore (39 Blueprint nghiệp vụ, Thư viện chuẩn VinaCore.Core & @vinacore/ui-kit).",
            PortalScope = "Internal", SortOrder = 39
        }
    ];
}
