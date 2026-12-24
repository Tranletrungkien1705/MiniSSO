import React, { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft, Building2, Check, ChevronRight, KeyRound, Loader2, Lock, LockOpen,
  LogOut, Monitor, RefreshCw, Save, ScrollText, ShieldAlert, ShieldCheck, Trash2,
  Unlock, UserPlus, Users
} from 'lucide-react'
import { api } from '../api'
import { VinaAvatar, VinaImageUploader, useVinaI18n } from '../vinacore-ui/index.js'
import { Badge, Field, Flash, Modal, fmtDateTime } from '../components/Ui'

const EMPTY_GUID = '00000000-0000-0000-0000-000000000000'
const BRAND = '#04654c'
const ROLE_PRESETS = ['SuperAdmin', 'Admin', 'NetworkAdmin', 'CompanyAdmin', 'Sales', 'Manager', 'User']
const ib = { display: 'inline-flex', alignItems: 'center', gap: 6 }

function StatusPill({ label, tone }) {
  const tones = {
    success: { bg: '#e6f4ec', fg: '#04654c', dot: '#04654c' },
    danger: { bg: '#fdecec', fg: '#b42318', dot: '#d92d20' },
    warning: { bg: '#fef6e6', fg: '#b54708', dot: '#f79009' },
    info: { bg: '#eaf2fe', fg: '#1849a9', dot: '#2e90fa' },
    muted: { bg: '#f2f4f7', fg: '#475467', dot: '#98a2b3' }
  }
  const c = tones[tone] || tones.muted
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 10px', borderRadius: 999, background: c.bg, color: c.fg, fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap' }}>
      <span style={{ width: 7, height: 7, borderRadius: '50%', background: c.dot }} />
      {label}
    </span>
  )
}

function severityCss(sev) {
  const s = String(sev || '').toUpperCase()
  if (s === 'CRITICAL' || s === 'ERROR') return 'danger'
  if (s === 'WARN' || s === 'WARNING') return 'warning'
  return 'info'
}

export default function UserDetailPage({ mode = 'detail', currentUserEmail = '' }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const { t } = useVinaI18n()
  const isCreate = mode === 'create' || !id || id === 'new'

  const [loading, setLoading] = useState(!isCreate)
  const [saving, setSaving] = useState(false)
  const [busyAct, setBusyAct] = useState('')
  const [tab, setTab] = useState('profile')
  const [msg, setMsg] = useState(null)
  const [data, setData] = useState(null)
  const [nets, setNets] = useState([])
  const [orgs, setOrgs] = useState([])
  const [showResetPwd, setShowResetPwd] = useState(false)
  const [newPwd, setNewPwd] = useState('')
  const [pwdErr, setPwdErr] = useState('')

  const [form, setForm] = useState({
    email: '',
    password: '',
    fullName: '',
    phone: '',
    employeeCode: '',
    jobTitle: '',
    tenant: '',
    roles: 'User',
    networkId: '',
    orgUnitId: '',
    isActive: true
  })

  const up = (k, v) => setForm((p) => ({ ...p, [k]: v }))

  const loadRefData = useCallback(() => {
    api.networks().then((r) => setNets(r.data || [])).catch(() => {})
    api.orgUnits().then((r) => setOrgs(r.data || [])).catch(() => {})
  }, [])

  const loadDetail = useCallback(async () => {
    if (isCreate) return
    setLoading(true)
    try {
      const res = await api.userDetail(id)
      const d = res.data
      setData(d)
      const u = d.user
      setForm({
        email: u.email || '',
        password: '',
        fullName: u.fullName || '',
        phone: u.phone || '',
        employeeCode: u.employeeCode || '',
        jobTitle: u.jobTitle || '',
        tenant: u.tenant || '',
        roles: u.rolesCsv || '',
        networkId: u.networkId || '',
        orgUnitId: u.orgUnitId || '',
        isActive: !!u.isActive
      })
      document.title = `MiniSSO — ${u.email}`
    } catch (e) {
      setMsg({ ok: false, text: e.message || 'Không thể tải hồ sơ người dùng.' })
    } finally {
      setLoading(false)
    }
  }, [id, isCreate])

  useEffect(() => {
    loadRefData()
    if (isCreate) {
      document.title = 'MiniSSO — Tạo tài khoản mới'
      setLoading(false)
    } else {
      loadDetail()
    }
  }, [isCreate, loadDetail, loadRefData])

  const canManage = isCreate ? true : !!data?.canManage
  const u = data?.user
  const isSelf = !!currentUserEmail && !!u?.email && u.email.toLowerCase() === currentUserEmail.toLowerCase()
  const orgOptions = orgs.filter((o) => !form.networkId || o.networkId === form.networkId)

  const toggleRoleChip = (role) => {
    if (!canManage) return
    const list = form.roles.split(',').map((s) => s.trim()).filter(Boolean)
    const exists = list.some((r) => r.toLowerCase() === role.toLowerCase())
    const next = exists
      ? list.filter((r) => r.toLowerCase() !== role.toLowerCase())
      : [...list, role]
    up('roles', next.join(','))
  }

  const saveForm = async (e) => {
    if (e) e.preventDefault()
    if (!canManage || saving) return
    setMsg(null)
    if (!form.email.trim()) {
      setMsg({ ok: false, text: t('users.err_email_required', 'Vui lòng nhập email.') })
      return
    }
    if (isCreate && form.password.trim().length < 6) {
      setMsg({ ok: false, text: t('users.err_pwd_min', 'Mật khẩu mới tối thiểu 6 ký tự.') })
      return
    }
    setSaving(true)
    try {
      if (isCreate) {
        const res = await api.createUser({
          email: form.email.trim(),
          password: form.password,
          fullName: form.fullName.trim(),
          phone: form.phone.trim(),
          employeeCode: form.employeeCode.trim(),
          jobTitle: form.jobTitle.trim(),
          tenant: form.tenant.trim(),
          roles: form.roles.trim(),
          networkId: form.networkId || null,
          orgUnitId: form.orgUnitId || null,
          isActive: form.isActive
        })
        navigate(`/users/${res.data.id}`, { replace: true })
      } else {
        await api.updateUser(u.id, {
          email: form.email.trim(),
          fullName: form.fullName.trim(),
          phone: form.phone.trim(),
          employeeCode: form.employeeCode.trim(),
          jobTitle: form.jobTitle.trim(),
          tenant: form.tenant.trim(),
          roles: form.roles.trim(),
          networkId: form.networkId || EMPTY_GUID,
          orgUnitId: form.orgUnitId || EMPTY_GUID,
          isActive: form.isActive
        })
        setMsg({ ok: true, text: t('users.msg_account_updated', 'Đã lưu thay đổi hồ sơ tài khoản.') })
        await loadDetail()
      }
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    } finally {
      setSaving(false)
    }
  }

  const runAction = async (key, fn, okText) => {
    setBusyAct(key)
    setMsg(null)
    try {
      await fn()
      setMsg({ ok: true, text: okText })
      await loadDetail()
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    } finally {
      setBusyAct('')
    }
  }

  const submitResetPwd = async () => {
    setPwdErr('')
    if (newPwd.trim().length < 6) {
      setPwdErr(t('users.err_pwd_min', 'Mật khẩu mới tối thiểu 6 ký tự.'))
      return
    }
    try {
      await api.resetUserPassword(u.id, newPwd)
      setShowResetPwd(false)
      setNewPwd('')
      setMsg({ ok: true, text: `Đã đặt lại mật khẩu và thu hồi toàn bộ phiên cho ${u.email}.` })
      await loadDetail()
    } catch (err) {
      setPwdErr(err.message)
    }
  }

  const handleDeleteUser = async () => {
    if (!window.confirm(`Xác nhận xóa vĩnh viễn tài khoản ${u.email}?`)) return
    try {
      await api.deleteUser(u.id)
      navigate('/users', { replace: true })
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    }
  }

  if (loading) {
    return (
      <div className="card" style={{ padding: 28, textAlign: 'center' }}>
        <p className="muted" style={{ ...ib, justifyContent: 'center', margin: 0 }}>
          <Loader2 size={18} className="spin" /> Đang tải hồ sơ tài khoản 360°…
        </p>
      </div>
    )
  }

  if (!isCreate && !u) {
    return (
      <div className="card">
        <Flash msg={msg || { ok: false, text: 'Không tìm thấy tài khoản.' }} />
        <Link to="/users" className="btn gray sm" style={ib}><ArrowLeft size={15} /> Quay lại danh sách</Link>
      </div>
    )
  }

  const kpis = data?.kpis || {}
  const activeRoleSet = new Set(form.roles.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))
  const tabs = [
    { key: 'profile', label: '1. Hồ sơ, Ảnh đại diện & Tổ chức', icon: Users },
    { key: 'roles', label: '2. Vai trò & Phân quyền (RoleGrants)', icon: ShieldCheck, badge: (data?.roleGrants || []).length },
    { key: 'sessions', label: '3. Phiên SSO đang hoạt động', icon: Monitor, badge: kpis.activeSessions || 0 },
    { key: 'mfa_pat', label: '4. MFA 2 lớp & Personal API Tokens (PAT)', icon: KeyRound, badge: (data?.tokens || []).length },
    { key: 'consent', label: '5. Đồng thuận Dữ liệu Cá nhân NĐ 13/2023', icon: ScrollText, badge: (data?.consent?.history || []).length },
    { key: 'audit', label: '6. Nhật ký Bảo mật & Kiểm toán', icon: ShieldAlert, badge: (data?.auditLogs || []).length }
  ]

  const statusTone = isCreate ? 'info' : (u.isLockedOut ? 'danger' : u.isActive ? 'success' : 'muted')
  const statusLabel = isCreate ? 'Tạo mới' : (u.isLockedOut ? 'Khóa Brute-force' : u.isActive ? 'Hoạt động' : 'Đã khóa')

  return (
    <div className="ws-page" data-no-row-detail="true">
      {/* Breadcrumb */}
      <nav className="ws-breadcrumb" aria-label="Breadcrumb">
        <Link to="/">MiniSSO</Link>
        <ChevronRight size={14} />
        <Link to="/users">{t('menu.users', 'Người dùng & Đồng thuận NĐ 13')}</Link>
        <ChevronRight size={14} />
        <span className="ws-bc-current">{isCreate ? 'Tạo người dùng mới' : u.email}</span>
      </nav>

      {/* Header & Action Bar */}
      <div className="card ws-header-card">
        <div className="ws-header-top" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: '1 1 280px', flexWrap: 'wrap' }}>
              <Link to="/users" className="btn gray sm" style={{ ...ib, flex: 'none' }}>
                <ArrowLeft size={15} /> Quay lại danh sách
              </Link>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: '1 1 220px' }}>
                {isCreate ? (
                  <div style={{ width: 44, height: 44, borderRadius: 12, background: '#e6f4ec', color: BRAND, display: 'grid', placeItems: 'center', flex: 'none' }}>
                    <UserPlus size={22} />
                  </div>
                ) : (
                  <VinaAvatar src={u.avatarUrl} name={u.fullName || u.email} size={46} />
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <h1 style={{ margin: 0, fontSize: 20 }}>
                      {isCreate ? 'Tạo tài khoản định danh mới' : (u.fullName || u.email)}
                    </h1>
                    <StatusPill label={statusLabel} tone={statusTone} />
                  </div>
                  <div className="muted mono" style={{ fontSize: 12.5, marginTop: 2, overflowWrap: 'anywhere' }}>
                    {isCreate
                      ? 'Cấp tài khoản SSO tập trung kèm phân quyền & tổ chức'
                      : `${u.email}${u.employeeCode ? ` · Mã NV: ${u.employeeCode}` : ''}${u.orgUnitName ? ` · ${u.orgUnitName}` : ''}`}
                  </div>
                </div>
              </div>
            </div>
            {!isCreate && (
              <button type="button" className="btn gray sm" style={ib} onClick={loadDetail}>
                <RefreshCw size={14} /> Làm mới
              </button>
            )}
          </div>

          <div className="ws-actions" style={{ paddingTop: 10, borderTop: '1px solid #f1f5f9' }}>
            {canManage && (
              <button type="button" className="btn sm" style={{ ...ib, background: BRAND }} disabled={saving} onClick={saveForm}>
                {saving ? <Loader2 size={14} className="spin" /> : <Save size={14} />}
                {isCreate ? 'Tạo tài khoản' : 'Lưu thay đổi'}
              </button>
            )}
            {!isCreate && canManage && (
              <>
                <button type="button" className="btn gray sm" style={ib} onClick={() => { setNewPwd(''); setPwdErr(''); setShowResetPwd(true) }}>
                  <KeyRound size={14} /> Đặt lại mật khẩu
                </button>
                <button
                  type="button"
                  className="btn gray sm"
                  style={ib}
                  disabled={busyAct === 'revokeAll'}
                  onClick={() => {
                    if (!window.confirm(`Thu hồi TẤT CẢ phiên SSO & refresh token của ${u.email}?`)) return
                    runAction('revokeAll', () => api.revokeAllUserSessions(u.id), `Đã thu hồi toàn bộ phiên SSO của ${u.email}.`)
                  }}
                >
                  <LogOut size={14} /> Thu hồi tất cả phiên SSO
                </button>
                {u.isLockedOut && (
                  <button
                    type="button"
                    className="btn sm"
                    style={{ ...ib, background: BRAND }}
                    disabled={busyAct === 'unlock'}
                    onClick={() => runAction('unlock', () => api.unlockUser(u.id), 'Đã mở khóa Brute-force.')}
                  >
                    <Unlock size={14} /> Mở khóa Brute-force
                  </button>
                )}
                <button
                  type="button"
                  className="btn gray sm"
                  style={ib}
                  disabled={(isSelf && u.isActive) || busyAct === 'toggle'}
                  onClick={() => runAction('toggle', () => api.toggleUser(u.id), u.isActive ? 'Đã khóa tài khoản & thu hồi phiên.' : 'Đã mở khóa tài khoản.')}
                >
                  {u.isActive ? <Lock size={14} /> : <LockOpen size={14} />}
                  {u.isActive ? 'Khóa tài khoản' : 'Mở tài khoản'}
                </button>
                <button
                  type="button"
                  className="btn danger sm"
                  style={ib}
                  disabled={isSelf}
                  onClick={handleDeleteUser}
                >
                  <Trash2 size={14} /> Xóa
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      <Flash msg={msg} />

      {/* Create Mode Form */}
      {isCreate ? (
        <form onSubmit={saveForm} className="card">
          <h2 style={{ marginTop: 0 }}>Thông tin tài khoản định danh mới</h2>
          <div className="ws-form-grid">
            <Field label="Email đăng nhập *"><input type="email" required value={form.email} onChange={(e) => up('email', e.target.value)} placeholder="user@company.vn" /></Field>
            <Field label="Mật khẩu khởi tạo * (tối thiểu 6 ký tự)"><input type="password" required value={form.password} onChange={(e) => up('password', e.target.value)} /></Field>
            <Field label="Họ và tên"><input value={form.fullName} onChange={(e) => up('fullName', e.target.value)} placeholder="Nguyễn Văn A" /></Field>
            <Field label="Số điện thoại"><input value={form.phone} onChange={(e) => up('phone', e.target.value)} placeholder="09xx..." /></Field>
            <Field label="Mã nhân viên"><input value={form.employeeCode} onChange={(e) => up('employeeCode', e.target.value)} placeholder="NV-001" /></Field>
            <Field label="Chức danh"><input value={form.jobTitle} onChange={(e) => up('jobTitle', e.target.value)} placeholder="Chuyên viên..." /></Field>
            <Field label="Công ty / Đại lý (Tenant)"><input value={form.tenant} onChange={(e) => up('tenant', e.target.value)} placeholder="Để trống: chờ gán" /></Field>
            <Field label="Mạng lưới tổ chức">
              <select value={form.networkId} onChange={(e) => setForm((p) => ({ ...p, networkId: e.target.value, orgUnitId: '' }))}>
                <option value="">— Chưa gán mạng lưới —</option>
                {nets.map((n) => <option key={n.id} value={n.id}>{n.name} ({n.code})</option>)}
              </select>
            </Field>
            <Field label="Đơn vị trực thuộc (OrgUnit)">
              <select value={form.orgUnitId} onChange={(e) => up('orgUnitId', e.target.value)}>
                <option value="">— Chưa gán đơn vị —</option>
                {orgOptions.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.code})</option>)}
              </select>
            </Field>
            <div style={{ gridColumn: '1 / -1' }}>
              <Field label="Vai trò (chọn nhanh hoặc nhập CSV)">
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                  {ROLE_PRESETS.map((r) => {
                    const on = activeRoleSet.has(r.toLowerCase())
                    return (
                      <button
                        type="button"
                        key={r}
                        className={`btn sm ${on ? '' : 'gray'}`}
                        style={{ ...ib, background: on ? BRAND : undefined }}
                        onClick={() => toggleRoleChip(r)}
                      >
                        {on && <Check size={13} />}{r}
                      </button>
                    )
                  })}
                </div>
                <input value={form.roles} onChange={(e) => up('roles', e.target.value)} placeholder="Admin,Sales,User" />
              </Field>
            </div>
          </div>
          <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', marginTop: 14, cursor: 'pointer' }}>
            <input type="checkbox" checked={form.isActive} onChange={(e) => up('isActive', e.target.checked)} />
            Kích hoạt tài khoản ngay sau khi tạo
          </label>
          <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
            <button type="submit" className="btn" style={{ ...ib, background: BRAND }} disabled={saving}>
              {saving ? <Loader2 size={15} className="spin" /> : <Save size={15} />} Tạo người dùng
            </button>
            <Link to="/users" className="btn gray" style={ib}>Hủy</Link>
          </div>
        </form>
      ) : (
        <>
          {/* 4 KPI Cards */}
          <div className="grid kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', marginBottom: 16 }}>
            <div className="kpi">
              <span className="kpi-ico"><Monitor size={18} /></span>
              <div className="v">{kpis.activeSessions ?? 0}</div>
              <div className="l">Phiên SSO sống</div>
              <div className="s">Tổng {kpis.totalSessions ?? 0} phiên ghi nhận</div>
            </div>
            <div className="kpi">
              <span className="kpi-ico"><KeyRound size={18} /></span>
              <div className="v" style={{ color: kpis.mfaEnabled ? BRAND : '#b45309' }}>
                {kpis.mfaEnabled ? 'Đã bật' : 'Chưa bật'}
              </div>
              <div className="l">Trạng thái MFA</div>
              <div className="s">{data.mfa?.unusedRecoveryCodesCount ?? 0} mã khôi phục · {kpis.activePats ?? 0} PAT hiệu lực</div>
            </div>
            <div className="kpi">
              <span className="kpi-ico"><ScrollText size={18} /></span>
              <div className="v" style={{ color: kpis.consentTier1 ? BRAND : '#dc2626' }}>
                {kpis.consentTier1 ? (kpis.consentTier2 ? 'Mức 1 + 2' : 'Mức 1') : 'Chưa đồng thuận'}
              </div>
              <div className="l">Đồng thuận NĐ 13</div>
              <div className="s">Phiên bản chính sách v{kpis.consentPolicyVersion || '2026.1'}</div>
            </div>
            <div className="kpi">
              <span className={`kpi-ico ${(kpis.securityAlerts24h || 0) > 0 ? 'danger' : ''}`}><ShieldAlert size={18} /></span>
              <div className="v" style={{ color: (kpis.securityAlerts24h || 0) > 0 ? '#dc2626' : BRAND }}>
                {kpis.securityAlerts24h ?? 0}
              </div>
              <div className="l">Cảnh báo bảo mật</div>
              <div className="s">24h qua · Tổng {kpis.totalSecurityAlerts ?? 0} sự kiện WARN/CRITICAL</div>
            </div>
          </div>

          {/* 6 Tabs */}
          <div className="tabs" role="tablist" aria-label="Hồ sơ tài khoản 360">
            {tabs.map((tb) => {
              const Icon = tb.icon
              return (
                <button
                  key={tb.key}
                  type="button"
                  role="tab"
                  aria-selected={tab === tb.key}
                  className={`tab-btn${tab === tb.key ? ' active' : ''}`}
                  style={ib}
                  onClick={() => setTab(tb.key)}
                >
                  <Icon size={15} />
                  <span>{tb.label}</span>
                  {tb.badge !== undefined && <span className="pill" style={{ marginLeft: 2 }}>{tb.badge}</span>}
                </button>
              )
            })}
          </div>

          {/* TAB 1: Profile, Avatar & Organization */}
          {tab === 'profile' && (
            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap', marginBottom: 18, paddingBottom: 16, borderBottom: '1px solid #e2e8f0' }}>
                {canManage ? (
                  <VinaImageUploader
                    label="Ảnh đại diện"
                    shape="circle"
                    value={u.avatarUrl || ''}
                    removable={true}
                    uploadEndpoint="/api/v1/media/upload" useEdgeR2={false}
                    ownerType="user"
                    ownerId={u.id}
                    onChange={() => loadDetail()}
                    onRemove={() => loadDetail()}
                  />
                ) : (
                  <VinaAvatar src={u.avatarUrl} name={u.fullName || u.email} size={72} />
                )}
                <div style={{ flex: 1, minWidth: 220 }}>
                  <dl className="detail-grid" style={{ marginBottom: 0 }}>
                    <div><dt>User ID</dt><dd className="mono" style={{ fontSize: 12 }}>{u.id}</dd></div>
                    <div><dt>Ngày tạo tài khoản</dt><dd>{fmtDateTime(u.createdAt)}</dd></div>
                    <div><dt>Đăng nhập cuối</dt><dd>{fmtDateTime(u.lastLoginAt)}</dd></div>
                    <div><dt>IP đăng nhập cuối</dt><dd className="mono">{u.lastLoginIp || '—'}</dd></div>
                    <div><dt>Số lần sai mật khẩu</dt><dd>{u.failedLoginCount || 0}</dd></div>
                    <div>
                      <dt>Đơn vị hiện tại</dt>
                      <dd>
                        {u.orgUnitId ? (
                          <Link to={`/org-chart/units/${u.orgUnitId}`} style={{ fontWeight: 700 }}>
                            <Building2 size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                            {u.orgUnitName} ({u.orgUnitCode})
                          </Link>
                        ) : '— Chưa gán —'}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              {u.pendingAccess && <Flash msg={{ ok: false, text: t('users.pending_hint', 'Tài khoản tự đăng ký đang chờ gán. Điền Công ty rồi lưu (vai trò ở mục 2); người dùng mở được ứng dụng ngay sau đó.') }} />}
              <form onSubmit={saveForm}>
                <div className="ws-form-grid">
                  <Field label="Email đăng nhập *"><input type="email" disabled={!canManage} value={form.email} onChange={(e) => up('email', e.target.value)} /></Field>
                  <Field label="Họ và tên"><input disabled={!canManage} value={form.fullName} onChange={(e) => up('fullName', e.target.value)} /></Field>
                  <Field label="Số điện thoại"><input disabled={!canManage} value={form.phone} onChange={(e) => up('phone', e.target.value)} placeholder="09xx..." /></Field>
                  <Field label="Mã nhân viên"><input disabled={!canManage} value={form.employeeCode} onChange={(e) => up('employeeCode', e.target.value)} placeholder="NV-001" /></Field>
                  <Field label="Chức danh"><input disabled={!canManage} value={form.jobTitle} onChange={(e) => up('jobTitle', e.target.value)} /></Field>
                  <Field label="Công ty / Đại lý (Tenant)"><input disabled={!canManage} value={form.tenant} onChange={(e) => up('tenant', e.target.value)} placeholder="VinaCore" /></Field>
                  <Field label="Mạng lưới tổ chức">
                    <select disabled={!canManage} value={form.networkId} onChange={(e) => setForm((p) => ({ ...p, networkId: e.target.value, orgUnitId: '' }))}>
                      <option value="">— Chưa gán mạng lưới —</option>
                      {nets.map((n) => <option key={n.id} value={n.id}>{n.name} ({n.code})</option>)}
                    </select>
                  </Field>
                  <Field label="Đơn vị trực thuộc (OrgUnit)">
                    <select disabled={!canManage} value={form.orgUnitId} onChange={(e) => up('orgUnitId', e.target.value)}>
                      <option value="">— Chưa gán đơn vị —</option>
                      {orgOptions.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.code})</option>)}
                    </select>
                  </Field>
                </div>
                {canManage && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginTop: 16 }}>
                    <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', margin: 0, cursor: 'pointer' }}>
                      <input type="checkbox" disabled={isSelf && form.isActive} checked={form.isActive} onChange={(e) => up('isActive', e.target.checked)} />
                      Tài khoản đang hoạt động
                    </label>
                    <button type="submit" className="btn" style={{ ...ib, background: BRAND }} disabled={saving}>
                      {saving ? <Loader2 size={15} className="spin" /> : <Save size={15} />} Lưu thay đổi hồ sơ
                    </button>
                  </div>
                )}
              </form>
            </div>
          )}

          {/* TAB 2: Roles & RoleGrants */}
          {tab === 'roles' && (
            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                <h2 style={{ margin: 0 }}>Vai trò được gán & Ma trận Phân quyền (RoleGrants)</h2>
                {canManage && <Link to="/rbac" className="btn gray sm" style={ib}>Mở cấu hình Ma trận RBAC</Link>}
              </div>
              <div style={{ marginBottom: 16 }}>
                <label style={{ marginTop: 0 }}>Chọn vai trò cho tài khoản:</label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                  {ROLE_PRESETS.map((r) => {
                    const on = activeRoleSet.has(r.toLowerCase())
                    return (
                      <button
                        type="button"
                        key={r}
                        disabled={!canManage}
                        className={`btn sm ${on ? '' : 'gray'}`}
                        style={{ ...ib, background: on ? BRAND : undefined }}
                        onClick={() => toggleRoleChip(r)}
                      >
                        {on && <Check size={13} />}{r}
                      </button>
                    )
                  })}
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    style={{ flex: '1 1 280px' }}
                    disabled={!canManage}
                    value={form.roles}
                    onChange={(e) => up('roles', e.target.value)}
                    placeholder="Admin,NetworkAdmin,CompanyAdmin,User"
                  />
                  {canManage && (
                    <button type="button" className="btn sm" style={{ ...ib, background: BRAND }} disabled={saving} onClick={saveForm}>
                      <Save size={14} /> Lưu vai trò
                    </button>
                  )}
                </div>
              </div>

              <h3 style={{ fontSize: 14.5, margin: '16px 0 8px' }}>Quyền hiệu lực từ bảng RoleGrants ({(data.roleGrants || []).length} bản ghi)</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Vai trò (Role)</th>
                      <th>Mã quyền (Permission)</th>
                      <th>Mô tả nghiệp vụ</th>
                      <th>Phạm vi dữ liệu (Scope)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.roleGrants || []).map((g) => {
                      const pMeta = (data.permissionsCatalog || []).find((p) => p.key === g.permission)
                      return (
                        <tr key={g.id}>
                          <td><span className="pill">{g.role}</span></td>
                          <td className="mono">{g.permission}</td>
                          <td>{pMeta?.label || g.permission}</td>
                          <td>
                            <Badge
                              text={g.scope}
                              css={g.scope === 'ALL' ? 'success' : g.scope === 'NETWORK' ? 'info' : g.scope === 'ORG' ? 'warning' : 'secondary'}
                            />
                          </td>
                        </tr>
                      )
                    })}
                    {(data.roleGrants || []).length === 0 && (
                      <tr><td colSpan={4} className="muted" style={{ textAlign: 'center', padding: 20 }}>Chưa có bản ghi RoleGrant khớp vai trò hiện tại.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: Active SSO Sessions */}
          {tab === 'sessions' && (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h2 style={{ margin: 0 }}>Phiên đăng nhập SSO ({(data.sessions || []).length})</h2>
                  <div className="muted" style={{ fontSize: 12.5 }}>Theo dõi thiết bị, IP, trạng thái MFA và thu hồi phiên từ xa tức thì.</div>
                </div>
                {canManage && (
                  <button
                    type="button"
                    className="btn danger sm"
                    style={ib}
                    disabled={busyAct === 'revokeAll'}
                    onClick={() => {
                      if (!window.confirm(`Thu hồi toàn bộ phiên đang sống của ${u.email}?`)) return
                      runAction('revokeAll', () => api.revokeAllUserSessions(u.id), 'Đã thu hồi toàn bộ phiên SSO.')
                    }}
                  >
                    <LogOut size={14} /> Thu hồi tất cả phiên SSO
                  </button>
                )}
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Thiết bị / Trình duyệt</th>
                      <th>IP & Khu vực</th>
                      <th>MFA</th>
                      <th>Hoạt động cuối</th>
                      <th>Hết hạn</th>
                      <th>Refresh Token</th>
                      <th>Trạng thái</th>
                      <th className="right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.sessions || []).map((s) => {
                      const alive = s.isActive && !s.isExpired
                      return (
                        <tr key={s.id}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{s.deviceOsBrowser || 'Trình duyệt'}</div>
                            <div className="muted mono" style={{ fontSize: 11, maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.userAgent || '—'}</div>
                          </td>
                          <td>
                            <div className="mono">{s.ipAddress || '—'}</div>
                            <div className="muted" style={{ fontSize: 11.5 }}>{s.geoLocation || '—'}</div>
                          </td>
                          <td><Badge text={s.mfaVerified ? 'Đã xác thực MFA' : 'Mật khẩu'} css={s.mfaVerified ? 'success' : 'secondary'} /></td>
                          <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(s.lastActivityAt)}</td>
                          <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(s.expiresAt)}</td>
                          <td className="num">{s.activeRefreshTokens}</td>
                          <td>
                            <Badge
                              text={alive ? 'Đang hoạt động' : s.isExpired ? 'Hết hạn' : (s.revokedReason || 'Đã thu hồi')}
                              css={alive ? 'success' : 'dark'}
                            />
                          </td>
                          <td className="right">
                            {canManage && alive ? (
                              <button
                                type="button"
                                className="btn danger sm"
                                style={ib}
                                disabled={busyAct === `sess-${s.id}`}
                                onClick={() => runAction(`sess-${s.id}`, () => api.revokeSession(s.id), 'Đã thu hồi phiên SSO.')}
                              >
                                <LogOut size={13} /> Thu hồi
                              </button>
                            ) : <span className="muted">—</span>}
                          </td>
                        </tr>
                      )
                    })}
                    {(data.sessions || []).length === 0 && (
                      <tr><td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 24 }}>Tài khoản chưa có lịch sử phiên SSO nào.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: MFA & PAT */}
          {tab === 'mfa_pat' && (
            <>
              <div className="card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                  <h2 style={{ margin: 0 }}>Bảo mật 2 lớp (MFA / TOTP RFC 6238)</h2>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {isSelf && <Link to="/identity-hub" className="btn sm" style={{ ...ib, background: BRAND }}>Thiết lập MFA cá nhân</Link>}
                    {canManage && data.mfa?.isEnabled && (
                      <button
                        type="button"
                        className="btn danger sm"
                        style={ib}
                        disabled={busyAct === 'disableMfa'}
                        onClick={() => {
                          if (!window.confirm(`Tắt khẩn cấp MFA 2 lớp cho ${u.email}?`)) return
                          runAction('disableMfa', () => api.disableUserMfa(u.id), `Đã tắt MFA 2 lớp cho ${u.email}.`)
                        }}
                      >
                        Tắt MFA (Khôi phục khẩn cấp)
                      </button>
                    )}
                  </div>
                </div>
                <dl className="detail-grid" style={{ marginBottom: 0 }}>
                  <div><dt>Trạng thái MFA</dt><dd><StatusPill label={data.mfa?.isEnabled ? 'Đang kích hoạt' : 'Chưa kích hoạt'} tone={data.mfa?.isEnabled ? 'success' : 'warning'} /></dd></div>
                  <div><dt>Thiết bị xác thực</dt><dd>{data.mfa?.friendlyName || 'Authenticator App'}</dd></div>
                  <div><dt>Thời điểm đăng ký</dt><dd>{fmtDateTime(data.mfa?.enrolledAtUtc)}</dd></div>
                  <div><dt>Xác thực lần cuối</dt><dd>{fmtDateTime(data.mfa?.lastVerifiedAtUtc)}</dd></div>
                  <div><dt>Mã khôi phục còn lại</dt><dd><strong>{data.mfa?.unusedRecoveryCodesCount ?? 0}</strong> / 8 mã</dd></div>
                </dl>
              </div>

              <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <h2 style={{ margin: 0 }}>Personal API Tokens (PAT) ({(data.tokens || []).length})</h2>
                  {isSelf && <Link to="/identity-hub" className="btn gray sm" style={ib}>Quản lý kho PAT cá nhân</Link>}
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Tên Token</th>
                        <th>Mã (Đã che)</th>
                        <th>Phạm vi (Scopes)</th>
                        <th>Ngày tạo</th>
                        <th>Hết hạn</th>
                        <th>Dùng gần nhất</th>
                        <th>Trạng thái</th>
                        <th className="right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.tokens || []).map((tk) => {
                        const alive = tk.isActive && !tk.isExpired
                        return (
                          <tr key={tk.id}>
                            <td><strong>{tk.tokenName}</strong></td>
                            <td className="mono">{tk.tokenMasked}</td>
                            <td className="mono" style={{ fontSize: 12 }}>{tk.scopes}</td>
                            <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(tk.createdAtUtc)}</td>
                            <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(tk.expiresAtUtc)}</td>
                            <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(tk.lastUsedAtUtc)}</td>
                            <td>
                              <Badge
                                text={alive ? 'Hiệu lực' : tk.isExpired ? 'Hết hạn' : 'Đã thu hồi'}
                                css={alive ? 'success' : 'dark'}
                              />
                            </td>
                            <td className="right">
                              {canManage && alive ? (
                                <button
                                  type="button"
                                  className="btn danger sm"
                                  style={ib}
                                  disabled={busyAct === `pat-${tk.id}`}
                                  onClick={() => runAction(`pat-${tk.id}`, () => api.revokeUserToken(u.id, tk.id), `Đã thu hồi PAT "${tk.tokenName}".`)}
                                >
                                  Thu hồi
                                </button>
                              ) : <span className="muted">—</span>}
                            </td>
                          </tr>
                        )
                      })}
                      {(data.tokens || []).length === 0 && (
                        <tr><td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 24 }}>Người dùng chưa khởi tạo Personal API Token nào.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* TAB 5: NĐ 13/2023 Consent */}
          {tab === 'consent' && (
            <>
              <div className="card">
                <h2 style={{ marginTop: 0 }}>Tình trạng Đồng thuận Dữ liệu Cá nhân (NĐ 13/2023/NĐ-CP)</h2>
                <dl className="detail-grid" style={{ marginBottom: 0 }}>
                  <div><dt>Mức 1 (Bắt buộc — Hồ sơ & Đăng nhập)</dt><dd><StatusPill label={data.consent?.hasAcceptedTier1 ? 'Đã đồng thuận' : 'Chưa đồng thuận'} tone={data.consent?.hasAcceptedTier1 ? 'success' : 'danger'} /></dd></div>
                  <div><dt>Mức 2 (Tùy chọn — Giao diện & AI Chatbot)</dt><dd><StatusPill label={data.consent?.hasAcceptedTier2 ? 'Đã bật' : 'Tắt'} tone={data.consent?.hasAcceptedTier2 ? 'info' : 'muted'} /></dd></div>
                  <div><dt>Phiên bản chính sách đã ký</dt><dd className="mono">v{data.consent?.policyVersion || '—'}</dd></div>
                  <div><dt>Phiên bản chính sách hiện hành</dt><dd className="mono">v{data.consent?.currentPolicyVersion || '2026.1'}</dd></div>
                </dl>
              </div>
              <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0' }}>
                  <h2 style={{ margin: 0 }}>Lịch sử bản ghi Đồng thuận bất biến ({(data.consent?.history || []).length})</h2>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Thời điểm UTC</th>
                        <th>Phiên bản</th>
                        <th>Hệ thống</th>
                        <th>Mức 1</th>
                        <th>Mức 2</th>
                        <th>Địa chỉ IP</th>
                        <th>Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data.consent?.history || []).map((c) => (
                        <tr key={c.id}>
                          <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(c.acceptedAtUtc)}</td>
                          <td className="mono">v{c.policyVersion}</td>
                          <td><span className="pill">{c.systemCode}</span></td>
                          <td><Badge text={c.consentProfileAndLogin ? 'Đồng ý' : 'Không'} css={c.consentProfileAndLogin ? 'success' : 'danger'} /></td>
                          <td><Badge text={c.consentPreferencesAndAiHistory ? 'Đồng ý' : 'Không'} css={c.consentPreferencesAndAiHistory ? 'info' : 'secondary'} /></td>
                          <td className="mono">{c.ipAddress || '—'}</td>
                          <td>
                            <Badge
                              text={c.revokedAtUtc ? `Thu hồi (${fmtDateTime(c.revokedAtUtc)})` : 'Đang hiệu lực'}
                              css={c.revokedAtUtc ? 'dark' : 'success'}
                            />
                          </td>
                        </tr>
                      ))}
                      {(data.consent?.history || []).length === 0 && (
                        <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 24 }}>Chưa ghi nhận lịch sử đồng thuận NĐ 13/2023 cho tài khoản này.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* TAB 6: Security & Audit Log */}
          {tab === 'audit' && (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0' }}>
                <h2 style={{ margin: 0 }}>Nhật ký Bảo mật & Kiểm toán ({(data.auditLogs || []).length})</h2>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Thời gian</th>
                      <th>Mức độ</th>
                      <th>Hành động</th>
                      <th>Tác nhân</th>
                      <th>Chi tiết</th>
                      <th>IP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.auditLogs || []).map((a) => (
                      <tr key={a.id}>
                        <td className="muted" style={{ fontSize: 12.5, whiteSpace: 'nowrap' }}>{fmtDateTime(a.createdAt)}</td>
                        <td><Badge text={a.severity} css={severityCss(a.severity)} /></td>
                        <td className="mono">{a.action}</td>
                        <td className="mono">{a.actorEmail || '—'}</td>
                        <td>{a.detail}</td>
                        <td className="mono">{a.ipAddress || '—'}</td>
                      </tr>
                    ))}
                    {(data.auditLogs || []).length === 0 && (
                      <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 24 }}>Chưa có nhật ký bảo mật liên quan tài khoản này.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Lightweight Action Modal only for Reset Password confirmation */}
      {showResetPwd && (
        <Modal title={`Đặt lại mật khẩu: ${u.email}`} onClose={() => setShowResetPwd(false)}>
          {pwdErr && <Flash msg={{ ok: false, text: pwdErr }} />}
          <p className="muted" style={{ fontSize: 13 }}>
            Đặt lại mật khẩu sẽ tự động thu hồi toàn bộ phiên SSO và refresh token đang hoạt động của tài khoản này.
          </p>
          <Field label="Mật khẩu mới *">
            <input type="password" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} autoFocus />
          </Field>
          <div className="row" style={{ marginTop: 16 }}>
            <button type="button" className="btn gray" onClick={() => setShowResetPwd(false)}>Hủy</button>
            <button type="button" className="btn" style={{ background: BRAND }} onClick={submitResetPwd}>Xác nhận đặt lại</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
