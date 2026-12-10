import React, { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { VinaAvatar, VinaImageUploader } from '../vinacore-ui/index.js'
import { Badge, ExportToolbarButtons, Field, Flash, Modal, Pagination, fmtDateTime } from '../components/Ui'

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

  const load = useCallback(() => {
    api.users({ q, status, tenant, page, pageSize })
      .then((r) => {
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
        <button type="button" className="btn sm" onClick={() => setShowCreate(true)}>+ Thêm người dùng</button>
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
          placeholder="Lọc theo Tenant..."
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
                <th>Tenant</th>
                <th>Đăng nhập cuối</th>
                <th>Trạng thái</th>
                <th className="right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id}>
                  <td className="mono"><span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><VinaAvatar src={u.avatarUrl} name={u.fullName || u.email} size={28} />{u.email}</span></td>
                  <td>{u.fullName || '—'}</td>
                  <td>
                    {(u.roles || []).length > 0
                      ? u.roles.map((r, i) => <span key={i} className="pill" style={{ marginRight: 4 }}>{r}</span>)
                      : <span className="muted">—</span>}
                  </td>
                  <td>{u.tenant || '—'}</td>
                  <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(u.lastLoginAt)}</td>
                  <td>
                    {u.isLockedOut
                      ? <Badge text="Khóa Brute-force" css="danger" />
                      : <Badge text={u.isActive ? 'Hoạt động' : 'Đã khóa'} css={u.isActive ? 'success' : 'dark'} />}
                  </td>
                  <td className="right">
                    <div className="actions-cell">
                      <button type="button" className="btn gray sm" onClick={() => setEditUser(u)}>Sửa</button>
                      <button type="button" className="btn gray sm" onClick={() => setResetTarget(u)}>Đổi MK</button>
                      {u.isLockedOut && (
                        <button type="button" className="btn sm" onClick={() => unlock(u.id)}>Mở khóa</button>
                      )}
                      <button type="button" className="btn gray sm" onClick={() => toggle(u.id)}>
                        {u.isActive ? 'Khóa' : 'Mở'}
                      </button>
                      <button type="button" className="btn danger sm" onClick={() => remove(u)}>Xóa</button>
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={7} className="muted" style={{ padding: 24, textAlign: 'center' }}>Không tìm thấy người dùng nào.</td></tr>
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
      if (!isEdit && f.password.trim().length < 6) { setErr('Mật khẩu tối thiểu 6 ký tự.'); return }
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
        <Field label="Mật khẩu * (tối thiểu 6 ký tự)">
          <input type="password" value={f.password} onChange={(e) => up('password', e.target.value)} />
        </Field>
      )}
      <div className="row">
        <Field label="Vai trò (csv, VD: Admin,Sales)">
          <input value={f.roles} onChange={(e) => up('roles', e.target.value)} />
        </Field>
        <Field label="Tenant / Đại lý">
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
        Đặt lại mật khẩu sẽ tự động thu hồi toàn bộ phiên đăng nhập và refresh token hiện tại của tài khoản này.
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
