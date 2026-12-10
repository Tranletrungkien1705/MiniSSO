import React, { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { api, authApi, consentApi, downloadExportFile } from './api'
import { TwoTierConsentBox } from './components/ConsentBox'
import { ExportToolbarButtons, Flash } from './components/Ui'
import { VinaAppRail, VinaCopilotDrawer, VinaI18nProvider, VinaLanguageSwitcher, VinaWorkflowMap, useVinaI18n } from './vinacore-ui/index.js'
import AdminConsentsPage from './pages/AdminConsentsPage.jsx'
import ClientsPage from './pages/ClientsPage.jsx'
import ConsentPage from './pages/ConsentPage.jsx'
import CustomerPortalPage from './pages/CustomerPortalPage.jsx'
import LicensesPage from './pages/LicensesPage.jsx'
import OrgChartFlexPage from './pages/OrgChartFlexPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import PortalPage from './pages/PortalPage.jsx'
import RbacPage from './pages/RbacPage.jsx'
import PrivacyConsentPage from './pages/PrivacyConsentPage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import SecurityPage from './pages/SecurityPage.jsx'
import SystemConfigPage from './pages/SystemConfigPage.jsx'
import UsersPage from './pages/UsersPage.jsx'

function FirstLoginConsentBanner({ user, onConfirmed }) {
  const [tier1, setTier1] = useState(true)
  const [tier2, setTier2] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const confirmNow = async () => {
    if (!tier1 || busy) return
    setBusy(true)
    setErr('')
    try {
      await consentApi.accept({
        consentProfileAndLogin: tier1,
        consentPreferencesAndAiHistory: tier2,
        policyVersion: '2026.1'
      })
      onConfirmed?.()
    } catch (e) {
      setErr(e.message || 'Không thể lưu đồng thuận.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card" style={{ borderColor: '#f59e0b', background: '#fffbeb', marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <strong style={{ color: '#92400e', fontSize: 14.5 }}>
          🛡️ Xác nhận Chính sách Bảo vệ Dữ liệu Cá nhân v2026.1 (NĐ 13/2023/NĐ-CP)
        </strong>
        <span className="pill">Tài khoản: {user.email}</span>
      </div>
      <p style={{ margin: '0 0 10px', fontSize: 13, color: '#78350f' }}>
        Tài khoản của bạn chưa ghi nhận xác nhận đồng thuận phiên bản <strong>2026.1</strong>. Vui lòng xem xét và xác nhận bên dưới hoặc quản lý chi tiết tại <Link to="/privacy-consent">Trung tâm Quyền riêng tư</Link>.
      </p>
      {err && <Flash msg={{ ok: false, text: err }} />}
      <TwoTierConsentBox
        tier1={tier1}
        tier2={tier2}
        onChangeTier1={setTier1}
        onChangeTier2={setTier2}
        disabled={busy}
      />
      <div style={{ marginTop: 12, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button type="button" className="btn" disabled={!tier1 || busy} onClick={confirmNow}>
          {busy ? 'Đang ghi nhận...' : 'Xác nhận Đồng thuận v2026.1'}
        </button>
      </div>
    </div>
  )
}

function AdminLayout({ authState, onLogout, exportErr }) {
  const { t, config } = useVinaI18n()
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [navFilter, setNavFilter] = useState('')
  const { pathname, search } = useLocation()
  const navigate = useNavigate()

  const isPortal = pathname === '/portal'
  const isUserSelfRoute = pathname === '/privacy-consent' || pathname === '/identity-hub'
  const isAdmin = !!authState.user?.roles?.some((r) => r === 'Admin' || r === 'SuperAdmin')
  const isScopedRoute = pathname === '/users' || pathname === '/org-chart'

  const navGroups = [
    {
      key: 'tier1',
      icon: '🏢', label: t('menu.tier1', 'Bước 1 · Tổ chức & Tài khoản'),
      items: [
        { to: '/org-chart', icon: '🗂️', label: t('menu.org_chart', 'Sơ đồ Tổ chức & Đa Mạng lưới') },
        ...(isAdmin ? [{ to: '/rbac', icon: '🧭', label: t('menu.rbac', 'Cấu hình Phân quyền') }] : []),
        { to: '/', icon: '📊', label: t('menu.overview', 'Tổng quan'), end: true },
        { to: '/clients', icon: '🏷️', label: t('menu.clients', 'Mạng lưới & Ứng dụng kết nối') },
        { to: '/users', icon: '👥', label: t('menu.users', 'Người dùng & Đồng thuận NĐ 13') },
        { to: '/consents', icon: '📜', label: t('menu.consents', 'Nhật ký NĐ 13/2023') }
      ]
    },
    {
      key: 'tier2',
      icon: '🔐', label: t('menu.tier2', 'Bước 2 · Đăng nhập & Cổng ứng dụng'),
      items: [
        { to: '/identity-hub', icon: '🔑', label: t('menu.identity_hub', 'Xác thực SSO, Bảo mật 2 lớp & Khóa truy cập') },
        { to: '/privacy-consent', icon: '🙈', label: t('menu.privacy', 'Quyền riêng tư NĐ 13/2023') },
        { to: '/portal', icon: '🧩', label: t('menu.portal', 'Cổng Ứng dụng (39 App)') },
        { to: '/customer', icon: '🤝', label: t('menu.customer_portal', 'Cổng Khách hàng') }
      ]
    },
    {
      key: 'tier3',
      icon: '🛡️', label: t('menu.tier3', 'Bước 3 · Giám sát & An ninh'),
      items: [
        { to: '/security', icon: '🛰️', label: t('menu.security', 'Phiên, Thu hồi Token & Bảo mật') }
      ]
    },
    {
      key: 'tier4',
      icon: '💳', label: t('menu.tier4', 'Bước 4 · Bản quyền, Cấu hình & Báo cáo'),
      items: [
        ...(isAdmin ? [{ to: '/system-config', icon: '🌐', label: t('menu.system_config', 'Cấu hình Hệ thống & Đa ngôn ngữ') }] : []),
        { to: '/licenses', icon: '🧾', label: t('menu.licenses', 'Bản quyền sử dụng & Hạn mức người dùng') },
        { to: '/oidc', icon: '📈', label: t('menu.oidc', 'Báo cáo & Giám sát kết nối') }
      ]
    }
  ]

  const [openGroups, setOpenGroups] = useState({})

  useEffect(() => {
    setMobileNavOpen(false)
  }, [pathname])

  // Direct full-page login redirect when unauthenticated (NEVER show sidebar/menu or login popup)
  if (authState.loading) {
    return (
      <div className="auth-page">
        <div className="auth-box" style={{ textAlign: 'center' }}>
          <div className="auth-brand">🔐 Mini<span>SSO</span></div>
          <p className="muted" style={{ margin: 0 }}>Đang kiểm tra phiên đăng nhập tập trung...</p>
        </div>
      </div>
    )
  }
  if (!authState.user) {
    return <Navigate to={`/login?returnUrl=${encodeURIComponent(pathname + search)}`} replace />
  }

  const doLogout = async () => {
    await authApi.logout().catch(() => {})
    onLogout()
    navigate('/login', { replace: true })
  }

  const toggleGroup = (key) => {
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const q = navFilter.trim().toLowerCase()
  const visibleGroups = q
    ? navGroups.map((g) => ({ ...g, items: g.items.filter((i) => i.label.toLowerCase().includes(q)) })).filter((g) => g.items.length > 0)
    : navGroups

  return (
    <div style={{ display: 'flex', width: '100%', minHeight: '100dvh' }}>
    <VinaAppRail activeKey="SSO" userInitial={(authState.user.email || 'U').charAt(0).toUpperCase()} userAvatarUrl={authState.user.avatarUrl || ''} companyLogoUrl="/api/v1/media/branding" />
    <div className="vc-shell" style={{ flex: 1, minWidth: 0 }}>
      {mobileNavOpen && (
        <div
          className="mobile-nav-backdrop"
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <aside className={`sidebar${sidebarCollapsed ? ' collapsed' : ''}${mobileNavOpen ? ' mobile-open' : ''}`} aria-label="Điều hướng MiniSSO">
        <div className="sidebar-head">
          <div className="brand-block">
            <div className="brand-badge">SSO</div>
            <div style={{ minWidth: 0 }}>
              <div className="brand-name">MiniSSO</div>
              <div className="brand-sub">Tài khoản · Tổ chức · Bảo mật</div>
            </div>
          </div>
          <button
            type="button"
            className="sidebar-close"
            aria-label="Đóng menu"
            onClick={() => setMobileNavOpen(false)}
          >
            ✕
          </button>
        </div>

        <div className="sidebar-search">
          <input
            type="text"
            value={navFilter}
            onChange={(e) => setNavFilter(e.target.value)}
            placeholder="Lọc nhanh menu..."
          />
        </div>

        <nav className="sidebar-nav">
          {visibleGroups.map((g) => {
            const expanded = Boolean(q) || Boolean(openGroups[g.key])
            return (
              <div key={g.key} className="sidebar-group">
                <button
                  type="button"
                  className="sidebar-group-title"
                  aria-expanded={expanded}
                  onClick={() => toggleGroup(g.key)}
                >
                  <span className="sidebar-group-label"><span className="sidebar-ico" aria-hidden="true">{g.icon}</span>{g.label}</span>
                  <span className="sidebar-group-chev">{expanded ? '▾' : '▸'}</span>
                </button>
                {expanded && g.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileNavOpen(false)}
                    className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
                  >
                    <span className="sidebar-ico" aria-hidden="true">{item.icon}</span><span>{item.label}</span>
                  </NavLink>
                ))}
              </div>
            )
          })}
        </nav>
      </aside>

      <div className="vc-main-wrap">
        <header className="vc-topbar">
          <div className="vc-topbar-left">
            <button
              type="button"
              className="vc-hamburger-btn"
              aria-label="Mở menu"
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen((v) => !v)}
            >
              ☰
            </button>
            <button
              type="button"
              className="vc-sidebar-toggle-btn"
              title={sidebarCollapsed ? 'Mở rộng menu trái' : 'Thu gọn menu trái'}
              aria-label={sidebarCollapsed ? 'Mở rộng menu trái' : 'Thu gọn menu trái'}
              onClick={() => setSidebarCollapsed((v) => !v)}
            >
              {sidebarCollapsed ? '☰' : '⇄'}
            </button>
            <div className="vc-topbar-title">
              {t('common.app_title', config['branding.company_name'] ? `${config['branding.company_name']} · Quản trị Định danh & Tổ chức` : 'Quản trị Tài khoản, Tổ chức & Bảo mật')}
            </div>
          </div>

          <div className="vc-topbar-actions">
            <VinaLanguageSwitcher />
            <Link to="/privacy-consent" className="nav-user" style={{ color: '#0f766e', background: '#f0fdfa', border: '1px solid #99f6e4' }}>
              {authState.user.tenant ? `[${authState.user.tenant}] ` : ''}{authState.user.email}
            </Link>
            <button type="button" className="btn sm gray" onClick={doLogout}>{t('common.logout', 'Đăng xuất')}</button>
          </div>
        </header>

        <main className={`wrap ${isPortal ? 'wide' : ''}`}>
          {exportErr && <Flash msg={{ ok: false, text: exportErr }} />}

          {!isPortal && !isUserSelfRoute && !isScopedRoute && !isAdmin ? (
            <AdminGate user={authState.user} onLogout={doLogout} />
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </div>
    </div>
  )
}

function AdminGate({ user, onLogout }) {
  const { pathname } = useLocation()
  if (!user) {
    return <Navigate to={`/login?returnUrl=${encodeURIComponent(pathname || '/')}`} replace />
  }
  return (
    <div className="card" style={{ maxWidth: 540, margin: '40px auto', textAlign: 'center' }}>
      <h2>Tài khoản Chuẩn (Không phải Quản trị Admin)</h2>
      <p className="muted">
        Tài khoản <strong>{user.email}</strong> có thể quản lý Quyền riêng tư NĐ 13/2023, bảo mật 2 lớp, phiên thiết bị, khóa truy cập cá nhân hoặc mở Cổng Ứng dụng.
      </p>
      <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
        <Link className="btn" to="/privacy-consent">Trung tâm Quyền riêng tư</Link>
        <Link className="btn sky" to="/identity-hub">Bảo mật 2 lớp &amp; Khóa truy cập</Link>
        <Link className="btn ghost" to="/portal">Cổng Ứng dụng</Link>
        <button type="button" className="btn gray" onClick={onLogout}>Đăng xuất</button>
      </div>
    </div>
  )
}

function buildSsoWorkflowSteps(d = {}) {
  const alerts = Number(d.securityAlerts24h || 0)
  return [
    {
      id: 'sso-b0-org',
      stepNo: 1,
      phase: 'input',
      title: 'Sơ đồ Tổ chức & Đa Mạng lưới',
      subtitle: 'Dựng cây tổ chức, mạng lưới công ty và phân quyền truy cập',
      role: 'Quản trị',
      count: d.orgUnitsCount ?? d.tenantsCount ?? 0,
      countLabel: 'đơn vị',
      status: 'ok',
      route: '/org-chart'
    },
    {
      id: 'sso-b1-clients',
      stepNo: 2,
      phase: 'input',
      title: 'Mạng lưới & Công ty',
      subtitle: 'Khai báo công ty, ứng dụng kết nối và phạm vi truy cập',
      role: 'Quản trị',
      count: d.clients ?? 0,
      countLabel: 'ứng dụng',
      status: 'ok',
      route: '/clients'
    },
    {
      id: 'sso-b2-users',
      stepNo: 3,
      phase: 'input',
      title: 'Người dùng & Đồng thuận NĐ 13/2023',
      subtitle: 'Quản lý danh bạ nhân sự & đồng thuận 2 mức v2026.1',
      role: 'HR/Admin',
      count: d.users ?? 0,
      countLabel: 'tài khoản',
      status: 'ok',
      route: '/users'
    },
    {
      id: 'sso-b3-mfa',
      stepNo: 4,
      phase: 'process',
      title: 'Xác thực SSO, Bảo mật 2 lớp & Khóa truy cập',
      subtitle: 'Đăng nhập một lần cho mọi ứng dụng, bảo mật 2 lớp & khóa truy cập cá nhân',
      role: 'Người dùng',
      count: d.mfaUsersCount ?? 0,
      countLabel: 'bật 2 lớp',
      status: 'ok',
      route: '/identity-hub'
    },
    {
      id: 'sso-b4-portal',
      stepNo: 5,
      phase: 'process',
      title: 'Cổng Truy cập 39 Ứng dụng VinaCore',
      subtitle: 'Điều hướng 1 cửa tới toàn bộ 39 ứng dụng nghiệp vụ Cloud',
      role: 'Tất cả',
      count: d.ecosystemAppsCount ?? 39,
      countLabel: 'ứng dụng',
      status: 'ok',
      route: '/portal'
    },
    {
      id: 'sso-b5-security',
      stepNo: 6,
      phase: 'approve',
      title: 'Giám sát Phiên, Thu hồi Token & Bảo mật',
      subtitle: 'Theo dõi phiên đăng nhập sống, cảnh báo an ninh & thu hồi quyền truy cập',
      role: 'Bảo mật',
      count: alerts > 0 ? alerts : (d.activeSessions ?? 0),
      countLabel: alerts > 0 ? 'cảnh báo' : 'phiên',
      status: alerts > 0 ? 'danger' : 'ok',
      route: '/security'
    },
    {
      id: 'sso-b6-licenses',
      stepNo: 7,
      phase: 'finance',
      phaseLabel: '4. Bản quyền sử dụng',
      title: 'Quản lý Bản quyền sử dụng & Hạn mức người dùng',
      subtitle: 'Cấp bản quyền theo gói công ty & kiểm soát vượt hạn mức người dùng',
      role: 'Kinh doanh',
      count: d.activeLicenses ?? 0,
      countLabel: 'bản quyền',
      status: 'ok',
      route: '/licenses'
    },
    {
      id: 'sso-b7-oidc',
      stepNo: 8,
      phase: 'done',
      title: 'Báo cáo & Giám sát kết nối',
      subtitle: 'Kiểm tra kết nối ứng dụng & nhật ký đồng thuận',
      role: 'Quản lý',
      count: d.consentsCount ?? 0,
      countLabel: 'đồng thuận',
      status: 'ok',
      route: '/oidc'
    }
  ]
}

function Dashboard({ authState, onExport, exporting }) {
  const navigate = useNavigate()
  const [d, setD] = useState(null)
  const [cache, setCache] = useState('')
  const [err, setErr] = useState('')
  const [activeStepId, setActiveStepId] = useState('sso-b4-portal')

  useEffect(() => {
    document.title = 'MiniSSO — Bảng điều khiển'
    if (authState?.loading || !authState?.user) return
    api.dashboard()
      .then((r) => { setD(r.data); setCache(r.cache) })
      .catch((e) => setErr(e.message))
  }, [authState?.loading, authState?.user])

  if (authState?.loading) return <p className="muted">Đang kiểm tra phiên đăng nhập…</p>
  if (!authState?.user) {
    return (
      <div className="card" style={{ maxWidth: 560, margin: '24px auto', textAlign: 'center' }}>
        <h2 style={{ marginTop: 0 }}>VinaCore MiniSSO — Cổng đăng nhập tập trung</h2>
        <p className="muted">Vui lòng đăng nhập tài khoản quản trị để xem bảng điều khiển, xuất báo cáo Excel/PDF và quản trị 39 ứng dụng trong hệ sinh thái.</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 14 }}>
          <Link className="btn primary" to="/login">Đăng nhập MiniSSO</Link>
          <Link className="btn" to="/portal">Mở Cổng 39 Ứng dụng</Link>
        </div>
      </div>
    )
  }
  if (err) return <Flash msg={{ ok: false, text: err }} />
  if (!d) return <p className="muted">Đang tải dữ liệu điều hành…</p>

  const workflowSteps = buildSsoWorkflowSteps(d)

  return (
    <>
      <VinaWorkflowMap
        title="Luồng Định danh Doanh nghiệp & Cổng 39 Ứng dụng (8 Bước)"
        subtitle="Sơ đồ Tổ chức → Mạng lưới & Công ty → Người dùng NĐ 13 → Đăng nhập & Bảo mật 2 lớp → Cổng 39 Ứng dụng → Giám sát Phiên → Bản quyền sử dụng → Báo cáo & Giám sát kết nối."
        steps={workflowSteps}
        activeStepId={activeStepId}
        onSelectStep={(step) => {
          setActiveStepId(step.id)
          if (step?.route) navigate(step.route)
        }}
      />

      <div className="toolbar">
        <h1 style={{ margin: 0, flex: 1 }}>
          Tổng quan {cache && <span className="pill">cache: {cache}</span>}
        </h1>
        <Link className="btn primary" to="/org-chart">🗂️ Sơ đồ Tổ chức</Link>
        <ExportToolbarButtons exporting={exporting} onExport={onExport} />
      </div>

      <div className="grid kpis" style={{ marginBottom: 16 }}>
        <div className="kpi">
          <div className="v">{d.activeUsers} / {d.users}</div>
          <div className="l">Người dùng hoạt động</div>
          <div className="s">{d.mfaUsersCount || 0} tài khoản đã bật bảo mật 2 lớp</div>
        </div>
        <div className="kpi">
          <div className="v">{d.activeClients} / {d.clients}</div>
          <div className="l">Ứng dụng kết nối</div>
          <div className="s">{d.tenantsCount || 3} công ty · {d.scopesCount || 7} phạm vi quyền</div>
        </div>
        <div className="kpi">
          <div className="v">{d.activeSessions}</div>
          <div className="l">Phiên SSO đang sống</div>
          <div className="s">{d.activeTokens} refresh token hiệu lực</div>
        </div>
        <div className="kpi">
          <div className="v">{d.consentsCount || 0}</div>
          <div className="l">Đồng thuận NĐ 13/2023</div>
          <div className="s">Chính sách v2026.1 hiệu lực</div>
        </div>
        <div className="kpi">
          <div className="v">{d.activeLicenses} / {d.totalLicenses}</div>
          <div className="l">Bản quyền sử dụng ({d.ecosystemAppsCount || 39} App)</div>
          <div className="s">{d.licenseChecks24h} lượt check 24h qua</div>
        </div>
        <div className="kpi">
          <div className="v" style={{ color: d.securityAlerts24h > 0 ? '#dc2626' : '#16a34a' }}>
            {d.securityAlerts24h}
          </div>
          <div className="l">Cảnh báo an ninh (24h)</div>
          <div className="s">Dò mật khẩu / Dùng lại phiên</div>
        </div>
      </div>

      <div className="card">
        <h2>Địa chỉ hệ thống &amp; Bảo mật</h2>
        <p className="mono" style={{ fontSize: 13.5, wordBreak: 'break-all' }}>{d.issuer}</p>
        <p className="muted" style={{ marginBottom: 0 }}>
          Đăng nhập một lần cho toàn hệ sinh thái — chữ ký số bảo vệ phiên, bắt buộc xác minh an toàn, bảo mật 2 lớp, kho khóa truy cập cá nhân, đồng thuận 2 mức NĐ 13/2023/NĐ-CP &amp; Cổng 39 ứng dụng VinaCore.
        </p>
      </div>
    </>
  )
}

function OidcPage() {
  const [o, setO] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    api.oidc().then((r) => setO(r.data)).catch((e) => setErr(e.message))
  }, [])

  if (err) return <Flash msg={{ ok: false, text: err }} />
  if (!o) return <p className="muted">Đang tải…</p>

  const rows = [
    ['Địa chỉ hệ thống', o.issuer],
    ['Tài liệu kết nối', o.discovery],
    ['Khóa xác thực công khai', o.jwks],
    ['Địa chỉ cấp quyền', o.authorize],
    ['Địa chỉ cấp phiên', o.token],
    ['Thông tin người dùng', o.userinfo],
    ['Thu hồi quyền', o.revocation_endpoint || o.revoke],
    ['Đăng xuất tập trung', o.end_session_endpoint || o.logout]
  ]

  return (
    <>
      <h1>Báo cáo &amp; Giám sát kết nối</h1>
      <p className="muted">Các ứng dụng trong hệ sinh thái kết nối an toàn qua các địa chỉ sau:</p>
      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table>
            <tbody>
              {rows.map(([k, v], i) => (
                <tr key={i}>
                  <td className="muted" style={{ width: 200, fontWeight: 600 }}>{k}</td>
                  <td className="mono" style={{ wordBreak: 'break-all' }}>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card">
        <h2>Luồng kết nối khuyến nghị</h2>
        <pre className="mono" style={{ background: '#f8fafc', padding: 12, borderRadius: 8, overflow: 'auto', margin: 0 }}>{`GET ${o.authorize}?response_type=code&client_id=<CLIENT_ID>&redirect_uri=<REDIRECT_URI>&scope=openid%20profile%20email&state=<STATE>&code_challenge=<S256_CHALLENGE>&code_challenge_method=S256

POST ${o.token}
grant_type=authorization_code&client_id=<CLIENT_ID>&code=<CODE>&redirect_uri=<REDIRECT_URI>&code_verifier=<VERIFIER>`}</pre>
      </div>
    </>
  )
}

export default function App() {
  const navigate = useNavigate()
  const [authState, setAuthState] = useState({ loading: true, user: null })
  const [exporting, setExporting] = useState('')
  const [exportErr, setExportErr] = useState('')

  const refreshMe = () => {
    authApi.me()
      .then((r) => setAuthState({ loading: false, user: r.data?.authenticated ? r.data.user : null }))
      .catch(() => setAuthState({ loading: false, user: null }))
  }

  useEffect(() => {
    if (window.location.hash && window.location.hash.startsWith('#/')) {
      navigate(window.location.hash.slice(1), { replace: true })
    }
  }, [navigate])

  useEffect(() => {
    refreshMe()
  }, [])

  const triggerExport = async (type, scope = 'sso', fileBase = 'minisso-report') => {
    if (exporting) return
    setExportErr('')
    setExporting(type)
    try {
      if (type === 'xlsx') await downloadExportFile(`${scope}.xlsx`, `${fileBase}.xlsx`)
      else await downloadExportFile(`${scope}.pdf`, `${fileBase}.pdf`)
    } catch (err) {
      setExportErr(err?.message || 'Không thể xuất báo cáo')
    } finally {
      setExporting('')
    }
  }

  return (
    <VinaI18nProvider>
      <Routes>
        <Route path="/login" element={<LoginPage onLoggedIn={(u) => { setAuthState({ loading: false, user: u }); refreshMe() }} />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/oauth/consent" element={<ConsentPage />} />
        <Route path="/customer" element={<CustomerPortalPage />} />
        <Route path="/" element={<AdminLayout authState={authState} exportErr={exportErr} onLogout={() => setAuthState({ loading: false, user: null })} />}>
          <Route index element={<Dashboard authState={authState} onExport={(t) => triggerExport(t, 'sso', 'minisso-tong-quan-idp')} exporting={exporting} />} />
          <Route path="users" element={<UsersPage onExport={(t) => triggerExport(t, 'users', 'minisso-nguoi-dung')} exporting={exporting} />} />
          <Route path="rbac" element={<RbacPage />} />
          <Route path="org-chart" element={<OrgChartFlexPage authUser={authState.user} />} />
          <Route path="clients" element={<ClientsPage onExport={(t) => triggerExport(t, 'clients', 'minisso-oidc-clients')} exporting={exporting} />} />
          <Route path="licenses" element={<LicensesPage onExport={(t) => triggerExport(t, 'licenses', 'minisso-ban-quyen-saas')} exporting={exporting} />} />
          <Route path="security" element={<SecurityPage onExport={(t) => triggerExport(t, 'security', 'minisso-nhat-ky-an-ninh')} exporting={exporting} />} />
          <Route path="consents" element={<AdminConsentsPage onExport={(t) => triggerExport(t, 'consents', 'minisso-dong-thuan-nd13')} exporting={exporting} />} />
          <Route path="oidc" element={<OidcPage />} />
          <Route path="system-config" element={<SystemConfigPage />} />
          <Route path="portal" element={<PortalPage authUser={authState.user} />} />
          <Route path="privacy-consent" element={<PrivacyConsentPage authUser={authState.user} initialTab="consent" onConsentUpdated={refreshMe} />} />
          <Route path="identity-hub" element={<PrivacyConsentPage authUser={authState.user} initialTab="mfa" onConsentUpdated={refreshMe} />} />
        </Route>
      </Routes>
      <VinaCopilotDrawer
        key={authState.user?.id || authState.user?.email || 'guest'}
        botName="SsoAdminCopilot"
        ssoLoginUrl="/login"
        roleLabel={authState.user?.roles?.join(', ') || 'Khách Portal'}
        welcomeMessage={authState.user?.roles?.some((r) => r === 'Admin' || r === 'SuperAdmin')
          ? 'Xin chào Quản trị viên! Tôi là SsoAdminCopilot — hỗ trợ tra cứu 39 dịch vụ Portal, rà soát tài khoản/phiên SSO, kiểm tra tuân thủ NĐ 13/2023 và thu hồi phiên (qua Thẻ Xác Nhận).'
          : 'Xin chào! Tôi là SsoAdminCopilot — hỗ trợ tra cứu danh mục 39 ứng dụng VinaCore Cloud. Đăng nhập tài khoản Quản trị MiniSSO để sử dụng thêm lệnh giám sát phiên & bảo mật.'}
        suggestedPrompts={authState.user?.roles?.some((r) => r === 'Admin' || r === 'SuperAdmin')
          ? [
              'Liệt kê 39 ứng dụng trên Portal VinaCore',
              'Tra cứu tài khoản và phiên đăng nhập SSO hiện tại',
              'Báo cáo tuân thủ đồng thuận NĐ 13/2023 v2026.1',
              'Thu hồi toàn bộ phiên của sales@minisso.dev lý do kiểm tra an ninh'
            ]
          : [
              'Liệt kê 39 ứng dụng trên Portal VinaCore',
              'Các ứng dụng Ô tô & Đại lý trong hệ sinh thái',
              'Các ứng dụng Kho & Chuỗi cung ứng',
              'Các ứng dụng Hóa đơn điện tử & Hợp đồng'
            ]}
        onActionConfirmed={() => refreshMe()}
      />
    </VinaI18nProvider>
  )
}
