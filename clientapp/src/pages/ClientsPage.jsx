import React, { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { Badge, ExportToolbarButtons, Field, Flash, Modal, Pagination } from '../components/Ui'

export default function ClientsPage({ onExport, exporting }) {
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(15)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [msg, setMsg] = useState(null)
  const [showCreate, setShowCreate] = useState(false)
  const [editClient, setEditClient] = useState(null)
  const [rotatedSecret, setRotatedSecret] = useState(null)

  const load = useCallback(() => {
    api.clients({ q, status, page, pageSize })
      .then((r) => {
        setRows(r.data.items || [])
        setTotal(r.data.total || 0)
      })
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [q, status, page, pageSize])

  useEffect(() => {
    load()
  }, [load])

  const toggle = async (id) => {
    try {
      await api.toggleClient(id)
      setMsg({ ok: true, text: 'Đã đổi trạng thái client.' })
      load()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const rotateSecret = async (c) => {
    if (!window.confirm(`Xoay Client Secret mới cho ${c.clientId}? Secret cũ sẽ ngừng hiệu lực.`)) return
    try {
      const res = await api.rotateClientSecret(c.id)
      setRotatedSecret({ clientId: res.data.clientId, secret: res.data.newSecret })
      load()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const remove = async (c) => {
    if (!window.confirm(`Xác nhận xóa client ${c.clientId}?`)) return
    try {
      await api.deleteClient(c.id)
      setMsg({ ok: true, text: `Đã xóa client ${c.clientId}.` })
      load()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  return (
    <>
      <div className="toolbar">
        <h1 style={{ margin: 0, flex: 1 }}>Quản trị Client OAuth2 / OIDC</h1>
        <ExportToolbarButtons exporting={exporting} onExport={onExport} />
        <button type="button" className="btn sm" onClick={() => setShowCreate(true)}>+ Thêm client</button>
      </div>

      <Flash msg={msg} />

      <div className="filter-bar">
        <input
          placeholder="Tìm theo Client ID, tên, grant, scope..."
          value={q}
          onChange={(e) => { setQ(e.target.value); setPage(1) }}
        />
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
          <option value="">Tất cả trạng thái</option>
          <option value="active">Đang bật</option>
          <option value="inactive">Đang tắt</option>
        </select>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Client ID</th>
                <th>Tên ứng dụng</th>
                <th>Loại</th>
                <th>Grants</th>
                <th>Scopes</th>
                <th>PKCE</th>
                <th>Trạng thái</th>
                <th className="right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td className="mono">{c.clientId}</td>
                  <td>{c.name}</td>
                  <td><span className="pill">{c.isPublic ? 'Public (PKCE)' : 'Confidential'}</span></td>
                  <td className="muted" style={{ fontSize: 12 }}>{(c.grants || []).join(', ')}</td>
                  <td className="muted" style={{ fontSize: 12 }}>{(c.scopes || []).join(', ')}</td>
                  <td>{c.requirePkce ? 'S256' : 'Tùy chọn'}</td>
                  <td><Badge text={c.isActive ? 'Bật' : 'Tắt'} css={c.isActive ? 'success' : 'dark'} /></td>
                  <td className="right">
                    <div className="actions-cell">
                      <button type="button" className="btn gray sm" onClick={() => setEditClient(c)}>Sửa</button>
                      <button type="button" className="btn gray sm" onClick={() => rotateSecret(c)}>Xoay Secret</button>
                      <button type="button" className="btn gray sm" onClick={() => toggle(c.id)}>
                        {c.isActive ? 'Tắt' : 'Bật'}
                      </button>
                      <button type="button" className="btn danger sm" onClick={() => remove(c)}>Xóa</button>
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={8} className="muted" style={{ padding: 24, textAlign: 'center' }}>Chưa có client phù hợp.</td></tr>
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
        <ClientModal
          onClose={() => setShowCreate(false)}
          onSaved={() => { setShowCreate(false); setMsg({ ok: true, text: 'Đã đăng ký client OAuth mới.' }); load() }}
        />
      )}
      {editClient && (
        <ClientModal
          client={editClient}
          onClose={() => setEditClient(null)}
          onSaved={() => { setEditClient(null); setMsg({ ok: true, text: 'Đã cập nhật client OAuth.' }); load() }}
        />
      )}
      {rotatedSecret && (
        <Modal title={`Secret mới cho ${rotatedSecret.clientId}`} onClose={() => setRotatedSecret(null)}>
          <p className="muted" style={{ fontSize: 13 }}>
            Lưu lại Client Secret này ngay — giá trị đầy đủ chỉ hiển thị <strong>duy nhất 1 lần</strong>.
          </p>
          <div className="secret-box">{rotatedSecret.secret}</div>
          <div className="row" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn"
              onClick={() => { navigator.clipboard?.writeText(rotatedSecret.secret); setMsg({ ok: true, text: 'Đã sao chép secret.' }) }}
            >
              Sao chép Secret
            </button>
            <button type="button" className="btn gray" onClick={() => setRotatedSecret(null)}>Đóng</button>
          </div>
        </Modal>
      )}
    </>
  )
}

function ClientModal({ client, onClose, onSaved }) {
  const isEdit = !!client
  const [f, setF] = useState({
    clientId: client?.clientId || '',
    name: client?.name || '',
    appCategory: client?.appCategory || '',
    redirectUris: client?.redirectUris || '',
    postLogoutRedirectUris: client?.postLogoutRedirectUris || '',
    grants: client?.allowedGrants || 'authorization_code,refresh_token',
    scopes: client?.allowedScopes || 'openid,profile,email',
    secret: '',
    requirePkce: client ? client.requirePkce : true,
    isActive: client ? client.isActive : true
  })
  const [err, setErr] = useState('')
  const up = (k, v) => setF({ ...f, [k]: v })

  const save = async () => {
    try {
      if (!isEdit && !f.clientId.trim()) { setErr('Cần Client ID.'); return }
      if (isEdit) {
        await api.updateClient(client.id, {
          name: f.name,
          appCategory: f.appCategory,
          redirectUris: f.redirectUris,
          postLogoutRedirectUris: f.postLogoutRedirectUris,
          grants: f.grants,
          scopes: f.scopes,
          requirePkce: f.requirePkce,
          isActive: f.isActive
        })
      } else {
        await api.createClient(f)
      }
      onSaved()
    } catch (e) {
      setErr(e.message)
    }
  }

  return (
    <Modal title={isEdit ? `Cập nhật Client: ${client.clientId}` : 'Thêm Client OAuth'} onClose={onClose} wide>
      {err && <Flash msg={{ ok: false, text: err }} />}
      <div className="row">
        <Field label="Client ID *">
          <input value={f.clientId} disabled={isEdit} onChange={(e) => up('clientId', e.target.value)} />
        </Field>
        <Field label="Tên ứng dụng">
          <input value={f.name} onChange={(e) => up('name', e.target.value)} />
        </Field>
      </div>
      <Field label="Redirect URIs (phân cách bằng dấu phẩy hoặc xuống dòng)">
        <textarea rows={2} value={f.redirectUris} onChange={(e) => up('redirectUris', e.target.value)} />
      </Field>
      <Field label="Post-Logout Redirect URIs (csv)">
        <input value={f.postLogoutRedirectUris} onChange={(e) => up('postLogoutRedirectUris', e.target.value)} />
      </Field>
      <div className="row">
        <Field label="Allowed Grants (csv)">
          <input value={f.grants} onChange={(e) => up('grants', e.target.value)} />
        </Field>
        <Field label="Allowed Scopes (csv)">
          <input value={f.scopes} onChange={(e) => up('scopes', e.target.value)} />
        </Field>
      </div>
      {!isEdit && (
        <Field label="Client Secret (để trống = Public PKCE)">
          <input type="password" value={f.secret} onChange={(e) => up('secret', e.target.value)} />
        </Field>
      )}
      <div className="row" style={{ marginTop: 10 }}>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={f.requirePkce} onChange={(e) => up('requirePkce', e.target.checked)} />
          Bắt buộc PKCE S256
        </label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={f.isActive} onChange={(e) => up('isActive', e.target.checked)} />
          Kích hoạt
        </label>
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <button type="button" className="btn gray" onClick={onClose}>Hủy</button>
        <button type="button" className="btn" onClick={save}>{isEdit ? 'Lưu cấu hình' : 'Tạo client'}</button>
      </div>
    </Modal>
  )
}
