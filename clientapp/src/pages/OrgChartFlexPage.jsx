import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { Flash, Modal } from '../components/Ui'
import { VinaAvatar, VinaImageUploader } from '../vinacore-ui/index.js'
import OrgDetailModal from './OrgDetailModal.jsx'

const today = () => new Date().toISOString().slice(0, 10)
const addDays = (iso, n) => { const d = new Date(iso); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }
const dayDiff = (iso) => Math.round((new Date(iso) - new Date(today())) / 86400000)
const initials = (n) => (n || '?').trim().split(/\s+/).slice(-2).map((w) => w[0]).join('').toUpperCase()
const HEAD_STATE = { Stable: 'Đương nhiệm', Concurrent: 'Kiêm nhiệm', Interim: 'Tạm quyền', Vacant: 'Khuyết' }
const ORG_TYPE = { TapDoan: 'Tập đoàn / Công ty mẹ', CongTyCon: 'Công ty con', ChiNhanh: 'Chi nhánh', DaiLy: 'Đại lý / Đối tác', PhongBan: 'Phòng ban / Khối' }
const CHANGE_TYPE = { ESTABLISH: 'Thành lập', RENAME: 'Đổi tên', REPARENT: 'Đổi cấp trên', CHANGE_HEAD: 'Đổi trưởng đơn vị', UPDATE_INFO: 'Cập nhật thông tin', MERGE: 'Sáp nhập', DISSOLVE: 'Giải thể' }
const EMPTY = { code: '', name: '', shortName: '', legalName: '', orgType: 'PhongBan', networkId: '', taxCode: '', address: '', phone: '', email: '', website: '', representativeName: '', parentId: '', classification: 'STANDARD', seatCount: 0, headName: '', headJobTitle: '', headState: 'Vacant', costCenterCode: '', effectiveDate: today(), decisionNo: '', reason: '' }

function OrgCard({ node, isAdmin, zoomed, hl, onMenu, menuId, setMenuId }) {
  const tier = Math.min(node.orgLevel, 3)
  const dissolved = node.lifecycleState === 'Dissolved'
  const shown = node.members.slice(0, 5)
  return (
    <div className="oc-node">
      <div id={`oc-${node.id}`} onDoubleClick={() => onMenu('detail', node)} title="Nhấp đúp để xem chi tiết" className={`oc-card tier-${tier}${dissolved ? ' dissolved' : ''}${node.classification === 'FTE_PLAN' ? ' plan' : ''}${hl === node.id ? ' hl' : ''}`}>
        <div className="oc-card-head">
          {node.logoUrl && <VinaAvatar src={node.logoUrl} name={node.name} size={30} shape="rounded" />}
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="oc-name" title={node.name}>{node.name}</div>
            <div className="oc-code">
              {node.code}
              {node.orgType ? ` · ${ORG_TYPE[node.orgType] || node.orgType}` : ''}
              {node.taxCode ? ` · MST: ${node.taxCode}` : ''}
              {node.networkName ? ` · ${node.networkName}` : ''}
              {node.classification === 'FTE_PLAN' ? ' · Kế hoạch' : ''}
              {dissolved ? ' · Đã giải thể' : ''}
            </div>
          </div>
          <div className="oc-menu-wrap">
            <button type="button" className="oc-dots" aria-label="Thao tác đơn vị" onClick={() => setMenuId(menuId === node.id ? null : node.id)}>⋮</button>
            {menuId === node.id && (
              <div className="oc-menu" onMouseLeave={() => setMenuId(null)}>
                <button type="button" onClick={() => onMenu('detail', node)}>Xem chi tiết tổ chức</button>
                <button type="button" onClick={() => onMenu('copy', node)}>Sao chép mã</button>
                <button type="button" onClick={() => onMenu('history', node)}>Xem lịch sử thay đổi</button>
                <button type="button" onClick={() => onMenu('users', node)}>Quản lý User đơn vị</button>
                {isAdmin && !dissolved && <button type="button" onClick={() => onMenu('edit', node)}>Sửa &amp; ghi quyết định</button>}
                {isAdmin && !dissolved && <button type="button" onClick={() => onMenu('add', node)}>Thêm đơn vị con</button>}
                {isAdmin && !dissolved && <button type="button" className="danger" onClick={() => onMenu('dissolve', node)}>Giải thể</button>}
              </div>
            )}
          </div>
        </div>
        <div className="oc-leader">
          <span className="oc-avatar">{initials(node.headName)}</span>
          <div style={{ minWidth: 0 }}>
            <div className="oc-leader-name">{node.headName || 'Chưa có trưởng đơn vị'}</div>
            <div className="oc-leader-title">{node.headJobTitle || '—'}</div>
          </div>
          <span className={`oc-state ${node.headState}`}>{HEAD_STATE[node.headState] || node.headState}</span>
        </div>
        <button type="button" className="oc-presence" onClick={() => onMenu('users', node)} title="Quản lý User đơn vị">
          {shown.map((m) => <span key={m.id} className="oc-avatar sm" title={m.fullName}>{initials(m.fullName)}</span>)}
          {node.members.length > shown.length && <span className="oc-avatar sm more">+{node.members.length - shown.length}</span>}
          {node.members.length === 0 && <span className="oc-muted">Chưa có thành viên</span>}
        </button>
        <div className={`oc-seats${node.members.length > node.seatCount && node.seatCount > 0 ? ' over' : ''}`}>
          Định biên: <strong>{node.members.length} / {node.seatCount}</strong> vị trí
        </div>
      </div>
      {node.children.length > 0 && (
        <div className="oc-children">
          {node.children.map((c) => (
            <div key={c.id} className="oc-child">
              <OrgCard node={c} isAdmin={isAdmin} zoomed={zoomed} hl={hl} onMenu={onMenu} menuId={menuId} setMenuId={setMenuId} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Drawer({ title, onClose, children }) {
  return (
    <div className="oc-drawer-bg" onClick={onClose}>
      <aside className="oc-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ marginBottom: 12 }}>
          <h2 style={{ flex: 1, margin: 0, fontSize: 17 }}>{title}</h2>
          <button type="button" className="btn gray sm" style={{ flex: 'none' }} onClick={onClose}>Đóng</button>
        </div>
        {children}
      </aside>
    </div>
  )
}

export default function OrgChartFlexPage({ authUser }) {
  const isAdmin = !!authUser?.roles?.some((r) => r === 'Admin' || r === 'SuperAdmin')
  const [asOf, setAsOf] = useState(today())
  const [planned, setPlanned] = useState(true)
  const [dissolvedOn, setDissolvedOn] = useState(true)
  const [data, setData] = useState({ units: [], unassigned: [] })
  const [msg, setMsg] = useState(null)
  const [loading, setLoading] = useState(false)
  const [zoom, setZoom] = useState(100)
  const [leftOpen, setLeftOpen] = useState(true)
  const [search, setSearch] = useState('')
  const [hl, setHl] = useState(null)
  const [menuId, setMenuId] = useState(null)
  const [form, setForm] = useState(null)       // { mode: 'add'|'edit', unit }
  const [dissolve, setDissolve] = useState(null)
  const [hist, setHist] = useState(null)       // { unit, rows }
  const [usersFor, setUsersFor] = useState(null)
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState(false)
  const [detailId, setDetailId] = useState(null)
  const [networks, setNetworks] = useState([])

  useEffect(() => {
    api.networks().then((r) => setNetworks(r.data || [])).catch(() => {})
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const { data: d } = await api.orgChart({ asOfDate: asOf, includePlanned: planned, includeDissolved: dissolvedOn })
      setData(d)
      setMsg(null)
    } catch (e) { setMsg({ ok: false, text: e.message }) } finally { setLoading(false) }
  }, [asOf, planned, dissolvedOn])
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t) }, [load])

  const roots = useMemo(() => {
    const map = new Map(data.units.map((u) => [u.id, { ...u, children: [] }]))
    const r = []
    map.forEach((n) => (n.parentId && map.get(n.parentId) ? map.get(n.parentId).children.push(n) : r.push(n)))
    return r
  }, [data])

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? data.units.filter((u) => `${u.name} ${u.code}`.toLowerCase().includes(q)) : data.units
  }, [data, search])

  const focus = (id) => {
    setHl(id)
    document.getElementById(`oc-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' })
  }

  const run = async (fn, okText) => {
    setBusy(true)
    try { await fn(); setMsg({ ok: true, text: okText }); await load(); return true }
    catch (e) { setMsg({ ok: false, text: e.message }); return false }
    finally { setBusy(false) }
  }

  const onMenu = async (act, node) => {
    setMenuId(null)
    if (act === 'detail') setDetailId(node.id)
    else if (act === 'copy') { navigator.clipboard?.writeText(node.code); setMsg({ ok: true, text: `Đã sao chép mã ${node.code}` }) }
    else if (act === 'history') { const { data: rows } = await api.orgHistory(node.id); setHist({ unit: node, rows }) }
    else if (act === 'users') { setPick(''); setUsersFor(node.id) }
    else if (act === 'edit') setForm({ mode: 'edit', unit: node, v: { ...EMPTY, ...node, parentId: node.parentId || '', effectiveDate: today(), decisionNo: '', reason: '' } })
    else if (act === 'add') setForm({ mode: 'add', v: { ...EMPTY, parentId: node.id } })
    else if (act === 'dissolve') setDissolve({ unit: node, v: { effectiveDate: today(), decisionNo: '', reason: '' } })
  }

  const submitForm = async (e) => {
    e.preventDefault()
    const v = form.v
    const body = { ...v, parentId: v.parentId || null, networkId: v.networkId || null, seatCount: Number(v.seatCount) || 0 }
    const ok = await run(() => (form.mode === 'add' ? api.createOrgUnit(body) : api.updateOrgUnit(form.unit.id, body)),
      form.mode === 'add' ? 'Đã thêm đơn vị và ghi lịch sử v1 (Thành lập).' : 'Đã cập nhật đơn vị và ghi phiên bản lịch sử mới.')
    if (ok) setForm(null)
  }
  const submitDissolve = async (e) => {
    e.preventDefault()
    const ok = await run(() => api.dissolveOrgUnit(dissolve.unit.id, dissolve.v), 'Đã giải thể đơn vị.')
    if (ok) setDissolve(null)
  }

  const setF = (k) => (e) => setForm((f) => ({ ...f, v: { ...f.v, [k]: e.target.value } }))
  const setD = (k) => (e) => setDissolve((f) => ({ ...f, v: { ...f.v, [k]: e.target.value } }))
  const uf = usersFor ? data.units.find((u) => u.id === usersFor) : null
  const parentOptions = data.units.filter((u) => u.lifecycleState !== 'Dissolved' && u.id !== form?.unit?.id)
  const offset = dayDiff(asOf)

  return (
    <div className="oc-page">
      <div className="row" style={{ marginBottom: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <h1 style={{ margin: 0, fontSize: 20, flex: 1 }}>Sơ đồ Tổ chức &amp; Lịch sử</h1>
        <div className="oc-toolbar">
          {isAdmin && <button type="button" className="btn sm" onClick={() => setForm({ mode: 'add', v: { ...EMPTY } })}>+ Thêm đơn vị</button>}
          <button type="button" className="btn gray sm" onClick={() => setZoom((z) => Math.max(40, z - 10))} aria-label="Thu nhỏ">−</button>
          <button type="button" className="btn gray sm" onClick={() => setZoom(100)} title="Đặt lại">{zoom}%</button>
          <button type="button" className="btn gray sm" onClick={() => setZoom((z) => Math.min(150, z + 10))} aria-label="Phóng to">+</button>
          <button type="button" className="btn gray sm" onClick={() => window.print()}>In sơ đồ</button>
        </div>
      </div>
      <Flash msg={msg} />
      <div className={`oc-layout${leftOpen ? '' : ' left-closed'}`}>
        <aside className="oc-left card">
          <div className="row" style={{ alignItems: 'center' }}>
            <strong style={{ flex: 1 }}>Bộ lọc</strong>
            <button type="button" className="btn gray sm" style={{ flex: 'none' }} onClick={() => setLeftOpen(false)} aria-label="Thu gọn">←</button>
          </div>
          <label>Ngày xem (asOfDate)</label>
          <input type="date" value={asOf} onChange={(e) => e.target.value && setAsOf(e.target.value)} />
          <input type="range" min={-730} max={365} value={Math.max(-730, Math.min(365, offset))}
            onChange={(e) => setAsOf(addDays(today(), Number(e.target.value)))} aria-label="Tua thời gian" />
          <div className="oc-muted" style={{ fontSize: 12 }}>
            {offset === 0 ? 'Hôm nay' : offset < 0 ? `${-offset} ngày trước` : `${offset} ngày tới (kế hoạch)`}
            {offset !== 0 && <> · <a href="#today" onClick={(e) => { e.preventDefault(); setAsOf(today()) }}>Về hôm nay</a></>}
          </div>
          <label className="oc-check"><input type="checkbox" checked={planned} onChange={(e) => setPlanned(e.target.checked)} /> Hiện cơ cấu kế hoạch</label>
          <label className="oc-check"><input type="checkbox" checked={dissolvedOn} onChange={(e) => setDissolvedOn(e.target.checked)} /> Hiện đơn vị đã giải thể</label>
          <label>Tìm đơn vị</label>
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tên hoặc mã đơn vị..." />
          <div className="oc-tree">
            {matches.map((u) => (
              <button type="button" key={u.id} className={`oc-tree-item${hl === u.id ? ' on' : ''}`} style={{ paddingLeft: 8 + (u.orgLevel - 1) * 14 }} onClick={() => focus(u.id)} onDoubleClick={() => setDetailId(u.id)}>
                {u.name} <span className="oc-muted">{u.code}</span>
              </button>
            ))}
            {matches.length === 0 && <div className="oc-muted">Không có đơn vị phù hợp.</div>}
          </div>
        </aside>
        <section className="oc-right card">
          {!leftOpen && <button type="button" className="btn gray sm" onClick={() => setLeftOpen(true)}>→ Bộ lọc</button>}
          {loading && <div className="oc-muted">Đang tải sơ đồ...</div>}
          {!loading && roots.length === 0 && <div className="oc-muted">Không có đơn vị nào tại ngày {asOf}.</div>}
          <div className="oc-canvas">
            <div className="oc-zoom" style={{ transform: `scale(${zoom / 100})` }}>
              <div className="oc-children root">
                {roots.map((r) => (
                  <div key={r.id} className="oc-child">
                    <OrgCard node={r} isAdmin={isAdmin} hl={hl} onMenu={onMenu} menuId={menuId} setMenuId={setMenuId} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>

      {detailId && <OrgDetailModal unitId={detailId} isAdmin={isAdmin} onClose={() => setDetailId(null)} onChanged={load} />}

      {form && (
        <Modal title={form.mode === 'add' ? 'Thêm đơn vị tổ chức' : `Quyết định thay đổi cơ cấu: ${form.unit.name}`} wide onClose={() => setForm(null)}>
          <form onSubmit={submitForm} className="oc-form">
            {form.mode === 'edit' && (
              <div style={{ gridColumn: '1 / -1' }}>
                <VinaImageUploader label="Logo đơn vị" shape="rounded" value={form.v.logoUrl || ''} removable={true} uploadEndpoint="/api/v1/media/upload"
                  ownerType="org" ownerId={form.unit.id} onChange={(url) => setForm((f) => ({ ...f, v: { ...f.v, logoUrl: url || '' } }))} onRemove={load} />
              </div>
            )}
            {form.mode === 'add' && <div><label>Mã đơn vị *</label><input required value={form.v.code} onChange={setF('code')} /></div>}
            <div><label>Tên đơn vị *</label><input required value={form.v.name} onChange={setF('name')} /></div>
            <div><label>Tên pháp nhân (đầy đủ)</label><input value={form.v.legalName || ''} onChange={setF('legalName')} placeholder="Công ty Cổ phần..." /></div>
            <div><label>Tên viết tắt</label><input value={form.v.shortName || ''} onChange={setF('shortName')} /></div>
            <div><label>Loại hình tổ chức</label>
              <select value={form.v.orgType || 'PhongBan'} onChange={setF('orgType')}>
                {Object.entries(ORG_TYPE).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
              </select></div>
            <div><label>Mạng lưới tổ chức</label>
              <select value={form.v.networkId || ''} onChange={setF('networkId')}>
                <option value="">— Chọn mạng lưới —</option>
                {networks.map((n) => <option key={n.id} value={n.id}>{n.name} ({n.code})</option>)}
              </select></div>
            <div><label>Mã số thuế (MST)</label><input value={form.v.taxCode || ''} onChange={setF('taxCode')} placeholder="010xxxxxxx" /></div>
            <div><label>Người đại diện pháp luật</label><input value={form.v.representativeName || ''} onChange={setF('representativeName')} placeholder="Họ tên đại diện PL" /></div>
            <div><label>Số điện thoại</label><input value={form.v.phone || ''} onChange={setF('phone')} placeholder="024 / 09xx..." /></div>
            <div><label>Email liên hệ</label><input type="email" value={form.v.email || ''} onChange={setF('email')} placeholder="contact@company.vn" /></div>
            <div><label>Website</label><input value={form.v.website || ''} onChange={setF('website')} placeholder="https://..." /></div>
            <div style={{ gridColumn: '1 / -1' }}><label>Địa chỉ trụ sở</label><input value={form.v.address || ''} onChange={setF('address')} placeholder="Số nhà, đường, phường/xã, tỉnh/thành phố" /></div>
            <div><label>Đơn vị cấp trên</label>
              <select value={form.v.parentId} onChange={setF('parentId')}>
                <option value="">— Không (đơn vị gốc) —</option>
                {parentOptions.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select></div>
            <div><label>Phân loại</label>
              <select value={form.v.classification} onChange={setF('classification')}>
                <option value="STANDARD">Đơn vị thực tế</option><option value="FTE_PLAN">Cơ cấu kế hoạch</option>
              </select></div>
            <div><label>Định biên</label><input type="number" min="0" value={form.v.seatCount} onChange={setF('seatCount')} /></div>
            <div><label>Trưởng đơn vị</label><input value={form.v.headName || ''} onChange={setF('headName')} /></div>
            <div><label>Chức danh</label><input value={form.v.headJobTitle || ''} onChange={setF('headJobTitle')} /></div>
            <div><label>Trạng thái trưởng đơn vị</label>
              <select value={form.v.headState} onChange={setF('headState')}>
                {Object.entries(HEAD_STATE).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
              </select></div>
            <div><label>Mã trung tâm chi phí</label><input value={form.v.costCenterCode || ''} onChange={setF('costCenterCode')} /></div>
            <div><label>Ngày hiệu lực *</label><input type="date" required value={form.v.effectiveDate} onChange={setF('effectiveDate')} /></div>
            <div><label>Số quyết định</label><input value={form.v.decisionNo} onChange={setF('decisionNo')} placeholder="QĐ-2026/..." /></div>
            <div style={{ gridColumn: '1 / -1' }}><label>Lý do thay đổi</label><input value={form.v.reason} onChange={setF('reason')} /></div>
            <div style={{ gridColumn: '1 / -1' }}><button className="btn" disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu & ghi lịch sử'}</button></div>
          </form>
        </Modal>
      )}

      {dissolve && (
        <Modal title={`Giải thể đơn vị: ${dissolve.unit.name}`} onClose={() => setDissolve(null)}>
          <form onSubmit={submitDissolve}>
            <p className="oc-muted">Thành viên của đơn vị sẽ được chuyển về trạng thái chưa gán đơn vị.</p>
            <label>Ngày hiệu lực giải thể *</label><input type="date" required value={dissolve.v.effectiveDate} onChange={setD('effectiveDate')} />
            <label>Số quyết định</label><input value={dissolve.v.decisionNo} onChange={setD('decisionNo')} />
            <label>Lý do</label><input value={dissolve.v.reason} onChange={setD('reason')} />
            <div style={{ marginTop: 12 }}><button className="btn danger" disabled={busy}>Xác nhận giải thể</button></div>
          </form>
        </Modal>
      )}

      {hist && (
        <Drawer title={`Lịch sử thay đổi: ${hist.unit.name}`} onClose={() => setHist(null)}>
          {hist.rows.length === 0 && <div className="oc-muted">Chưa có lịch sử.</div>}
          <ol className="oc-timeline">
            {hist.rows.map((h) => (
              <li key={h.id}>
                <div><span className="badge primary">v{h.versionNo}</span> <strong>{CHANGE_TYPE[h.changeType] || h.changeType}</strong></div>
                <div className="oc-muted" style={{ fontSize: 12 }}>
                  Hiệu lực {h.effectiveDate?.slice(0, 10)}{h.expireDate ? ` → ${h.expireDate.slice(0, 10)}` : ' → hiện tại'}
                  {h.decisionNo ? ` · ${h.decisionNo}` : ''} · {h.changedBy || '—'}
                </div>
                {h.reason && <div style={{ fontSize: 13 }}>Lý do: {h.reason}</div>}
                {h.diffSummary && (
                  <table className="oc-diff"><thead><tr><th>Trường</th><th>Trước</th><th>Sau</th></tr></thead><tbody>
                    {h.diffSummary.split('; ').map((s, i) => {
                      const m = s.match(/^(.*?): «(.*)» → «(.*)»$/)
                      return m ? <tr key={i}><td>{m[1]}</td><td>{m[2]}</td><td>{m[3]}</td></tr> : <tr key={i}><td colSpan={3}>{s}</td></tr>
                    })}
                  </tbody></table>
                )}
              </li>
            ))}
          </ol>
        </Drawer>
      )}

      {uf && (
        <Drawer title={`User đơn vị: ${uf.name}`} onClose={() => setUsersFor(null)}>
          <div className="oc-muted" style={{ marginBottom: 8 }}>Định biên {uf.members.length} / {uf.seatCount}</div>
          {uf.members.map((m) => (
            <div key={m.id} className="oc-user-row">
              <span className="oc-avatar sm">{initials(m.fullName)}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div>{m.fullName}</div>
                <div className="oc-muted" style={{ fontSize: 12 }}>{m.jobTitle || m.email}{m.employeeCode ? ` · ${m.employeeCode}` : ''}</div>
              </div>
              {isAdmin && <button type="button" className="btn gray sm" disabled={busy} onClick={() => run(() => api.assignOrgUsers(uf.id, { remove: [m.id] }), 'Đã gỡ user khỏi đơn vị.')}>Gỡ</button>}
            </div>
          ))}
          {uf.members.length === 0 && <div className="oc-muted">Đơn vị chưa có thành viên.</div>}
          {isAdmin && uf.lifecycleState !== 'Dissolved' && (
            <div className="row" style={{ marginTop: 14 }}>
              <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Chọn user để gán">
                <option value="">— Gán / điều chuyển user về đơn vị này —</option>
                {data.unassigned.map((u) => <option key={u.id} value={u.id}>{u.fullName} ({u.email})</option>)}
                {data.units.filter((x) => x.id !== uf.id).flatMap((x) => x.members.map((m) => (
                  <option key={m.id} value={m.id}>{m.fullName} — từ {x.name}</option>
                )))}
              </select>
              <button type="button" className="btn sm" style={{ flex: 'none' }} disabled={!pick || busy}
                onClick={async () => { if (await run(() => api.assignOrgUsers(uf.id, { add: [pick] }), 'Đã gán user vào đơn vị.')) setPick('') }}>Gán</button>
            </div>
          )}
        </Drawer>
      )}
    </div>
  )
}
