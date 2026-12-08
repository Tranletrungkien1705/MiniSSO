import React, { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { api, authApi, downloadExportFile } from './api'
import { ExportToolbarButtons, Flash } from './components/Ui'
import ClientsPage from './pages/ClientsPage.jsx'
import ConsentPage from './pages/ConsentPage.jsx'
import CustomerPortalPage from './pages/CustomerPortalPage.jsx'
import LicensesPage from './pages/LicensesPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import PortalPage from './pages/PortalPage.jsx'
import SecurityPage from './pages/SecurityPage.jsx'
import UsersPage from './pages/UsersPage.jsx'

function AdminLayout({ authState, onLogout, exportErr }) {
  const [exporting, setExporting] = useState('')
  const [localErr, setLocalErr] = useState('')
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const isPortal = pathname === '/portal'

  const handleExport = async (type) => {
    if (exporting) return
    setLocalErr('')
    setExporting(type)
    try {
      if (type === 'xlsx') await downloadExportFile('sso.xlsx', 'minisso-report.xlsx')
      else await downloadExportFile('sso.pdf', 'minisso-report.pdf')
    } catch (err) {
      setLocalErr(err?.message || 'Không thể xuất báo cáo')
    } finally {
      setExporting('')
    }
  }

  const doLogout = async () => {
    await authApi.logout().catch(() => {})
    onLogout()
    navigate('/login', { replace: true })
  }

  const isAdmin = !!authState.user?.roles?.includes('Admin')

  return (
    <>
      <nav className="nav">
        <span className="brand">🔐 MiniSSO</span>
        <NavLink to="/" end>Tổng quan</NavLink>
        <NavLink to="/users">Người dùng</NavLink>
        <NavLink to="/clients">Client OAuth</NavLink>
        <NavLink to="/licenses">Bản quyền &amp; Logs</NavLink>
        <NavLink to="/security">Phiên &amp; Audit</NavLink>
        <NavLink to="/oidc">Tích hợp OIDC</NavLink>
        <NavLink to="/portal">Cổng Ứng dụng (Portal)</NavLink>

        <div className="nav-actions">
          <ExportToolbarButtons exporting={exporting} onExport={handleExport} />
          {authState.user ? (
            <>
              <span className="nav-user">{authState.user.email}</span>
              <button type="button" className="btn sm gray" onClick={doLogout}>Đăng xuất</button>
            </>
          ) : (
            <Link className="btn sm" to="/login">Đăng nhập</Link>
          )}
        </div>
      </nav>
      <div className={`wrap ${isPortal ? 'wide' : ''}`}>
        {(localErr || exportErr) && <Flash msg={{ ok: false, text: localErr || exportErr }} />}
        {!authState.loading && !isPortal && (!authState.user || !isAdmin) ? (
          <AdminGate user={authState.user} onLogout={doLogout} />
        ) : (
          <Outlet context={{ handleExport, exporting }} />
        )}
      </div>
    </>
  )
}

function AdminGate({ user, onLogout }) {
  const { pathname } = useLocation()
  if (!user) {
    return <Navigate to={`/login?returnUrl=${encodeURIComponent(pathname || '/')}`} replace />
  }
  return (
    <div className="card" style={{ maxWidth: 520, margin: '40px auto', textAlign: 'center' }}>
      <h2>Không có quyền Quản trị</h2>
      <p className="muted">
        Tài khoản <strong>{user.email}</strong> không có vai trò <code>Admin</code> để truy cập bảng điều khiển quản trị IdP.
      </p>
      <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
        <Link className="btn" to="/portal">Mở Cổng Ứng dụng (Portal)</Link>
        <button type="button" className="btn gray" onClick={onLogout}>Đăng xuất</button>
      </div>
    </div>
  )
}

function Dashboard({ onExport, exporting }) {
  const [d, setD] = useState(null)
  const [cache, setCache] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    document.title = 'MiniSSO — Bảng điều khiển IdP'
    api.dashboard()
      .then((r) => { setD(r.data); setCache(r.cache) })
      .catch((e) => setErr(e.message))
  }, [])

  if (err) return <Flash msg={{ ok: false, text: err }} />
  if (!d) return <p className="muted">Đang tải dữ liệu điều hành…</p>

  return (
    <>
      <div className="toolbar">
        <h1 style={{ margin: 0, flex: 1 }}>
          Tổng quan IdP {cache && <span className="pill">cache: {cache}</span>}
        </h1>
        <ExportToolbarButtons exporting={exporting} onExport={onExport} />
      </div>

      <div className="grid kpis" style={{ marginBottom: 16 }}>
        <div className="kpi">
          <div className="v">{d.activeUsers} / {d.users}</div>
          <div className="l">Người dùng hoạt động</div>
          <div className="s">Định danh PBKDF2-SHA256</div>
        </div>
        <div className="kpi">
          <div className="v">{d.activeClients} / {d.clients}</div>
          <div className="l">Ứng dụng OAuth2 / OIDC</div>
          <div className="s">PKCE S256 &amp; RS256</div>
        </div>
        <div className="kpi">
          <div className="v">{d.activeSessions}</div>
          <div className="l">Phiên SSO đang sống</div>
          <div className="s">{d.activeTokens} refresh token hiệu lực</div>
        </div>
        <div className="kpi">
          <div className="v">{d.activeLicenses} / {d.totalLicenses}</div>
          <div className="l">Bản quyền SaaS hiệu lực</div>
          <div className="s">{d.licenseChecks24h} lượt check 24h qua</div>
        </div>
        <div className="kpi">
          <div className="v" style={{ color: d.securityAlerts24h > 0 ? '#dc2626' : '#16a34a' }}>
            {d.securityAlerts24h}
          </div>
          <div className="l">Cảnh báo an ninh (24h)</div>
          <div className="s">Brute-force / Token reuse</div>
        </div>
      </div>

      <div className="card">
        <h2>Issuer &amp; Kiến trúc Bảo mật</h2>
        <p className="mono" style={{ fontSize: 13.5 }}>{d.issuer}</p>
        <p className="muted" style={{ marginBottom: 0 }}>
          IdP OAuth2/OIDC thuần React SPA + .NET 8 — JWT ký RS256, ép PKCE S256, hash SHA-256 AuthCode &amp; Refresh Token kèm phát hiện tái sử dụng (Reuse Detection).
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
    ['Issuer', o.issuer],
    ['Discovery', o.discovery],
    ['JWKS', o.jwks],
    ['Authorize (PKCE S256)', o.authorize],
    ['Token endpoint', o.token],
    ['UserInfo', o.userinfo],
    ['Revoke (RFC 7009)', o.revocation_endpoint || o.revoke],
    ['Logout (SLO)', o.end_session_endpoint || o.logout]
  ]

  return (
    <>
      <h1>Tích hợp OIDC / OAuth2</h1>
      <p className="muted">Các ứng dụng trong hệ sinh thái tích hợp chuẩn OIDC RS256 qua các endpoint sau:</p>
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
        <h2>Luồng khuyến nghị (Authorization Code + PKCE S256)</h2>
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

  const triggerExport = async (type) => {
    if (exporting) return
    setExportErr('')
    setExporting(type)
    try {
      if (type === 'xlsx') await downloadExportFile('sso.xlsx', 'minisso-report.xlsx')
      else await downloadExportFile('sso.pdf', 'minisso-report.pdf')
    } catch (err) {
      setExportErr(err?.message || 'Không thể xuất báo cáo')
    } finally {
      setExporting('')
    }
  }

  return (
    <Routes>
      <Route path="/login" element={<LoginPage onLoggedIn={(u) => setAuthState({ loading: false, user: u })} />} />
      <Route path="/oauth/consent" element={<ConsentPage />} />
      <Route path="/customer" element={<CustomerPortalPage />} />
      <Route path="/" element={<AdminLayout authState={authState} exportErr={exportErr} onLogout={() => setAuthState({ loading: false, user: null })} />}>
        <Route index element={<Dashboard onExport={triggerExport} exporting={exporting} />} />
        <Route path="users" element={<UsersPage onExport={triggerExport} exporting={exporting} />} />
        <Route path="clients" element={<ClientsPage onExport={triggerExport} exporting={exporting} />} />
        <Route path="licenses" element={<LicensesPage onExport={triggerExport} exporting={exporting} />} />
        <Route path="security" element={<SecurityPage onExport={triggerExport} exporting={exporting} />} />
        <Route path="oidc" element={<OidcPage />} />
        <Route path="portal" element={<PortalPage />} />
      </Route>
    </Routes>
  )
}
