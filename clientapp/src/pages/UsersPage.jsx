import React, { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { VinaAvatar, VinaImageUploader } from '../vinacore-ui/index.js'
import { Badge, ExportToolbarButtons, Field, Flash, Modal, Pagination, fmtDateTime } from '../components/Ui'

const EMPTY_GUID = '00000000-0000-0000-0000-000000000000'

export default function UsersPage({ onExport, exporting }) {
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
      setMsg({ ok: true, text: 'Đã cập nhật trạng thái tài khoản.' })
      load()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const unlock = async (id) => {
    try {
      await api.unlockUser(id)
      setMsg({ ok: true, text: 'Đã mở khóa brute-force tài khoản.' })
      load()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const remove = async (u) => {
    if (!window.confirm(`Xác nhận xóa tài khoản ${u.email}?`)) return
    try {
      await api.deleteUser(u.id)
      setMsg({ ok: true, text: `Đã xóa tài khoản ${u.email}.` })
      load()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  return (
    <>
      <div className="toolbar">
        <h1 style={{ margin: 0, flex: 1 }}>Quản trị Người dùng</h1>
        <ExportToolbarButtons exporting={exporting} onExport={onExport} />
        {canManage && <button type="button" className="btn sm" onClick={() => setShowCreate(true)}>+ Thêm người dùng</button>}
      </div>

      <Flash msg={msg} />

      <div className="filter-bar">
        <input
          placeholder="Tìm theo email, họ tên, vai trò, tenant..."
          value={q}
          onChange={(e) => { setQ(e.target.value); setPage(1) }}
        />
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
          <option value="">Tất cả trạng thái</option>
          <option value="active">Đang hoạt động</option>
          <option value="inactive">Đã khóa</option>
          <option value="locked">Khóa Brute-force</option>
        </select>
        <input
          style={{ maxWidth: 180 }}
          placeholder="Lọc theo công ty..."
          value={tenant}
          onChange={(e) => { setTenant(e.target.value); setPage(1) }}
        />
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Email</th>
                <th>Họ tên</th>
                <th>Vai trò</th>
                <th>Mạng lưới</th>
                <th>Tổ chức</th>
                <th>Đăng nhập cuối</th>
                <th>Trạng thái</th>
                <th className="right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} className="dbl" title="Nhấp đúp để xem chi tiết" onDoubleClick={() => setDetail(u)}>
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
                  <td>
                    {u.isLockedOut
                      ? <Badge text="Khóa Brute-force" css="danger" />
                      : <Badge text={u.isActive ? 'Hoạt động' : 'Đã khóa'} css={u.isActive ? 'success' : 'dark'} />}
                  </td>
                  <td className="right">
                    {canManage ? <div className="actions-cell">
                      <button type="button" className="btn gray sm" onClick={() => setEditUser(u)}>Sửa</button>
                      <button type="button" className="btn gray sm" onClick={() => setResetTarget(u)}>Đổi MK</button>
                      {u.isLockedOut && (
                        <button type="button" className="btn sm" onClick={() => unlock(u.id)}>Mở khóa</button>
                      )}
                      <button type="button" className="btn gray sm" onClick={() => toggle(u.id)}>
                        {u.isActive ? 'Khóa' : 'Mở'}
                      </button>
                      <button type="button" className="btn danger sm" onClick={() => remove(u)}>Xóa</button>
                    </div> : <button type="button" className="btn gray sm" onClick={() => setDetail(u)}>Xem</button>}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={8} className="muted" style={{ padding: 24, textAlign: 'center' }}>Không tìm thấy người dùng nào.</td></tr>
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
          onSaved={() => { setDetail(null); setMsg({ ok: true, text: 'Đã cập nhật tài khoản.' }); load() }}
        />
      )}
      {showCreate && (
        <UserModal
          onClose={() => setShowCreate(false)}
          onSaved={() => { setShowCreate(false); setMsg({ ok: true, text: 'Đã tạo người dùng mới.' }); load() }}
        />
      )}
      {editUser && (
        <UserModal
          user={editUser}
          onRefresh={load}
          onClose={() => setEditUser(null)}
          onSaved={() => { setEditUser(null); setMsg({ ok: true, text: 'Đã cập nhật người dùng.' }); load() }}
        />
      )}
      {resetTarget && (
        <ResetPasswordModal
          user={resetTarget}
          onClose={() => setResetTarget(null)}
          onSaved={() => { setResetTarget(null); setMsg({ ok: true, text: `Đã đặt lại mật khẩu cho ${resetTarget.email}.` }); load() }}
        />
      )}
    </>
  )
}

function UserModal({ user, onClose, onSaved, onRefresh }) {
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
      if (!f.email.trim()) { setErr('Vui lòng nhập email.'); return }
      if (!isEdit && !f.password.trim()) { setErr('Vui lòng nhập mật khẩu.'); return }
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
    <Modal title={isEdit ? `Sửa người dùng: ${user.email}` : 'Thêm người dùng mới'} onClose={onClose}>
      {err && <Flash msg={{ ok: false, text: err }} />}
      {isEdit && (
        <VinaImageUploader label="Ảnh đại diện" shape="circle" value={avatar} removable={true} uploadEndpoint="/api/v1/media/upload"
          ownerType="user" ownerId={user.id} onChange={(url) => { setAvatar(url || ''); if (url) onRefresh?.() }} onRemove={onRefresh} />
      )}
      <div className="row">
        <Field label="Email *"><input value={f.email} onChange={(e) => up('email', e.target.value)} /></Field>
        <Field label="Họ tên"><input value={f.fullName} onChange={(e) => up('fullName', e.target.value)} /></Field>
      </div>
      {!isEdit && (
        <Field label="Mật khẩu *">
          <input type="password" value={f.password} onChange={(e) => up('password', e.target.value)} />
        </Field>
      )}
      <div className="row">
        <Field label="Vai trò (csv, VD: Admin,Sales)">
          <input value={f.roles} onChange={(e) => up('roles', e.target.value)} />
        </Field>
        <Field label="Công ty / Đại lý">
          <input value={f.tenant} onChange={(e) => up('tenant', e.target.value)} />
        </Field>
      </div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
        <input type="checkbox" style={{ width: 'auto' }} checked={f.isActive} onChange={(e) => up('isActive', e.target.checked)} />
        Tài khoản đang hoạt động
      </label>
      <div className="row" style={{ marginTop: 16 }}>
        <button type="button" className="btn gray" onClick={onClose}>Hủy</button>
        <button type="button" className="btn" onClick={save}>{isEdit ? 'Lưu thay đổi' : 'Tạo người dùng'}</button>
      </div>
    </Modal>
  )
}

function ResetPasswordModal({ user, onClose, onSaved }) {
  const [pwd, setPwd] = useState('')
  const [err, setErr] = useState('')

  const save = async () => {
    try {
      if (pwd.trim().length < 6) { setErr('Mật khẩu mới tối thiểu 6 ký tự.'); return }
      await api.resetUserPassword(user.id, pwd)
      onSaved()
    } catch (e) {
      setErr(e.message)
    }
  }

  return (
    <Modal title={`Đặt lại mật khẩu: ${user.email}`} onClose={onClose}>
      {err && <Flash msg={{ ok: false, text: err }} />}
      <p className="muted" style={{ fontSize: 13 }}>
        Đặt lại mật khẩu sẽ tự động thu hồi toàn bộ phiên đăng nhập và quyền gia hạn phiên hiện tại của tài khoản này.
      </p>
      <Field label="Mật khẩu mới *">
        <input type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} autoFocus />
      </Field>
      <div className="row" style={{ marginTop: 16 }}>
        <button type="button" className="btn gray" onClick={onClose}>Hủy</button>
        <button type="button" className="btn" onClick={save}>Xác nhận đặt lại</button>
      </div>
    </Modal>
  )
}

function UserDetailModal({ user, canManage, onClose, onSaved, onRefresh }) {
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

  return (
    <Modal title={`Chi tiết tài khoản: ${user.email}`} wide onClose={onClose}>
      {err && <Flash msg={{ ok: false, text: err }} />}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 12 }}>
        {canManage
          ? <VinaImageUploader label="Ảnh đại diện" shape="circle" value={avatar} removable={true} uploadEndpoint="/api/v1/media/upload"
              ownerType="user" ownerId={user.id} onChange={(url) => { setAvatar(url || ''); onRefresh?.() }} onRemove={() => { setAvatar(''); onRefresh?.() }} />
          : <VinaAvatar src={avatar} name={user.fullName || user.email} size={64} />}
        <div>
          <div style={{ fontWeight: 700, fontSize: 16 }}>{user.fullName || user.email}</div>
          <div className="muted mono" style={{ fontSize: 13 }}>{user.email}</div>
          <div>{(user.roles || []).map((r) => <span key={r} className="pill" style={{ marginRight: 4 }}>{r}</span>)}</div>
        </div>
      </div>
      <dl className="detail-grid">
        <div><dt>Mạng lưới</dt><dd>{user.networkName || '—'}</dd></div>
        <div><dt>Tổ chức</dt><dd>{user.orgUnitName || '—'}</dd></div>
        <div><dt>Chức danh</dt><dd>{user.jobTitle || '—'}</dd></div>
        <div><dt>Mã nhân viên</dt><dd>{user.employeeCode || '—'}</dd></div>
        <div><dt>Đăng nhập cuối</dt><dd>{fmtDateTime(user.lastLoginAt)}</dd></div>
        <div><dt>Trạng thái</dt><dd>{user.isLockedOut ? 'Khóa Brute-force' : user.isActive ? 'Hoạt động' : 'Đã khóa'}</dd></div>
      </dl>
      {canManage && (
        <>
          <h3 style={{ margin: '8px 0', fontSize: 14 }}>Sửa nhanh</h3>
          <div className="row">
            <Field label="Họ tên"><input value={f.fullName} onChange={(e) => up('fullName', e.target.value)} /></Field>
            <Field label="Chức danh"><input value={f.jobTitle} onChange={(e) => up('jobTitle', e.target.value)} /></Field>
          </div>
          <div className="row">
            <Field label="Mạng lưới">
              <select value={f.networkId} onChange={(e) => setF((p) => ({ ...p, networkId: e.target.value, orgUnitId: '' }))}>
                <option value="">— Chưa gán —</option>
                {nets.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
              </select>
            </Field>
            <Field label="Tổ chức">
              <select value={f.orgUnitId} onChange={(e) => up('orgUnitId', e.target.value)}>
                <option value="">— Chưa gán —</option>
                {orgOptions.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Vai trò (csv, VD: Admin,NetworkAdmin,CompanyAdmin,User)"><input value={f.roles} onChange={(e) => up('roles', e.target.value)} /></Field>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={f.isActive} onChange={(e) => up('isActive', e.target.checked)} />
            Tài khoản đang hoạt động
          </label>
          <div className="row" style={{ marginTop: 16 }}>
            <button type="button" className="btn gray" onClick={onClose}>Hủy</button>
            <button type="button" className="btn" onClick={save}>Lưu thay đổi</button>
          </div>
        </>
      )}
    </Modal>
  )
}
