import SsoLoadingStage from './components/SsoLoadingStage.jsx'
import { useSsoChrome } from './components/useSsoChrome.js'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import {
  Network, ShieldCheck, Compass, Users, ScrollText, LockKeyhole, KeyRound,
  EyeOff, Puzzle, Globe2, ReceiptText, LineChart, LogOut, ShieldAlert, Copy, RefreshCw
} from 'lucide-react'
import { api, authApi, consentApi, downloadExportFile } from './api'
import { TwoTierConsentBox } from './components/ConsentBox'
import PendingAccess from './components/PendingAccess.jsx'
import { ExportToolbarButtons, Flash } from './components/Ui'
import { VinaCopilotDrawer, VinaI18nProvider, VinaLanguageSwitcher, VinaNotifBell, VinaRowDetailHost, VinaSkyTopbar, VinaWorkflowMap, useVinaI18n } from './vinacore-ui/index.js'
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
import { PortalAppGlyph } from './pages/PortalAppGlyph.jsx'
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
  const [activeVersion, setActiveVersion] = useState(user?.consentVersion || '2026.1')

  useEffect(() => {
    let alive = true
    consentApi.policy()
      .then((res) => {
        const ver = res?.data?.policyVersion
        if (alive && ver) setActiveVersion(ver)
      })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  const confirmNow = async () => {
    if (!tier1 || busy) return
    setBusy(true)
    setErr('')
    try {
      await consentApi.accept({
        consentProfileAndLogin: tier1,
        consentPreferencesAndAiHistory: tier2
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
          <ShieldAlert {...IC} style={{ verticalAlign: '-4px', marginRight: 6 }} />{t('consent.banner.title', `Xác nhận Chính sách Bảo vệ Dữ liệu Cá nhân v${activeVersion} (NĐ 13/2023/NĐ-CP)`)}
        </strong>
        <span className="pill">{t('consent.banner.account', 'Tài khoản')}: {user.email}</span>
      </div>
      <p style={{ margin: '0 0 10px', fontSize: 13, color: '#78350f' }}>
        {t('consent.banner.desc_a', 'Tài khoản của bạn chưa ghi nhận xác nhận đồng thuận phiên bản')} <strong>{activeVersion}</strong>. {t('consent.banner.desc_b', 'Vui lòng xem xét và xác nhận bên dưới hoặc quản lý chi tiết tại')} <Link to="/privacy-consent">{t('consent.banner.privacy_center', 'Trung tâm Quyền riêng tư')}</Link>.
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
          {busy ? t('consent.banner.saving', 'Đang ghi nhận...') : t('consent.banner.confirm', `Xác nhận Đồng thuận v${activeVersion}`)}
        </button>
      </div>
    </div>
  )
}

function AdminLayout({ authState, onLogout, onConsentConfirmed, onRetrySession, exportErr }) {
  const { t, config, lang } = useVinaI18n()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()

  const shellRef = useSsoChrome(!authState.loading && !!authState.user)
  const isPortal = pathname === '/portal'
  const isUserSelfRoute = pathname === '/privacy-consent' || pathname === '/identity-hub'
  const isAdmin = !!authState.user?.roles?.some((r) => r === 'Admin' || r === 'SuperAdmin')
  const isPending = !!authState.user?.pendingAccess && !isAdmin // quản trị vẫn cần menu để tự gán công ty
  const isScopedRoute = pathname === '/users' || (pathname.startsWith('/users/') && pathname !== '/users/new') || pathname === '/org-chart' || pathname.startsWith('/org-chart/')

  const navGroups = useMemo(() => isPending ? [{
    id: 'self',
    label: t('pending.menu', 'Tài khoản của tôi'),
    items: [
      { id: 'portal', to: '/portal', label: t('pending.status', 'Tình trạng cấp quyền') },
      { id: 'identity-hub', to: '/identity-hub', label: t('pending.profile', 'Hồ sơ và xác thực') },
      { id: 'privacy-consent', to: '/privacy-consent', label: t('pending.privacy', 'Quyền riêng tư') }
    ]
  }] : [
    {
      id: 'tier1',
      label: t('menu.tier1', 'Tổ chức & Tài khoản'),
      items: [
        { id: 'overview', to: '/', label: t('menu.overview', 'Tổng quan'), end: true },
        { id: 'org-chart', to: '/org-chart', label: t('menu.org_chart', 'Sơ đồ Tổ chức & Đa Mạng lưới') },
        ...(isAdmin ? [{ id: 'rbac', to: '/rbac', label: t('menu.rbac', 'Cấu hình Phân quyền') }] : []),
        { id: 'clients', to: '/clients', label: t('menu.clients', 'Ứng dụng kết nối & Tenant OIDC') },
        { id: 'users', to: '/users', label: t('menu.users', 'Người dùng & Đồng thuận NĐ 13') },
        { id: 'consents', to: '/consents', label: t('menu.consents', 'Nhật ký NĐ 13/2023') }
      ]
    },
    {
      id: 'tier2',
      label: t('menu.tier2', 'Đăng nhập & Cổng ứng dụng'),
      items: [
        { id: 'portal', to: '/portal', label: t('menu.portal', 'Cổng Ứng dụng') },
        { id: 'customer', to: '/customer', label: t('menu.customer_portal', 'Cổng Khách hàng') },
        { id: 'identity-hub', to: '/identity-hub', label: t('menu.identity_hub', 'Xác thực 2 lớp & Khóa truy cập') },
        { id: 'privacy-consent', to: '/privacy-consent', label: t('menu.privacy', 'Quyền riêng tư NĐ 13/2023') }
      ]
    },
    {
      id: 'tier3',
      label: t('menu.tier3', 'Giám sát & An ninh'),
      items: [
        { id: 'security', to: '/security', label: t('menu.security', 'Phiên đăng nhập & Bảo mật') },
        { id: 'oidc', to: '/oidc', label: t('menu.oidc', 'Báo cáo kết nối') }
      ]
    },
    {
      id: 'tier4',
      label: t('menu.tier4', 'Bản quyền & Cấu hình'),
      items: [
        { id: 'licenses', to: '/licenses', label: t('menu.licenses', 'Bản quyền sử dụng & Hạn mức người dùng') },
        ...(isAdmin ? [{ id: 'system-config', to: '/system-config', label: t('menu.system_config', 'Cấu hình Hệ thống & Đa ngôn ngữ') }] : [])
      ]
    }
  ], [isAdmin, isPending, t])

  // Direct full-page login redirect when unauthenticated (NEVER show navigation/menu or login popup)
  if (authState.loading) {
    const label = authState.phase === 'slow'
      ? (lang === 'en' ? 'The system is taking longer to respond. Your session has not been verified yet.' : 'Hệ thống đang phản hồi chậm. Chưa xác minh được phiên đăng nhập…')
      : t('common.checking_session', 'Đang kiểm tra phiên đăng nhập tập trung...')
    return <SsoLoadingStage full label={label} />
  }
  if (authState.phase === 'unavailable') {
    const timeout = authState.reason === 'timeout'
    const title = lang === 'en' ? 'Your session could not be verified' : 'Chưa xác minh được phiên đăng nhập'
    const detail = timeout
      ? (lang === 'en' ? 'The 70-second wait ended without a verified response. Your session has not been confirmed.' : 'Đã chờ phản hồi 70 giây nhưng chưa xác minh được phiên đăng nhập.')
      : (lang === 'en' ? 'The session check did not return a valid response. No protected data is shown.' : 'Kiểm tra phiên chưa trả về trạng thái hợp lệ. Chưa hiển thị dữ liệu được bảo vệ.')
    return <section className="sso-session-unavailable" aria-labelledby="sso-session-unavailable-title">
      <div className="sso-session-panel">
        <div className="sso-session-mark" aria-hidden="true"><ShieldAlert size={36} strokeWidth={1.6} /></div>
        <div role="status" aria-live="polite" aria-atomic="true">
          <div className="sso-session-brand">MiniSSO</div>
          <h1 id="sso-session-unavailable-title">{title}</h1>
          <p>{detail}{authState.httpStatus ? ' (HTTP '+authState.httpStatus+')' : ''}</p>
        </div>
        <button type="button" className="sso-session-retry" onClick={onRetrySession}><RefreshCw {...IC} />{lang === 'en' ? 'Try again' : 'Thử lại'}</button>
      </div>
    </section>
  }
  if (!authState.user) {
    return <Navigate to={`/login?returnUrl=${encodeURIComponent(pathname + search)}`} replace />
  }

  if (isPending && !isPortal && !isUserSelfRoute) return <Navigate to="/portal" replace />

  const doLogout = async () => {
    try { sessionStorage.removeItem('vc_edge_synced_sid') } catch (err) { console.warn('sessionStorage clear skipped:', err) }
    const res = await authApi.logout().catch(() => null)
    onLogout()
    if (res?.data?.edgeLogoutUrl) {
      window.location.assign(res.data.edgeLogoutUrl)
      return
    }
    navigate('/login?checked=1', { replace: true })
  }

  return (
    <div className="vsky-shell minisso-shell" ref={shellRef}>
      <VinaRowDetailHost />
      <VinaSkyTopbar
        brandName="MiniSSO"
        brandSub={config['branding.company_name'] || ''}
        brandMark="SS"
        brandIcon={<ShieldCheck size={17} strokeWidth={2.1} aria-hidden="true" />}
        onBrandClick={() => navigate('/')}
        groups={navGroups}
        activePath={pathname}
        onNavigate={(item) => item?.to && navigate(item.to)}
        showAppSwitcher={!isPending}
        appSwitcherProps={{ AppGlyph: PortalAppGlyph }}
        rightSlot={(
          <>
            <VinaNotifBell />
            <VinaLanguageSwitcher />
            <Link to="/privacy-consent" className="nav-user" title={`${authState.user.tenant ? `[${authState.user.tenant}] ` : ''}${authState.user.email}`}>
              {authState.user.tenant ? `[${authState.user.tenant}] ` : ''}{authState.user.email}
            </Link>
            <button type="button" className="btn sm gray" onClick={doLogout}>
              <LogOut size={16} strokeWidth={1.85} aria-hidden="true" />
              <span className="btn-label">{t('common.logout', 'Đăng xuất')}</span>
            </button>
          </>
        )}
      />

      <main className="vsky-main">
        {exportErr && <Flash msg={{ ok: false, text: exportErr }} />}
        {authState.user?.needsConsentConfirmation === true && (
          <FirstLoginConsentBanner user={authState.user} onConfirmed={onConsentConfirmed} />
        )}

        {isPending && !isUserSelfRoute ? (
          <PendingAccess user={authState.user} onRecheck={onConsentConfirmed} onLogout={doLogout} />
        ) : !isPortal && !isUserSelfRoute && !isScopedRoute && !isAdmin ? (
          <AdminGate user={authState.user} onLogout={doLogout} />
        ) : (
          <Outlet />
        )}
      </main>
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
    <section className="card sso-admin-gate" aria-labelledby="sso-admin-gate-title">
      <h2 id="sso-admin-gate-title">{t('gate.title', 'Tài khoản Chuẩn (Không phải Quản trị Admin)')}</h2>
      <p className="muted">
        {t('gate.account', 'Tài khoản')} <strong>{user.email}</strong> {t('gate.desc', 'có thể quản lý Quyền riêng tư NĐ 13/2023, bảo mật 2 lớp, phiên thiết bị, khóa truy cập cá nhân hoặc mở Cổng Ứng dụng.')}
      </p>
      <div className="sso-admin-gate-actions">
        <Link className="btn" to="/privacy-consent"><EyeOff size={16} strokeWidth={1.85} aria-hidden="true" /><span>{t('gate.privacy', 'Trung tâm Quyền riêng tư')}</span></Link>
        <Link className="btn sky" to="/identity-hub"><KeyRound size={16} strokeWidth={1.85} aria-hidden="true" /><span>{t('gate.identity', 'Bảo mật 2 lớp & Khóa truy cập')}</span></Link>
        <Link className="btn ghost" to="/portal"><Puzzle size={16} strokeWidth={1.85} aria-hidden="true" /><span>{t('menu.portal', 'Cổng Ứng dụng')}</span></Link>
        <button type="button" className="btn gray" onClick={onLogout}><LogOut size={16} strokeWidth={1.85} aria-hidden="true" /><span>{t('common.logout', 'Đăng xuất')}</span></button>
      </div>
    </section>
  )
}

function buildSsoWorkflowSteps(d, t = (_k, f) => f) {
  const alerts = d.securityAlerts24h
  const raw = [
    {
      id: 'sso-b0-org',
      stepNo: 1,
      phase: 'input',
      title: 'Sơ đồ Tổ chức & Đa Mạng lưới',
      subtitle: 'Dựng cây pháp nhân, đa mạng lưới tổ chức và phân quyền truy cập',
      role: 'Quản trị',
      count: d.legalOrgsCount,
      countLabel: d.orgNetworksCount ? `tổ chức · ${d.orgNetworksCount} mạng lưới` : 'tổ chức',
      status: 'ok',
      route: '/org-chart'
    },
    {
      id: 'sso-b1-clients',
      stepNo: 2,
      phase: 'input',
      title: 'Ứng dụng kết nối & Tenant OIDC',
      subtitle: 'Khai báo ứng dụng OAuth/OIDC, phạm vi quyền & Tenant đăng nhập',
      role: 'Quản trị',
      count: d.clients,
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
      count: d.users,
      countLabel: 'tài khoản',
      status: 'ok',
      route: '/users',
      passLabel: 'Xác thực 2 lớp',
      passRoute: '/identity-hub',
      failLabel: 'Đồng thuận NĐ 13',
      failRoute: '/consents'
    },
    {
      id: 'sso-b3-mfa',
      stepNo: 4,
      phase: 'process',
      title: 'Xác thực SSO, Bảo mật 2 lớp & Khóa đăng nhập',
      subtitle: 'Đăng nhập một lần cho mọi ứng dụng, bảo mật 2 lớp & khóa truy cập cá nhân',
      role: 'Người dùng',
      count: d.mfaUsersCount,
      countLabel: 'bật 2 lớp',
      status: 'ok',
      route: '/identity-hub',
      passLabel: 'Mở Cổng Ứng dụng',
      passRoute: '/portal',
      failLabel: 'Nhật ký An ninh',
      failRoute: '/security'
    },
    {
      id: 'sso-b4-portal',
      stepNo: 5,
      phase: 'process',
      title: `Cổng Truy cập ${d.ecosystemAppsCount} Ứng dụng VinaCore`.replace('  ', ' '),      subtitle: 'Điều hướng 1 cửa tới toàn bộ ứng dụng nghiệp vụ Cloud',
      role: 'Tất cả',
      count: d.ecosystemAppsCount,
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
      count: alerts > 0 ? alerts : (d.activeSessions),
      countLabel: alerts > 0 ? 'cảnh báo' : 'phiên',
      status: alerts > 0 ? 'danger' : 'ok',
      route: '/security',
      passLabel: 'Kiểm soát Bản quyền',
      passRoute: '/licenses',
      failLabel: 'Phân quyền RBAC',
      failRoute: '/rbac'
    },
    {
      id: 'sso-b6-licenses',
      stepNo: 7,
      phase: 'finance',
      phaseLabel: '4. Bản quyền sử dụng',
      title: 'Quản lý Bản quyền sử dụng & Hạn mức người dùng',
      subtitle: 'Cấp bản quyền theo gói công ty & kiểm soát vượt hạn mức người dùng',
      role: 'Kinh doanh',
      count: d.activeLicenses,
      countLabel: 'bản quyền',
      status: 'ok',
      route: '/licenses',
      passLabel: 'Giám sát Kết nối',
      passRoute: '/oidc',
      failLabel: 'Cấu hình Hệ thống',
      failRoute: '/system-config'
    },
    {
      id: 'sso-b7-oidc',
      stepNo: 8,
      phase: 'done',
      title: 'Báo cáo kết nối',
      subtitle: 'Kiểm tra kết nối ứng dụng & nhật ký đồng thuận',
      role: 'Quản lý',
      count: d.consentsCount,
      countLabel: 'đồng thuận',
      status: 'ok',
      route: '/oidc',
      passLabel: 'Mở Cổng Ứng dụng',
      passRoute: '/portal',
      failLabel: 'Kiểm tra An ninh',
      failRoute: '/security'
    }
  ]
  return raw.map((s) => {
    const rawTitle = s.id === 'sso-b4-portal'
      ? t('wf.sso-b4-portal.title', s.title).replace('{n}', d.ecosystemAppsCount)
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


const DASH_COUNT_FIELDS = [
  'users', 'activeUsers', 'clients', 'activeClients', 'activeTokens', 'activeSessions',
  'totalLicenses', 'activeLicenses', 'licenseChecks24h', 'securityAlerts24h',
  'consentsCount', 'mfaUsersCount', 'tenantsCount', 'scopesCount', 'ecosystemAppsCount',
  'orgUnitsCount', 'orgNetworksCount', 'legalOrgsCount'
]
function validDashboardDto(data) {
  return !!data && DASH_COUNT_FIELDS.every((name) => Number.isSafeInteger(data[name]) && data[name] >= 0) &&
    typeof data.issuer === 'string' && data.issuer.trim().length > 0
}

// Native AuthController.Me returns a Guid identity/session, tenant and role list. No scope from previous actors is reused.
function dashboardScopeKey(user) {
  const guid = (v) => typeof v === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v)
  if (!guid(user?.id) || (user.sessionId != null && !guid(user.sessionId))) return null
  const roles = Array.isArray(user.roles) ? [...new Set(user.roles.filter((r) => typeof r === 'string').map((r) => r.trim()).filter(Boolean))].sort() : []
  return JSON.stringify([user.id.toLowerCase(), user.tenant ?? null, user.sessionId?.toLowerCase() ?? null, roles])
}

function usersScopeKey(user) {
  const identity = dashboardScopeKey(user)
  const email = typeof user?.email === 'string' && user.email.trim() ? user.email : ''
  return identity && user.id !== '00000000-0000-0000-0000-000000000000' && email ? JSON.stringify([identity, email]) : null
}

function dashboardViewFor(request, scope, attempt) {
  return !scope ? { phase: 'unknown-actor' } : request.scope === scope && request.attempt === attempt ? request : { phase: 'loading' }
}

function Dashboard({ authState, onExport, exporting }) {
  const { t } = useVinaI18n()
  const navigate = useNavigate()
  const scope = dashboardScopeKey(authState?.user)
  const [attempt, setAttempt] = useState(0)
  const [request, setRequest] = useState({ scope: null, attempt: -1, phase: 'loading' })
  const [activeStepId, setActiveStepId] = useState('sso-b4-portal')

  useEffect(() => { document.title = t('dash.doc_title', 'MiniSSO · Bảng điều khiển') }, [t])
  useEffect(() => {
    if (authState?.loading || !scope) return
    let current = true
    const controller = new AbortController()
    setRequest({ scope, attempt, phase: 'loading' })
    // Native read only: a denial stays explicit; do not refresh/replay a different actor.
    api.dashboard({ method: 'GET', cache: 'no-store', redirect: 'error', signal: controller.signal, _vcRefreshRetried: true })
      .then((r) => {
        if (!current) return
        if (!validDashboardDto(r?.data)) {
          setRequest({ scope, attempt, phase: 'error', malformed: true })
          return
        }
        setRequest({ scope, attempt, phase: 'ready', data: r.data, cache: ['HIT', 'MISS'].includes(r.cache) ? r.cache : '' })
      })
      .catch((e) => { if (current) setRequest({ scope, attempt, phase: 'error', status: Number.isInteger(e?.status) ? e.status : null }) })
    return () => { current = false; controller.abort() }
  }, [authState?.loading, scope, attempt])

  if (authState?.loading) return <SsoLoadingStage scene="session" label={t('common.checking_session_short', 'Đang kiểm tra phiên đăng nhập…')} />
  if (!authState?.user) {
    return (
      <div className="card" style={{ maxWidth: 560, margin: '24px auto', textAlign: 'center' }}>
        <h2 style={{ marginTop: 0 }}>{t('dash.guest_title', 'VinaCore MiniSSO — Cổng đăng nhập tập trung')}</h2>
        <p className="muted">{t('dash.guest_desc', 'Vui lòng đăng nhập tài khoản quản trị để xem bảng điều khiển, xuất báo cáo Excel/PDF và quản trị các ứng dụng trong hệ sinh thái.')}</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 14 }}>
          <Link className="btn primary" to="/login">{t('dash.login_btn', 'Đăng nhập MiniSSO')}</Link>
          <Link className="btn" to="/portal">{t('dash.open_portal', 'Mở Cổng Ứng dụng')}</Link>
        </div>
      </div>
    )
  }

  // A changed actor or manual retry renders pending immediately, even before its effect starts.
  const view = dashboardViewFor(request, scope, attempt)
  const d = view.phase === 'ready' ? view.data : null
  const cache = d ? view.cache : ''
  const workflowSteps = d ? buildSsoWorkflowSteps(d, t) : []

  return (
    <section className="sso-dashboard" data-dashboard-state={view.phase}>
      <header className="sso-dashboard-head">
        <div className="sso-dashboard-heading">
          <div className="sso-dashboard-mark" aria-hidden="true"><ShieldCheck size={25} strokeWidth={1.7} /></div>
          <div>
            <p className="sso-dashboard-kicker">MiniSSO / {t('dash.admin_workspace', 'Điều hành')}</p>
            <h1>{t('menu.overview', 'Tổng quan')}</h1>
            {d ? <p className="sso-dashboard-meta">{d.legalOrgsCount} {t('dash.legal_orgs', 'pháp nhân')} · {d.orgNetworksCount} {t('dash.networks', 'mạng lưới')} · {d.ecosystemAppsCount} {t('dash.apps_unit', 'ứng dụng')}</p> : <p className="sso-dashboard-meta">{t('dash.workspace_desc', 'Tài khoản, ứng dụng và bảo mật tập trung')}</p>}
          </div>
        </div>
        <div className="sso-dashboard-actions">
          {cache && <span className="sso-dashboard-cache">{t('dash.cache', 'Bộ nhớ đệm')}: {cache}</span>}
          <Link className="btn primary" to="/org-chart"><Network size={18} strokeWidth={1.85} aria-hidden="true" />{t('dash.org_chart_btn', 'Sơ đồ Tổ chức')}</Link>
          {d && <ExportToolbarButtons exporting={exporting} onExport={onExport} />}
        </div>
      </header>

      <div className="sso-dashboard-content" aria-busy={view.phase === 'loading'}>
        {view.phase === 'loading' ? (
          <SsoLoadingStage scene="workspace" label={t('dash.loading', 'Đang tải dữ liệu điều hành…')} />
        ) : view.phase === 'unknown-actor' ? (
          <div className="sso-dashboard-error" role="alert"><ShieldAlert {...IC} /><div><strong>{t('dash.unknown_actor', 'Không xác định được phiên quản trị.')}</strong><p>{t('dash.unknown_actor_hint', 'Chưa tải dữ liệu điều hành cho phiên này.')}</p></div></div>
        ) : view.phase === 'error' ? (
          <div className="sso-dashboard-error" role="alert">
            <ShieldAlert {...IC} />
            <div><strong>{view.malformed ? t('dash.invalid_data', 'Dữ liệu tổng quan không hợp lệ.') : t('dash.load_failed', 'Không tải được dữ liệu điều hành.')}</strong><p>{view.status ? 'HTTP ' + view.status + ' · ' : ''}{t('dash.no_stale', 'Chưa hiển thị chỉ số; thử lại để tải dữ liệu mới.')}</p></div>
            <button type="button" className="btn sso-dashboard-retry" onClick={() => setAttempt((n) => n + 1)}>{t('portal.catalog_retry', 'Thử lại')}</button>
          </div>
        ) : (
          <>
            <section className="sso-dashboard-metrics" aria-label={t('dash.metrics_label', 'Chỉ số điều hành')}>
              <div className="kpi" data-metric="users">
                <span className="kpi-ico"><Users {...IC} /></span>
                <div className="v">{d.activeUsers} / {d.users}</div>
                <div className="l">{t('dash.kpi_users', 'Người dùng hoạt động')}</div>
                <div className="s">{d.mfaUsersCount} {t('dash.kpi_users_sub', 'tài khoản đã bật bảo mật 2 lớp')}</div>
              </div>
              <div className="kpi" data-metric="clients">
                <span className="kpi-ico"><Puzzle {...IC} /></span>
                <div className="v">{d.activeClients} / {d.clients}</div>
                <div className="l">{t('dash.kpi_clients', 'Ứng dụng kết nối')}</div>
                <div className="s">{d.tenantsCount} {t('dash.companies', 'công ty')} · {d.scopesCount} {t('dash.scopes', 'phạm vi quyền')}</div>
              </div>
              <div className="kpi" data-metric="sessions">
                <span className="kpi-ico"><KeyRound {...IC} /></span>
                <div className="v">{d.activeSessions}</div>
                <div className="l">{t('dash.kpi_sessions', 'Phiên SSO đang sống')}</div>
                <div className="s">{d.activeTokens} {t('dash.kpi_sessions_sub', 'refresh token hiệu lực')}</div>
              </div>
              <div className="kpi" data-metric="consents">
                <span className="kpi-ico"><ScrollText {...IC} /></span>
                <div className="v">{d.consentsCount}</div>
                <div className="l">{t('dash.kpi_consents', 'Đồng thuận NĐ 13/2023')}</div>
                <div className="s">{t('dash.kpi_consents_sub', 'Chính sách v2026.1 hiệu lực')}</div>
              </div>
              <div className="kpi" data-metric="licenses">
                <span className="kpi-ico"><ReceiptText {...IC} /></span>
                <div className="v">{d.activeLicenses} / {d.totalLicenses}</div>
                <div className="l">{t('dash.kpi_licenses', 'Bản quyền sử dụng')} ({d.ecosystemAppsCount} {t('dash.apps_unit', 'App')})</div>
                <div className="s">{d.licenseChecks24h} {t('dash.kpi_licenses_sub', 'lượt check 24h qua')}</div>
              </div>
              <div className="kpi" data-metric="alerts">
                <span className={'kpi-ico' + (d.securityAlerts24h > 0 ? ' danger' : '')}><ShieldAlert {...IC} /></span>
                <div className={'v' + (d.securityAlerts24h > 0 ? ' is-alert' : '')}>{d.securityAlerts24h}</div>
                <div className="l">{t('dash.kpi_alerts', 'Cảnh báo an ninh (24h)')}</div>
                <div className="s">{t('dash.kpi_alerts_sub', 'Dò mật khẩu / Dùng lại phiên')}</div>
              </div>
            </section>

            <section className="sso-dashboard-workflow" aria-label={t('dash.wf_navigation', 'Điều hướng nghiệp vụ')}>
              <p className="sso-dashboard-guide">{t('dash.wf_guide', 'Chọn bước để xem chi tiết và mở màn hình; đây là điều hướng, không phải tiến độ hoàn tất.')}</p>
              <VinaWorkflowMap
                title={t('dash.wf_title', 'Luồng Định danh Doanh nghiệp & Cổng Ứng dụng (8 Bước)')}
                subtitle={t('dash.wf_subtitle', 'Sơ đồ Tổ chức → Mạng lưới & Công ty → Người dùng NĐ 13 → Đăng nhập & Bảo mật 2 lớp → Cổng Ứng dụng → Giám sát Phiên → Bản quyền sử dụng → Báo cáo & Giám sát kết nối.')}
                steps={workflowSteps}
                activeStepId={activeStepId}
                onSelectStep={(step) => {
                  setActiveStepId(step.id)
                  if (step?.route) navigate(step.route)
                }}
              />
            </section>

            <section className="sso-dashboard-system" aria-label={t('dash.system_addr', 'Địa chỉ hệ thống & Bảo mật')}>
              <Globe2 {...IC} />
              <div>
                <h2>{t('dash.system_addr', 'Địa chỉ hệ thống & Bảo mật')}</h2>
                <p className="mono">{d.issuer}</p>
                <p className="sso-dashboard-meta">{t('dash.system_desc', 'Đăng nhập một lần cho toàn hệ sinh thái · chữ ký số bảo vệ phiên, bắt buộc xác minh an toàn, bảo mật 2 lớp, kho khóa truy cập cá nhân, đồng thuận 2 mức NĐ 13/2023/NĐ-CP & Cổng các ứng dụng VinaCore.')}</p>
              </div>
            </section>
          </>
        )}
      </div>
    </section>
  )
}

const OIDC_REFERENCE_PATHS = Object.freeze({
  issuer: '/', discovery: '/.well-known/openid-configuration', jwks: '/.well-known/jwks.json',
  authorize: '/oauth/authorize', token: '/oauth/token', userinfo: '/oauth/userinfo',
  revoke: '/oauth/revoke', logout: '/oauth/logout'
})

// Reference values are addresses returned by the native API, not a connectivity or authority proof.
function oidcReferenceUrls(data) {
  const valid = (value, path, origin) => {
    if (typeof value !== 'string' || !value || value.length > 2048 || !/^https?:\/\//i.test(value) || /[\s\u0000-\u001f\u007f\\?#]/.test(value)) return null
    try {
      const literal = value.match(/^https?:\/\/([^\/]+)(\/.*)?$/i)
      if (!literal || /[@%]/.test(literal[1]) || (literal[2] || '/') !== path) return null
      const u = new URL(value)
      if (!['http:', 'https:'].includes(u.protocol) || !u.hostname || u.username || u.password || u.pathname !== path || (origin && u.origin !== origin)) return null
      return { value, origin: u.origin }
    } catch {
      return null
    }
  }
  const values = Object.fromEntries(Object.keys(OIDC_REFERENCE_PATHS).map((key) => [key, null]))
  if (!data || typeof data !== 'object' || Array.isArray(data)) return values
  const issuer = valid(data.issuer, OIDC_REFERENCE_PATHS.issuer)
  if (!issuer) return values
  values.issuer = issuer.value
  for (const [key, path] of Object.entries(OIDC_REFERENCE_PATHS)) {
    if (key === 'issuer') continue
    const source = key === 'revoke' ? data.revocation_endpoint || data.revoke : key === 'logout' ? data.end_session_endpoint || data.logout : data[key]
    values[key] = valid(source, path, issuer.origin)?.value ?? null
  }
  return values
}

function OidcPage() {
  const { t, lang } = useVinaI18n()
  const local = (vi, en) => lang === 'en' ? en : vi
  const [attempt, setAttempt] = useState(0)
  const [request, setRequest] = useState({ attempt: 0, phase: 'pending' })
  const [copyState, setCopyState] = useState(null)
  const active = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    const owner = { copying: false }
    active.current = owner
    setRequest({ attempt, phase: 'pending', owner })
    setCopyState(null)
    api.oidc({ method: 'GET', cache: 'no-store', redirect: 'error', signal: controller.signal, _vcRefreshRetried: true })
      .then((r) => {
        if (active.current !== owner || controller.signal.aborted) return
        setRequest({ attempt, phase: 'ready', owner, urls: oidcReferenceUrls(r.data) })
      })
      .catch((e) => {
        if (active.current !== owner || controller.signal.aborted) return
        const status = Number.isInteger(e?.status) && e.status >= 400 && e.status <= 599 ? e.status : null
        setRequest({ attempt, phase: 'error', owner, status })
      })
    return () => {
      controller.abort()
      if (active.current === owner) active.current = null
    }
  }, [attempt])

  const view = request.attempt === attempt ? request : { phase: 'pending' }
  const ready = view.phase === 'ready'
  const urls = ready ? view.urls : null
  const count = ready ? Object.values(urls).filter(Boolean).length : null
  const currentCopy = copyState?.owner === view.owner ? copyState : null
  const retry = () => {
    if (view.phase === 'pending' || active.current !== view.owner) return
    active.current = null
    setCopyState(null)
    setAttempt((n) => n + 1)
  }
  const copyAddress = async (key) => {
    const owner = view.owner
    const value = urls?.[key]
    if (!ready || !owner || active.current !== owner || owner.copying || !value || !Object.hasOwn(OIDC_REFERENCE_PATHS, key)) return
    owner.copying = true
    setCopyState({ owner, key, phase: 'copying' })
    let phase = 'failed'
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(value)
      phase = 'copied'
    } catch {
      // Never read the clipboard or expose a raw exception. The user can select the URL manually.
    } finally {
      if (active.current === owner) {
        owner.copying = false
        setCopyState({ owner, key, phase })
      }
    }
  }
  const rows = [
    ['issuer', t('oidc.issuer', 'Địa chỉ hệ thống'), Globe2],
    ['discovery', t('oidc.discovery', 'Tài liệu kết nối (Discovery)'), Compass],
    ['jwks', t('oidc.jwks', 'Khóa xác thực công khai (JWKS)'), KeyRound],
    ['authorize', t('oidc.authorize', 'Địa chỉ cấp quyền'), ShieldCheck],
    ['token', t('oidc.token', 'Địa chỉ cấp phiên'), LockKeyhole],
    ['userinfo', t('oidc.userinfo', 'Thông tin người dùng'), Users],
    ['revoke', t('oidc.revoke', 'Thu hồi quyền'), ShieldAlert],
    ['logout', t('oidc.logout', 'Đăng xuất tập trung'), LogOut]
  ]
  const copyLabel = currentCopy && rows.find(([key]) => key === currentCopy.key)?.[1]

  return (
    <section className="sso-oidc" aria-labelledby="oidc-reference-title" aria-busy={view.phase === 'pending'}>
      <header className="sso-oidc-head">
        <div>
          <div className="sso-oidc-kicker"><Compass {...IC} /> OIDC · PKCE S256</div>
          <h1 id="oidc-reference-title">{local('Địa chỉ kết nối OIDC', 'OIDC connection reference')}</h1>
          <p>{local('Tra cứu và sao chép địa chỉ do MiniSSO trả về. Màn hình không gọi các địa chỉ bên dưới hoặc kiểm tra phiên.', 'Review and copy addresses returned by MiniSSO. This screen never calls these endpoints or tests a session.')}</p>
        </div>
        <button type="button" className="sso-oidc-action" disabled={view.phase === 'pending'} onClick={retry}><RefreshCw {...IC} />{local('Làm mới', 'Refresh')}</button>
      </header>

      {view.phase === 'pending' ? (
        <div className="sso-oidc-state"><SsoLoadingStage scene="workspace" label={local('Đang tải địa chỉ kết nối…', 'Loading connection addresses…')} /></div>
      ) : view.phase === 'error' ? (
        <div className="sso-oidc-state" role="alert"><ShieldAlert {...IC} /><div><strong>{local('Chưa tải được địa chỉ kết nối', 'Connection addresses unavailable')}{view.status ? ' (HTTP '+view.status+')' : ''}</strong><p>{local('Chưa có dữ liệu hiện hành. Dùng Làm mới để thử lại.', 'No current response. Use Refresh to retry.')}</p></div></div>
      ) : (
        <>
          <div className="sso-oidc-summary" role="status">
            <strong>{local(count+'/8 địa chỉ hợp lệ trong phản hồi', count+'/8 valid addresses in response')}</strong>
            <span>{local('Chưa kiểm tra kết nối thực tế.', 'Live connectivity not tested.')}</span>
          </div>
          {count < 8 && <p className="sso-oidc-warning" role="alert">{local('Một số địa chỉ không đúng định dạng hoặc khác hệ thống trả về. Không hiển thị hay sao chép giá trị đó.', 'Some addresses are invalid or belong to another origin. Those values are not displayed or copied.')}</p>}
          <dl className="sso-oidc-endpoints">
            {rows.map(([key, label, RowIcon]) => {
              const value = urls[key]
              const selected = currentCopy?.key === key && currentCopy.phase === 'copied'
              return <div className="sso-oidc-row" data-endpoint={key} key={key}>
                <dt><RowIcon {...IC} /><span>{label}</span></dt>
                <dd><code className="sso-oidc-url">{value || local('Chưa có địa chỉ hợp lệ', 'No valid address')}</code>
                  <button type="button" className="sso-oidc-action sso-oidc-copy" disabled={!value} aria-disabled={!!(currentCopy?.phase === 'copying')} aria-label={local('Sao chép '+label, 'Copy '+label)} onClick={() => copyAddress(key)}><Copy {...IC} />{selected ? local('Đã chép', 'Copied') : local('Sao chép', 'Copy')}</button>
                </dd>
              </div>
            })}
          </dl>
          <p className="sso-oidc-feedback" role="status" aria-live="polite" aria-atomic="true">
            {currentCopy?.phase === 'copied' ? local('Đã sao chép '+copyLabel+'.', copyLabel+' copied.') : currentCopy?.phase === 'failed' ? local('Không sao chép được. Bạn có thể chọn địa chỉ và sao chép thủ công.', 'Copy unavailable. Select the address and copy manually.') : currentCopy?.phase === 'copying' ? local('Đang sao chép…', 'Copying…') : local('Chọn Sao chép để lấy đúng địa chỉ trả về.', 'Choose Copy to use the returned address.')}
          </p>
          <section className="sso-oidc-flow" aria-labelledby="oidc-flow-title">
            <h2 id="oidc-flow-title">{t('oidc.flow_title', 'Luồng kết nối khuyến nghị')}</h2>
            <p>{local('Ví dụ với giá trị giữ chỗ; không có mã hoặc khóa thật.', 'Example with placeholders; no real code or key.')}</p>
            {urls.authorize && urls.token ? <pre className="mono">{`GET ${urls.authorize}?response_type=code&client_id=<CLIENT_ID>&redirect_uri=<REDIRECT_URI>&scope=openid%20profile%20email&state=<STATE>&code_challenge=<S256_CHALLENGE>&code_challenge_method=S256

POST ${urls.token}
grant_type=authorization_code&client_id=<CLIENT_ID>&code=<CODE>&redirect_uri=<REDIRECT_URI>&code_verifier=<VERIFIER>`}</pre> : <p className="sso-oidc-warning">{local('Chưa đủ địa chỉ cấp quyền và cấp phiên để hiển thị ví dụ.', 'Valid authorize and token addresses are required to display the example.')}</p>}
          </section>
        </>
      )}
    </section>
  )
}

export default function App() {
  return (
    <VinaI18nProvider>
      <AppInner />
    </VinaI18nProvider>
  )
}

const SESSION_CHECK_TIMING = Object.freeze({ slowMs: 8000, timeoutMs: 70000 })

function sessionChecking(phase = 'checking') {
  return { loading: true, phase, user: null, edgeBrokerUrl: '' }
}
function sessionSignedOut(edgeBrokerUrl = '') {
  return { loading: false, phase: 'signed-out', user: null, edgeBrokerUrl }
}
function sessionUnavailable(reason, httpStatus = null) {
  return { loading: false, phase: 'unavailable', reason, httpStatus, user: null, edgeBrokerUrl: '' }
}
function classifySessionResponse(data) {
  if (data?.authenticated === false) return sessionSignedOut(typeof data.edgeBrokerUrl === 'string' ? data.edgeBrokerUrl : '')
  if (data?.authenticated !== true) return sessionUnavailable('malformed')
  const user = data.user
  const guid = (value) => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value) && value !== '00000000-0000-0000-0000-000000000000'
  if (!user || typeof user !== 'object' || Array.isArray(user) || !guid(user.id) || typeof user.email !== 'string' || !user.email.trim() || !Array.isArray(user.roles) || !user.roles.every((role) => typeof role === 'string') || (user.sessionId != null && !guid(user.sessionId))) return sessionUnavailable('malformed')
  // Preserve the native identity, role list, tenant, consent and pending-access fields without inference.
  return { loading: false, phase: 'ready', user, edgeBrokerUrl: typeof data.edgeBrokerUrl === 'string' ? data.edgeBrokerUrl : '' }
}
function classifySessionFailure(error) {
  if (error?.status === 401) return sessionSignedOut()
  const status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 ? error.status : null
  return sessionUnavailable(status ? 'http' : 'transport', status)
}

function AppInner() {
  const { t } = useVinaI18n()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [authState, setAuthState] = useState(() => sessionChecking())
  const sessionCheck = useRef(null)
  const [exporting, setExporting] = useState('')
  const [exportErr, setExportErr] = useState('')

  const cancelSessionCheck = useCallback(() => {
    const current = sessionCheck.current
    if (!current) return
    sessionCheck.current = null
    clearTimeout(current.slowTimer)
    clearTimeout(current.timeoutTimer)
    current.controller.abort()
  }, [])
  const refreshMe = useCallback(() => {
    cancelSessionCheck()
    const controller = new AbortController()
    const current = { controller }
    sessionCheck.current = current
    setAuthState(sessionChecking())
    const finish = (next, abort = false) => {
      if (sessionCheck.current !== current) return
      sessionCheck.current = null
      clearTimeout(current.slowTimer)
      clearTimeout(current.timeoutTimer)
      if (abort) controller.abort()
      setAuthState(next)
    }
    current.slowTimer = setTimeout(() => {
      if (sessionCheck.current === current) setAuthState(sessionChecking('slow'))
    }, SESSION_CHECK_TIMING.slowMs)
    current.timeoutTimer = setTimeout(() => {
      finish(sessionUnavailable('timeout'), true)
    }, SESSION_CHECK_TIMING.timeoutMs)
    authApi.me({ method: 'GET', cache: 'no-store', redirect: 'error', signal: controller.signal, _vcRefreshRetried: true })
      .then((r) => finish(classifySessionResponse(r.data)))
      .catch((e) => {
        if (!controller.signal.aborted) finish(classifySessionFailure(e))
      })
  }, [cancelSessionCheck])

  useEffect(() => {
    if (window.location.hash && window.location.hash.startsWith('#/')) {
      navigate(window.location.hash.slice(1), { replace: true })
    }
  }, [navigate])

  useEffect(() => {
    refreshMe()
    return cancelSessionCheck
  }, [refreshMe, cancelSessionCheck])

  // Auto-sync existing MiniSSO browser sessions to Cloudflare Edge SSO Broker once per sessionId
  useEffect(() => {
    const sid = authState.user?.sessionId
    if (authState.loading || !sid || !authState.edgeBrokerUrl || authState.user.pendingAccess) return
    try {
      const key = 'vc_edge_synced_sid'
      if (sessionStorage.getItem(key) === String(sid)) return
      sessionStorage.setItem(key, String(sid))
    } catch {
      return
    }
    authApi.edgeSync(window.location.href)
      .then((r) => {
        if (r.data?.establishUrl) {
          window.location.assign(r.data.establishUrl)
        }
      })
      .catch(() => {})
  }, [authState.loading, authState.user?.sessionId, authState.user?.pendingAccess, authState.edgeBrokerUrl])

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
        <Route path="/login" element={<LoginPage authState={authState} onLoggedIn={(u) => { setAuthState((s) => ({ ...s, loading: false, phase: 'ready', user: u })); refreshMe() }} />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/oauth/consent" element={<ConsentPage />} />
        <Route path="/customer" element={<CustomerPortalPage authUser={authState.user} />} />
        <Route path="/" element={<AdminLayout authState={authState} exportErr={exportErr} onLogout={() => { cancelSessionCheck(); setAuthState(sessionSignedOut()) }} onConsentConfirmed={refreshMe} onRetrySession={refreshMe} />}>
          <Route index element={<Dashboard authState={authState} onExport={(t) => triggerExport(t, 'sso', 'minisso-tong-quan-idp')} exporting={exporting} />} />
          <Route path="users" element={<UsersPage key={usersScopeKey(authState.user) || 'unknown-user-actor'} actorScope={usersScopeKey(authState.user)} actorId={authState.user?.id} actorCanManage={isAdminUser} currentUserEmail={authState.user?.email} onExport={(t) => triggerExport(t, 'users', 'minisso-nguoi-dung')} exporting={exporting} />} />
          <Route path="users/new" element={<UserDetailPage mode="create" currentUserEmail={authState.user?.email} />} />
          <Route path="users/:id" element={<UserDetailPage currentUserEmail={authState.user?.email} />} />
          <Route path="rbac" element={<RbacPage />} />
          <Route path="org-chart" element={<OrgChartFlexPage authUser={authState.user} />} />
          <Route path="org-chart/units/:id" element={<OrgUnitDetailPage authUser={authState.user} />} />
          <Route path="clients" element={<ClientsPage onExport={(t) => triggerExport(t, 'clients', 'minisso-oidc-clients')} exporting={exporting} />} />
          <Route path="clients/new" element={<ClientDetailPage key="client-create" mode="create" />} />
          <Route path="clients/:id" element={<ClientDetailPage key="client-detail" />} />
          <Route path="licenses" element={<LicensesPage onExport={(t) => triggerExport(t, 'licenses', 'minisso-ban-quyen-saas')} exporting={exporting} />} />
          <Route path="licenses/new" element={<LicenseDetailPage key="license-create" mode="create" />} />
          <Route path="licenses/:id" element={<LicenseDetailPage key="license-detail" />} />
          <Route path="security" element={<SecurityPage key={dashboardScopeKey(authState.user) || 'unknown-actor'} actorScope={dashboardScopeKey(authState.user)} onExport={(t) => triggerExport(t, 'security', 'minisso-nhat-ky-an-ninh')} exporting={exporting} />} />
          <Route path="consents" element={<AdminConsentsPage onExport={(t) => triggerExport(t, 'consents', 'minisso-dong-thuan-nd13')} exporting={exporting} />} />
          <Route path="oidc" element={<OidcPage />} />
          <Route path="system-config" element={<SystemConfigPage />} />
          <Route path="portal" element={<PortalPage authUser={authState.user} />} />
          <Route path="privacy-consent" element={<PrivacyConsentPage authUser={authState.user} initialTab="consent" onConsentUpdated={refreshMe} />} />
          <Route path="identity-hub" element={<PrivacyConsentPage authUser={authState.user} initialTab="mfa" onConsentUpdated={refreshMe} />} />
        </Route>
      </Routes>
      {!['/login', '/register', '/oauth/consent', '/customer'].includes(pathname) && !authState.loading && authState.phase === 'ready' && !!authState.user && !authState.user.pendingAccess && <VinaCopilotDrawer
        key={authState.user?.id || authState.user?.email || 'guest'}
        botName="SsoAdminCopilot"
        ssoLoginUrl="/login"
        roleLabel={authState.user?.roles?.join(', ') || t('copilot.guest_role', 'Khách Portal')}
        welcomeMessage={isAdminUser
          ? t('copilot.welcome_admin', 'Xin chào Quản trị viên! Tôi là SsoAdminCopilot — hỗ trợ tra cứu dịch vụ trên cổng, rà soát tài khoản/phiên SSO, kiểm tra tuân thủ NĐ 13/2023 và thu hồi phiên (qua Thẻ Xác Nhận).')
          : t('copilot.welcome_guest', 'Xin chào! Tôi là SsoAdminCopilot — hỗ trợ tra cứu danh mục ứng dụng VinaCore Cloud. Đăng nhập tài khoản Quản trị MiniSSO để sử dụng thêm lệnh giám sát phiên & bảo mật.')}
        suggestedPrompts={isAdminUser
          ? [
              t('copilot.p_list_apps', 'Liệt kê ứng dụng trên Portal VinaCore'),
              t('copilot.p_lookup_sessions', 'Tra cứu tài khoản và phiên đăng nhập SSO hiện tại'),
              t('copilot.p_consent_report', 'Báo cáo tuân thủ đồng thuận NĐ 13/2023 v2026.1'),
              t('copilot.p_revoke', 'Thu hồi toàn bộ phiên của sales@minisso.dev lý do kiểm tra an ninh')
            ]
          : [
              t('copilot.p_list_apps', 'Liệt kê ứng dụng trên Portal VinaCore'),
              t('copilot.p_auto', 'Các ứng dụng Ô tô & Đại lý trong hệ sinh thái'),
              t('copilot.p_supply', 'Các ứng dụng Kho & Chuỗi cung ứng'),
              t('copilot.p_invoice', 'Các ứng dụng Hóa đơn điện tử & Hợp đồng')
            ]}
        onActionConfirmed={() => refreshMe()}
      />}
    </>
  )
}
