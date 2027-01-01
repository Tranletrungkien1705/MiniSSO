import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Users, UserPlus, Search, Building2, KeyRound, Unlock, Lock, LockOpen, Trash2, Eye, RefreshCw, AlertTriangle, ShieldCheck } from 'lucide-react'
import { api } from '../api'
import SsoLoadingStage from '../components/SsoLoadingStage.jsx'
import './usersWorkspace.css'
import { VinaAvatar, useVinaI18n } from '../vinacore-ui/index.js'
import { ExportToolbarButtons, Field, Flash, Modal, Pagination, fmtDateTime } from '../components/Ui'

const BRAND = '#04654c'


const iconBtn = { display: 'inline-flex', alignItems: 'center', gap: 4 }

function StatusPill({ label, tone }) {
  const tones = {
    success: { bg: '#e6f4ec', fg: '#04654c', dot: '#04654c' },
    danger: { bg: '#fdecec', fg: '#b42318', dot: '#d92d20' },
    warn: { bg: '#fef3c7', fg: '#92400e', dot: '#d97706' },
    muted: { bg: '#f2f4f7', fg: '#475467', dot: '#98a2b3' }
  }
  const c = tones[tone] || tones.muted
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '2px 10px', borderRadius: 999, background: c.bg, color: c.fg, fontSize: 12.5, fontWeight: 600 }}>
      <span style={{ width: 7, height: 7, borderRadius: '50%', background: c.dot }} />
      {label}
    </span>
  )
}

function statusOf(u, t) {
  if (u.isLockedOut) return { label: t('users.status_locked', 'Khóa Brute-force'), tone: 'danger' }
  return u.isActive
    ? { label: t('users.status_active', 'Hoạt động'), tone: 'success' }
    : { label: t('users.status_inactive', 'Đã khóa'), tone: 'muted' }
}

const LEVELS = ['NONE', 'SELF', 'ORG', 'NETWORK', 'ALL']
const ICON = { size: 17, strokeWidth: 1.8, 'aria-hidden': true }
const count = (v) => Number.isSafeInteger(v) && v >= 0
const text = (v) => typeof v === 'string'
const guid = (v) => text(v) && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v) && v !== '00000000-0000-0000-0000-000000000000'
const maybeGuid = (v) => v === null || guid(v)
const maybeText = (v) => v === null || text(v)
const date = (v) => text(v) && v.length > 0 && Number.isFinite(Date.parse(v))
const maybeDate = (v) => v === null || date(v)
const readOptions = (signal) => ({ method: 'GET', cache: 'no-store', redirect: 'error', signal, _vcRefreshRetried: true })
const uniqueIds = (items) => new Set(items.map((row) => row.id.toLowerCase())).size === items.length

// Exact native NetworkController projections: no inferred empty or management authority.
function validUsers(data, params, actorId, actorCanManage) {
  if (!data || !Array.isArray(data.items) || !count(data.total) || data.page !== params.page ||
      data.pageSize !== params.pageSize || !LEVELS.includes(data.level) || typeof data.canManage !== 'boolean' ||
      (data.canManage && (!actorCanManage || data.level !== 'ALL')) || data.items.length > params.pageSize ||
      data.items.length > data.total || (data.level === 'NONE' && data.total !== 0) ||
      (data.level === 'SELF' && data.total > 1)) return false
  for (const u of data.items) {
    if (!u || !guid(u.id) || !text(u.email) || !u.email.trim() || !text(u.fullName) || !text(u.rolesCsv) ||
        !Array.isArray(u.roles) || !u.roles.every((role) => text(role) && role.trim()) ||
        ![u.tenant, u.avatarUrl, u.lastLoginIp, u.jobTitle, u.employeeCode, u.networkName, u.orgUnitName].every(maybeText) ||
        ![u.pendingAccess, u.isActive, u.isLockedOut].every((v) => typeof v === 'boolean') ||
        (u.pendingAccess && u.tenant !== null) || !count(u.failedLoginCount) || !date(u.createdAt) ||
        !maybeDate(u.lastLoginAt) || ![u.networkId, u.orgUnitId].every(maybeGuid) ||
        (data.level === 'SELF' && u.id.toLowerCase() !== actorId?.toLowerCase())) return false
  }
  return uniqueIds(data.items)
}
function validNetworks(items) {
  return Array.isArray(items) && items.every((n) => n && guid(n.id) && text(n.code) && text(n.name) &&
    maybeText(n.description) && text(n.status) && date(n.createdAtUtc) &&
    [n.orgCount, n.legalOrgCount, n.departmentCount, n.userCount, n.relationCount].every(count)) && uniqueIds(items)
}
function viewOf(request, key, attempt) {
  return !key ? { phase: 'unknown-actor' } : request.key === key && request.attempt === attempt ? request : { phase: 'loading' }
}

export default function UsersPage({ onExport, exporting, actorScope, actorId, actorCanManage, currentUserEmail = '' }) {
  const { t } = useVinaI18n()
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(15)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [tenant, setTenant] = useState('')
  const [networkId, setNetworkId] = useState('')
  const [msg, setMsg] = useState(null)
  const [resetTarget, setResetTarget] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [networkAttempt, setNetworkAttempt] = useState(0)
  const [request, setRequest] = useState({ key: null, attempt: -1, phase: 'loading' })
  const [networkRequest, setNetworkRequest] = useState({ key: null, attempt: -1, phase: 'loading' })
  const params = useMemo(() => ({ q, status, tenant, networkId, page, pageSize }), [q, status, tenant, networkId, page, pageSize])
  const requestKey = actorScope ? JSON.stringify([actorScope, params]) : null
  const load = useCallback(() => setAttempt((n) => n + 1), [])
  const loadNetworks = useCallback(() => setNetworkAttempt((n) => n + 1), [])

  useEffect(() => {
    if (!actorScope) return
    const controller = new AbortController()
    let current = true
    const state = { key: actorScope, attempt: networkAttempt }
    setNetworkRequest({ ...state, phase: 'loading' })
    api.networks(readOptions(controller.signal)).then((r) => {
      if (current) setNetworkRequest(validNetworks(r?.data) ? { ...state, phase: 'ready', data: r.data } : { ...state, phase: 'error', malformed: true })
    }).catch((e) => { if (current) setNetworkRequest({ ...state, phase: 'error', status: Number.isInteger(e?.status) ? e.status : null }) })
    return () => { current = false; controller.abort() }
  }, [actorScope, networkAttempt])
  useEffect(() => {
    if (!requestKey) return
    const controller = new AbortController()
    let current = true
    const state = { key: requestKey, attempt }
    setResetTarget(null)
    setRequest({ ...state, phase: 'loading' })
    api.scopedUsers(params, readOptions(controller.signal)).then((r) => {
      if (current) setRequest(validUsers(r?.data, params, actorId, actorCanManage) ? { ...state, phase: 'ready', data: r.data } : { ...state, phase: 'error', malformed: true })
    }).catch((e) => { if (current) setRequest({ ...state, phase: 'error', status: Number.isInteger(e?.status) ? e.status : null }) })
    return () => { current = false; controller.abort() }
  }, [requestKey, attempt])

  const view = viewOf(request, requestKey, attempt)
  const networkView = viewOf(networkRequest, actorScope, networkAttempt)
  const data = view.phase === 'ready' ? view.data : null
  const rows = data?.items || []
  const canManage = !!(data?.canManage && actorCanManage)
  const activeResetTarget = canManage && resetTarget?.data === data ? resetTarget.row : null
  const networks = networkView.phase === 'ready' ? networkView.data : []
  const scopeLabels = { ALL: t('users.scope_all', 'Toàn hệ thống'), NETWORK: t('users.scope_network', 'Theo mạng lưới'),
    ORG: t('users.scope_org', 'Theo tổ chức'), SELF: t('users.scope_self', 'Tài khoản của tôi'), NONE: t('users.scope_none', 'Chưa có quyền xem') }
  const labels = [t('users.col_email', 'Email'), t('users.col_fullname', 'Họ tên'), t('users.col_roles', 'Vai trò'),
    t('users.col_network', 'Mạng lưới'), t('users.col_org', 'Tổ chức'), t('users.col_last_login', 'Đăng nhập cuối'),
    t('users.col_status', 'Trạng thái'), t('users.col_actions', 'Thao tác')]

  const toggle = async (id) => {
    try {
      await api.toggleUser(id)
      setMsg({ ok: true, text: t('users.msg_toggled', 'Đã cập nhật trạng thái tài khoản.') })
      load()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const unlock = async (id) => {
    try {
      await api.unlockUser(id)
      setMsg({ ok: true, text: t('users.msg_unlocked', 'Đã mở khóa brute-force tài khoản.') })
      load()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const remove = async (u) => {
    if (!window.confirm(t('users.confirm_delete', 'Xác nhận xóa tài khoản {email}?', { email: u.email }))) return
    try {
      await api.deleteUser(u.id)
      setMsg({ ok: true, text: t('users.msg_deleted', 'Đã xóa tài khoản {email}.', { email: u.email }) })
      load()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  return (
    <section className="users-workspace" data-users-state={view.phase} data-users-level={data?.level || undefined}>
      <header className="users-head">
        <span className="users-brand-mark"><Users size={28} strokeWidth={1.6} aria-hidden="true" /></span>
        <div className="users-heading"><p>MiniSSO / {t('users.workspace', 'Danh bạ truy cập')}</p>
          <h1>{t('users.title', 'Quản trị Người dùng')}</h1>
          <small>{t('users.subtitle', 'Quản lý tài khoản, vai trò và trạng thái truy cập')}</small></div>
        {canManage && <div className="users-header-actions"><ExportToolbarButtons exporting={exporting} onExport={onExport} />
          <Link to="/users/new" className="btn users-add"><UserPlus {...ICON}/>{t('users.btn_add', 'Thêm người dùng')}</Link></div>}
      </header>
      <Flash msg={msg} />
      <div className="users-filter-band">
        <div className="users-filter">
          <label className="users-field users-search"><span>{t('users.search_label', 'Tìm tài khoản')}</span>
            <span className="users-input-wrap"><Search {...ICON}/><input placeholder={t('users.search_ph', 'Tìm theo email, họ tên, vai trò, tenant...')} value={q} disabled={!requestKey} onChange={(e) => { setQ(e.target.value); setPage(1) }}/></span></label>
          <label className="users-field"><span>{labels[6]}</span><select value={status} disabled={!requestKey} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
            <option value="">{t('users.filter_all_status', 'Tất cả trạng thái')}</option><option value="active">{t('users.filter_active', 'Đang hoạt động')}</option>
            <option value="inactive">{t('users.filter_inactive', 'Đã khóa')}</option><option value="locked">{t('users.filter_locked', 'Khóa Brute-force')}</option>
            <option value="pending">{t('users.filter_pending', 'Chờ gán công ty')}</option><option value="selfreg">{t('users.filter_selfreg', 'Tự đăng ký, còn ở VinaCore')}</option>
          </select></label>
          <label className="users-field"><span>{labels[3]}</span><select value={networkId} disabled={!requestKey || networkView.phase !== 'ready'} onChange={(e) => { setNetworkId(e.target.value); setPage(1) }}>
            <option value="">{networkView.phase === 'loading' ? t('users.network_loading', 'Đang tải mạng lưới…') : networkView.phase === 'error' ? t('users.network_failed', 'Chưa tải được mạng lưới') : t('users.filter_all_networks', 'Tất cả Mạng lưới')}</option>
            {networkId && !networks.some((n) => n.id === networkId) && <option value={networkId}>{t('users.network_not_listed', 'Mạng lưới đã chọn chưa có trong danh sách')}</option>}
            {networks.map((n) => <option key={n.id} value={n.id}>{n.name} ({n.code})</option>)}
          </select></label>
          <label className="users-field"><span>{t('users.tenant_label', 'Công ty / Tenant')}</span><span className="users-input-wrap"><Building2 {...ICON}/><input placeholder={t('users.filter_tenant_ph', 'Lọc theo công ty...')} value={tenant} disabled={!requestKey} onChange={(e) => { setTenant(e.target.value); setPage(1) }}/></span></label>
          <button className="btn gray users-refresh" type="button" disabled={!requestKey} onClick={load}><RefreshCw {...ICON}/>{t('sec.refresh', 'Làm mới')}</button>
        </div>
        {networkView.phase === 'error' && <div className="users-network-note" role="alert"><span><AlertTriangle {...ICON}/>{t('users.network_unavailable', 'Chưa đọc được tùy chọn mạng lưới. Danh sách tài khoản vẫn theo bộ lọc hiện tại.')}</span><button type="button" className="btn gray users-retry" onClick={loadNetworks}>{t('portal.catalog_retry', 'Thử lại')}</button></div>}
      </div>
      <div className="users-content" aria-busy={view.phase === 'loading'}>
        {view.phase === 'loading' ? <SsoLoadingStage scene="workspace" label={t('users.loading', 'Đang tải danh bạ trong phạm vi được cấp…')}/>
          : view.phase === 'unknown-actor' ? <div className="users-state users-state-error" role="alert"><ShieldCheck {...ICON}/><div><strong>{t('users.actor_unknown', 'Chưa xác định được phiên người dùng.')}</strong><p>{t('users.no_stale', 'Chưa hiển thị dữ liệu tài khoản của phiên này.')}</p></div></div>
          : view.phase === 'error' ? <div className="users-state users-state-error" role="alert"><AlertTriangle {...ICON}/><div><strong>{view.malformed ? t('users.invalid_data', 'Dữ liệu danh bạ không hợp lệ.') : t('users.load_failed', 'Không tải được danh bạ người dùng.')}</strong><p>{view.status ? 'HTTP ' + view.status + ' · ' : ''}{t('users.no_stale', 'Chưa hiển thị dữ liệu tài khoản của phiên này.')}</p></div><button className="btn users-retry" type="button" onClick={load}>{t('portal.catalog_retry', 'Thử lại')}</button></div>
          : <>
            <div className="users-scope">
              <div className="users-scope-copy"><ShieldCheck {...ICON}/><div><span>{t('users.scope_label', 'Phạm vi quyền xem')}</span><strong>{scopeLabels[data.level]}</strong></div></div>
              <div className="users-scope-count"><span>{t('users.filtered_count', 'Khớp bộ lọc')}</span><strong>{data.total.toLocaleString('vi-VN')}</strong></div>
              <div className="users-scope-count"><span>{t('users.page_count', 'Trang này')}</span><strong>{rows.length.toLocaleString('vi-VN')}</strong></div>
              <span className="users-permission">{canManage ? t('users.manage_scope', 'Quản trị') : data.level === 'NONE' ? t('users.scope_none', 'Chưa có quyền xem') : t('users.read_scope', 'Chỉ xem')}</span>
            </div>
            {rows.length === 0 ? <div className="users-state users-state-empty" role="status"><Search {...ICON}/><div><strong>{data.total > 0 ? t('users.empty_page', 'Trang này không còn bản ghi.') : data.level === 'NONE' ? t('users.no_permission', 'Chưa được cấp quyền xem tài khoản.') : t('users.empty', 'Không tìm thấy người dùng nào.')}</strong><p>{data.level === 'NONE' ? t('users.request_scope', 'Liên hệ quản trị viên để kiểm tra phạm vi quyền xem.') : t('users.empty_hint', 'Kiểm tra bộ lọc hoặc làm mới để đọc lại danh bạ.')}</p></div>{data.total > 0 && page > 1 && <button type="button" className="btn gray users-retry" onClick={() => setPage(1)}>{t('users.first_page', 'Về trang đầu')}</button>}</div> :
            <div className="users-table-wrap" role="region" aria-label={t('users.workspace', 'Danh bạ truy cập')} tabIndex={0} data-no-row-detail="true">
              <table className="users-table" role="table" data-no-row-detail="true">
                <thead role="rowgroup"><tr role="row">{labels.map((label, i) => <th key={i} scope="col" role="columnheader">{label}</th>)}</tr></thead>
                <tbody role="rowgroup">
                  {rows.map((u) => {
                    const st = statusOf(u, t)
                    const isSelf = !!currentUserEmail && !!u.email && u.email.toLowerCase() === currentUserEmail.toLowerCase()
                    return (
                      <tr key={u.id} role="row" className="dbl" title={t('users.dbl_hint', 'Nhấp đúp để mở Hồ sơ 360°')} onDoubleClick={() => navigate('/users/' + u.id)}>
                        <td role="cell" data-label={labels[0]} className="users-primary"><Link to={'/users/' + u.id} className="users-account-link"><VinaAvatar src={u.avatarUrl} name={u.fullName || u.email} size={30}/><span className="mono">{u.email}</span></Link></td>
                        <td role="cell" data-label={labels[1]}><strong>{u.fullName || '—'}</strong>{(u.jobTitle || u.employeeCode) && <small>{u.employeeCode ? <span className="mono">{u.employeeCode}</span> : null}{u.employeeCode && u.jobTitle ? ' · ' : null}{u.jobTitle || ''}</small>}</td>
                        <td role="cell" data-label={labels[2]}><div className="users-roles">{u.roles.length ? u.roles.map((r, i) => <span key={i} className="pill">{r}</span>) : <span className="muted">—</span>}</div></td>
                        <td role="cell" data-label={labels[3]}>{u.networkName || '—'}</td>
                        <td role="cell" data-label={labels[4]}>{u.orgUnitId ? <Link className="users-org-link" to={'/org-chart/units/' + u.orgUnitId}>{u.orgUnitName || t('users.org_detail', 'Xem tổ chức')}</Link> : (u.orgUnitName || '—')}</td>
                        <td role="cell" data-label={labels[5]}>{fmtDateTime(u.lastLoginAt)}</td>
                        <td role="cell" data-label={labels[6]}><div className="users-status"><StatusPill label={st.label} tone={st.tone}/>{u.pendingAccess && <StatusPill label={t('users.pending', 'Chờ gán công ty')} tone="warn"/>}</div></td>
                        <td role="cell" data-label={labels[7]} className="users-row-actions">
                          {canManage ? <div className="actions-cell">
                            <Link to={'/users/' + u.id} className="btn gray sm" style={iconBtn}><Eye size={13}/>{t('users.act_detail', 'Xem chi tiết')}</Link>
                            <button type="button" className="btn gray sm" style={iconBtn} onClick={() => setResetTarget({ data, row: u })}><KeyRound size={13}/>{t('users.act_reset_pwd', 'Đổi MK')}</button>
                            {u.isLockedOut && <button type="button" className="btn sm" style={{ ...iconBtn, background: BRAND }} onClick={() => unlock(u.id)}><Unlock size={13}/>{t('users.act_unlock', 'Mở khóa')}</button>}
                            <button type="button" className="btn gray sm" style={iconBtn} disabled={isSelf && u.isActive} title={isSelf && u.isActive ? t('users.err_self_lock', 'Không thể tự khóa tài khoản đang đăng nhập') : undefined} onClick={() => toggle(u.id)}>{u.isActive ? <Lock size={13}/> : <LockOpen size={13}/>} {u.isActive ? t('users.act_lock', 'Khóa') : t('users.act_open', 'Mở')}</button>
                            <button type="button" className="btn danger sm" style={iconBtn} disabled={isSelf} title={isSelf ? t('users.err_self_delete', 'Không thể tự xóa tài khoản đang đăng nhập') : undefined} onClick={() => remove(u)}><Trash2 size={13}/>{t('users.act_delete', 'Xóa')}</button>
                          </div> : <Link to={'/users/' + u.id} className="btn gray sm" style={iconBtn}><Eye size={13}/>{t('users.act_detail', 'Xem chi tiết')}</Link>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>}
            <Pagination page={page} pageSize={pageSize} total={data.total} onPageChange={setPage} onPageSizeChange={(ps) => { setPageSize(ps); setPage(1) }}/>
          </>}
      </div>
      {activeResetTarget && <ResetPasswordModal user={activeResetTarget} onClose={() => setResetTarget(null)} onSaved={() => { setResetTarget(null); setMsg({ ok: true, text: t('users.msg_pwd_reset', 'Đã đặt lại mật khẩu cho {email}.', { email: activeResetTarget.email }) }); load() }}/>}
    </section>
  )
}

function ResetPasswordModal({ user, onClose, onSaved }) {
  const { t } = useVinaI18n()
  const [pwd, setPwd] = useState('')
  const [err, setErr] = useState('')

  const save = async () => {
    try {
      if (pwd.trim().length < 6) { setErr(t('users.err_pwd_min', 'Mật khẩu mới tối thiểu 6 ký tự.')); return }
      await api.resetUserPassword(user.id, pwd)
      onSaved()
    } catch (e) {
      setErr(e.message)
    }
  }

  return (
    <Modal title={t('users.reset_title', 'Đặt lại mật khẩu: {email}', { email: user.email })} onClose={onClose}>
      {err && <Flash msg={{ ok: false, text: err }} />}
      <p className="muted" style={{ fontSize: 13 }}>
        {t('users.reset_note', 'Đặt lại mật khẩu sẽ tự động thu hồi toàn bộ phiên đăng nhập và quyền gia hạn phiên hiện tại của tài khoản này.')}
      </p>
      <Field label={t('users.f_new_password', 'Mật khẩu mới *')}>
        <input type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} autoFocus />
      </Field>
      <div className="row" style={{ marginTop: 16 }}>
        <button type="button" className="btn gray" onClick={onClose}>{t('common.cancel', 'Hủy')}</button>
        <button type="button" className="btn" style={{ background: BRAND }} onClick={save}>{t('users.btn_confirm_reset', 'Xác nhận đặt lại')}</button>
      </div>
    </Modal>
  )
}
