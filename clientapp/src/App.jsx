import React, { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import {
  Building2, Network, ShieldCheck, Compass, LayoutDashboard, Tags, Users, ScrollText, LockKeyhole, KeyRound,
  EyeOff, Puzzle, Handshake, Radar, CreditCard, Globe2, ReceiptText, LineChart, ChevronDown, ChevronRight,
  Menu, X, PanelLeftClose, PanelLeftOpen, LogOut, ShieldAlert
} from 'lucide-react'
import { api, authApi, consentApi, downloadExportFile } from './api'
import { TwoTierConsentBox } from './components/ConsentBox'
import { ExportToolbarButtons, Flash } from './components/Ui'
import { VinaAppSwitcherButton, VinaCopilotDrawer, VinaI18nProvider, VinaLanguageSwitcher, VinaNotifBell, VinaRowDetailHost, VinaWorkflowMap, useVinaI18n } from './vinacore-ui/index.js'
import AdminConsentsPage from './pages/AdminConsentsPage.jsx'
import ClientDetailPage from './pages/ClientDetailPage.jsx'
import ClientsPage from './pages/ClientsPage.jsx'
import ConsentPage from './pages/ConsentPage.jsx'
import CustomerPortalPage from './pages/CustomerPortalPage.jsx'
import LicenseDetailPage from './pages/LicenseDetailPage.jsx'
import LicensesPage from './pages/LicensesPage.jsx'
import OrgChartFlexPage from './pages/OrgChartFlexPage.jsx'
import OrgUnitDetailPage from './pages/OrgUnitDetailPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import PortalPage from './pages/PortalPage.jsx'
import RbacPage from './pages/RbacPage.jsx'
import PrivacyConsentPage from './pages/PrivacyConsentPage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import SecurityPage from './pages/SecurityPage.jsx'
import SystemConfigPage from './pages/SystemConfigPage.jsx'
import UserDetailPage from './pages/UserDetailPage.jsx'
import UsersPage from './pages/UsersPage.jsx'

const IC = { size: 19, strokeWidth: 1.85, 'aria-hidden': true }

function FirstLoginConsentBanner({ user, onConfirmed }) {
  const { t } = useVinaI18n()
  const [tier1, setTier1] = useState(false)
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
      setErr(e.message || t('consent.banner.save_fail', 'Không thể lưu đồng thuận.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card" style={{ borderColor: '#f59e0b', background: '#fffbeb', marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <strong style={{ color: '#92400e', fontSize: 14.5 }}>
          <ShieldAlert {...IC} style={{ verticalAlign: '-4px', marginRight: 6 }} />{t('consent.banner.title', 'Xác nhận Chính sách Bảo vệ Dữ liệu Cá nhân v2026.1 (NĐ 13/2023/NĐ-CP)')}
        </strong>
        <span className="pill">{t('consent.banner.account', 'Tài khoản')}: {user.email}</span>
      </div>
      <p style={{ margin: '0 0 10px', fontSize: 13, color: '#78350f' }}>
        {t('consent.banner.desc_a', 'Tài khoản của bạn chưa ghi nhận xác nhận đồng thuận phiên bản')} <strong>2026.1</strong>. {t('consent.banner.desc_b', 'Vui lòng xem xét và xác nhận bên dưới hoặc quản lý chi tiết tại')} <Link to="/privacy-consent">{t('consent.banner.privacy_center', 'Trung tâm Quyền riêng tư')}</Link>.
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
          {busy ? t('consent.banner.saving', 'Đang ghi nhận...') : t('consent.banner.confirm', 'Xác nhận Đồng thuận v2026.1')}
        </button>
      </div>
    </div>
  )
}

function AdminLayout({ authState, onLogout, onConsentConfirmed, exportErr }) {
  const { t, config } = useVinaI18n()
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [navFilter, setNavFilter] = useState('')
  const { pathname, search } = useLocation()
  const navigate = useNavigate()

  const isPortal = pathname === '/portal'
  const isUserSelfRoute = pathname === '/privacy-consent' || pathname === '/identity-hub'
  const isAdmin = !!authState.user?.roles?.some((r) => r === 'Admin' || r === 'SuperAdmin')
  const isScopedRoute = pathname === '/users' || (pathname.startsWith('/users/') && pathname !== '/users/new') || pathname === '/org-chart' || pathname.startsWith('/org-chart/')

  const navGroups = [
    {
      key: 'tier1',
      icon: Building2, label: t('menu.tier1', 'Tổ chức & Tài khoản'),
      items: [
        { to: '/org-chart', icon: Network, label: t('menu.org_chart', 'Sơ đồ Tổ chức & Đa Mạng lưới') },
        ...(isAdmin ? [{ to: '/rbac', icon: Compass, label: t('menu.rbac', 'Cấu hình Phân quyền') }] : []),
        { to: '/', icon: LayoutDashboard, label: t('menu.overview', 'Tổng quan'), end: true },
        { to: '/clients', icon: Tags, label: t('menu.clients', 'Mạng lưới & Ứng dụng kết nối') },
        { to: '/users', icon: Users, label: t('menu.users', 'Người dùng & Đồng thuận NĐ 13') },
        { to: '/consents', icon: ScrollText, label: t('menu.consents', 'Nhật ký NĐ 13/2023') }
      ]
    },
    {
      key: 'tier2',
      icon: LockKeyhole, label: t('menu.tier2', 'Đăng nhập & Cổng ứng dụng'),
      items: [
        { to: '/identity-hub', icon: KeyRound, label: t('menu.identity_hub', 'Xác thực SSO, Bảo mật 2 lớp & Khóa đăng nhập') },
        { to: '/privacy-consent', icon: EyeOff, label: t('menu.privacy', 'Quyền riêng tư NĐ 13/2023') },
        { to: '/portal', icon: Puzzle, label: t('menu.portal', 'Cổng Ứng dụng') },
        { to: '/customer', icon: Handshake, label: t('menu.customer_portal', 'Cổng Khách hàng') }
      ]
    },
    {
      key: 'tier3',
      icon: ShieldCheck, label: t('menu.tier3', 'Giám sát & An ninh'),
      items: [
        { to: '/security', icon: Radar, label: t('menu.security', 'Phiên đăng nhập & Bảo mật') }
      ]
    },
    {
      key: 'tier4',
      icon: CreditCard, label: t('menu.tier4', 'Bản quyền, Cấu hình & Báo cáo'),
      items: [
        ...(isAdmin ? [{ to: '/system-config', icon: Globe2, label: t('menu.system_config', 'Cấu hình Hệ thống & Đa ngôn ngữ') }] : []),
        { to: '/licenses', icon: ReceiptText, label: t('menu.licenses', 'Bản quyền sử dụng & Hạn mức người dùng') },
        { to: '/oidc', icon: LineChart, label: t('menu.oidc', 'Báo cáo kết nối') }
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
          <div className="auth-brand"><LockKeyhole size={22} strokeWidth={1.85} aria-hidden="true" style={{ verticalAlign: '-3px', marginRight: 6 }} />Mini<span>SSO</span></div>
          <p className="muted" style={{ margin: 0 }}>{t('common.checking_session', 'Đang kiểm tra phiên đăng nhập tập trung...')}</p>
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
    <div className="vc-shell">
      <VinaRowDetailHost />
      {mobileNavOpen && (
        <div
          className="mobile-nav-backdrop"
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <aside className={`sidebar${sidebarCollapsed ? ' collapsed' : ''}${mobileNavOpen ? ' mobile-open' : ''}`} aria-label={t('nav.aria', 'Điều hướng MiniSSO')}>
        <div className="sidebar-head">
          <div className="brand-block">
            <div className="brand-badge"><ShieldCheck size={19} strokeWidth={1.85} aria-hidden="true" /></div>
            <div style={{ minWidth: 0 }}>
              <div className="brand-name">MiniSSO</div>
              <div className="brand-sub">{t('brand.tagline', 'Tài khoản · Tổ chức · Bảo mật')}</div>
            </div>
          </div>
          <button
            type="button"
            className="sidebar-close"
            aria-label={t('nav.close', 'Đóng menu')}
            onClick={() => setMobileNavOpen(false)}
          >
            <X {...IC} />
          </button>
        </div>

        <div className="sidebar-search">
          <input
            type="text"
            value={navFilter}
            onChange={(e) => setNavFilter(e.target.value)}
            placeholder={t('nav.filter', 'Lọc nhanh menu...')}
            aria-label={t('nav.filter', 'Lọc nhanh menu...')}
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
                  <span className="sidebar-group-label"><span className="sidebar-ico" aria-hidden="true"><g.icon {...IC} /></span><span>{g.label}</span></span>
                  <span className="sidebar-group-chev" aria-hidden="true">{expanded ? <ChevronDown size={16} strokeWidth={1.85} /> : <ChevronRight size={16} strokeWidth={1.85} />}</span>
                </button>
                {expanded && g.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileNavOpen(false)}
                    className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
                  >
                    <span className="sidebar-ico" aria-hidden="true"><item.icon {...IC} /></span><span>{item.label}</span>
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
              aria-label={t('nav.open', 'Mở menu')}
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen((v) => !v)}
            >
              <Menu {...IC} />
            </button>
            <button
              type="button"
              className="vc-sidebar-toggle-btn"
              title={sidebarCollapsed ? t('nav.expand', 'Mở rộng menu trái') : t('nav.collapse', 'Thu gọn menu trái')}
              aria-label={sidebarCollapsed ? t('nav.expand', 'Mở rộng menu trái') : t('nav.collapse', 'Thu gọn menu trái')}
              onClick={() => setSidebarCollapsed((v) => !v)}
            >
              {sidebarCollapsed ? <PanelLeftOpen {...IC} /> : <PanelLeftClose {...IC} />}
            </button>
            <VinaAppSwitcherButton />
            <div className="vc-topbar-title">
              {config['branding.company_name']
                ? `${config['branding.company_name']} · ${t('common.app_title_short', 'Quản trị Định danh & Tổ chức')}`
                : t('common.app_title', 'Quản trị Tài khoản, Tổ chức & Bảo mật')}
            </div>
          </div>

          <div className="vc-topbar-actions">
            <VinaNotifBell />
            <VinaLanguageSwitcher />
            <Link to="/privacy-consent" className="nav-user">
              {authState.user.tenant ? `[${authState.user.tenant}] ` : ''}{authState.user.email}
            </Link>
            <button type="button" className="btn sm gray" onClick={doLogout}><LogOut size={16} strokeWidth={1.85} aria-hidden="true" /><span className="btn-label">{t('common.logout', 'Đăng xuất')}</span></button>
          </div>
        </header>

        <main className={`wrap ${isPortal ? 'wide' : ''}`}>
          {exportErr && <Flash msg={{ ok: false, text: exportErr }} />}
          {authState.user?.needsConsentConfirmation === true && (
            <FirstLoginConsentBanner user={authState.user} onConfirmed={onConsentConfirmed} />
          )}

          {!isPortal && !isUserSelfRoute && !isScopedRoute && !isAdmin ? (
            <AdminGate user={authState.user} onLogout={doLogout} />
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </div>
  )
}

function AdminGate({ user, onLogout }) {
  const { t } = useVinaI18n()
  const { pathname } = useLocation()
  if (!user) {
    return <Navigate to={`/login?returnUrl=${encodeURIComponent(pathname || '/')}`} replace />
  }
  return (
    <div className="card" style={{ maxWidth: 540, margin: '40px auto', textAlign: 'center' }}>
      <h2>{t('gate.title', 'Tài khoản Chuẩn (Không phải Quản trị Admin)')}</h2>
      <p className="muted">
        {t('gate.account', 'Tài khoản')} <strong>{user.email}</strong> {t('gate.desc', 'có thể quản lý Quyền riêng tư NĐ 13/2023, bảo mật 2 lớp, phiên thiết bị, khóa truy cập cá nhân hoặc mở Cổng Ứng dụng.')}
      </p>
      <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
        <Link className="btn" to="/privacy-consent"><EyeOff size={16} strokeWidth={1.85} aria-hidden="true" />{t('gate.privacy', 'Trung tâm Quyền riêng tư')}</Link>
        <Link className="btn sky" to="/identity-hub"><KeyRound size={16} strokeWidth={1.85} aria-hidden="true" />{t('gate.identity', 'Bảo mật 2 lớp & Khóa truy cập')}</Link>
        <Link className="btn ghost" to="/portal"><Puzzle size={16} strokeWidth={1.85} aria-hidden="true" />{t('menu.portal', 'Cổng Ứng dụng')}</Link>
        <button type="button" className="btn gray" onClick={onLogout}><LogOut size={16} strokeWidth={1.85} aria-hidden="true" />{t('common.logout', 'Đăng xuất')}</button>
      </div>
    </div>
  )
}

function buildSsoWorkflowSteps(d = {}, t = (_k, f) => f) {
  const alerts = Number(d.securityAlerts24h || 0)
  const raw = [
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
      title: 'Xác thực SSO, Bảo mật 2 lớp & Khóa đăng nhập',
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
      title: `Cổng Truy cập ${d.ecosystemAppsCount ?? ''} Ứng dụng VinaCore`.replace('  ', ' '),      subtitle: 'Điều hướng 1 cửa tới toàn bộ ứng dụng nghiệp vụ Cloud',
      role: 'Tất cả',
      count: d.ecosystemAppsCount ?? 0,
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
      title: 'Báo cáo kết nối',
      subtitle: 'Kiểm tra kết nối ứng dụng & nhật ký đồng thuận',
      role: 'Quản lý',
      count: d.consentsCount ?? 0,
      countLabel: 'đồng thuận',
      status: 'ok',
      route: '/oidc'
    }
  ]
  return raw.map((s) => {
    const rawTitle = s.id === 'sso-b4-portal'
      ? t('wf.sso-b4-portal.title', s.title).replace('{n}', d.ecosystemAppsCount ?? '')
      : t(`wf.${s.id}.title`, s.title)
    return {
      ...s,
      title: rawTitle,
      subtitle: t(`wf.${s.id}.subtitle`, s.subtitle),
      role: t(`wf.${s.id}.role`, s.role),
      countLabel: t(`wf.${s.id}.count_label`, s.countLabel),
      badge: t(`wf.${s.id}.badge`, `B${s.stepNo}`),
      stage: t(`wf.${s.id}.stage`, s.phaseLabel || ''),
      ...(s.phaseLabel ? { phaseLabel: t(`wf.${s.id}.phase`, s.phaseLabel) } : {})
    }
  })
}

function Dashboard({ authState, onExport, exporting }) {
  const { t } = useVinaI18n()
  const navigate = useNavigate()
  const [d, setD] = useState(null)
  const [cache, setCache] = useState('')
  const [err, setErr] = useState('')
  const [activeStepId, setActiveStepId] = useState('sso-b4-portal')

  useEffect(() => {
    document.title = t('dash.doc_title', 'MiniSSO — Bảng điều khiển')
    if (authState?.loading || !authState?.user) return
    api.dashboard()
      .then((r) => { setD(r.data); setCache(r.cache) })
      .catch((e) => setErr(e.message))
  }, [authState?.loading, authState?.user])

  if (authState?.loading) return <p className="muted">{t('common.checking_session_short', 'Đang kiểm tra phiên đăng nhập…')}</p>
  if (!authState?.user) {
    return (
      <div className="card" style={{ maxWidth: 560, margin: '24px auto', textAlign: 'center' }}>
        <h2 style={{ marginTop: 0 }}>{t('dash.guest_title', 'VinaCore MiniSSO — Cổng đăng nhập tập trung')}</h2>
        <p className="muted">{t('dash.guest_desc', 'Vui lòng đăng nhập tài khoản quản trị để xem bảng điều khiển, xuất báo cáo Excel/PDF và quản trị 39 ứng dụng trong hệ sinh thái.')}</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 14 }}>
          <Link className="btn primary" to="/login">{t('dash.login_btn', 'Đăng nhập MiniSSO')}</Link>
          <Link className="btn" to="/portal">{t('dash.open_portal', 'Mở Cổng 39 Ứng dụng')}</Link>
        </div>
      </div>
    )
  }
  if (err) return <Flash msg={{ ok: false, text: err }} />
  if (!d) return <p className="muted">{t('dash.loading', 'Đang tải dữ liệu điều hành…')}</p>

  const workflowSteps = buildSsoWorkflowSteps(d, t)

  return (
    <>
      <VinaWorkflowMap
        title={t('dash.wf_title', 'Luồng Định danh Doanh nghiệp & Cổng 39 Ứng dụng (8 Bước)')}
        subtitle={t('dash.wf_subtitle', 'Sơ đồ Tổ chức → Mạng lưới & Công ty → Người dùng NĐ 13 → Đăng nhập & Bảo mật 2 lớp → Cổng 39 Ứng dụng → Giám sát Phiên → Bản quyền sử dụng → Báo cáo & Giám sát kết nối.')}
        steps={workflowSteps}
        activeStepId={activeStepId}
        onSelectStep={(step) => {
          setActiveStepId(step.id)
          if (step?.route) navigate(step.route)
        }}
      />

      <div className="toolbar">
        <h1 style={{ margin: 0, flex: 1 }}>
          {t('menu.overview', 'Tổng quan')} {cache && <span className="pill">{t('dash.cache', 'bộ nhớ đệm')}: {cache}</span>}
        </h1>
        <Link className="btn primary" to="/org-chart"><Network size={18} strokeWidth={1.85} aria-hidden="true" />{t('dash.org_chart_btn', 'Sơ đồ Tổ chức')}</Link>
        <ExportToolbarButtons exporting={exporting} onExport={onExport} />
      </div>

      <div className="grid kpis" style={{ marginBottom: 16 }}>
        <div className="kpi">
          <span className="kpi-ico"><Users {...IC} /></span>
          <div className="v">{d.activeUsers} / {d.users}</div>
          <div className="l">{t('dash.kpi_users', 'Người dùng hoạt động')}</div>
          <div className="s">{d.mfaUsersCount || 0} {t('dash.kpi_users_sub', 'tài khoản đã bật bảo mật 2 lớp')}</div>
        </div>
        <div className="kpi">
          <span className="kpi-ico"><Puzzle {...IC} /></span>
          <div className="v">{d.activeClients} / {d.clients}</div>
          <div className="l">{t('dash.kpi_clients', 'Ứng dụng kết nối')}</div>
          <div className="s">{d.tenantsCount || 3} {t('dash.companies', 'công ty')} · {d.scopesCount || 7} {t('dash.scopes', 'phạm vi quyền')}</div>
        </div>
        <div className="kpi">
          <span className="kpi-ico"><KeyRound {...IC} /></span>
          <div className="v">{d.activeSessions}</div>
          <div className="l">{t('dash.kpi_sessions', 'Phiên SSO đang sống')}</div>
          <div className="s">{d.activeTokens} {t('dash.kpi_sessions_sub', 'refresh token hiệu lực')}</div>
        </div>
        <div className="kpi">
          <span className="kpi-ico"><ScrollText {...IC} /></span>
          <div className="v">{d.consentsCount || 0}</div>
          <div className="l">{t('dash.kpi_consents', 'Đồng thuận NĐ 13/2023')}</div>
          <div className="s">{t('dash.kpi_consents_sub', 'Chính sách v2026.1 hiệu lực')}</div>
        </div>
        <div className="kpi">
          <span className="kpi-ico"><ReceiptText {...IC} /></span>
          <div className="v">{d.activeLicenses} / {d.totalLicenses}</div>
          <div className="l">{t('dash.kpi_licenses', 'Bản quyền sử dụng')} ({d.ecosystemAppsCount || 39} {t('dash.apps_unit', 'App')})</div>
          <div className="s">{d.licenseChecks24h} {t('dash.kpi_licenses_sub', 'lượt check 24h qua')}</div>
        </div>
        <div className="kpi">
          <span className={`kpi-ico ${d.securityAlerts24h > 0 ? 'danger' : ''}`}><ShieldAlert {...IC} /></span>
          <div className="v" style={{ color: d.securityAlerts24h > 0 ? '#dc2626' : '#00703c' }}>
            {d.securityAlerts24h}
          </div>
          <div className="l">{t('dash.kpi_alerts', 'Cảnh báo an ninh (24h)')}</div>
          <div className="s">{t('dash.kpi_alerts_sub', 'Dò mật khẩu / Dùng lại phiên')}</div>
        </div>
      </div>

      <div className="card">
        <h2>{t('dash.system_addr', 'Địa chỉ hệ thống & Bảo mật')}</h2>
        <p className="mono" style={{ fontSize: 13.5, overflowWrap: 'anywhere' }}>{d.issuer}</p>
        <p className="muted" style={{ marginBottom: 0 }}>
          {t('dash.system_desc', 'Đăng nhập một lần cho toàn hệ sinh thái — chữ ký số bảo vệ phiên, bắt buộc xác minh an toàn, bảo mật 2 lớp, kho khóa truy cập cá nhân, đồng thuận 2 mức NĐ 13/2023/NĐ-CP & Cổng 39 ứng dụng VinaCore.')}
        </p>
      </div>
    </>
  )
}

function OidcPage() {
  const { t } = useVinaI18n()
  const [o, setO] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    api.oidc().then((r) => setO(r.data)).catch((e) => setErr(e.message))
  }, [])

  if (err) return <Flash msg={{ ok: false, text: err }} />
  if (!o) return <p className="muted">{t('common.loading', 'Đang tải…')}</p>

  const rows = [
    [t('oidc.issuer', 'Địa chỉ hệ thống'), o.issuer, Globe2],
    [t('oidc.discovery', 'Tài liệu kết nối (Discovery)'), o.discovery, Compass],
    [t('oidc.jwks', 'Khóa xác thực công khai (JWKS)'), o.jwks, KeyRound],
    [t('oidc.authorize', 'Địa chỉ cấp quyền'), o.authorize, ShieldCheck],
    [t('oidc.token', 'Địa chỉ cấp phiên'), o.token, LockKeyhole],
    [t('oidc.userinfo', 'Thông tin người dùng'), o.userinfo, Users],
    [t('oidc.revoke', 'Thu hồi quyền'), o.revocation_endpoint || o.revoke, ShieldAlert],
    [t('oidc.logout', 'Đăng xuất tập trung'), o.end_session_endpoint || o.logout, LogOut]
  ]

  return (
    <>
      <h1><LineChart {...IC} style={{ verticalAlign: '-4px', marginRight: 8 }} />{t('oidc.title', 'Báo cáo & Giám sát kết nối')}</h1>
      <p className="muted">{t('oidc.subtitle', 'Các ứng dụng trong hệ sinh thái kết nối an toàn qua các địa chỉ sau:')}</p>
      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table>
            <tbody>
              {rows.map(([k, v, RowIcon], i) => (
                <tr key={i}>
                  <td className="muted" style={{ width: 240, fontWeight: 600 }}><RowIcon size={16} strokeWidth={1.85} aria-hidden="true" style={{ verticalAlign: '-3px', marginRight: 8 }} />{k}</td>
                  <td className="mono" style={{ wordBreak: 'break-all' }}>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card">
        <h2>{t('oidc.flow_title', 'Luồng kết nối khuyến nghị')}</h2>
        <pre className="mono" style={{ background: '#f8fafc', padding: 12, borderRadius: 8, overflow: 'auto', margin: 0 }}>{`GET ${o.authorize}?response_type=code&client_id=<CLIENT_ID>&redirect_uri=<REDIRECT_URI>&scope=openid%20profile%20email&state=<STATE>&code_challenge=<S256_CHALLENGE>&code_challenge_method=S256

POST ${o.token}
grant_type=authorization_code&client_id=<CLIENT_ID>&code=<CODE>&redirect_uri=<REDIRECT_URI>&code_verifier=<VERIFIER>`}</pre>
      </div>
    </>
  )
}

export default function App() {
  return (
    <VinaI18nProvider>
      <AppInner />
    </VinaI18nProvider>
  )
}

function AppInner() {
  const { t } = useVinaI18n()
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
      setExportErr(err?.message || t('common.export_fail', 'Không thể xuất báo cáo'))
    } finally {
      setExporting('')
    }
  }

  const isAdminUser = !!authState.user?.roles?.some((r) => r === 'Admin' || r === 'SuperAdmin')

  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginPage onLoggedIn={(u) => { setAuthState({ loading: false, user: u }); refreshMe() }} />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/oauth/consent" element={<ConsentPage />} />
        <Route path="/customer" element={<CustomerPortalPage authUser={authState.user} />} />
        <Route path="/" element={<AdminLayout authState={authState} exportErr={exportErr} onLogout={() => setAuthState({ loading: false, user: null })} onConsentConfirmed={refreshMe} />}>
          <Route index element={<Dashboard authState={authState} onExport={(t) => triggerExport(t, 'sso', 'minisso-tong-quan-idp')} exporting={exporting} />} />
          <Route path="users" element={<UsersPage currentUserEmail={authState.user?.email} onExport={(t) => triggerExport(t, 'users', 'minisso-nguoi-dung')} exporting={exporting} />} />
          <Route path="users/new" element={<UserDetailPage mode="create" currentUserEmail={authState.user?.email} />} />
          <Route path="users/:id" element={<UserDetailPage currentUserEmail={authState.user?.email} />} />
          <Route path="rbac" element={<RbacPage />} />
          <Route path="org-chart" element={<OrgChartFlexPage authUser={authState.user} />} />
          <Route path="org-chart/units/:id" element={<OrgUnitDetailPage authUser={authState.user} />} />
          <Route path="clients" element={<ClientsPage onExport={(t) => triggerExport(t, 'clients', 'minisso-oidc-clients')} exporting={exporting} />} />
          <Route path="clients/new" element={<ClientDetailPage mode="create" />} />
          <Route path="clients/:id" element={<ClientDetailPage />} />
          <Route path="licenses" element={<LicensesPage onExport={(t) => triggerExport(t, 'licenses', 'minisso-ban-quyen-saas')} exporting={exporting} />} />
          <Route path="licenses/new" element={<LicenseDetailPage mode="create" />} />
          <Route path="licenses/:id" element={<LicenseDetailPage />} />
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
        roleLabel={authState.user?.roles?.join(', ') || t('copilot.guest_role', 'Khách Portal')}
        welcomeMessage={isAdminUser
          ? t('copilot.welcome_admin', 'Xin chào Quản trị viên! Tôi là SsoAdminCopilot — hỗ trợ tra cứu 39 dịch vụ Portal, rà soát tài khoản/phiên SSO, kiểm tra tuân thủ NĐ 13/2023 và thu hồi phiên (qua Thẻ Xác Nhận).')
          : t('copilot.welcome_guest', 'Xin chào! Tôi là SsoAdminCopilot — hỗ trợ tra cứu danh mục 39 ứng dụng VinaCore Cloud. Đăng nhập tài khoản Quản trị MiniSSO để sử dụng thêm lệnh giám sát phiên & bảo mật.')}
        suggestedPrompts={isAdminUser
          ? [
              t('copilot.p_list_apps', 'Liệt kê 39 ứng dụng trên Portal VinaCore'),
              t('copilot.p_lookup_sessions', 'Tra cứu tài khoản và phiên đăng nhập SSO hiện tại'),
              t('copilot.p_consent_report', 'Báo cáo tuân thủ đồng thuận NĐ 13/2023 v2026.1'),
              t('copilot.p_revoke', 'Thu hồi toàn bộ phiên của sales@minisso.dev lý do kiểm tra an ninh')
            ]
          : [
              t('copilot.p_list_apps', 'Liệt kê 39 ứng dụng trên Portal VinaCore'),
              t('copilot.p_auto', 'Các ứng dụng Ô tô & Đại lý trong hệ sinh thái'),
              t('copilot.p_supply', 'Các ứng dụng Kho & Chuỗi cung ứng'),
              t('copilot.p_invoice', 'Các ứng dụng Hóa đơn điện tử & Hợp đồng')
            ]}
        onActionConfirmed={() => refreshMe()}
      />
    </>
  )
}
