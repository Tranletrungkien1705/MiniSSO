import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Building2, ChevronLeft, ChevronRight, Copy, Eye, FilePenLine, Globe2, History, Layers, Loader2, MoreVertical, Minus, Network, Plus, Printer, RotateCcw, Save, Search, SlidersHorizontal, Trash2, UserMinus, UserPlus, Users, X } from 'lucide-react'
import { api } from '../api'
import { Flash, Modal } from '../components/Ui'
import { VinaAvatar, VinaImageUploader, useVinaI18n } from '../vinacore-ui/index.js'

const ICON = { size: 18, strokeWidth: 2 }
const TIER_COLOR = { 0: '#04654c', 1: '#04654c', 2: '#2f9e6b', 3: '#7cc4a0' }
const today = () => new Date().toISOString().slice(0, 10)
const addDays = (iso, n) => { const d = new Date(iso); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }
const dayDiff = (iso) => Math.round((new Date(iso) - new Date(today())) / 86400000)
const initials = (n) => (n || '?').trim().split(/\s+/).slice(-2).map((w) => w[0]).join('').toUpperCase()
const HEAD_STATE_FB = { Stable: 'Đương nhiệm', Concurrent: 'Kiêm nhiệm', Interim: 'Tạm quyền', Vacant: 'Khuyết' }
const ORG_TYPE_FB = { TapDoan: 'Tập đoàn / Công ty mẹ', CongTyCon: 'Công ty con', ChiNhanh: 'Chi nhánh', DaiLy: 'Đại lý / Đối tác', PhongBan: 'Phòng ban / Khối' }
const CHANGE_TYPE_FB = { ESTABLISH: 'Thành lập', RENAME: 'Đổi tên', REPARENT: 'Đổi cấp trên', CHANGE_HEAD: 'Đổi trưởng đơn vị', UPDATE_INFO: 'Cập nhật thông tin', MERGE: 'Sáp nhập', DISSOLVE: 'Giải thể' }
const EMPTY = { code: '', name: '', shortName: '', legalName: '', orgType: 'CongTyCon', networkId: '', taxCode: '', address: '', phone: '', email: '', website: '', representativeName: '', parentId: '', classification: 'STANDARD', seatCount: 0, headName: '', headJobTitle: '', headState: 'Vacant', costCenterCode: '', effectiveDate: today(), decisionNo: '', reason: '' }
const EMPTY_NET = { code: '', name: '', description: '' }

/** t() có thay thế biến {name}. */
function useTt() {
  const { t } = useVinaI18n()
  return useCallback((k, fb, vars) => {
    let s = t(k, fb)
    if (vars) Object.entries(vars).forEach(([a, b]) => { s = String(s).split(`{${a}}`).join(b) })
    return s
  }, [t])
}

function OrgCard({ node, isAdmin, zoomed, hl, onMenu, menuId, setMenuId }) {
  const tt = useTt()
  const tier = Math.min(node.orgLevel, 3)
  const dissolved = node.lifecycleState === 'Dissolved'
  const isDept = node.isDepartment || node.orgType === 'PhongBan'
  const shown = node.members.slice(0, 5)
  const typeLbl = (k) => tt(`org.type.${k}`, ORG_TYPE_FB[k] || k)
  const items = [
    ['detail', Eye, tt('org.m_detail', 'Xem chi tiết tổ chức'), true],
    ['copy', Copy, tt('org.m_copy', 'Sao chép mã'), true],
    ['history', History, tt('org.m_history', 'Xem lịch sử thay đổi'), true],
    ['users', Users, tt('org.m_users', 'Quản lý User đơn vị'), true],
    ['edit', FilePenLine, tt('org.m_edit', 'Sửa & ghi quyết định'), isAdmin && !dissolved],
    ['add', Plus, tt('org.m_add_child', 'Thêm đơn vị con'), isAdmin && !dissolved],
    ['dissolve', Trash2, tt('org.m_dissolve', 'Giải thể'), isAdmin && !dissolved, 'danger']
  ]
  const borderColor = isDept ? '#64748b' : (TIER_COLOR[tier] || TIER_COLOR[3])
  return (
    <div className="oc-node">
      <div id={`oc-${node.id}`} style={{ borderLeft: `4px solid ${borderColor}`, borderRadius: 10, boxShadow: '0 1px 3px rgba(15,23,42,.08)' }} onDoubleClick={() => onMenu('detail', node)} title={tt('org.dblclick_hint', 'Nhấp đúp để xem chi tiết')} className={`oc-card tier-${tier}${isDept ? ' dept' : ''}${dissolved ? ' dissolved' : ''}${node.classification === 'FTE_PLAN' ? ' plan' : ''}${hl === node.id ? ' hl' : ''}`}>
        <div className="oc-card-head">
          {node.logoUrl ? <VinaAvatar src={node.logoUrl} name={node.name} size={30} shape="rounded" /> : <Building2 {...ICON} aria-hidden="true" style={{ flex: 'none', color: isDept ? '#475469' : '#04654c' }} />}
          <div style={{ minWidth: 0, flex: 1 }}>
            <Link to={`/org-chart/units/${node.id}`} className="oc-name" style={{ display: 'block', color: 'inherit' }} title={node.name}>{node.name}</Link>
            <div className="oc-code">
              <span className="mono">{node.code}</span>
              {node.taxCode ? ` · ${tt('org.tax_short', 'MST')}: ${node.taxCode}` : ''}
              {node.classification === 'FTE_PLAN' ? ` · ${tt('org.plan', 'Kế hoạch')}` : ''}
              {dissolved ? ` · ${tt('org.dissolved', 'Đã giải thể')}` : ''}
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
              <span className={`oc-type-pill${isDept ? ' dept' : ''}`}>
                {node.orgType ? typeLbl(node.orgType) : (isDept ? 'Khối / Phòng ban' : 'Tổ chức / Pháp nhân')}
              </span>
              {node.networkName && (
                <span className="oc-type-pill net" title={node.networkName}>
                  {node.networkCode || node.networkName}
                </span>
              )}
            </div>
          </div>
          <div className="oc-menu-wrap">
            <button type="button" className="oc-dots" aria-label={tt('org.menu_actions', 'Thao tác đơn vị')} aria-haspopup="menu" aria-expanded={menuId === node.id} onClick={() => setMenuId(menuId === node.id ? null : node.id)}><MoreVertical {...ICON} /></button>
            {menuId === node.id && (
              <div className="oc-menu" role="menu" onMouseLeave={() => setMenuId(null)}>
                {items.filter((i) => i[3]).map(([act, Icon, label,, cls]) => (
                  <button type="button" role="menuitem" key={act} className={cls || ''} style={{ display: 'flex', alignItems: 'center', gap: 8 }} onClick={() => onMenu(act, node)}>
                    <Icon size={18} strokeWidth={2} aria-hidden="true" />{label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="oc-leader">
          <span className="oc-avatar">{initials(node.headName)}</span>
          <div style={{ minWidth: 0 }}>
            <div className="oc-leader-name">{node.headName || tt('org.no_head', 'Chưa có trưởng đơn vị')}</div>
            <div className="oc-leader-title">{node.headJobTitle || '—'}</div>
          </div>
          <span className={`oc-state ${node.headState}`}>{tt(`org.head_state.${node.headState}`, HEAD_STATE_FB[node.headState] || node.headState)}</span>
        </div>
        <button type="button" className="oc-presence" onClick={() => onMenu('users', node)} title={tt('org.m_users', 'Quản lý User đơn vị')}>
          {shown.map((m) => <span key={m.id} className="oc-avatar sm" title={`${m.fullName}${m.jobTitle ? ` — ${m.jobTitle}` : ''}${m.roles ? ` (${m.roles})` : ''}`}>{initials(m.fullName)}</span>)}
          {node.members.length > shown.length && <span className="oc-avatar sm more">+{node.members.length - shown.length}</span>}
          {node.members.length === 0 && <span className="oc-muted">{tt('org.no_members', 'Chưa có thành viên')}</span>}
        </button>
        <div className={`oc-seats${node.members.length > node.seatCount && node.seatCount > 0 ? ' over' : ''}`}>
          {tt('org.seats', 'Định biên')}: <strong>{node.members.length} / {node.seatCount}</strong> {tt('org.positions', 'vị trí')}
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
  const tt = useTt()
  return (
    <div className="oc-drawer-bg" onClick={onClose}>
      <aside className="oc-drawer" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ marginBottom: 12, alignItems: 'center' }}>
          <h2 style={{ flex: 1, margin: 0, fontSize: 17 }}>{title}</h2>
          <button type="button" className="btn gray sm" style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={onClose}><X size={18} aria-hidden="true" />{tt('common.close', 'Đóng')}</button>
        </div>
        {children}
      </aside>
    </div>
  )
}

const btnIcon = { display: 'inline-flex', alignItems: 'center', gap: 6 }

export default function OrgChartFlexPage({ authUser }) {
  const tt = useTt()
  const navigate = useNavigate()
  const isAdmin = !!authUser?.roles?.some((r) => r === 'Admin' || r === 'SuperAdmin')
  const [asOf, setAsOf] = useState(today())
  const [planned, setPlanned] = useState(true)
  const [dissolvedOn, setDissolvedOn] = useState(true)
  const [selectedNetworkId, setSelectedNetworkId] = useState('')
  const [showDepartments, setShowDepartments] = useState(false)
  const [data, setData] = useState({ units: [], unassigned: [], summary: { networkCount: 0, legalOrgCount: 0, departmentCount: 0, visibleUnitCount: 0, assignedUserCount: 0 } })
  const [allUnits, setAllUnits] = useState([])
  const [msg, setMsg] = useState(null)
  const [loading, setLoading] = useState(false)
  const [zoom, setZoom] = useState(100)
  const [leftOpen, setLeftOpen] = useState(true)
  const [search, setSearch] = useState('')
  const [hl, setHl] = useState(null)
  const [menuId, setMenuId] = useState(null)
  const [form, setForm] = useState(null)       // { mode: 'add'|'edit', unit }
  const [netForm, setNetForm] = useState(null)
  const [dissolve, setDissolve] = useState(null)
  const [hist, setHist] = useState(null)       // { unit, rows }
  const [usersFor, setUsersFor] = useState(null)
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState(false)
  const [networks, setNetworks] = useState([])

  const typeLbl = (k) => tt(`org.type.${k}`, ORG_TYPE_FB[k] || k)
  const headLbl = (k) => tt(`org.head_state.${k}`, HEAD_STATE_FB[k] || k)
  const changeLbl = (k) => tt(`org.change.${k}`, CHANGE_TYPE_FB[k] || k)

  const loadNetworksAndAllUnits = useCallback(() => {
    api.networks().then((r) => setNetworks(r.data || [])).catch(() => {})
    api.orgUnits().then((r) => setAllUnits(r.data || [])).catch(() => {})
  }, [])

  useEffect(() => {
    loadNetworksAndAllUnits()
  }, [loadNetworksAndAllUnits])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const { data: d } = await api.orgChart({
        asOfDate: asOf,
        includePlanned: planned,
        includeDissolved: dissolvedOn,
        networkId: selectedNetworkId || undefined,
        includeDepartments: showDepartments
      })
      setData(d)
      setMsg(null)
    } catch (e) { setMsg({ ok: false, text: e.message }) } finally { setLoading(false) }
  }, [asOf, planned, dissolvedOn, selectedNetworkId, showDepartments])
  useEffect(() => { const t = setTimeout(load, 150); return () => clearTimeout(t) }, [load])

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
    try { await fn(); setMsg({ ok: true, text: okText }); await load(); loadNetworksAndAllUnits(); return true }
    catch (e) { setMsg({ ok: false, text: e.message }); return false }
    finally { setBusy(false) }
  }

  const onMenu = async (act, node) => {
    setMenuId(null)
    if (act === 'detail') navigate(`/org-chart/units/${node.id}`)
    else if (act === 'copy') { navigator.clipboard?.writeText(node.code); setMsg({ ok: true, text: tt('org.copied', 'Đã sao chép mã {code}', { code: node.code }) }) }
    else if (act === 'history') { const { data: rows } = await api.orgHistory(node.id); setHist({ unit: node, rows }) }
    else if (act === 'users') { setPick(''); setUsersFor(node.id) }
    else if (act === 'edit') setForm({ mode: 'edit', unit: node, v: { ...EMPTY, ...node, parentId: node.parentId || '', networkId: node.networkId || '', orgType: node.orgType || 'CongTyCon', effectiveDate: today(), decisionNo: '', reason: '' } })
    else if (act === 'add') setForm({ mode: 'add', v: { ...EMPTY, parentId: node.id, networkId: node.networkId || selectedNetworkId || '', orgType: showDepartments ? 'PhongBan' : 'ChiNhanh' } })
    else if (act === 'dissolve') setDissolve({ unit: node, v: { effectiveDate: today(), decisionNo: '', reason: '' } })
  }

  const submitForm = async (e) => {
    e.preventDefault()
    const v = form.v
    const body = { ...v, parentId: v.parentId || null, clearParent: !v.parentId, networkId: v.networkId || null, clearNetwork: !v.networkId, seatCount: Number(v.seatCount) || 0 }
    const ok = await run(() => (form.mode === 'add' ? api.createOrgUnit(body) : api.updateOrgUnit(form.unit.id, body)),
      form.mode === 'add' ? tt('org.msg_added', 'Đã thêm đơn vị và ghi lịch sử v1 (Thành lập).') : tt('org.msg_updated', 'Đã cập nhật đơn vị và ghi phiên bản lịch sử mới.'))
    if (ok) setForm(null)
  }
  const submitNetwork = async (e) => {
    e.preventDefault()
    let created = null
    const ok = await run(async () => {
      const res = await api.createNetwork(netForm)
      created = res.data
    }, 'Đã tạo Mạng lưới tổ chức mới.')
    if (ok) {
      if (created?.id) setSelectedNetworkId(created.id)
      setNetForm(null)
    }
  }
  const submitDissolve = async (e) => {
    e.preventDefault()
    const ok = await run(() => api.dissolveOrgUnit(dissolve.unit.id, dissolve.v), tt('org.msg_dissolved', 'Đã giải thể đơn vị.'))
    if (ok) setDissolve(null)
  }

  const setF = (k) => (e) => setForm((f) => ({ ...f, v: { ...f.v, [k]: e.target.value } }))
  const setD = (k) => (e) => setDissolve((f) => ({ ...f, v: { ...f.v, [k]: e.target.value } }))
  const uf = usersFor ? data.units.find((u) => u.id === usersFor) : null
  const parentPool = allUnits.length > 0 ? allUnits : data.units
  const parentOptions = parentPool.filter((u) => u.lifecycleState !== 'Dissolved' && u.id !== form?.unit?.id)
  const offset = dayDiff(asOf)
  const summary = data.summary || {
    networkCount: networks.length,
    legalOrgCount: data.units.filter((u) => !u.isDepartment && u.orgType !== 'PhongBan').length,
    departmentCount: data.units.filter((u) => u.isDepartment || u.orgType === 'PhongBan').length,
    visibleUnitCount: data.units.length,
    assignedUserCount: data.units.reduce((s, u) => s + (u.members?.length || 0), 0)
  }
  const totalAllLegal = networks.reduce((s, n) => s + (n.legalOrgCount ?? n.orgCount ?? 0), 0)
  const totalAllUnits = networks.reduce((s, n) => s + (n.orgCount ?? 0), 0)
  const activeNetwork = networks.find((n) => n.id === selectedNetworkId)

  return (
    <div className="oc-page" data-no-row-detail="true">
      <div className="row" style={{ marginBottom: 10, alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <h1 style={{ margin: 0, fontSize: 20, display: 'flex', alignItems: 'center', gap: 10 }}>
            <Network size={20} strokeWidth={2} aria-hidden="true" style={{ color: '#04654c' }} />{tt('org.title', 'Sơ đồ Tổ chức & Đa Mạng lưới')}
          </h1>
          <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
            {tt('org.subtitle', 'Quản lý đa mạng lưới tổ chức, phân tách Pháp nhân với Khối / Phòng ban nội bộ & lịch sử cơ cấu.')}
          </div>
        </div>
        <div className="oc-toolbar">
          {isAdmin && <button type="button" className="btn ghost sm" style={btnIcon} onClick={() => setNetForm({ ...EMPTY_NET })}><Globe2 size={16} aria-hidden="true" />{tt('org.add_network', 'Thêm Mạng lưới')}</button>}
          {isAdmin && <button type="button" className="btn sm" style={btnIcon} onClick={() => setForm({ mode: 'add', v: { ...EMPTY, networkId: selectedNetworkId || networks[0]?.id || '', orgType: showDepartments ? 'PhongBan' : 'CongTyCon' } })}><Plus size={18} aria-hidden="true" />{tt('org.add_unit', 'Thêm đơn vị')}</button>}
          <button type="button" className="btn gray sm" style={btnIcon} onClick={() => setZoom((z) => Math.max(40, z - 10))} aria-label={tt('org.zoom_out', 'Thu nhỏ')}><Minus size={18} /></button>
          <button type="button" className="btn gray sm" style={btnIcon} onClick={() => setZoom(100)} title={tt('org.reset', 'Đặt lại')}><RotateCcw size={18} aria-hidden="true" />{zoom}%</button>
          <button type="button" className="btn gray sm" style={btnIcon} onClick={() => setZoom((z) => Math.min(150, z + 10))} aria-label={tt('org.zoom_in', 'Phóng to')}><Plus size={18} /></button>
          <button type="button" className="btn gray sm" style={btnIcon} onClick={() => window.print()}><Printer size={18} aria-hidden="true" />{tt('org.print', 'In sơ đồ')}</button>
        </div>
      </div>

      {/* Summary Badges */}
      <div className="oc-summary">
        <span className="oc-stat-pill"><Globe2 size={14} style={{ color: '#04654c' }} />Mạng lưới: <strong>{networks.length || summary.networkCount}</strong></span>
        <span className="oc-stat-pill"><Building2 size={14} style={{ color: '#04654c' }} />Tổ chức &amp; Pháp nhân: <strong>{summary.legalOrgCount}</strong></span>
        <span className={`oc-stat-pill${showDepartments ? '' : ' muted'}`}>
          <Layers size={14} style={{ color: showDepartments ? '#04654c' : '#64748b' }} />
          Khối &amp; Phòng ban nội bộ: <strong>{summary.departmentCount}</strong>
          <span className="muted">({showDepartments ? 'Đang hiện' : 'Đang ẩn'})</span>
        </span>
        <span className="oc-stat-pill"><Users size={14} style={{ color: '#04654c' }} />Nhân sự đang hiển thị: <strong>{summary.assignedUserCount}</strong></span>
      </div>

      {/* Multi-Network Selector Tabs + Legal vs Internal Departments Toggle */}
      <div className="oc-net-bar">
        <div className="oc-net-top">
          <div className="oc-net-tabs" role="tablist" aria-label="Chọn Mạng lưới tổ chức">
            <button
              type="button"
              role="tab"
              aria-selected={selectedNetworkId === ''}
              className={`oc-net-tab${selectedNetworkId === '' ? ' active' : ''}`}
              onClick={() => setSelectedNetworkId('')}
            >
              <Globe2 size={14} aria-hidden="true" />
              <span>{tt('org.all_networks', 'Tất cả Mạng lưới ({n})', { n: networks.length })}</span>
              <span className="oc-cnt">{showDepartments ? totalAllUnits : totalAllLegal}</span>
            </button>
            {networks.map((n) => {
              const cnt = showDepartments ? (n.orgCount ?? 0) : (n.legalOrgCount ?? n.orgCount ?? 0)
              return (
                <button
                  key={n.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedNetworkId === n.id}
                  className={`oc-net-tab${selectedNetworkId === n.id ? ' active' : ''}`}
                  onClick={() => setSelectedNetworkId(n.id)}
                  title={n.description || n.name}
                >
                  <span>{n.name}</span>
                  <span className="oc-cnt">{cnt}</span>
                </button>
              )
            })}
          </div>

          <div className="oc-view-toggle" role="group" aria-label="Chế độ hiển thị Tổ chức và Khối phòng ban">
            <button
              type="button"
              className={`oc-view-btn${!showDepartments ? ' active' : ''}`}
              onClick={() => setShowDepartments(false)}
            >
              <Building2 size={14} aria-hidden="true" />
              <span>{tt('org.view_legal_only', 'Chỉ Tổ chức & Pháp nhân ({n})', { n: summary.legalOrgCount })}</span>
            </button>
            <button
              type="button"
              className={`oc-view-btn${showDepartments ? ' active' : ''}`}
              onClick={() => setShowDepartments(true)}
            >
              <Layers size={14} aria-hidden="true" />
              <span>{tt('org.view_all_with_depts', 'Hiện cả Khối & Phòng ban nội bộ (+{n})', { n: summary.departmentCount })}</span>
            </button>
          </div>
        </div>

        <div className="oc-mode-hint">
          <span>
            {activeNetwork
              ? <>Đang xem mạng lưới <strong>{activeNetwork.name}</strong> (<span className="mono">{activeNetwork.code}</span>){activeNetwork.description ? ` — ${activeNetwork.description}` : ''}.{' '}</>
              : <>Đang xem toàn bộ <strong>{networks.length} mạng lưới</strong> trong hệ sinh thái.{' '}</>}
            {!showDepartments
              ? <>Đang lọc <strong>Chỉ Tổ chức &amp; Pháp nhân</strong> (Công ty mẹ, Công ty con, Chi nhánh, Đại lý); đã ẩn <strong>{summary.departmentCount}</strong> Khối &amp; Phòng ban nội bộ.</>
              : <>Đang hiển thị đầy đủ cả <strong>{summary.legalOrgCount}</strong> Tổ chức/Pháp nhân và <strong>{summary.departmentCount}</strong> Khối &amp; Phòng ban nội bộ.</>}
          </span>
          {!showDepartments && summary.departmentCount > 0 && (
            <button type="button" className="btn gray sm" style={{ flex: 'none' }} onClick={() => setShowDepartments(true)}>
              Hiện cả Khối &amp; Phòng ban nội bộ (+{summary.departmentCount})
            </button>
          )}
        </div>
      </div>

      <Flash msg={msg} />
      <div className={`oc-layout${leftOpen ? '' : ' left-closed'}`}>
        <aside className="oc-left card">
          <div className="row" style={{ alignItems: 'center' }}>
            <strong style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8 }}><SlidersHorizontal size={18} aria-hidden="true" />{tt('org.filters', 'Bộ lọc')}</strong>
            <button type="button" className="btn gray sm" style={{ flex: 'none' }} onClick={() => setLeftOpen(false)} aria-label={tt('org.collapse', 'Thu gọn')}><ChevronLeft size={18} /></button>
          </div>
          <label>{tt('org.f.network', 'Mạng lưới tổ chức')}</label>
          <select value={selectedNetworkId} onChange={(e) => setSelectedNetworkId(e.target.value)} aria-label="Lọc theo mạng lưới">
            <option value="">Tất cả Mạng lưới ({networks.length})</option>
            {networks.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name} ({n.code}) — {showDepartments ? n.orgCount : (n.legalOrgCount ?? n.orgCount)} ĐV
              </option>
            ))}
          </select>
          <label className="oc-check">
            <input type="checkbox" checked={showDepartments} onChange={(e) => setShowDepartments(e.target.checked)} />
            Hiện cả Khối &amp; Phòng ban nội bộ
          </label>
          <label>{tt('org.as_of', 'Ngày xem (asOfDate)')}</label>
          <input type="date" value={asOf} onChange={(e) => e.target.value && setAsOf(e.target.value)} />
          <input type="range" min={-730} max={365} value={Math.max(-730, Math.min(365, offset))}
            onChange={(e) => setAsOf(addDays(today(), Number(e.target.value)))} aria-label={tt('org.timeline', 'Tua thời gian')} />
          <div className="oc-muted" style={{ fontSize: 12 }}>
            {offset === 0 ? tt('org.today', 'Hôm nay') : offset < 0 ? tt('org.days_ago', '{n} ngày trước', { n: -offset }) : tt('org.days_ahead', '{n} ngày tới (kế hoạch)', { n: offset })}
            {offset !== 0 && <> · <a href="#today" onClick={(e) => { e.preventDefault(); setAsOf(today()) }}>{tt('org.back_today', 'Về hôm nay')}</a></>}
          </div>
          <label className="oc-check"><input type="checkbox" checked={planned} onChange={(e) => setPlanned(e.target.checked)} /> {tt('org.show_planned', 'Hiện cơ cấu kế hoạch')}</label>
          <label className="oc-check"><input type="checkbox" checked={dissolvedOn} onChange={(e) => setDissolvedOn(e.target.checked)} /> {tt('org.show_dissolved', 'Hiện đơn vị đã giải thể')}</label>
          <label>{tt('org.search_unit', 'Tìm đơn vị')}</label>
          <div style={{ position: 'relative' }}>
            <Search size={16} aria-hidden="true" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#64748b', pointerEvents: 'none' }} />
            <input type="text" style={{ paddingLeft: 32, width: '100%', boxSizing: 'border-box' }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tt('org.search_ph', 'Tên hoặc mã đơn vị...')} />
          </div>
          <div className="oc-tree">
            {matches.map((u) => (
              <button type="button" key={u.id} className={`oc-tree-item${hl === u.id ? ' on' : ''}`} style={{ paddingLeft: 8 + (u.orgLevel - 1) * 14 }} onClick={() => focus(u.id)} onDoubleClick={() => navigate(`/org-chart/units/${u.id}`)}>
                {u.name} <span className="oc-muted">{u.code}</span>
              </button>
            ))}
            {matches.length === 0 && <div className="oc-muted">{tt('org.no_match', 'Không có đơn vị phù hợp.')}</div>}
          </div>
        </aside>
        <section className="oc-right card">
          {!leftOpen && <button type="button" className="btn gray sm" style={btnIcon} onClick={() => setLeftOpen(true)}><ChevronRight size={18} aria-hidden="true" />{tt('org.filters', 'Bộ lọc')}</button>}
          {loading && <div className="oc-muted" style={btnIcon}><Loader2 size={18} aria-hidden="true" className="spin" />{tt('org.loading_chart', 'Đang tải sơ đồ...')}</div>}
          {!loading && roots.length === 0 && <div className="oc-muted">{tt('org.no_units_at', 'Không có đơn vị nào tại ngày {date}.', { date: asOf })}</div>}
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

      {netForm && (
        <Modal title="Thêm Mạng lưới Tổ chức mới" onClose={() => setNetForm(null)}>
          <form onSubmit={submitNetwork} className="oc-form">
            <div><label>Mã mạng lưới *</label><input required value={netForm.code} onChange={(e) => setNetForm((p) => ({ ...p, code: e.target.value }))} placeholder="NET-..." /></div>
            <div><label>Tên mạng lưới *</label><input required value={netForm.name} onChange={(e) => setNetForm((p) => ({ ...p, name: e.target.value }))} placeholder="Tên mạng lưới..." /></div>
            <div style={{ gridColumn: '1 / -1' }}><label>Mô tả phạm vi</label><input value={netForm.description} onChange={(e) => setNetForm((p) => ({ ...p, description: e.target.value }))} placeholder="Mô tả các pháp nhân, công ty trực thuộc..." /></div>
            <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8 }}>
              <button className="btn" style={btnIcon} disabled={busy}>{busy ? <Loader2 size={18} aria-hidden="true" className="spin" /> : <Save size={18} aria-hidden="true" />}Tạo mạng lưới</button>
              <button type="button" className="btn gray" style={btnIcon} onClick={() => setNetForm(null)}><X size={18} aria-hidden="true" />{tt('common.cancel', 'Hủy')}</button>
            </div>
          </form>
        </Modal>
      )}

      {form && (
        <Modal title={form.mode === 'add' ? tt('org.form_add_title', 'Thêm đơn vị tổ chức') : tt('org.form_edit_title', 'Quyết định thay đổi cơ cấu: {name}', { name: form.unit.name })} wide onClose={() => setForm(null)}>
          <form onSubmit={submitForm} className="oc-form">
            {form.mode === 'edit' && (
              <div style={{ gridColumn: '1 / -1' }}>
                <VinaImageUploader label={tt('org.f.logo', 'Logo đơn vị')} shape="rounded" value={form.v.logoUrl || ''} removable={true} uploadEndpoint="/api/v1/media/upload" useEdgeR2={false}
                  ownerType="org" ownerId={form.unit.id} onChange={(url) => setForm((f) => ({ ...f, v: { ...f.v, logoUrl: url || '' } }))} onRemove={load} />
              </div>
            )}
            {form.mode === 'add' && <div><label>{tt('org.f.code', 'Mã đơn vị')} *</label><input required value={form.v.code} onChange={setF('code')} /></div>}
            <div><label>{tt('org.f.name', 'Tên đơn vị')} *</label><input required value={form.v.name} onChange={setF('name')} /></div>
            <div><label>{tt('org.f.legal_name_full', 'Tên pháp nhân (đầy đủ)')}</label><input value={form.v.legalName || ''} onChange={setF('legalName')} placeholder={tt('org.f.legal_name_ph', 'Công ty Cổ phần...')} /></div>
            <div><label>{tt('org.f.short_name', 'Tên viết tắt')}</label><input value={form.v.shortName || ''} onChange={setF('shortName')} /></div>
            <div><label>{tt('org.f.org_type', 'Loại hình tổ chức')}</label>
              <select value={form.v.orgType || 'PhongBan'} onChange={setF('orgType')}>
                {Object.keys(ORG_TYPE_FB).map((k) => <option key={k} value={k}>{typeLbl(k)}</option>)}
              </select></div>
            <div><label>{tt('org.f.network', 'Mạng lưới tổ chức')}</label>
              <select value={form.v.networkId || ''} onChange={setF('networkId')}>
                <option value="">{tt('org.f.network_pick', '— Chọn mạng lưới —')}</option>
                {networks.map((n) => <option key={n.id} value={n.id}>{n.name} ({n.code})</option>)}
              </select></div>
            <div><label>{tt('org.f.tax_code', 'Mã số thuế (MST)')}</label><input value={form.v.taxCode || ''} onChange={setF('taxCode')} placeholder="010xxxxxxx" /></div>
            <div><label>{tt('org.f.representative', 'Người đại diện pháp luật')}</label><input value={form.v.representativeName || ''} onChange={setF('representativeName')} placeholder={tt('org.f.representative_ph', 'Họ tên đại diện PL')} /></div>
            <div><label>{tt('org.f.phone', 'Số điện thoại')}</label><input value={form.v.phone || ''} onChange={setF('phone')} placeholder="024 / 09xx..." /></div>
            <div><label>{tt('org.f.email', 'Email liên hệ')}</label><input type="email" value={form.v.email || ''} onChange={setF('email')} placeholder="contact@company.vn" /></div>
            <div><label>{tt('org.f.website', 'Website')}</label><input value={form.v.website || ''} onChange={setF('website')} placeholder="https://..." /></div>
            <div style={{ gridColumn: '1 / -1' }}><label>{tt('org.f.address', 'Địa chỉ trụ sở')}</label><input value={form.v.address || ''} onChange={setF('address')} placeholder={tt('org.f.address_ph', 'Số nhà, đường, phường/xã, tỉnh/thành phố')} /></div>
            <div><label>{tt('org.f.parent', 'Đơn vị cấp trên')}</label>
              <select value={form.v.parentId} onChange={setF('parentId')}>
                <option value="">{tt('org.f.parent_none', '— Không (đơn vị gốc) —')}</option>
                {parentOptions.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select></div>
            <div><label>{tt('org.f.classification', 'Phân loại')}</label>
              <select value={form.v.classification} onChange={setF('classification')}>
                <option value="STANDARD">{tt('org.f.cls_standard', 'Đơn vị thực tế')}</option><option value="FTE_PLAN">{tt('org.f.cls_plan', 'Cơ cấu kế hoạch')}</option>
              </select></div>
            <div><label>{tt('org.seats', 'Định biên')}</label><input type="number" min="0" value={form.v.seatCount} onChange={setF('seatCount')} /></div>
            <div><label>{tt('org.f.head', 'Trưởng đơn vị')}</label><input value={form.v.headName || ''} onChange={setF('headName')} /></div>
            <div><label>{tt('org.f.head_title', 'Chức danh')}</label><input value={form.v.headJobTitle || ''} onChange={setF('headJobTitle')} /></div>
            <div><label>{tt('org.f.head_state', 'Trạng thái trưởng đơn vị')}</label>
              <select value={form.v.headState} onChange={setF('headState')}>
                {Object.keys(HEAD_STATE_FB).map((k) => <option key={k} value={k}>{headLbl(k)}</option>)}
              </select></div>
            <div><label>{tt('org.f.cost_center', 'Mã trung tâm chi phí')}</label><input value={form.v.costCenterCode || ''} onChange={setF('costCenterCode')} /></div>
            <div><label>{tt('org.f.effective_date', 'Ngày hiệu lực')} *</label><input type="date" required value={form.v.effectiveDate} onChange={setF('effectiveDate')} /></div>
            <div><label>{tt('org.f.decision_no', 'Số quyết định')}</label><input value={form.v.decisionNo} onChange={setF('decisionNo')} placeholder={tt('org.f.decision_no_ph', 'QĐ-2026/...')} /></div>
            <div style={{ gridColumn: '1 / -1' }}><label>{tt('org.f.reason', 'Lý do thay đổi')}</label><input value={form.v.reason} onChange={setF('reason')} /></div>
            <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8 }}>
              <button className="btn" style={btnIcon} disabled={busy}>{busy ? <Loader2 size={18} aria-hidden="true" className="spin" /> : <Save size={18} aria-hidden="true" />}{busy ? tt('common.saving', 'Đang lưu...') : tt('org.save_history', 'Lưu & ghi lịch sử')}</button>
              <button type="button" className="btn gray" style={btnIcon} onClick={() => setForm(null)}><X size={18} aria-hidden="true" />{tt('common.cancel', 'Hủy')}</button>
            </div>
          </form>
        </Modal>
      )}

      {dissolve && (
        <Modal title={tt('org.dissolve_title', 'Giải thể đơn vị: {name}', { name: dissolve.unit.name })} onClose={() => setDissolve(null)}>
          <form onSubmit={submitDissolve}>
            <p className="oc-muted">{tt('org.dissolve_note', 'Thành viên của đơn vị sẽ được chuyển về trạng thái chưa gán đơn vị.')}</p>
            <label>{tt('org.dissolve_date', 'Ngày hiệu lực giải thể')} *</label><input type="date" required value={dissolve.v.effectiveDate} onChange={setD('effectiveDate')} />
            <label>{tt('org.f.decision_no', 'Số quyết định')}</label><input value={dissolve.v.decisionNo} onChange={setD('decisionNo')} />
            <label>{tt('org.dissolve_reason', 'Lý do')}</label><input value={dissolve.v.reason} onChange={setD('reason')} />
            <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
              <button className="btn danger" style={btnIcon} disabled={busy}><Trash2 size={18} aria-hidden="true" />{tt('org.dissolve_confirm', 'Xác nhận giải thể')}</button>
              <button type="button" className="btn gray" style={btnIcon} onClick={() => setDissolve(null)}><X size={18} aria-hidden="true" />{tt('common.cancel', 'Hủy')}</button>
            </div>
          </form>
        </Modal>
      )}

      {hist && (
        <Drawer title={tt('org.hist_title', 'Lịch sử thay đổi: {name}', { name: hist.unit.name })} onClose={() => setHist(null)}>
          {hist.rows.length === 0 && <div className="oc-muted">{tt('org.hist_empty', 'Chưa có lịch sử.')}</div>}
          <ol className="oc-timeline">
            {hist.rows.map((h) => (
              <li key={h.id}>
                <div><span className="badge primary">v{h.versionNo}</span> <strong>{changeLbl(h.changeType)}</strong></div>
                <div className="oc-muted" style={{ fontSize: 12 }}>
                  {tt('org.hist_effective', 'Hiệu lực')} {h.effectiveDate?.slice(0, 10)}{h.expireDate ? ` → ${h.expireDate.slice(0, 10)}` : ` → ${tt('org.hist_current', 'hiện tại')}`}
                  {h.decisionNo ? ` · ${h.decisionNo}` : ''} · {h.changedBy || '—'}
                </div>
                {h.reason && <div style={{ fontSize: 13 }}>{tt('org.hist_reason', 'Lý do')}: {h.reason}</div>}
                {h.diffSummary && (
                  <table className="oc-diff"><thead><tr><th>{tt('org.diff_field', 'Trường')}</th><th>{tt('org.diff_before', 'Trước')}</th><th>{tt('org.diff_after', 'Sau')}</th></tr></thead><tbody>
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
        <Drawer title={tt('org.users_title', 'User đơn vị: {name}', { name: uf.name })} onClose={() => setUsersFor(null)}>
          <div className="oc-muted" style={{ marginBottom: 8 }}>{tt('org.seats', 'Định biên')} {uf.members.length} / {uf.seatCount}</div>
          {uf.members.map((m) => (
            <div key={m.id} className="oc-user-row">
              <span className="oc-avatar sm">{initials(m.fullName)}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Link to={`/users/${m.id}`} style={{ fontWeight: 600 }}>{m.fullName}</Link>
                <div className="oc-muted" style={{ fontSize: 12 }}>{m.jobTitle || m.email}{m.employeeCode ? ` · ${m.employeeCode}` : ''}</div>
              </div>
              {isAdmin && <button type="button" className="btn gray sm" style={btnIcon} disabled={busy} onClick={() => run(() => api.assignOrgUsers(uf.id, { remove: [m.id] }), tt('org.msg_user_removed', 'Đã gỡ user khỏi đơn vị.'))}><UserMinus size={18} aria-hidden="true" />{tt('org.remove', 'Gỡ')}</button>}
            </div>
          ))}
          {uf.members.length === 0 && <div className="oc-muted">{tt('org.users_empty', 'Đơn vị chưa có thành viên.')}</div>}
          {isAdmin && uf.lifecycleState !== 'Dissolved' && (
            <div className="row" style={{ marginTop: 14, gap: 8 }}>
              <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label={tt('org.pick_user_aria', 'Chọn user để gán')}>
                <option value="">{tt('org.pick_user', '— Gán / điều chuyển user về đơn vị này —')}</option>
                {data.unassigned.map((u) => <option key={u.id} value={u.id}>{u.fullName} ({u.email})</option>)}
                {data.units.filter((x) => x.id !== uf.id).flatMap((x) => x.members.map((m) => (
                  <option key={m.id} value={m.id}>{m.fullName} — {tt('org.from', 'từ')} {x.name}</option>
                )))}
              </select>
              <button type="button" className="btn sm" style={{ flex: 'none', ...btnIcon }} disabled={!pick || busy}
                onClick={async () => { if (await run(() => api.assignOrgUsers(uf.id, { add: [pick] }), tt('org.msg_user_assigned', 'Đã gán user vào đơn vị.'))) setPick('') }}><UserPlus size={18} aria-hidden="true" />{tt('org.assign', 'Gán')}</button>
            </div>
          )}
        </Drawer>
      )}
    </div>
  )
}
