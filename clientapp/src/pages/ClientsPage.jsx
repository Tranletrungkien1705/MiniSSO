import React, { useCallback, useEffect, useState } from 'react'
import { AppWindow, ShieldCheck, Building2, Plus, Search, Pencil, KeyRound, Power, Trash2, Copy, X } from 'lucide-react'
import { api } from '../api'
import { VinaAvatar, VinaImageUploader, useVinaI18n } from '../vinacore-ui/index.js'
import { ExportToolbarButtons, Field, Flash, Modal, Pagination } from '../components/Ui'

const BRAND = '#00703c'
const cardStyle = { background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, boxShadow: '0 1px 2px rgba(16,24,40,.04)' }
const iconBtn = { display: 'inline-flex', alignItems: 'center', gap: 4 }
const modalGrid = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }
const full = { gridColumn: '1 / -1' }

function StatusPill({ label, tone }) {
  const tones = {
    success: { bg: '#e6f4ec', fg: '#00703c', dot: '#00703c' },
    danger: { bg: '#fdecec', fg: '#b42318', dot: '#d92d20' },
    warning: { bg: '#fef6e6', fg: '#b54708', dot: '#f79009' },
    info: { bg: '#eaf2fe', fg: '#1849a9', dot: '#2e90fa' },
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

function SearchBox({ value, onChange, placeholder }) {
  return (
    <div style={{ position: 'relative', flex: 1, minWidth: 240 }}>
      <Search size={16} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#98a2b3' }} />
      <input style={{ paddingLeft: 32, width: '100%' }} placeholder={placeholder} value={value} onChange={onChange} />
    </div>
  )
}

const filterCard = { ...cardStyle, padding: 12, marginBottom: 12, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }
const tableCard = { ...cardStyle, padding: 0, overflow: 'hidden' }

export default function ClientsPage({ onExport, exporting }) {
  const { t } = useVinaI18n()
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
      setMsg({ ok: true, text: t('clients.msg_toggled', 'Đã đổi trạng thái client.') })
      loadClients()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const rotateSecret = async (c) => {
    if (!window.confirm(t('clients.confirm_rotate', 'Đổi mã bí mật mới cho {id}? Mã cũ sẽ ngừng hiệu lực.', { id: c.clientId }))) return
    try {
      const res = await api.rotateClientSecret(c.id)
      setRotatedSecret({ clientId: res.data.clientId, secret: res.data.newSecret })
      loadClients()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const removeClient = async (c) => {
    if (!window.confirm(t('clients.confirm_delete', 'Xác nhận xóa client {id}?', { id: c.clientId }))) return
    try {
      await api.deleteClient(c.id)
      setMsg({ ok: true, text: t('clients.msg_deleted', 'Đã xóa client {id}.', { id: c.clientId }) })
      loadClients()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const tabs = [
    { key: 'clients', icon: AppWindow, label: t('clients.tab_clients', 'Ứng dụng kết nối ({n})', { n: total }) },
    { key: 'scopes', icon: ShieldCheck, label: t('clients.tab_scopes', 'Phạm vi quyền & Thông tin chia sẻ') },
    { key: 'tenants', icon: Building2, label: t('clients.tab_tenants', 'Công ty trong mạng lưới') }
  ]
  const cta = {
    clients: { label: t('clients.btn_add_client', 'Thêm ứng dụng'), onClick: () => setShowCreate(true) },
    scopes: { label: t('clients.btn_add_scope', 'Thêm phạm vi quyền'), onClick: () => setShowScopeCreate(true) },
    tenants: { label: t('clients.btn_add_tenant', 'Thêm công ty'), onClick: () => setShowTenantCreate(true) }
  }[tab]
  const dblHint = t('clients.dbl_hint', 'Nhấp đúp để xem chi tiết')
  const onOff = (on) => <StatusPill label={on ? t('clients.status_on', 'Bật') : t('clients.status_off', 'Tắt')} tone={on ? 'success' : 'muted'} />

  return (
    <>
      <div className="toolbar" style={{ alignItems: 'center', gap: 12 }}>
        <div style={{ width: 40, height: 40, borderRadius: 10, background: '#e6f4ec', color: BRAND, display: 'grid', placeItems: 'center' }}>
          <AppWindow size={22} />
        </div>
        <div style={{ flex: 1 }}>
          <h1 style={{ margin: 0, fontSize: 22 }}>{t('clients.title', 'Mạng lưới & Công ty, Ứng dụng kết nối & Phạm vi quyền')}</h1>
          <div className="muted" style={{ fontSize: 13 }}>
            {t('clients.subtitle', 'Quản lý ứng dụng OAuth, phạm vi quyền và công ty trong mạng lưới')}
          </div>
        </div>
        <ExportToolbarButtons exporting={exporting} onExport={onExport} />
        <button type="button" className="btn" style={{ ...iconBtn, background: BRAND }} onClick={cta.onClick}>
          <Plus size={16} />{cta.label}
        </button>
      </div>

      <Flash msg={msg} />

      <div className="tabs">
        {tabs.map((tb) => {
          const Icon = tb.icon
          return (
            <button key={tb.key} type="button" className={`tab-btn ${tab === tb.key ? 'active' : ''}`} style={iconBtn} onClick={() => setTab(tb.key)}>
              <Icon size={15} />{tb.label}
            </button>
          )
        })}
      </div>

      {tab === 'clients' && (
        <>
          <div style={filterCard}>
            <SearchBox value={q} placeholder={t('clients.search_ph', 'Tìm theo mã ứng dụng, tên, quyền...')} onChange={(e) => { setQ(e.target.value); setPage(1) }} />
            <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
              <option value="">{t('clients.filter_all_status', 'Tất cả trạng thái')}</option>
              <option value="active">{t('clients.filter_active', 'Đang bật')}</option>
              <option value="inactive">{t('clients.filter_inactive', 'Đang tắt')}</option>
            </select>
          </div>

          <div className="card" style={tableCard}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('clients.col_client_id', 'Mã ứng dụng')}</th>
                    <th>{t('clients.col_name', 'Tên ứng dụng')}</th>
                    <th>{t('clients.col_tenant_ttl', 'Công ty / Thời hạn')}</th>
                    <th>{t('clients.col_type', 'Loại')}</th>
                    <th>{t('clients.col_grants', 'Cách cấp quyền')}</th>
                    <th>{t('clients.col_scopes', 'Phạm vi quyền')}</th>
                    <th>{t('clients.col_pkce', 'Xác minh an toàn')}</th>
                    <th>{t('clients.col_status', 'Trạng thái')}</th>
                    <th className="right">{t('clients.col_actions', 'Thao tác')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id} className="dbl" title={dblHint} onDoubleClick={() => setEditClient(c)}>
                      <td className="mono">{c.clientId}</td>
                      <td>{c.name}</td>
                      <td>
                        <span className="pill">{c.ownerTenantCode || t('clients.global', 'Toàn hệ thống')}</span>{' '}
                        <span className="muted" style={{ fontSize: 12 }}>{t('clients.ttl_minutes', '{n}p', { n: c.accessTokenTtlMinutes || 15 })}</span>
                      </td>
                      <td><span className="pill">{c.isPublic ? t('clients.type_public', 'Công khai') : t('clients.type_confidential', 'Bảo mật')}</span></td>
                      <td className="muted" style={{ fontSize: 12 }}>{(c.grants || []).join(', ')}</td>
                      <td className="muted" style={{ fontSize: 12 }}>{(c.scopes || []).join(', ')}</td>
                      <td>{c.requirePkce ? t('clients.pkce_required', 'Bắt buộc') : t('clients.pkce_optional', 'Tùy chọn')}</td>
                      <td>{onOff(c.isActive)}</td>
                      <td className="right">
                        <div className="actions-cell">
                          <button type="button" className="btn gray sm" style={iconBtn} onClick={() => setEditClient(c)}><Pencil size={13} />{t('clients.act_edit', 'Sửa')}</button>
                          <button type="button" className="btn gray sm" style={iconBtn} onClick={() => rotateSecret(c)}><KeyRound size={13} />{t('clients.act_rotate', 'Đổi mã bí mật')}</button>
                          <button type="button" className="btn gray sm" style={iconBtn} onClick={() => toggle(c.id)}>
                            <Power size={13} />{c.isActive ? t('clients.act_turn_off', 'Tắt') : t('clients.act_turn_on', 'Bật')}
                          </button>
                          <button type="button" className="btn danger sm" style={iconBtn} onClick={() => removeClient(c)}><Trash2 size={13} />{t('clients.act_delete', 'Xóa')}</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr><td colSpan={9} className="muted" style={{ padding: 24, textAlign: 'center' }}>{t('clients.empty_clients', 'Chưa có ứng dụng phù hợp.')}</td></tr>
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
          <div style={filterCard}>
            <SearchBox value={scopeQ} placeholder={t('clients.scope_search_ph', 'Tìm tên scope, mô tả, claims...')} onChange={(e) => { setScopeQ(e.target.value); setScopePage(1) }} />
          </div>
          <div className="card" style={tableCard}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('clients.col_scope', 'Phạm vi quyền')}</th>
                    <th>{t('clients.col_scope_display', 'Tên hiển thị (Đồng thuận)')}</th>
                    <th>{t('clients.col_scope_claims', 'Thông tin chia sẻ')}</th>
                    <th>{t('clients.col_scope_sensitivity', 'Độ nhạy dữ liệu')}</th>
                    <th>{t('clients.col_scope_default', 'Mặc định')}</th>
                    <th>{t('clients.col_status', 'Trạng thái')}</th>
                    <th className="right">{t('clients.col_actions', 'Thao tác')}</th>
                  </tr>
                </thead>
                <tbody>
                  {scopes.map((s) => (
                    <tr key={s.id} className="dbl" title={dblHint} onDoubleClick={() => setEditScope(s)}>
                      <td className="mono"><strong>{s.scopeName}</strong></td>
                      <td>
                        <div>{s.displayNameVi}</div>
                        <div className="muted" style={{ fontSize: 12 }}>{s.descriptionVi}</div>
                      </td>
                      <td className="mono">{s.mappedClaims}</td>
                      <td>
                        <StatusPill
                          label={s.sensitivityLevel}
                          tone={s.sensitivityLevel === 'Privileged' ? 'danger' : s.sensitivityLevel === 'Sensitive_PII' ? 'warning' : 'info'}
                        />
                      </td>
                      <td>{s.isDefault ? t('clients.scope_default', 'Mặc định') : t('clients.scope_optional', 'Tùy chọn')}</td>
                      <td>{onOff(s.isActive)}</td>
                      <td className="right">
                        <div className="actions-cell">
                          <button type="button" className="btn gray sm" style={iconBtn} onClick={() => setEditScope(s)}><Pencil size={13} />{t('clients.act_edit', 'Sửa')}</button>
                          <button
                            type="button"
                            className="btn danger sm"
                            style={iconBtn}
                            onClick={async () => {
                              if (!window.confirm(t('clients.confirm_delete_scope', "Xóa scope '{name}'?", { name: s.scopeName }))) return
                              await api.deleteScope(s.id)
                              setMsg({ ok: true, text: t('clients.msg_scope_deleted', 'Đã xóa scope {name}.', { name: s.scopeName }) })
                              loadScopes()
                            }}
                          >
                            <Trash2 size={13} />{t('clients.act_delete', 'Xóa')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {scopes.length === 0 && (
                    <tr><td colSpan={7} className="muted" style={{ padding: 24, textAlign: 'center' }}>{t('clients.empty_scopes', 'Chưa có phạm vi quyền phù hợp.')}</td></tr>
                  )}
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
          <div style={filterCard}>
            <SearchBox value={tenantQ} placeholder={t('clients.tenant_search_ph', 'Tìm mã công ty, tên doanh nghiệp, MST...')} onChange={(e) => { setTenantQ(e.target.value); setTenantPage(1) }} />
          </div>
          <div className="card" style={tableCard}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('clients.col_tenant_code', 'Mã công ty')}</th>
                    <th>{t('clients.col_tenant_name', 'Tên Tổ chức / Đại lý')}</th>
                    <th>{t('clients.col_tax_code', 'Mã số thuế')}</th>
                    <th>{t('clients.col_tenant_type', 'Loại hình')}</th>
                    <th>{t('clients.col_domains', 'Tên miền HRD')}</th>
                    <th>{t('clients.col_default_role', 'Role mặc định')}</th>
                    <th>{t('clients.col_status', 'Trạng thái')}</th>
                    <th className="right">{t('clients.col_actions', 'Thao tác')}</th>
                  </tr>
                </thead>
                <tbody>
                  {tenants.map((tn) => (
                    <tr key={tn.id} className="dbl" title={dblHint} onDoubleClick={() => setEditTenant(tn)}>
                      <td className="mono"><span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><VinaAvatar src={tn.logoUrl} name={tn.tenantCode} size={28} shape="rounded" /><strong>{tn.tenantCode}</strong></span></td>
                      <td>{tn.name}</td>
                      <td className="mono">{tn.taxCode || '—'}</td>
                      <td><span className="pill">{tn.tenantType}</span></td>
                      <td className="mono">{tn.allowedDomains || '—'}</td>
                      <td><span className="pill">{tn.defaultRole}</span></td>
                      <td><StatusPill label={tn.isActive ? t('clients.tenant_active', 'Hoạt động') : t('clients.tenant_suspended', 'Tạm khóa')} tone={tn.isActive ? 'success' : 'muted'} /></td>
                      <td className="right">
                        <div className="actions-cell">
                          <button type="button" className="btn gray sm" style={iconBtn} onClick={() => setEditTenant(tn)}><Pencil size={13} />{t('clients.act_edit', 'Sửa')}</button>
                          <button
                            type="button"
                            className="btn danger sm"
                            style={iconBtn}
                            onClick={async () => {
                              if (!window.confirm(t('clients.confirm_delete_tenant', "Xóa tổ chức '{code}'?", { code: tn.tenantCode }))) return
                              await api.deleteTenant(tn.id)
                              setMsg({ ok: true, text: t('clients.msg_tenant_deleted', 'Đã xóa công ty {code}.', { code: tn.tenantCode }) })
                              loadTenants()
                            }}
                          >
                            <Trash2 size={13} />{t('clients.act_delete', 'Xóa')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {tenants.length === 0 && (
                    <tr><td colSpan={8} className="muted" style={{ padding: 24, textAlign: 'center' }}>{t('clients.empty_tenants', 'Chưa có công ty phù hợp.')}</td></tr>
                  )}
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
          onSaved={(created) => { setShowCreate(false); setMsg({ ok: true, text: t('clients.msg_created', 'Đã đăng ký ứng dụng kết nối mới.') }); if (created) setRotatedSecret(created); loadClients() }}
        />
      )}
      {editClient && (
        <ClientModal
          client={editClient}
          onClose={() => setEditClient(null)}
          onSaved={() => { setEditClient(null); setMsg({ ok: true, text: t('clients.msg_updated', 'Đã cập nhật client OAuth.') }); loadClients() }}
        />
      )}
      {rotatedSecret && (
        <Modal title={t('clients.secret_title', 'Secret mới cho {id}', { id: rotatedSecret.clientId })} onClose={() => setRotatedSecret(null)}>
          <p className="muted" style={{ fontSize: 13 }}>
            {t('clients.secret_note', 'Lưu lại mã bí mật này ngay — giá trị đầy đủ chỉ hiển thị duy nhất 1 lần.')}
          </p>
          <div className="secret-box">{rotatedSecret.secret}</div>
          <div className="row" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn"
              style={{ ...iconBtn, background: BRAND }}
              onClick={() => { navigator.clipboard?.writeText(rotatedSecret.secret); setMsg({ ok: true, text: t('clients.msg_secret_copied', 'Đã sao chép secret.') }) }}
            >
              <Copy size={14} />{t('clients.btn_copy_secret', 'Sao chép Secret')}
            </button>
            <button type="button" className="btn gray" style={iconBtn} onClick={() => setRotatedSecret(null)}><X size={14} />{t('common.close', 'Đóng')}</button>
          </div>
        </Modal>
      )}
      {(showScopeCreate || editScope) && (
        <ScopeModal
          scopeItem={editScope}
          onClose={() => { setShowScopeCreate(false); setEditScope(null) }}
          onSaved={() => { setShowScopeCreate(false); setEditScope(null); setMsg({ ok: true, text: t('clients.msg_scope_saved', 'Đã lưu phạm vi quyền.') }); loadScopes() }}
        />
      )}
      {(showTenantCreate || editTenant) && (
        <TenantModal
          tenant={editTenant}
          onRefresh={loadTenants}
          onClose={() => { setShowTenantCreate(false); setEditTenant(null) }}
          onSaved={() => { setShowTenantCreate(false); setEditTenant(null); setMsg({ ok: true, text: t('clients.msg_tenant_saved', 'Đã lưu thông tin công ty.') }); loadTenants() }}
        />
      )}
    </>
  )
}

function Check({ checked, onChange, label }) {
  return (
    <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <input type="checkbox" style={{ width: 'auto' }} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

function ClientModal({ client, onClose, onSaved }) {
  const { t } = useVinaI18n()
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
      if (!isEdit && !f.clientId.trim()) { setErr(t('clients.err_client_id', 'Cần Client ID.')); return }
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
    <Modal
      title={isEdit ? t('clients.modal_edit_title', 'Cập nhật ứng dụng: {id}', { id: client.clientId }) : t('clients.modal_create_title', 'Thêm ứng dụng kết nối')}
      onClose={onClose}
      wide
    >
      {err && <Flash msg={{ ok: false, text: err }} />}
      <div style={modalGrid}>
        <Field label={t('clients.f_client_id', 'Mã ứng dụng *')}>
          <input value={f.clientId} disabled={isEdit} onChange={(e) => up('clientId', e.target.value)} />
        </Field>
        <Field label={t('clients.f_name', 'Tên ứng dụng')}>
          <input value={f.name} onChange={(e) => up('name', e.target.value)} />
        </Field>
        <Field label={t('clients.f_owner_tenant', 'Mã công ty sở hữu (để trống = toàn hệ thống)')}>
          <input value={f.ownerTenantCode} onChange={(e) => up('ownerTenantCode', e.target.value)} />
        </Field>
        <Field label={t('clients.f_ttl', 'Access Token TTL (phút)')}>
          <input type="number" min={5} max={1440} value={f.accessTokenTtlMinutes} onChange={(e) => up('accessTokenTtlMinutes', e.target.value)} />
        </Field>
        <div style={full}>
          <Field label={t('clients.f_redirect_uris', 'Redirect URIs (phân cách bằng dấu phẩy hoặc xuống dòng)')}>
            <textarea rows={2} value={f.redirectUris} onChange={(e) => up('redirectUris', e.target.value)} />
          </Field>
        </div>
        <div style={full}>
          <Field label={t('clients.f_post_logout', 'Post-Logout Redirect URIs (csv)')}>
            <input value={f.postLogoutRedirectUris} onChange={(e) => up('postLogoutRedirectUris', e.target.value)} />
          </Field>
        </div>
        <Field label={t('clients.f_grants', 'Allowed Grants (csv)')}>
          <input value={f.grants} onChange={(e) => up('grants', e.target.value)} />
        </Field>
        <Field label={t('clients.f_scopes', 'Allowed Scopes (csv)')}>
          <input value={f.scopes} onChange={(e) => up('scopes', e.target.value)} />
        </Field>
        {!isEdit && (
          <div style={full}>
            <Field label={t('clients.f_secret', 'Mã bí mật (để trống = ứng dụng công khai)')}>
              <input type="password" value={f.secret} onChange={(e) => up('secret', e.target.value)} />
            </Field>
          </div>
        )}
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <Check checked={f.requirePkce} onChange={(v) => up('requirePkce', v)} label={t('clients.f_require_pkce', 'Bắt buộc xác minh an toàn')} />
        <Check checked={f.isActive} onChange={(v) => up('isActive', v)} label={t('clients.f_is_active', 'Kích hoạt')} />
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <button type="button" className="btn gray" onClick={onClose}>{t('common.cancel', 'Hủy')}</button>
        <button type="button" className="btn" style={{ background: BRAND }} onClick={save}>
          {isEdit ? t('clients.btn_save_config', 'Lưu cấu hình') : t('clients.btn_create_client', 'Tạo client')}
        </button>
      </div>
    </Modal>
  )
}

function ScopeModal({ scopeItem, onClose, onSaved }) {
  const { t } = useVinaI18n()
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
      if (!isEdit && !f.scopeName.trim()) { setErr(t('clients.err_scope_name', 'Cần tên Scope.')); return }
      if (isEdit) await api.updateScope(scopeItem.id, f)
      else await api.createScope(f)
      onSaved()
    } catch (e) {
      setErr(e.message)
    }
  }

  return (
    <Modal
      title={isEdit ? t('clients.scope_modal_edit', 'Sửa phạm vi quyền: {name}', { name: scopeItem.scopeName }) : t('clients.scope_modal_create', 'Thêm phạm vi quyền')}
      onClose={onClose}
    >
      {err && <Flash msg={{ ok: false, text: err }} />}
      <div style={modalGrid}>
        <Field label={t('clients.f_scope_name', 'Tên phạm vi quyền *')}><input disabled={isEdit} value={f.scopeName} onChange={(e) => up('scopeName', e.target.value)} /></Field>
        <Field label={t('clients.f_sensitivity', 'Mức độ nhạy')}>
          <select value={f.sensitivityLevel} onChange={(e) => up('sensitivityLevel', e.target.value)}>
            <option value="Standard">Standard</option>
            <option value="Sensitive_PII">Sensitive_PII</option>
            <option value="Privileged">Privileged</option>
          </select>
        </Field>
        <div style={full}><Field label={t('clients.f_display_name', 'Tên hiển thị Tiếng Việt')}><input value={f.displayNameVi} onChange={(e) => up('displayNameVi', e.target.value)} /></Field></div>
        <div style={full}><Field label={t('clients.f_consent_desc', 'Giải thích trên màn hình Consent')}><input value={f.descriptionVi} onChange={(e) => up('descriptionVi', e.target.value)} /></Field></div>
        <div style={full}><Field label={t('clients.f_claims', 'Mapped JWT Claims (csv)')}><input value={f.mappedClaims} onChange={(e) => up('mappedClaims', e.target.value)} /></Field></div>
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <Check checked={f.isDefault} onChange={(v) => up('isDefault', v)} label={t('clients.f_is_default', 'Phạm vi quyền mặc định')} />
        <Check checked={f.isActive} onChange={(v) => up('isActive', v)} label={t('clients.f_scope_active', 'Đang bật')} />
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <button type="button" className="btn gray" onClick={onClose}>{t('common.cancel', 'Hủy')}</button>
        <button type="button" className="btn" style={{ background: BRAND }} onClick={save}>{t('clients.btn_save_scope', 'Lưu phạm vi quyền')}</button>
      </div>
    </Modal>
  )
}

function TenantModal({ tenant, onClose, onSaved, onRefresh }) {
  const { t } = useVinaI18n()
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
      if (!isEdit && (!f.tenantCode.trim() || !f.name.trim())) { setErr(t('clients.err_tenant_required', 'Cần mã công ty và tên tổ chức.')); return }
      if (isEdit) await api.updateTenant(tenant.id, f)
      else await api.createTenant(f)
      onSaved()
    } catch (e) {
      setErr(e.message)
    }
  }

  return (
    <Modal
      title={isEdit ? t('clients.tenant_modal_edit', 'Sửa công ty: {code}', { code: tenant.tenantCode }) : t('clients.tenant_modal_create', 'Thêm công ty vào mạng lưới')}
      onClose={onClose}
    >
      {err && <Flash msg={{ ok: false, text: err }} />}
      {isEdit && (
        <VinaImageUploader label={t('clients.f_logo', 'Logo tổ chức')} shape="rounded" value={logo} removable={true} uploadEndpoint="/api/v1/media/upload"
          ownerType="tenant" ownerId={tenant.id} onChange={(url) => { setLogo(url || ''); if (url) onRefresh?.() }} onRemove={onRefresh} />
      )}
      <div style={modalGrid}>
        <Field label={t('clients.f_tenant_code', 'Mã công ty *')}><input disabled={isEdit} value={f.tenantCode} onChange={(e) => up('tenantCode', e.target.value)} /></Field>
        <Field label={t('clients.f_tax_code', 'Mã số thuế (MST)')}><input value={f.taxCode} onChange={(e) => up('taxCode', e.target.value)} /></Field>
        <div style={full}><Field label={t('clients.f_tenant_name', 'Tên Doanh nghiệp / Đại lý *')}><input value={f.name} onChange={(e) => up('name', e.target.value)} /></Field></div>
        <Field label={t('clients.f_tenant_type', 'Loại hình')}>
          <select value={f.tenantType} onChange={(e) => up('tenantType', e.target.value)}>
            <option value="Enterprise">Enterprise</option>
            <option value="Branch">Branch</option>
            <option value="Dealer">Dealer</option>
            <option value="Partner">Partner</option>
          </select>
        </Field>
        <Field label={t('clients.f_default_role', 'Role mặc định')}><input value={f.defaultRole} onChange={(e) => up('defaultRole', e.target.value)} /></Field>
        <div style={full}><Field label={t('clients.f_domains', 'Tên miền HRD (csv)')}><input value={f.allowedDomains} onChange={(e) => up('allowedDomains', e.target.value)} placeholder="company.vn" /></Field></div>
      </div>
      <div style={{ marginTop: 10 }}>
        <Check checked={f.isActive} onChange={(v) => up('isActive', v)} label={t('clients.f_tenant_active', 'Đang hoạt động')} />
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <button type="button" className="btn gray" onClick={onClose}>{t('common.cancel', 'Hủy')}</button>
        <button type="button" className="btn" style={{ background: BRAND }} onClick={save}>{t('clients.btn_save_tenant', 'Lưu công ty')}</button>
      </div>
    </Modal>
  )
}
