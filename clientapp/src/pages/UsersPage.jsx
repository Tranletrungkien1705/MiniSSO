import React, { useCallback, useEffect, useState } from 'react'
import { Users, UserPlus, Search, Building2, Pencil, KeyRound, Unlock, Lock, LockOpen, Trash2, Eye } from 'lucide-react'
import { api } from '../api'
import { VinaAvatar, VinaImageUploader, useVinaI18n } from '../vinacore-ui/index.js'
import { ExportToolbarButtons, Field, Flash, Modal, Pagination, fmtDateTime } from '../components/Ui'

const EMPTY_GUID = '00000000-0000-0000-0000-000000000000'
const BRAND = '#00703c'

const cardStyle = { background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, boxShadow: '0 1px 2px rgba(16,24,40,.04)' }
const iconBtn = { display: 'inline-flex', alignItems: 'center', gap: 4 }
const modalGrid = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }

function StatusPill({ label, tone }) {
  const tones = {
    success: { bg: '#e6f4ec', fg: '#00703c', dot: '#00703c' },
    danger: { bg: '#fdecec', fg: '#b42318', dot: '#d92d20' },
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
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(15)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [tenant, setTenant] = useState('')
  const [msg, setMsg] = useState(null)
  const [editUser, setEditUser] = useState(null)
  const [showCreate, setShowCreate] = useState(false)
  const [resetTarget, setResetTarget] = useState(null)
  const [detail, setDetail] = useState(null)
  const [canManage, setCanManage] = useState(false)

  const load = useCallback(() => {
    api.scopedUsers({ q, status, tenant, page, pageSize })
      .then((r) => {
        setCanManage(!!r.data.canManage)
        setRows(r.data.items || [])
        setTotal(r.data.total || 0)
      })
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [q, status, tenant, page, pageSize])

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
            <button type="button" className="btn" style={{ ...iconBtn, background: BRAND }} onClick={() => setShowCreate(true)}>
              <UserPlus size={16} />{t('users.btn_add', 'Thêm người dùng')}
            </button>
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

      <div className="card" style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <div className="table-wrap">
          <table>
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
                  <tr key={u.id} className="dbl" title={t('users.dbl_hint', 'Nhấp đúp để xem chi tiết')} onDoubleClick={() => setDetail(u)}>
                    <td className="mono"><span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><VinaAvatar src={u.avatarUrl} name={u.fullName || u.email} size={28} />{u.email}</span></td>
                    <td>{u.fullName || '—'}</td>
                    <td>
                      {(u.roles || []).length > 0
                        ? u.roles.map((r, i) => <span key={i} className="pill" style={{ marginRight: 4 }}>{r}</span>)
                        : <span className="muted">—</span>}
                    </td>
                    <td>{u.networkName || '—'}</td>
                    <td>{u.orgUnitName || '—'}</td>
                    <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(u.lastLoginAt)}</td>
                    <td><StatusPill label={st.label} tone={st.tone} /></td>
                    <td className="right">
                      {canManage ? <div className="actions-cell">
                        <button type="button" className="btn gray sm" style={iconBtn} onClick={() => setEditUser(u)}><Pencil size={13} />{t('users.act_edit', 'Sửa')}</button>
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
                      </div> : <button type="button" className="btn gray sm" style={iconBtn} onClick={() => setDetail(u)}><Eye size={13} />{t('users.act_view', 'Xem')}</button>}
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

      {detail && (
        <UserDetailModal
          user={detail}
          canManage={canManage}
          onClose={() => setDetail(null)}
          onRefresh={load}
          onSaved={() => { setDetail(null); setMsg({ ok: true, text: t('users.msg_account_updated', 'Đã cập nhật tài khoản.') }); load() }}
        />
      )}
      {showCreate && (
        <UserModal
          onClose={() => setShowCreate(false)}
          onSaved={() => { setShowCreate(false); setMsg({ ok: true, text: t('users.msg_created', 'Đã tạo người dùng mới.') }); load() }}
        />
      )}
      {editUser && (
        <UserModal
          user={editUser}
          onRefresh={load}
          onClose={() => setEditUser(null)}
          onSaved={() => { setEditUser(null); setMsg({ ok: true, text: t('users.msg_updated', 'Đã cập nhật người dùng.') }); load() }}
        />
      )}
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

function UserModal({ user, onClose, onSaved, onRefresh }) {
  const { t } = useVinaI18n()
  const isEdit = !!user
  const [f, setF] = useState({
    email: user?.email || '',
    fullName: user?.fullName || '',
    password: '',
    roles: user?.rolesCsv || '',
    tenant: user?.tenant || '',
    isActive: user ? user.isActive : true
  })
  const [err, setErr] = useState('')
  const [avatar, setAvatar] = useState(user?.avatarUrl || '')
  const up = (k, v) => setF({ ...f, [k]: v })

  const save = async () => {
    try {
      if (!f.email.trim()) { setErr(t('users.err_email_required', 'Vui lòng nhập email.')); return }
      if (!isEdit && !f.password.trim()) { setErr(t('users.err_password_required', 'Vui lòng nhập mật khẩu.')); return }
      // Chính sách độ mạnh mật khẩu do máy chủ quyết định; lỗi trả về sẽ hiển thị ở đây.
      if (isEdit) {
        await api.updateUser(user.id, { email: f.email, fullName: f.fullName, roles: f.roles, tenant: f.tenant, isActive: f.isActive })
      } else {
        await api.createUser(f)
      }
      onSaved()
    } catch (e) {
      setErr(e.message)
    }
  }

  return (
    <Modal
      title={isEdit ? t('users.modal_edit_title', 'Sửa người dùng: {email}', { email: user.email }) : t('users.modal_create_title', 'Thêm người dùng mới')}
      onClose={onClose}
    >
      {err && <Flash msg={{ ok: false, text: err }} />}
      {isEdit && (
        <VinaImageUploader label={t('users.avatar', 'Ảnh đại diện')} shape="circle" value={avatar} removable={true} uploadEndpoint="/api/v1/media/upload"
          ownerType="user" ownerId={user.id} onChange={(url) => { setAvatar(url || ''); if (url) onRefresh?.() }} onRemove={onRefresh} />
      )}
      <div style={modalGrid}>
        <Field label={t('users.f_email', 'Email *')}><input value={f.email} onChange={(e) => up('email', e.target.value)} /></Field>
        <Field label={t('users.f_fullname', 'Họ tên')}><input value={f.fullName} onChange={(e) => up('fullName', e.target.value)} /></Field>
        {!isEdit && (
          <Field label={t('users.f_password', 'Mật khẩu *')}>
            <input type="password" value={f.password} onChange={(e) => up('password', e.target.value)} />
          </Field>
        )}
        <Field label={t('users.f_tenant', 'Công ty / Đại lý')}>
          <input value={f.tenant} onChange={(e) => up('tenant', e.target.value)} />
        </Field>
        <div style={{ gridColumn: '1 / -1' }}>
          <Field label={t('users.f_roles', 'Vai trò (csv, VD: Admin,Sales)')}>
            <input value={f.roles} onChange={(e) => up('roles', e.target.value)} />
          </Field>
        </div>
      </div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
        <input type="checkbox" style={{ width: 'auto' }} checked={f.isActive} onChange={(e) => up('isActive', e.target.checked)} />
        {t('users.f_is_active', 'Tài khoản đang hoạt động')}
      </label>
      <div className="row" style={{ marginTop: 16 }}>
        <button type="button" className="btn gray" onClick={onClose}>{t('common.cancel', 'Hủy')}</button>
        <button type="button" className="btn" style={{ background: BRAND }} onClick={save}>
          {isEdit ? t('users.btn_save', 'Lưu thay đổi') : t('users.btn_create', 'Tạo người dùng')}
        </button>
      </div>
    </Modal>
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

function UserDetailModal({ user, canManage, onClose, onSaved, onRefresh }) {
  const { t } = useVinaI18n()
  const [f, setF] = useState({ fullName: user.fullName || '', jobTitle: user.jobTitle || '', roles: user.rolesCsv || '', networkId: user.networkId || '', orgUnitId: user.orgUnitId || '', isActive: user.isActive })
  const [nets, setNets] = useState([])
  const [orgs, setOrgs] = useState([])
  const [avatar, setAvatar] = useState(user.avatarUrl || '')
  const [err, setErr] = useState('')
  const up = (k, v) => setF((p) => ({ ...p, [k]: v }))

  useEffect(() => {
    if (!canManage) return
    api.networks().then((r) => setNets(r.data)).catch(() => {})
    api.orgUnits().then((r) => setOrgs(r.data)).catch(() => {})
  }, [canManage])

  const save = async () => {
    try {
      await api.updateUser(user.id, {
        fullName: f.fullName, jobTitle: f.jobTitle, roles: f.roles, isActive: f.isActive,
        networkId: f.networkId || EMPTY_GUID, orgUnitId: f.orgUnitId || EMPTY_GUID
      })
      onSaved()
    } catch (e) { setErr(e.message) }
  }
  const orgOptions = orgs.filter((o) => !f.networkId || o.networkId === f.networkId)
  const st = statusOf(user, t)

  return (
    <Modal title={t('users.detail_title', 'Chi tiết tài khoản: {email}', { email: user.email })} wide onClose={onClose}>
      {err && <Flash msg={{ ok: false, text: err }} />}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 12 }}>
        {canManage
          ? <VinaImageUploader label={t('users.avatar', 'Ảnh đại diện')} shape="circle" value={avatar} removable={true} uploadEndpoint="/api/v1/media/upload"
              ownerType="user" ownerId={user.id} onChange={(url) => { setAvatar(url || ''); onRefresh?.() }} onRemove={() => { setAvatar(''); onRefresh?.() }} />
          : <VinaAvatar src={avatar} name={user.fullName || user.email} size={64} />}
        <div>
          <div style={{ fontWeight: 700, fontSize: 16 }}>{user.fullName || user.email}</div>
          <div className="muted mono" style={{ fontSize: 13 }}>{user.email}</div>
          <div>{(user.roles || []).map((r) => <span key={r} className="pill" style={{ marginRight: 4 }}>{r}</span>)}</div>
        </div>
      </div>
      <dl className="detail-grid">
        <div><dt>{t('users.col_network', 'Mạng lưới')}</dt><dd>{user.networkName || '—'}</dd></div>
        <div><dt>{t('users.col_org', 'Tổ chức')}</dt><dd>{user.orgUnitName || '—'}</dd></div>
        <div><dt>{t('users.f_job_title', 'Chức danh')}</dt><dd>{user.jobTitle || '—'}</dd></div>
        <div><dt>{t('users.f_employee_code', 'Mã nhân viên')}</dt><dd>{user.employeeCode || '—'}</dd></div>
        <div><dt>{t('users.col_last_login', 'Đăng nhập cuối')}</dt><dd>{fmtDateTime(user.lastLoginAt)}</dd></div>
        <div><dt>{t('users.col_status', 'Trạng thái')}</dt><dd><StatusPill label={st.label} tone={st.tone} /></dd></div>
      </dl>
      {canManage && (
        <>
          <h3 style={{ margin: '8px 0', fontSize: 14 }}>{t('users.quick_edit', 'Sửa nhanh')}</h3>
          <div style={modalGrid}>
            <Field label={t('users.f_fullname', 'Họ tên')}><input value={f.fullName} onChange={(e) => up('fullName', e.target.value)} /></Field>
            <Field label={t('users.f_job_title', 'Chức danh')}><input value={f.jobTitle} onChange={(e) => up('jobTitle', e.target.value)} /></Field>
            <Field label={t('users.col_network', 'Mạng lưới')}>
              <select value={f.networkId} onChange={(e) => setF((p) => ({ ...p, networkId: e.target.value, orgUnitId: '' }))}>
                <option value="">{t('users.unassigned', '— Chưa gán —')}</option>
                {nets.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
              </select>
            </Field>
            <Field label={t('users.col_org', 'Tổ chức')}>
              <select value={f.orgUnitId} onChange={(e) => up('orgUnitId', e.target.value)}>
                <option value="">{t('users.unassigned', '— Chưa gán —')}</option>
                {orgOptions.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </Field>
            <div style={{ gridColumn: '1 / -1' }}>
              <Field label={t('users.f_roles_full', 'Vai trò (csv, VD: Admin,NetworkAdmin,CompanyAdmin,User)')}><input value={f.roles} onChange={(e) => up('roles', e.target.value)} /></Field>
            </div>
          </div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={f.isActive} onChange={(e) => up('isActive', e.target.checked)} />
            {t('users.f_is_active', 'Tài khoản đang hoạt động')}
          </label>
          <div className="row" style={{ marginTop: 16 }}>
            <button type="button" className="btn gray" onClick={onClose}>{t('common.cancel', 'Hủy')}</button>
            <button type="button" className="btn" style={{ background: BRAND }} onClick={save}>{t('users.btn_save', 'Lưu thay đổi')}</button>
          </div>
        </>
      )}
    </Modal>
  )
}
