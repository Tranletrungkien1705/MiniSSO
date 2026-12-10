import React, { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { VinaAvatar, VinaImageUploader } from '../vinacore-ui/index.js'
import { Badge, ExportToolbarButtons, Field, Flash, Modal, Pagination } from '../components/Ui'

export default function ClientsPage({ onExport, exporting }) {
  const [tab, setTab] = useState('clients')
  const [msg, setMsg] = useState(null)

  // Clients state
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(15)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [editClient, setEditClient] = useState(null)
  const [rotatedSecret, setRotatedSecret] = useState(null)

  // Scopes state
  const [scopes, setScopes] = useState([])
  const [scopeTotal, setScopeTotal] = useState(0)
  const [scopePage, setScopePage] = useState(1)
  const [scopePageSize, setScopePageSize] = useState(15)
  const [scopeQ, setScopeQ] = useState('')
  const [editScope, setEditScope] = useState(null)
  const [showScopeCreate, setShowScopeCreate] = useState(false)

  // Tenants state
  const [tenants, setTenants] = useState([])
  const [tenantTotal, setTenantTotal] = useState(0)
  const [tenantPage, setTenantPage] = useState(1)
  const [tenantPageSize, setTenantPageSize] = useState(15)
  const [tenantQ, setTenantQ] = useState('')
  const [editTenant, setEditTenant] = useState(null)
  const [showTenantCreate, setShowTenantCreate] = useState(false)

  const loadClients = useCallback(() => {
    api.clients({ q, status, page, pageSize })
      .then((r) => {
        setRows(r.data.items || [])
        setTotal(r.data.total || 0)
      })
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [q, status, page, pageSize])

  const loadScopes = useCallback(() => {
    api.scopes({ q: scopeQ, page: scopePage, pageSize: scopePageSize })
      .then((r) => {
        setScopes(r.data.items || [])
        setScopeTotal(r.data.total || 0)
      })
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [scopeQ, scopePage, scopePageSize])

  const loadTenants = useCallback(() => {
    api.tenants({ q: tenantQ, page: tenantPage, pageSize: tenantPageSize })
      .then((r) => {
        setTenants(r.data.items || [])
        setTenantTotal(r.data.total || 0)
      })
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [tenantQ, tenantPage, tenantPageSize])

  useEffect(() => {
    if (tab === 'clients') loadClients()
    else if (tab === 'scopes') loadScopes()
    else loadTenants()
  }, [tab, loadClients, loadScopes, loadTenants])

  const toggle = async (id) => {
    try {
      await api.toggleClient(id)
      setMsg({ ok: true, text: 'Đã đổi trạng thái client.' })
      loadClients()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const rotateSecret = async (c) => {
    if (!window.confirm(`Đổi mã bí mật mới cho ${c.clientId}? Mã cũ sẽ ngừng hiệu lực.`)) return
    try {
      const res = await api.rotateClientSecret(c.id)
      setRotatedSecret({ clientId: res.data.clientId, secret: res.data.newSecret })
      loadClients()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const removeClient = async (c) => {
    if (!window.confirm(`Xác nhận xóa client ${c.clientId}?`)) return
    try {
      await api.deleteClient(c.id)
      setMsg({ ok: true, text: `Đã xóa client ${c.clientId}.` })
      loadClients()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  return (
    <>
      <div className="toolbar">
        <h1 style={{ margin: 0, flex: 1 }}>Mạng lưới &amp; Công ty, Ứng dụng kết nối &amp; Phạm vi quyền</h1>
        <ExportToolbarButtons exporting={exporting} onExport={onExport} />
        {tab === 'clients' && (
          <button type="button" className="btn sm" onClick={() => setShowCreate(true)}>+ Thêm ứng dụng</button>
        )}
        {tab === 'scopes' && (
          <button type="button" className="btn sm" onClick={() => setShowScopeCreate(true)}>+ Thêm phạm vi quyền</button>
        )}
        {tab === 'tenants' && (
          <button type="button" className="btn sm" onClick={() => setShowTenantCreate(true)}>+ Thêm công ty</button>
        )}
      </div>

      <Flash msg={msg} />

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'clients' ? 'active' : ''}`} onClick={() => setTab('clients')}>
          Ứng dụng kết nối ({total})
        </button>
        <button type="button" className={`tab-btn ${tab === 'scopes' ? 'active' : ''}`} onClick={() => setTab('scopes')}>
          Phạm vi quyền &amp; Thông tin chia sẻ
        </button>
        <button type="button" className={`tab-btn ${tab === 'tenants' ? 'active' : ''}`} onClick={() => setTab('tenants')}>
          Công ty trong mạng lưới
        </button>
      </div>

      {tab === 'clients' && (
        <>
          <div className="filter-bar">
            <input
              placeholder="Tìm theo mã ứng dụng, tên, quyền..."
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
                    <th>Mã ứng dụng</th>
                    <th>Tên ứng dụng</th>
                    <th>Công ty / Thời hạn</th>
                    <th>Loại</th>
                    <th>Cách cấp quyền</th>
                    <th>Phạm vi quyền</th>
                    <th>Xác minh an toàn</th>
                    <th>Trạng thái</th>
                    <th className="right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id} className="dbl" title="Nhấp đúp để xem chi tiết" onDoubleClick={() => setEditClient(c)}>
                      <td className="mono">{c.clientId}</td>
                      <td>{c.name}</td>
                      <td>
                        <span className="pill">{c.ownerTenantCode || 'Toàn hệ thống'}</span>{' '}
                        <span className="muted" style={{ fontSize: 12 }}>{c.accessTokenTtlMinutes || 15}p</span>
                      </td>
                      <td><span className="pill">{c.isPublic ? 'Công khai' : 'Bảo mật'}</span></td>
                      <td className="muted" style={{ fontSize: 12 }}>{(c.grants || []).join(', ')}</td>
                      <td className="muted" style={{ fontSize: 12 }}>{(c.scopes || []).join(', ')}</td>
                      <td>{c.requirePkce ? 'Bắt buộc' : 'Tùy chọn'}</td>
                      <td><Badge text={c.isActive ? 'Bật' : 'Tắt'} css={c.isActive ? 'success' : 'dark'} /></td>
                      <td className="right">
                        <div className="actions-cell">
                          <button type="button" className="btn gray sm" onClick={() => setEditClient(c)}>Sửa</button>
                          <button type="button" className="btn gray sm" onClick={() => rotateSecret(c)}>Đổi mã bí mật</button>
                          <button type="button" className="btn gray sm" onClick={() => toggle(c.id)}>
                            {c.isActive ? 'Tắt' : 'Bật'}
                          </button>
                          <button type="button" className="btn danger sm" onClick={() => removeClient(c)}>Xóa</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr><td colSpan={9} className="muted" style={{ padding: 24, textAlign: 'center' }}>Chưa có ứng dụng phù hợp.</td></tr>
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
        </>
      )}

      {tab === 'scopes' && (
        <>
          <div className="filter-bar">
            <input placeholder="Tìm tên scope, mô tả, claims..." value={scopeQ} onChange={(e) => { setScopeQ(e.target.value); setScopePage(1) }} />
          </div>
          <div className="card" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Phạm vi quyền</th>
                    <th>Tên hiển thị (Đồng thuận)</th>
                    <th>Thông tin chia sẻ</th>
                    <th>Độ nhạy dữ liệu</th>
                    <th>Mặc định</th>
                    <th>Trạng thái</th>
                    <th className="right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {scopes.map((s) => (
                    <tr key={s.id} className="dbl" title="Nhấp đúp để xem chi tiết" onDoubleClick={() => setEditScope(s)}>
                      <td className="mono"><strong>{s.scopeName}</strong></td>
                      <td>
                        <div>{s.displayNameVi}</div>
                        <div className="muted" style={{ fontSize: 12 }}>{s.descriptionVi}</div>
                      </td>
                      <td className="mono">{s.mappedClaims}</td>
                      <td>
                        <Badge
                          text={s.sensitivityLevel}
                          css={s.sensitivityLevel === 'Privileged' ? 'danger' : s.sensitivityLevel === 'Sensitive_PII' ? 'warning' : 'info'}
                        />
                      </td>
                      <td>{s.isDefault ? 'Mặc định' : 'Tùy chọn'}</td>
                      <td><Badge text={s.isActive ? 'Bật' : 'Tắt'} css={s.isActive ? 'success' : 'dark'} /></td>
                      <td className="right">
                        <div className="actions-cell">
                          <button type="button" className="btn gray sm" onClick={() => setEditScope(s)}>Sửa</button>
                          <button
                            type="button"
                            className="btn danger sm"
                            onClick={async () => {
                              if (!window.confirm(`Xóa scope '${s.scopeName}'?`)) return
                              await api.deleteScope(s.id)
                              setMsg({ ok: true, text: `Đã xóa scope ${s.scopeName}.` })
                              loadScopes()
                            }}
                          >
                            Xóa
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={scopePage}
              pageSize={scopePageSize}
              total={scopeTotal}
              onPageChange={setScopePage}
              onPageSizeChange={(ps) => { setScopePageSize(ps); setScopePage(1) }}
            />
          </div>
        </>
      )}

      {tab === 'tenants' && (
        <>
          <div className="filter-bar">
            <input placeholder="Tìm mã công ty, tên doanh nghiệp, MST..." value={tenantQ} onChange={(e) => { setTenantQ(e.target.value); setTenantPage(1) }} />
          </div>
          <div className="card" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Mã công ty</th>
                    <th>Tên Tổ chức / Đại lý</th>
                    <th>Mã số thuế</th>
                    <th>Loại hình</th>
                    <th>Tên miền HRD</th>
                    <th>Role mặc định</th>
                    <th>Trạng thái</th>
                    <th className="right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {tenants.map((t) => (
                    <tr key={t.id} className="dbl" title="Nhấp đúp để xem chi tiết" onDoubleClick={() => setEditTenant(t)}>
                      <td className="mono"><span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><VinaAvatar src={t.logoUrl} name={t.tenantCode} size={28} shape="rounded" /><strong>{t.tenantCode}</strong></span></td>
                      <td>{t.name}</td>
                      <td className="mono">{t.taxCode || '—'}</td>
                      <td><span className="pill">{t.tenantType}</span></td>
                      <td className="mono">{t.allowedDomains || '—'}</td>
                      <td><span className="pill">{t.defaultRole}</span></td>
                      <td><Badge text={t.isActive ? 'Hoạt động' : 'Tạm khóa'} css={t.isActive ? 'success' : 'dark'} /></td>
                      <td className="right">
                        <div className="actions-cell">
                          <button type="button" className="btn gray sm" onClick={() => setEditTenant(t)}>Sửa</button>
                          <button
                            type="button"
                            className="btn danger sm"
                            onClick={async () => {
                              if (!window.confirm(`Xóa tổ chức '${t.tenantCode}'?`)) return
                              await api.deleteTenant(t.id)
                              setMsg({ ok: true, text: `Đã xóa công ty ${t.tenantCode}.` })
                              loadTenants()
                            }}
                          >
                            Xóa
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={tenantPage}
              pageSize={tenantPageSize}
              total={tenantTotal}
              onPageChange={setTenantPage}
              onPageSizeChange={(ps) => { setTenantPageSize(ps); setTenantPage(1) }}
            />
          </div>
        </>
      )}

      {showCreate && (
        <ClientModal
          onClose={() => setShowCreate(false)}
          onSaved={(created) => { setShowCreate(false); setMsg({ ok: true, text: 'Đã đăng ký ứng dụng kết nối mới.' }); if (created) setRotatedSecret(created); loadClients() }}
        />
      )}
      {editClient && (
        <ClientModal
          client={editClient}
          onClose={() => setEditClient(null)}
          onSaved={() => { setEditClient(null); setMsg({ ok: true, text: 'Đã cập nhật client OAuth.' }); loadClients() }}
        />
      )}
      {rotatedSecret && (
        <Modal title={`Secret mới cho ${rotatedSecret.clientId}`} onClose={() => setRotatedSecret(null)}>
          <p className="muted" style={{ fontSize: 13 }}>
            Lưu lại mã bí mật này ngay — giá trị đầy đủ chỉ hiển thị <strong>duy nhất 1 lần</strong>.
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
      {(showScopeCreate || editScope) && (
        <ScopeModal
          scopeItem={editScope}
          onClose={() => { setShowScopeCreate(false); setEditScope(null) }}
          onSaved={() => { setShowScopeCreate(false); setEditScope(null); setMsg({ ok: true, text: 'Đã lưu phạm vi quyền.' }); loadScopes() }}
        />
      )}
      {(showTenantCreate || editTenant) && (
        <TenantModal
          tenant={editTenant}
          onRefresh={loadTenants}
          onClose={() => { setShowTenantCreate(false); setEditTenant(null) }}
          onSaved={() => { setShowTenantCreate(false); setEditTenant(null); setMsg({ ok: true, text: 'Đã lưu thông tin công ty.' }); loadTenants() }}
        />
      )}
    </>
  )
}

function ClientModal({ client, onClose, onSaved }) {
  const isEdit = !!client
  const [f, setF] = useState({
    clientId: client?.clientId || '',
    name: client?.name || '',
    ownerTenantCode: client?.ownerTenantCode || '',
    accessTokenTtlMinutes: client?.accessTokenTtlMinutes || 15,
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
      const payload = {
        ...f,
        accessTokenTtlMinutes: Number(f.accessTokenTtlMinutes) || 15
      }
      if (isEdit) {
        await api.updateClient(client.id, payload)
      } else {
        await api.createClient(payload)
        onSaved(payload.secret ? { clientId: payload.clientId, secret: payload.secret } : undefined)
        return
      }
      onSaved()
    } catch (e) {
      setErr(e.message)
    }
  }

  return (
    <Modal title={isEdit ? `Cập nhật ứng dụng: ${client.clientId}` : 'Thêm ứng dụng kết nối'} onClose={onClose} wide>
      {err && <Flash msg={{ ok: false, text: err }} />}
      <div className="row">
        <Field label="Mã ứng dụng *">
          <input value={f.clientId} disabled={isEdit} onChange={(e) => up('clientId', e.target.value)} />
        </Field>
        <Field label="Tên ứng dụng">
          <input value={f.name} onChange={(e) => up('name', e.target.value)} />
        </Field>
      </div>
      <div className="row">
        <Field label="Mã công ty sở hữu (để trống = toàn hệ thống)">
          <input value={f.ownerTenantCode} onChange={(e) => up('ownerTenantCode', e.target.value)} />
        </Field>
        <Field label="Access Token TTL (phút)">
          <input type="number" min={5} max={1440} value={f.accessTokenTtlMinutes} onChange={(e) => up('accessTokenTtlMinutes', e.target.value)} />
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
        <Field label="Mã bí mật (để trống = ứng dụng công khai)">
          <input type="password" value={f.secret} onChange={(e) => up('secret', e.target.value)} />
        </Field>
      )}
      <div className="row" style={{ marginTop: 10 }}>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={f.requirePkce} onChange={(e) => up('requirePkce', e.target.checked)} />
          Bắt buộc xác minh an toàn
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

function ScopeModal({ scopeItem, onClose, onSaved }) {
  const isEdit = !!scopeItem
  const [f, setF] = useState({
    scopeName: scopeItem?.scopeName || '',
    displayNameVi: scopeItem?.displayNameVi || '',
    descriptionVi: scopeItem?.descriptionVi || '',
    mappedClaims: scopeItem?.mappedClaims || '',
    sensitivityLevel: scopeItem?.sensitivityLevel || 'Standard',
    isDefault: scopeItem ? scopeItem.isDefault : false,
    isActive: scopeItem ? scopeItem.isActive : true
  })
  const [err, setErr] = useState('')
  const up = (k, v) => setF({ ...f, [k]: v })

  const save = async () => {
    try {
      if (!isEdit && !f.scopeName.trim()) { setErr('Cần tên Scope.'); return }
      if (isEdit) await api.updateScope(scopeItem.id, f)
      else await api.createScope(f)
      onSaved()
    } catch (e) {
      setErr(e.message)
    }
  }

  return (
    <Modal title={isEdit ? `Sửa phạm vi quyền: ${scopeItem.scopeName}` : 'Thêm phạm vi quyền'} onClose={onClose}>
      {err && <Flash msg={{ ok: false, text: err }} />}
      <div className="row">
        <Field label="Tên phạm vi quyền *"><input disabled={isEdit} value={f.scopeName} onChange={(e) => up('scopeName', e.target.value)} /></Field>
        <Field label="Mức độ nhạy">
          <select value={f.sensitivityLevel} onChange={(e) => up('sensitivityLevel', e.target.value)}>
            <option value="Standard">Standard</option>
            <option value="Sensitive_PII">Sensitive_PII</option>
            <option value="Privileged">Privileged</option>
          </select>
        </Field>
      </div>
      <Field label="Tên hiển thị Tiếng Việt"><input value={f.displayNameVi} onChange={(e) => up('displayNameVi', e.target.value)} /></Field>
      <Field label="Giải thích trên màn hình Consent"><input value={f.descriptionVi} onChange={(e) => up('descriptionVi', e.target.value)} /></Field>
      <Field label="Mapped JWT Claims (csv)"><input value={f.mappedClaims} onChange={(e) => up('mappedClaims', e.target.value)} /></Field>
      <div className="row" style={{ marginTop: 10 }}>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={f.isDefault} onChange={(e) => up('isDefault', e.target.checked)} />
          Phạm vi quyền mặc định
        </label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={f.isActive} onChange={(e) => up('isActive', e.target.checked)} />
          Đang bật
        </label>
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <button type="button" className="btn gray" onClick={onClose}>Hủy</button>
        <button type="button" className="btn" onClick={save}>Lưu phạm vi quyền</button>
      </div>
    </Modal>
  )
}

function TenantModal({ tenant, onClose, onSaved, onRefresh }) {
  const isEdit = !!tenant
  const [f, setF] = useState({
    tenantCode: tenant?.tenantCode || '',
    name: tenant?.name || '',
    taxCode: tenant?.taxCode || '',
    tenantType: tenant?.tenantType || 'Enterprise',
    allowedDomains: tenant?.allowedDomains || '',
    defaultRole: tenant?.defaultRole || 'User',
    isActive: tenant ? tenant.isActive : true
  })
  const [logo, setLogo] = useState(tenant?.logoUrl || '')
  const [err, setErr] = useState('')
  const up = (k, v) => setF({ ...f, [k]: v })

  const save = async () => {
    try {
      if (!isEdit && (!f.tenantCode.trim() || !f.name.trim())) { setErr('Cần mã công ty và tên tổ chức.'); return }
      if (isEdit) await api.updateTenant(tenant.id, f)
      else await api.createTenant(f)
      onSaved()
    } catch (e) {
      setErr(e.message)
    }
  }

  return (
    <Modal title={isEdit ? `Sửa công ty: ${tenant.tenantCode}` : 'Thêm công ty vào mạng lưới'} onClose={onClose}>
      {err && <Flash msg={{ ok: false, text: err }} />}
      {isEdit && (
        <VinaImageUploader label="Logo tổ chức" shape="rounded" value={logo} removable={true} uploadEndpoint="/api/v1/media/upload"
          ownerType="tenant" ownerId={tenant.id} onChange={(url) => { setLogo(url || ''); if (url) onRefresh?.() }} onRemove={onRefresh} />
      )}
      <div className="row">
        <Field label="Mã công ty *"><input disabled={isEdit} value={f.tenantCode} onChange={(e) => up('tenantCode', e.target.value)} /></Field>
        <Field label="Mã số thuế (MST)"><input value={f.taxCode} onChange={(e) => up('taxCode', e.target.value)} /></Field>
      </div>
      <Field label="Tên Doanh nghiệp / Đại lý *"><input value={f.name} onChange={(e) => up('name', e.target.value)} /></Field>
      <div className="row">
        <Field label="Loại hình">
          <select value={f.tenantType} onChange={(e) => up('tenantType', e.target.value)}>
            <option value="Enterprise">Enterprise</option>
            <option value="Branch">Branch</option>
            <option value="Dealer">Dealer</option>
            <option value="Partner">Partner</option>
          </select>
        </Field>
        <Field label="Role mặc định"><input value={f.defaultRole} onChange={(e) => up('defaultRole', e.target.value)} /></Field>
      </div>
      <Field label="Tên miền HRD (csv)"><input value={f.allowedDomains} onChange={(e) => up('allowedDomains', e.target.value)} placeholder="company.vn" /></Field>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}>
        <input type="checkbox" style={{ width: 'auto' }} checked={f.isActive} onChange={(e) => up('isActive', e.target.checked)} />
        Đang hoạt động
      </label>
      <div className="row" style={{ marginTop: 16 }}>
        <button type="button" className="btn gray" onClick={onClose}>Hủy</button>
        <button type="button" className="btn" onClick={save}>Lưu công ty</button>
      </div>
    </Modal>
  )
}
