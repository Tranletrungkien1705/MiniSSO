import React, { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  AppWindow, ArrowLeft, Check, ChevronRight, Copy, KeyRound, Loader2, Power,
  RefreshCw, Save, ShieldAlert, ShieldCheck, Trash2, Users
} from 'lucide-react'
import { api } from '../api'
import { Badge, Field, Flash, fmtDateTime } from '../components/Ui'

const BRAND = '#04654c'
const ib = { display: 'inline-flex', alignItems: 'center', gap: 6 }
const GRANT_PRESETS = ['authorization_code', 'refresh_token', 'client_credentials', 'password']

export default function ClientDetailPage({ mode = 'detail' }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const isCreate = mode === 'create' || !id || id === 'new'

  const [loading, setLoading] = useState(!isCreate)
  const [saving, setSaving] = useState(false)
  const [tab, setTab] = useState('config')
  const [msg, setMsg] = useState(null)
  const [data, setData] = useState(null)
  const [scopesCatalog, setScopesCatalog] = useState([])
  const [rotatedSecret, setRotatedSecret] = useState(location.state?.newSecret || null)

  const [f, setF] = useState({
    clientId: '',
    name: '',
    ownerTenantCode: '',
    accessTokenTtlMinutes: 15,
    appCategory: '',
    clientType: 'SPA_PKCE',
    redirectUris: '',
    postLogoutRedirectUris: '',
    grants: 'authorization_code,refresh_token',
    scopes: 'openid,profile,email',
    secret: '',
    requirePkce: true,
    isActive: true
  })

  const up = (k, v) => setF((p) => ({ ...p, [k]: v }))

  const loadDetail = useCallback(async () => {
    if (isCreate) {
      api.scopes({ page: 1, pageSize: 50 }).then((r) => setScopesCatalog(r.data?.items || [])).catch(() => {})
      return
    }
    setLoading(true)
    try {
      const r = await api.clientDetail(id)
      const d = r.data
      setData(d)
      setScopesCatalog(d.scopesCatalog || [])
      const c = d.client
      setF({
        clientId: c.clientId || '',
        name: c.name || '',
        ownerTenantCode: c.ownerTenantCode || '',
        accessTokenTtlMinutes: c.accessTokenTtlMinutes || 15,
        appCategory: c.appCategory || '',
        clientType: c.clientType || (c.isPublic ? 'SPA_PKCE' : 'Confidential_Web'),
        redirectUris: c.redirectUris || '',
        postLogoutRedirectUris: c.postLogoutRedirectUris || '',
        grants: c.allowedGrants || 'authorization_code,refresh_token',
        scopes: c.allowedScopes || 'openid,profile,email',
        secret: '',
        requirePkce: !!c.requirePkce,
        isActive: !!c.isActive
      })
      document.title = `MiniSSO — OIDC Client ${c.clientId}`
    } catch (e) {
      setMsg({ ok: false, text: e.message || 'Không thể tải cấu hình ứng dụng OIDC.' })
    } finally {
      setLoading(false)
    }
  }, [id, isCreate])

  useEffect(() => {
    if (location.state?.newSecret) {
      setRotatedSecret(location.state.newSecret)
    }
  }, [location.state?.newSecret])

  useEffect(() => {
    if (isCreate) {
      document.title = 'MiniSSO — Đăng ký ứng dụng OIDC mới'
      setLoading(false)
    }
    loadDetail()
  }, [isCreate, loadDetail])

  const toggleCsvToken = (field, token) => {
    const arr = f[field].split(/[\s,]+/).map((s) => s.trim()).filter(Boolean)
    const exists = arr.includes(token)
    const next = exists ? arr.filter((x) => x !== token) : [...arr, token]
    up(field, next.join(','))
  }

  const save = async (e) => {
    if (e) e.preventDefault()
    if (saving) return
    setMsg(null)
    if (isCreate && !f.clientId.trim()) {
      setMsg({ ok: false, text: 'Cần nhập Client ID.' })
      return
    }
    setSaving(true)
    try {
      const payload = { ...f, accessTokenTtlMinutes: Number(f.accessTokenTtlMinutes) || 15 }
      if (isCreate) {
        const res = await api.createClient(payload)
        const newSecret = payload.secret ? { clientId: payload.clientId.trim(), secret: payload.secret } : null
        if (newSecret) setRotatedSecret(newSecret)
        navigate(`/clients/${res.data.id}`, {
          replace: true,
          state: newSecret ? { newSecret } : undefined
        })
      } else {
        await api.updateClient(id, payload)
        setMsg({ ok: true, text: 'Đã lưu cấu hình OIDC Client.' })
        await loadDetail()
      }
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    } finally {
      setSaving(false)
    }
  }

  const rotateSecret = async () => {
    const c = data?.client
    if (!c) return
    if (!window.confirm(`Đổi Client Secret mới cho ${c.clientId}? Mã bí mật cũ sẽ ngừng hiệu lực ngay lập tức.`)) return
    try {
      const res = await api.rotateClientSecret(c.id)
      setRotatedSecret({ clientId: res.data.clientId, secret: res.data.newSecret })
      setMsg({ ok: true, text: `Đã xoay Client Secret mới cho ${c.clientId}.` })
      await loadDetail()
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    }
  }

  const toggleActive = async () => {
    try {
      await api.toggleClient(id)
      setMsg({ ok: true, text: 'Đã cập nhật trạng thái kích hoạt ứng dụng.' })
      await loadDetail()
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    }
  }

  const deleteClient = async () => {
    const c = data?.client
    if (!c) return
    if (!window.confirm(`Xác nhận xóa OIDC Client ${c.clientId}?`)) return
    try {
      await api.deleteClient(c.id)
      navigate('/clients', { replace: true })
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    }
  }

  if (loading) {
    return (
      <div className="card" style={{ padding: 28, textAlign: 'center' }}>
        <p className="muted" style={{ ...ib, justifyContent: 'center', margin: 0 }}>
          <Loader2 size={18} className="spin" /> Đang tải cấu hình OIDC Client…
        </p>
      </div>
    )
  }

  const c = data?.client
  if (!isCreate && !c) {
    return (
      <div className="card">
        <Flash msg={msg || { ok: false, text: 'Không tìm thấy OIDC Client.' }} />
        <Link to="/clients" className="btn gray sm" style={ib}><ArrowLeft size={15} /> Quay lại danh sách</Link>
      </div>
    )
  }

  const activeGrants = new Set(f.grants.split(/[\s,]+/).filter(Boolean))
  const activeScopes = new Set(f.scopes.split(/[\s,]+/).filter(Boolean))

  return (
    <div className="ws-page" data-no-row-detail="true">
      <nav className="ws-breadcrumb" aria-label="Breadcrumb">
        <Link to="/">MiniSSO</Link>
        <ChevronRight size={14} />
        <Link to="/clients">Ứng dụng kết nối & Tenant OIDC</Link>
        <ChevronRight size={14} />
        <span className="ws-bc-current">{isCreate ? 'Đăng ký ứng dụng OIDC' : c.clientId}</span>
      </nav>

      <div className="card ws-header-card">
        <div className="ws-header-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: '1 1 300px' }}>
            <Link to="/clients" className="btn gray sm" style={{ ...ib, flex: 'none' }}>
              <ArrowLeft size={15} /> Quay lại danh sách
            </Link>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: '#e6f4ec', color: BRAND, display: 'grid', placeItems: 'center', flex: 'none' }}>
              <AppWindow size={22} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h1 style={{ margin: 0, fontSize: 20 }}>{isCreate ? 'Đăng ký ứng dụng OIDC mới' : c.name}</h1>
                {!isCreate && <span className="pill mono">{c.clientId}</span>}
                {!isCreate && <Badge text={c.isActive ? 'Đang bật' : 'Đang tắt'} css={c.isActive ? 'success' : 'dark'} />}
              </div>
              <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                {isCreate ? 'Cấu hình OAuth 2.0 / OIDC, PKCE S256, Redirect URIs và Scopes' : `${c.isPublic ? 'Public Client (PKCE)' : 'Confidential Client'} · TTL ${c.accessTokenTtlMinutes} phút`}
              </div>
            </div>
          </div>

          <div className="ws-actions">
            {!isCreate && (
              <button type="button" className="btn gray sm" style={ib} onClick={loadDetail}>
                <RefreshCw size={14} /> Làm mới
              </button>
            )}
            <button type="button" className="btn sm" style={{ ...ib, background: BRAND }} disabled={saving} onClick={save}>
              {saving ? <Loader2 size={14} className="spin" /> : <Save size={14} />}
              {isCreate ? 'Tạo ứng dụng OIDC' : 'Lưu cấu hình'}
            </button>
            {!isCreate && (
              <>
                <button type="button" className="btn gray sm" style={ib} onClick={rotateSecret}>
                  <KeyRound size={14} /> Đổi mã bí mật
                </button>
                <button type="button" className="btn gray sm" style={ib} onClick={toggleActive}>
                  <Power size={14} /> {c.isActive ? 'Tắt' : 'Bật'}
                </button>
                <button type="button" className="btn danger sm" style={ib} onClick={deleteClient}>
                  <Trash2 size={14} /> Xóa
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      <Flash msg={msg} />

      {rotatedSecret && (
        <div className="card" style={{ borderColor: '#f59e0b', background: '#fffbeb' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ color: '#92400e' }}>Client Secret mới cho {rotatedSecret.clientId} (Chỉ hiển thị duy nhất 1 lần)</strong>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn sm"
                style={{ ...ib, background: BRAND }}
                onClick={() => { navigator.clipboard?.writeText(rotatedSecret.secret); setMsg({ ok: true, text: 'Đã sao chép Client Secret.' }) }}
              >
                <Copy size={14} /> Sao chép Secret
              </button>
              <button type="button" className="btn gray sm" onClick={() => setRotatedSecret(null)}>Ẩn</button>
            </div>
          </div>
          <div className="secret-box">{rotatedSecret.secret}</div>
        </div>
      )}

      {!isCreate && (
        <>
          <div className="grid kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', marginBottom: 16 }}>
            <div className="kpi">
              <span className="kpi-ico"><ShieldCheck size={18} /></span>
              <div className="v">{c.requirePkce ? 'PKCE S256' : 'Tùy chọn'}</div>
              <div className="l">Chính sách PKCE & Loại Client</div>
              <div className="s">{c.isPublic ? 'Public SPA/Native' : 'Confidential Web/Backend'}</div>
            </div>
            <div className="kpi">
              <span className="kpi-ico"><KeyRound size={18} /></span>
              <div className="v">{data?.usage?.activeRefreshTokens ?? 0}</div>
              <div className="l">Refresh Tokens hiệu lực</div>
              <div className="s">Tổng lịch sử {data?.usage?.totalRefreshTokens ?? 0} tokens</div>
            </div>
            <div className="kpi">
              <span className="kpi-ico"><Users size={18} /></span>
              <div className="v">{data?.usage?.distinctUsers ?? 0}</div>
              <div className="l">Người dùng đã cấp phiên</div>
              <div className="s">Tenant: {c.ownerTenantCode || 'Toàn hệ thống'}</div>
            </div>
            <div className="kpi">
              <span className="kpi-ico"><AppWindow size={18} /></span>
              <div className="v">{(c.redirects || []).length} URI</div>
              <div className="l">Redirect URIs & Scopes</div>
              <div className="s">{(c.scopes || []).length} scopes · TTL {c.accessTokenTtlMinutes} phút</div>
            </div>
          </div>

          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'config'} className={`tab-btn${tab === 'config' ? ' active' : ''}`} style={ib} onClick={() => setTab('config')}>
              <AppWindow size={15} /> 1. Cấu hình OIDC, PKCE & Redirect URIs
            </button>
            <button type="button" role="tab" aria-selected={tab === 'usage'} className={`tab-btn${tab === 'usage' ? ' active' : ''}`} style={ib} onClick={() => setTab('usage')}>
              <KeyRound size={15} /> 2. Lịch sử cấp Token ({(data?.recentTokens || []).length})
            </button>
            <button type="button" role="tab" aria-selected={tab === 'audit'} className={`tab-btn${tab === 'audit' ? ' active' : ''}`} style={ib} onClick={() => setTab('audit')}>
              <ShieldAlert size={15} /> 3. Nhật ký kiểm toán ({(data?.auditLogs || []).length})
            </button>
          </div>
        </>
      )}

      {(isCreate || tab === 'config') && (
        <form onSubmit={save} className="card">
          <div className="ws-form-grid">
            <Field label="Mã ứng dụng (Client ID) *">
              <input value={f.clientId} disabled={!isCreate} onChange={(e) => up('clientId', e.target.value)} placeholder="minidms-web" />
            </Field>
            <Field label="Tên ứng dụng">
              <input value={f.name} onChange={(e) => up('name', e.target.value)} placeholder="VinaCore MiniDMS" />
            </Field>
            <Field label="Loại ứng dụng (Client Type)">
              <select value={f.clientType} onChange={(e) => up('clientType', e.target.value)}>
                <option value="SPA_PKCE">SPA_PKCE (Public Single-Page App)</option>
                <option value="Confidential_Web">Confidential_Web (Server-side / Secret)</option>
                <option value="Mobile_Native">Mobile_Native (PKCE)</option>
                <option value="Service_M2M">Service_M2M (Client Credentials)</option>
              </select>
            </Field>
            <Field label="Access Token TTL (phút)">
              <input type="number" min={5} max={1440} value={f.accessTokenTtlMinutes} onChange={(e) => up('accessTokenTtlMinutes', e.target.value)} />
            </Field>
            <Field label="Mã công ty sở hữu (để trống = Toàn hệ thống)">
              <input value={f.ownerTenantCode} onChange={(e) => up('ownerTenantCode', e.target.value)} placeholder="HQ" />
            </Field>
            <Field label="Nhóm ứng dụng (App Category)">
              <input value={f.appCategory} onChange={(e) => up('appCategory', e.target.value)} placeholder="Auto / Supply / Finance" />
            </Field>
            {isCreate && (
              <div style={{ gridColumn: '1 / -1' }}>
                <Field label="Client Secret khởi tạo (để trống = Public Client dùng PKCE)">
                  <input type="password" value={f.secret} onChange={(e) => up('secret', e.target.value)} />
                </Field>
              </div>
            )}
            <div style={{ gridColumn: '1 / -1' }}>
              <Field label="Redirect URIs (phân cách bằng dấu phẩy hoặc xuống dòng)">
                <textarea rows={3} className="mono" value={f.redirectUris} onChange={(e) => up('redirectUris', e.target.value)} placeholder="https://app.onrender.com/auth/callback" />
              </Field>
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <Field label="Post-Logout Redirect URIs (csv)">
                <input className="mono" value={f.postLogoutRedirectUris} onChange={(e) => up('postLogoutRedirectUris', e.target.value)} placeholder="https://app.onrender.com/" />
              </Field>
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <Field label="Allowed Grants">
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                  {GRANT_PRESETS.map((g) => {
                    const on = activeGrants.has(g)
                    return (
                      <button type="button" key={g} className={`btn sm ${on ? '' : 'gray'}`} style={{ ...ib, background: on ? BRAND : undefined }} onClick={() => toggleCsvToken('grants', g)}>
                        {on && <Check size={13} />}{g}
                      </button>
                    )
                  })}
                </div>
                <input className="mono" value={f.grants} onChange={(e) => up('grants', e.target.value)} />
              </Field>
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <Field label="Allowed Scopes">
                {scopesCatalog.length > 0 && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                    {scopesCatalog.map((sc) => {
                      const on = activeScopes.has(sc.scopeName)
                      return (
                        <button type="button" key={sc.scopeName} className={`btn sm ${on ? '' : 'gray'}`} style={{ ...ib, background: on ? BRAND : undefined }} onClick={() => toggleCsvToken('scopes', sc.scopeName)}>
                          {on && <Check size={13} />}{sc.scopeName}
                        </button>
                      )
                    })}
                  </div>
                )}
                <input className="mono" value={f.scopes} onChange={(e) => up('scopes', e.target.value)} />
              </Field>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', marginTop: 14 }}>
            <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', margin: 0, cursor: 'pointer' }}>
              <input type="checkbox" checked={f.requirePkce} onChange={(e) => up('requirePkce', e.target.checked)} />
              Bắt buộc PKCE S256 (khuyến nghị bảo mật)
            </label>
            <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', margin: 0, cursor: 'pointer' }}>
              <input type="checkbox" checked={f.isActive} onChange={(e) => up('isActive', e.target.checked)} />
              Đang kích hoạt ứng dụng
            </label>
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
            <button type="submit" className="btn" style={{ ...ib, background: BRAND }} disabled={saving}>
              {saving ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
              {isCreate ? 'Đăng ký ứng dụng OIDC' : 'Lưu cấu hình OIDC'}
            </button>
            <Link to="/clients" className="btn gray" style={ib}>Hủy</Link>
          </div>
        </form>
      )}

      {!isCreate && tab === 'usage' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0' }}>
            <h2 style={{ margin: 0 }}>Lịch sử Refresh Token cấp cho ứng dụng ({(data?.recentTokens || []).length})</h2>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Token Prefix</th>
                  <th>Người dùng</th>
                  <th>Scopes</th>
                  <th>Cấp lúc</th>
                  <th>Hết hạn</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {(data?.recentTokens || []).map((tk) => (
                  <tr key={tk.id}>
                    <td className="mono">{tk.tokenPrefix}••••</td>
                    <td className="mono">
                      <Link to={`/users/${tk.userId}`} style={{ fontWeight: 600 }}>{tk.userEmail}</Link>
                    </td>
                    <td className="mono" style={{ fontSize: 12 }}>{tk.scope || '—'}</td>
                    <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(tk.createdAt)}</td>
                    <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(tk.expiresAt)}</td>
                    <td>
                      <Badge
                        text={!tk.revoked && !tk.isExpired ? 'Hiệu lực' : tk.revoked ? (tk.revokedReason || 'Đã thu hồi') : 'Hết hạn'}
                        css={!tk.revoked && !tk.isExpired ? 'success' : 'dark'}
                      />
                    </td>
                  </tr>
                ))}
                {(data?.recentTokens || []).length === 0 && (
                  <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 24 }}>Chưa có Refresh Token nào được cấp cho ứng dụng này.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!isCreate && tab === 'audit' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0' }}>
            <h2 style={{ margin: 0 }}>Nhật ký kiểm toán ứng dụng ({(data?.auditLogs || []).length})</h2>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Thời gian</th><th>Mức độ</th><th>Hành động</th><th>Tác nhân</th><th>Chi tiết</th></tr>
              </thead>
              <tbody>
                {(data?.auditLogs || []).map((a) => (
                  <tr key={a.id}>
                    <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(a.createdAt)}</td>
                    <td><Badge text={a.severity} css={a.severity === 'WARN' ? 'warning' : a.severity === 'CRITICAL' ? 'danger' : 'info'} /></td>
                    <td className="mono">{a.action}</td>
                    <td className="mono">{a.actorEmail || '—'}</td>
                    <td>{a.detail}</td>
                  </tr>
                ))}
                {(data?.auditLogs || []).length === 0 && (
                  <tr><td colSpan={5} className="muted" style={{ textAlign: 'center', padding: 24 }}>Chưa có nhật ký kiểm toán nào.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
