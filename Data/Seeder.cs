using Microsoft.EntityFrameworkCore;
using MiniSSO.Domain;
using MiniSSO.Services;

namespace MiniSSO.Data;

public static class Seeder
{
    public static async Task SeedAsync(AppDbContext db, CancellationToken ct = default)
    {
        await db.Database.EnsureCreatedAsync(ct);

        if (db.Database.IsNpgsql())
        {
            await EnsurePostgresSchemaAsync(db, ct);
        }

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

        if (!await db.Users.AnyAsync(ct))
        {
            db.Users.AddRange(
                new AppUser
                {
                    Email = "admin@minisso.dev",
                    FullName = "Quản trị hệ thống",
                    Roles = "Admin",
                    Tenant = "VinaCore",
                    PasswordHash = PasswordHasher.Hash("Admin@123")
                },
                new AppUser
                {
                    Email = "sales@minisso.dev",
                    FullName = "Nhân viên Kinh doanh",
                    Roles = "Sales",
                    Tenant = "Demo",
                    PasswordHash = PasswordHasher.Hash("Sales@123")
                },
                new AppUser
                {
                    Email = "dealer@minisso.dev",
                    FullName = "Đại lý Đông Đô",
                    Roles = "Dealer",
                    Tenant = "DongDo",
                    PasswordHash = PasswordHasher.Hash("Dealer@123")
                });
            await db.SaveChangesAsync(ct);
        }

        if (!await db.Clients.AnyAsync(ct))
        {
            db.Clients.AddRange(
                new Client
                {
                    ClientId = "fleet-web",
                    Name = "Fleet Web App",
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
                    AppCategory = "Hạ tầng & SSO",
                    ClientType = "M2M_Service",
                    RequirePkce = false,
                    ClientSecretHash = PasswordHasher.Hash("service-secret-demo"),
                    RedirectUris = "",
                    AllowedGrants = "password,client_credentials,refresh_token",
                    AllowedScopes = "openid,profile,email,roles,api"
                });
            await db.SaveChangesAsync(ct);
        }

        var existingSlugs = (await db.EcosystemApps.Select(a => a.Slug).ToListAsync(ct))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        var missingApps = DefaultEcosystemApps().Where(a => !existingSlugs.Contains(a.Slug)).ToList();
        if (missingApps.Count > 0)
        {
            db.EcosystemApps.AddRange(missingApps);
            await db.SaveChangesAsync(ct);
        }
    }

    private static async Task EnsurePostgresSchemaAsync(AppDbContext db, CancellationToken ct)
    {
        var statements = new[]
        {
            // Users columns
            "ALTER TABLE minisso.\"Users\" ADD COLUMN IF NOT EXISTS \"LastLoginAt\" timestamp NULL",
            "ALTER TABLE minisso.\"Users\" ADD COLUMN IF NOT EXISTS \"LastLoginIp\" text NULL",
            "ALTER TABLE minisso.\"Users\" ADD COLUMN IF NOT EXISTS \"FailedLoginCount\" integer NOT NULL DEFAULT 0",
            "ALTER TABLE minisso.\"Users\" ADD COLUMN IF NOT EXISTS \"LockoutEndUtc\" timestamp NULL",
            // Clients columns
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
            // UserSessions table
            "CREATE TABLE IF NOT EXISTS minisso.\"UserSessions\" (\"Id\" uuid PRIMARY KEY, \"UserId\" uuid NOT NULL, \"UserEmail\" text NOT NULL DEFAULT '', \"IpAddress\" text NOT NULL DEFAULT '', \"UserAgent\" text NOT NULL DEFAULT '', \"CreatedAt\" timestamp NOT NULL DEFAULT now(), \"LastActivityAt\" timestamp NOT NULL DEFAULT now(), \"ExpiresAt\" timestamp NOT NULL, \"RevokedAt\" timestamp NULL, \"RevokedReason\" text NULL, \"IsActive\" boolean NOT NULL DEFAULT true)",
            "CREATE INDEX IF NOT EXISTS \"IX_UserSessions_UserId_IsActive\" ON minisso.\"UserSessions\" (\"UserId\", \"IsActive\")",
            // SecurityAuditLogs table
            "CREATE TABLE IF NOT EXISTS minisso.\"SecurityAuditLogs\" (\"Id\" bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, \"CorrelationId\" text NOT NULL DEFAULT '', \"ActorUserId\" uuid NULL, \"ActorEmail\" text NOT NULL DEFAULT '', \"Action\" text NOT NULL DEFAULT '', \"TargetType\" text NOT NULL DEFAULT '', \"TargetId\" text NOT NULL DEFAULT '', \"IpAddress\" text NOT NULL DEFAULT '', \"Severity\" text NOT NULL DEFAULT 'INFO', \"Detail\" text NOT NULL DEFAULT '', \"CreatedAt\" timestamp NOT NULL DEFAULT now())",
            "CREATE INDEX IF NOT EXISTS \"IX_SecurityAuditLogs_CreatedAt\" ON minisso.\"SecurityAuditLogs\" (\"CreatedAt\")",
            // EcosystemApps table
            "CREATE TABLE IF NOT EXISTS minisso.\"EcosystemApps\" (\"Id\" uuid PRIMARY KEY, \"Slug\" text NOT NULL, \"Name\" text NOT NULL DEFAULT '', \"Cat\" text NOT NULL DEFAULT '', \"CatLabel\" text NOT NULL DEFAULT '', \"Url\" text NOT NULL DEFAULT '', \"HealthPath\" text NOT NULL DEFAULT '/healthz', \"Description\" text NOT NULL DEFAULT '', \"PortalScope\" text NOT NULL DEFAULT 'Internal', \"SortOrder\" integer NOT NULL DEFAULT 0, \"IsActive\" boolean NOT NULL DEFAULT true, \"LastHealthStatus\" text NULL, \"LastLatencyMs\" integer NULL, \"LastCheckedAt\" timestamp NULL)",
            "CREATE UNIQUE INDEX IF NOT EXISTS \"IX_EcosystemApps_Slug\" ON minisso.\"EcosystemApps\" (\"Slug\")"
        };

        foreach (var sql in statements)
        {
            await db.Database.ExecuteSqlRawAsync(sql, ct);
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
            Url = "https://minihtc.onrender.com", HealthPath = "/healthz",
            Description = "Hệ thống lõi HTC 7 phân hệ + Operations + 952 màn hình & 107 báo cáo (Bán hàng, Kho, Tài chính, Xưởng, BH).",
            PortalScope = "Internal", SortOrder = 3
        },
        new EcosystemApp
        {
            Slug = "miniservice", Name = "MiniService", Cat = "auto", CatLabel = "Ô tô & Đại lý",
            Url = "https://miniservice-hytf.onrender.com", HealthPath = "/healthz",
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
            Url = "https://miniwms.onrender.com", HealthPath = "/healthz",
            Description = "Quản lý Kho đa dòng (Nhập/Xuất kiểm tồn live/Chuyển kho/Kiểm kê, Thẻ kho CSV, 21 danh mục, 25 báo cáo).",
            PortalScope = "Internal", SortOrder = 6
        },
        new EcosystemApp
        {
            Slug = "ministamp", Name = "MiniStamp", Cat = "supply", CatLabel = "Kho & Chuỗi cung ứng",
            Url = "https://ministamp.onrender.com", HealthPath = "/healthz",
            Description = "Tem chống giả InBrand & Bảo hành điện tử (Sinh lô QR, Nhập/Xuất gán QR, Đơn tem, Quét GPS, 19 báo cáo).",
            PortalScope = "Both", SortOrder = 7
        },
        new EcosystemApp
        {
            Slug = "minipim", Name = "MiniPIM", Cat = "supply", CatLabel = "Kho & Chuỗi cung ứng",
            Url = "https://minipim.onrender.com", HealthPath = "/healthz",
            Description = "Quản trị Dữ liệu Sản phẩm (Mst_Product 4 tab, L2PRD, BOM đa dòng, Khách hàng, OrderPO, Import hàng loạt).",
            PortalScope = "Internal", SortOrder = 8
        },
        new EcosystemApp
        {
            Slug = "minitrace", Name = "MiniTrace", Cat = "supply", CatLabel = "Kho & Chuỗi cung ứng",
            Url = "https://minitrace.onrender.com", HealthPath = "/healthz",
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
            Url = "https://minitvan-tk.onrender.com", HealthPath = "/healthz",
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
            Url = "https://minicskh-4pir.onrender.com", HealthPath = "/healthz",
            Description = "Chăm sóc khách hàng 360° (210 phân hệ, 35 báo cáo, eTicket V20 SLA, Tổng đài CTI tự tạo Ticket, Chat & Video Call WebRTC).",
            PortalScope = "Both", SortOrder = 13
        },
        new EcosystemApp
        {
            Slug = "miniloyalty", Name = "MiniLoyalty", Cat = "crm", CatLabel = "CSKH & Loyalty",
            Url = "https://miniloyalty-pj9w.onrender.com", HealthPath = "/healthz",
            Description = "Khách hàng thân thiết & Tích điểm (79 phân hệ, Hội viên 89 cột, CT Ưu đãi đa dòng, Quyết toán RO, CSV).",
            PortalScope = "Both", SortOrder = 14
        },
        new EcosystemApp
        {
            Slug = "minigate", Name = "MiniGate", Cat = "infra", CatLabel = "Hạ tầng & SSO",
            Url = "https://minigate-pasj.onrender.com", HealthPath = "/healthz",
            Description = "API Gateway & MobileGate Hub (Routes, API Keys, Fleet BI, Playground, Kho/InBrand/DMS/QContract).",
            PortalScope = "Internal", SortOrder = 15
        },
        new EcosystemApp
        {
            Slug = "minisso", Name = "MiniSSO", Cat = "infra", CatLabel = "Hạ tầng & SSO",
            Url = "https://minisso.onrender.com", HealthPath = "/healthz",
            Description = "Identity Provider OIDC/OAuth2 RS256 dùng chung (User, OAuth Client, License Check, Session & Audit Trail).",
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
            Url = "https://miniaccounting.onrender.com", HealthPath = "/healthz",
            Description = "Kế toán doanh nghiệp kép TT133/TT200/TT88 (Chứng từ Maker≠Checker, Khóa kỳ, CĐPS 6 cột, KQKD B02-DN, CĐKT B01-DN, AR/AP Aging, VAT 1331/3331).",
            PortalScope = "Internal", SortOrder = 19
        },
        new EcosystemApp
        {
            Slug = "minishowroom", Name = "MiniShowroom", Cat = "auto", CatLabel = "Ô tô & Đại lý",
            Url = "https://minishowroom.onrender.com", HealthPath = "/healthz",
            Description = "Quản lý Showroom & Phễu bán xe 7 bước (Walk-in, Lái thử, Báo giá LPTB/Trả góp VN 2026, Đặt cọc, Vay ngân hàng, Checklist bàn giao PDI).",
            PortalScope = "Internal", SortOrder = 20
        },
        new EcosystemApp
        {
            Slug = "miniinsurance", Name = "MiniInsurance", Cat = "auto", CatLabel = "Ô tô & Đại lý",
            Url = "https://miniinsurance.onrender.com", HealthPath = "/healthz",
            Description = "Môi giới Bảo hiểm Xe cơ giới (Hợp đồng, Tái tục 30/60 ngày + NCB, Quy trình Bồi thường 5 bước FNOL→Giám định→Duyệt→Chi trả, BI Hoa hồng & Loss-Ratio).",
            PortalScope = "Internal", SortOrder = 21
        },
        new EcosystemApp
        {
            Slug = "minisales", Name = "MiniSales", Cat = "auto", CatLabel = "Ô tô & Đại lý",
            Url = "https://minisales.onrender.com", HealthPath = "/healthz",
            Description = "Bán hàng đa kênh Lead-to-Cash (Khóa duyệt chiết khấu >10%, Chặn trùng VIN, Hợp đồng, Lệnh giao xe DO, Hóa đơn TT78 2.1.0 & BI Pipeline).",
            PortalScope = "Internal", SortOrder = 22
        },
        new EcosystemApp
        {
            Slug = "minivehicle", Name = "MiniVehicle", Cat = "auto", CatLabel = "Ô tô & Đại lý",
            Url = "https://minivehicle.onrender.com", HealthPath = "/healthz",
            Description = "Vòng đời xe & Số khung VIN 12 trạng thái (PDI Checklist, Chiến dịch Triệu hồi Recall, Giám định Bảo hành, Quản trị Fleet & ODO Guard).",
            PortalScope = "Internal", SortOrder = 23
        },
        new EcosystemApp
        {
            Slug = "minibooking", Name = "MiniBooking", Cat = "auto", CatLabel = "Ô tô & Đại lý",
            Url = "https://minibooking.onrender.com", HealthPath = "/healthz",
            Description = "Đặt hẹn & Điều phối Xưởng Dịch vụ (Bảng Gantt khoang/KTV chống trùng đa giờ, Waitlist, Nhắc bảo dưỡng 5k–40k km, BI Công suất khoang).",
            PortalScope = "Internal", SortOrder = 24
        },
        new EcosystemApp
        {
            Slug = "miniparts", Name = "MiniParts", Cat = "supply", CatLabel = "Kho & Chuỗi cung ứng",
            Url = "https://miniparts.onrender.com", HealthPath = "/healthz",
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
            Url = "https://minipay-mje6.onrender.com", HealthPath = "/healthz",
            Description = "Cổng Thanh toán & Thu hộ VietQR EMVCo/VNPay/MoMo (State Machine Thanh toán→Đối soát→Hoàn tiền→Chargeback, Sổ cái kép & BI dòng tiền).",
            PortalScope = "Internal", SortOrder = 27
        },
        new EcosystemApp
        {
            Slug = "minipricing", Name = "MiniPricing", Cat = "finance", CatLabel = "Tài chính & Kế toán",
            Url = "https://minipricing.onrender.com", HealthPath = "/healthz",
            Description = "Động cơ Quản trị Giá & Bảo vệ Biên (Khóa kích hoạt biên tối thiểu 422, Maker≠Checker, Simulator kênh/MOQ, Đối thủ & Circuit Breaker).",
            PortalScope = "Internal", SortOrder = 28
        },
        new EcosystemApp
        {
            Slug = "minireconcile", Name = "MiniReconcile", Cat = "finance", CatLabel = "Tài chính & Kế toán",
            Url = "https://minireconcile.onrender.com", HealthPath = "/healthz",
            Description = "Đối soát Tự động 3 Chiều (Sao kê Ngân hàng ↔ Sàn/COD ↔ Sổ cái, Công nợ AR/AP Aging TT48/2019 & Xử lý tranh chấp lệch số).",
            PortalScope = "Internal", SortOrder = 29
        },
        new EcosystemApp
        {
            Slug = "minisign", Name = "MiniSign", Cat = "finance", CatLabel = "Hóa đơn & Hợp đồng",
            Url = "https://minisign-9tjk.onrender.com", HealthPath = "/healthz",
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
            Url = "https://minipromo-zoq3.onrender.com", HealthPath = "/healthz",
            Description = "Động cơ Khuyến mãi, Voucher & Minigame (Duyệt chiến dịch, Tự dừng trần 100% ngân sách, Chống gian lận thiết bị/SĐT & Mô phỏng cộng dồn).",
            PortalScope = "Both", SortOrder = 32
        },
        new EcosystemApp
        {
            Slug = "minihr", Name = "MiniHR", Cat = "infra", CatLabel = "Quản trị & Nhân sự",
            Url = "https://minihr-kz1i.onrender.com", HealthPath = "/healthz",
            Description = "Quản trị Nhân sự & Tiền lương VN 2024–2026 (Chấm công, Duyệt Nghỉ phép/OT 2 cấp, Tính lương/BHXH/TNCN 7 bậc, Hoa hồng Sales/KTV & Org Chart).",
            PortalScope = "Internal", SortOrder = 33
        },
        new EcosystemApp
        {
            Slug = "minigeo", Name = "MiniGeo", Cat = "infra", CatLabel = "Hạ tầng & SSO",
            Url = "https://minigeo-fz3y.onrender.com", HealthPath = "/healthz",
            Description = "Bản đồ Hành chính VN 2025 (Chuyển đổi 2 chiều 63↔34 tỉnh, Quản lý Cửa khẩu Hữu Nghị/Tân Thanh/Móng Cái/Lào Cai & Ước tính cước Logistics).",
            PortalScope = "Both", SortOrder = 34
        },
        new EcosystemApp
        {
            Slug = "miniform", Name = "MiniForm", Cat = "infra", CatLabel = "Quản trị & Nhân sự",
            Url = "https://miniform.onrender.com", HealthPath = "/healthz",
            Description = "Trình thiết kế Biểu mẫu động & Phê duyệt đa cấp (Logic điều kiện, Link công khai /f/:slug, Đếm ngược SLA, Audit Hash-Chain & BI TAT).",
            PortalScope = "Both", SortOrder = 35
        },
        new EcosystemApp
        {
            Slug = "minirbac", Name = "MiniRBAC", Cat = "infra", CatLabel = "Hạ tầng & SSO",
            Url = "https://minirbac.onrender.com", HealthPath = "/healthz",
            Description = "Phân quyền Tập trung RBAC/ABAC (Yêu cầu quyền JIT tự thu hồi, Phát hiện xung đột SoD, Đánh giá 5 lớp, Tái chứng nhận quý & Audit Hash-Chain).",
            PortalScope = "Internal", SortOrder = 36
        }
    ];
}
