import React, { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Users, UserPlus, Search, Building2, KeyRound, Unlock, Lock, LockOpen, Trash2, Eye } from 'lucide-react'
import { api } from '../api'
import { VinaAvatar, useVinaI18n } from '../vinacore-ui/index.js'
import { ExportToolbarButtons, Field, Flash, Modal, Pagination, fmtDateTime } from '../components/Ui'

const BRAND = '#04654c'

const cardStyle = { background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, boxShadow: '0 1px 2px rgba(16,24,40,.04)' }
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

export default function UsersPage({ onExport, exporting, currentUserEmail = '' }) {
  const { t } = useVinaI18n()
  const navigate = useNavigate()
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(15)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [tenant, setTenant] = useState('')
  const [networkId, setNetworkId] = useState('')
  const [networks, setNetworks] = useState([])
  const [msg, setMsg] = useState(null)
  const [resetTarget, setResetTarget] = useState(null)
  const [canManage, setCanManage] = useState(false)

  useEffect(() => {
    api.networks().then((r) => setNetworks(r.data || [])).catch(() => {})
  }, [])

  const load = useCallback(() => {
    api.scopedUsers({ q, status, tenant, networkId, page, pageSize })
      .then((r) => {
        setCanManage(!!r.data.canManage)
        setRows(r.data.items || [])
        setTotal(r.data.total || 0)
      })
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [q, status, tenant, networkId, page, pageSize])

  useEffect(() => {
    load()
  }, [load])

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
    <>
      <div className="toolbar" style={{ alignItems: 'center', gap: 12 }}>
        <div style={{ width: 40, height: 40, borderRadius: 10, background: '#e6f4ec', color: BRAND, display: 'grid', placeItems: 'center' }}>
          <Users size={22} />
        </div>
        <div style={{ flex: 1 }}>
          <h1 style={{ margin: 0, fontSize: 22 }}>{t('users.title', 'Quản trị Người dùng')}</h1>
          <div className="muted" style={{ fontSize: 13 }}>
            {t('users.subtitle', 'Quản lý tài khoản, vai trò và trạng thái truy cập')} · {t('users.kpi_total', '{n} tài khoản', { n: total })}
          </div>
        </div>
        {canManage && (
          <>
            <ExportToolbarButtons exporting={exporting} onExport={onExport} />
            <Link to="/users/new" className="btn" style={{ ...iconBtn, background: BRAND }}>
              <UserPlus size={16} />{t('users.btn_add', 'Thêm người dùng')}
            </Link>
          </>
        )}
      </div>

      <Flash msg={msg} />

      <div style={{ ...cardStyle, padding: 12, marginBottom: 12, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 240 }}>
          <Search size={16} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#98a2b3' }} />
          <input
            style={{ paddingLeft: 32, width: '100%' }}
            placeholder={t('users.search_ph', 'Tìm theo email, họ tên, vai trò, tenant...')}
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1) }}
          />
        </div>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
          <option value="">{t('users.filter_all_status', 'Tất cả trạng thái')}</option>
          <option value="active">{t('users.filter_active', 'Đang hoạt động')}</option>
          <option value="inactive">{t('users.filter_inactive', 'Đã khóa')}</option>
          <option value="locked">{t('users.filter_locked', 'Khóa Brute-force')}</option>
          <option value="pending">{t('users.filter_pending', 'Chờ gán công ty')}</option>
          <option value="selfreg">{t('users.filter_selfreg', 'Tự đăng ký, còn ở VinaCore')}</option>
        </select>
        <select value={networkId} onChange={(e) => { setNetworkId(e.target.value); setPage(1) }} style={{ width: 'auto', minWidth: 190 }}>
          <option value="">{t('users.filter_all_networks', 'Tất cả Mạng lưới')}</option>
          {networks.map((n) => <option key={n.id} value={n.id}>{n.name} ({n.code})</option>)}
        </select>
        <div style={{ position: 'relative', width: 200 }}>
          <Building2 size={16} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#98a2b3' }} />
          <input
            style={{ paddingLeft: 32, width: '100%' }}
            placeholder={t('users.filter_tenant_ph', 'Lọc theo công ty...')}
            value={tenant}
            onChange={(e) => { setTenant(e.target.value); setPage(1) }}
          />
        </div>
      </div>

      <div className="card" style={{ ...cardStyle, padding: 0, overflow: 'hidden' }} data-no-row-detail="true">
        <div className="table-wrap">
          <table data-no-row-detail="true">
            <thead>
              <tr>
                <th>{t('users.col_email', 'Email')}</th>
                <th>{t('users.col_fullname', 'Họ tên')}</th>
                <th>{t('users.col_roles', 'Vai trò')}</th>
                <th>{t('users.col_network', 'Mạng lưới')}</th>
                <th>{t('users.col_org', 'Tổ chức')}</th>
                <th>{t('users.col_last_login', 'Đăng nhập cuối')}</th>
                <th>{t('users.col_status', 'Trạng thái')}</th>
                <th className="right">{t('users.col_actions', 'Thao tác')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => {
                const st = statusOf(u, t)
                const isSelf = !!currentUserEmail && !!u.email && u.email.toLowerCase() === currentUserEmail.toLowerCase()
                return (
                  <tr key={u.id} className="dbl" title={t('users.dbl_hint', 'Nhấp đúp để mở Hồ sơ 360°')} onDoubleClick={() => navigate(`/users/${u.id}`)}>
                    <td className="mono">
                      <Link to={`/users/${u.id}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                        <VinaAvatar src={u.avatarUrl} name={u.fullName || u.email} size={28} />
                        {u.email}
                      </Link>
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{u.fullName || '—'}</div>
                      {(u.jobTitle || u.employeeCode) && (
                        <div className="muted" style={{ fontSize: 11.5 }}>
                          {u.employeeCode ? <span className="mono">{u.employeeCode}</span> : null}
                          {u.employeeCode && u.jobTitle ? ' · ' : null}
                          {u.jobTitle || ''}
                        </div>
                      )}
                    </td>
                    <td>
                      {(u.roles || []).length > 0
                        ? u.roles.map((r, i) => <span key={i} className="pill" style={{ marginRight: 4 }}>{r}</span>)
                        : <span className="muted">—</span>}
                    </td>
                    <td>{u.networkName || '—'}</td>
                    <td>
                      {u.orgUnitId ? (
                        <Link to={`/org-chart/units/${u.orgUnitId}`} style={{ fontWeight: 500 }}>{u.orgUnitName}</Link>
                      ) : (u.orgUnitName || '—')}
                    </td>
                    <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(u.lastLoginAt)}</td>
                    <td><StatusPill label={st.label} tone={st.tone} />{u.pendingAccess && <> <StatusPill label={t('users.pending', 'Chờ gán công ty')} tone="warn" /></>}</td>
                    <td className="right">
                      {canManage ? <div className="actions-cell">
                        <Link to={`/users/${u.id}`} className="btn gray sm" style={iconBtn}><Eye size={13} />{t('users.act_detail', 'Xem chi tiết')}</Link>
                        <button type="button" className="btn gray sm" style={iconBtn} onClick={() => setResetTarget(u)}><KeyRound size={13} />{t('users.act_reset_pwd', 'Đổi MK')}</button>
                        {u.isLockedOut && (
                          <button type="button" className="btn sm" style={{ ...iconBtn, background: BRAND }} onClick={() => unlock(u.id)}><Unlock size={13} />{t('users.act_unlock', 'Mở khóa')}</button>
                        )}
                        <button
                          type="button"
                          className="btn gray sm"
                          style={iconBtn}
                          disabled={isSelf && u.isActive}
                          title={isSelf && u.isActive ? t('users.err_self_lock', 'Không thể tự khóa tài khoản đang đăng nhập') : undefined}
                          onClick={() => toggle(u.id)}
                        >
                          {u.isActive ? <Lock size={13} /> : <LockOpen size={13} />}
                          {u.isActive ? t('users.act_lock', 'Khóa') : t('users.act_open', 'Mở')}
                        </button>
                        <button
                          type="button"
                          className="btn danger sm"
                          style={iconBtn}
                          disabled={isSelf}
                          title={isSelf ? t('users.err_self_delete', 'Không thể tự xóa tài khoản đang đăng nhập') : undefined}
                          onClick={() => remove(u)}
                        >
                          <Trash2 size={13} />{t('users.act_delete', 'Xóa')}
                        </button>
                      </div> : <Link to={`/users/${u.id}`} className="btn gray sm" style={iconBtn}><Eye size={13} />{t('users.act_detail', 'Xem chi tiết')}</Link>}
                    </td>
                  </tr>
                )
              })}
              {rows.length === 0 && (
                <tr><td colSpan={8} className="muted" style={{ padding: 24, textAlign: 'center' }}>{t('users.empty', 'Không tìm thấy người dùng nào.')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          pageSize={pageSize}
          total={total}
          onPageChange={setPage}
          onPageSizeChange={(ps) => { setPageSize(ps); setPage(1) }}
        />
      </div>

      {resetTarget && (
        <ResetPasswordModal
          user={resetTarget}
          onClose={() => setResetTarget(null)}
          onSaved={() => { setResetTarget(null); setMsg({ ok: true, text: t('users.msg_pwd_reset', 'Đã đặt lại mật khẩu cho {email}.', { email: resetTarget.email }) }); load() }}
        />
      )}
    </>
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
