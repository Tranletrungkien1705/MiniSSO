import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Building2, ChevronLeft, ChevronRight, Copy, Eye, FilePenLine, Globe2, History, Layers, Loader2, MoreVertical, Minus, Network, Plus, Printer, RotateCcw, Save, Search, SlidersHorizontal, Trash2, UserMinus, UserPlus, Users, X } from 'lucide-react'
import { api } from '../api'
import { Flash, Modal } from '../components/Ui'
import SsoLoadingStage from '../components/SsoLoadingStage.jsx'
import './orgChartWorkspace.css'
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
const ORG_COMPACT_FILTER_QUERY = '(max-width: 900px)'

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

const EMPTY_CHART = { units: [], unassigned: [] }
// A draft owns one opening, not merely the query. Captured events and deferred
// completions may never edit or close a later draft, even in the same view.
const draftOwned = (owner, token, params) => !!token && owner.current === token && token.params === params
function bindDraft(owner, token, params, currentParams, lifetime, sequence, setState) {
  return (next) => {
    if (!lifetime.current || owner.current !== token) return
    if (typeof next === 'function') {
      if (!token) return
      setState((previous) => lifetime.current && owner.current === token && previous?.token === token && previous.value != null ? { token, value: next(previous.value) } : previous)
    } else if (next == null) {
      owner.current = null
      setState(null)
    } else if (currentParams.current === params) {
      const opening = { params, id: ++sequence.current }
      owner.current = opening
      setState({ token: opening, value: next })
    }
  }
}
const bindDraftValue = (owner, token, params, currentParams, lifetime, apply) => (next) => {
  if (lifetime.current && currentParams.current === params && owner.current === token) apply(next)
}
const EMPTY_SUMMARY = { networkCount: '—', legalOrgCount: '—', departmentCount: '—', visibleUnitCount: '—', assignedUserCount: '—' }
const validId = (v) => typeof v === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v) && v !== '00000000-0000-0000-0000-000000000000'
const count = (v) => Number.isSafeInteger(v) && v >= 0
const text = (v) => typeof v === 'string'
const sameId = (a, b) => a == null && b == null || validId(a) && validId(b) && a.toLowerCase() === b.toLowerCase()
const unique = (rows) => new Set(rows.map((r) => r.id.toLowerCase())).size === rows.length
const readOptions = (signal) => ({ method: 'GET', cache: 'no-store', redirect: 'error', signal, _vcRefreshRetried: true })
function orgActorKey(user) {
  if (!validId(user?.id) || !text(user.email) || !user.email.trim() || (user.sessionId != null && !validId(user.sessionId))) return null
  const roles = Array.isArray(user.roles) ? [...new Set(user.roles.filter(text).map((r) => r.trim()).filter(Boolean))].sort() : []
  return JSON.stringify([user.id.toLowerCase(), user.tenant ?? null, user.sessionId?.toLowerCase() ?? null, roles, user.email, !!user.pendingAccess])
}
function validUnit(u) {
  return !!u && validId(u.id) && text(u.name) && text(u.code) && text(u.classification) && text(u.lifecycleState) && count(u.orgLevel) && count(u.seatCount) &&
    (u.parentId == null || validId(u.parentId)) && (u.networkId == null || validId(u.networkId))
}
function validPerson(u) { return !!u && validId(u.id) && text(u.fullName) && text(u.email) }
function validHistory(rows, unitId) { return validId(unitId) && Array.isArray(rows) && rows.every((h) => h && validId(h.id) && sameId(h.orgUnitId, unitId) && count(h.versionNo) && text(h.changeType) && text(h.effectiveDate) && (h.expireDate == null || text(h.expireDate)) && (h.diffSummary == null || text(h.diffSummary))) && unique(rows) }
function validCatalog(rows, kind) {
  return Array.isArray(rows) && rows.every((u) => kind === 'networks'
    ? !!u && validId(u.id) && text(u.name) && text(u.code) && [u.orgCount, u.legalOrgCount, u.departmentCount].every(count)
    : validUnit(u)) && unique(rows)
}
function validChart(d, p) {
  if (!d || d.asOfDate !== p.asOfDate || !sameId(d.networkId, p.networkId ?? null) || d.includeDepartments !== p.includeDepartments ||
      !Array.isArray(d.units) || !Array.isArray(d.unassigned) || !d.summary ||
      !Object.keys(EMPTY_SUMMARY).every((k) => count(d.summary[k]))) return false
  if (!d.units.every((u) => validUnit(u) && count(u.versionNo) && typeof u.isDepartment === 'boolean' && Array.isArray(u.members) &&
    u.members.every(validPerson) && unique(u.members) && (p.includeDepartments || !u.isDepartment) &&
    (p.includePlanned || u.classification !== 'FTE_PLAN') && (p.includeDissolved || u.lifecycleState !== 'Dissolved') &&
    (!p.networkId || sameId(u.networkId, p.networkId))) || !unique(d.units) || !d.unassigned.every(validPerson) || !unique(d.unassigned)) return false
  const memberIds = d.units.flatMap((u) => u.members.map((m) => m.id.toLowerCase()))
  const assigned = new Set(memberIds)
  if (assigned.size !== memberIds.length || d.unassigned.some((u) => assigned.has(u.id.toLowerCase()))) return false
  if (d.summary.visibleUnitCount !== d.units.length ||
      d.summary.legalOrgCount !== d.units.filter((u) => !u.isDepartment).length ||
      (p.includeDepartments && d.summary.departmentCount !== d.units.filter((u) => u.isDepartment).length) ||
      d.summary.assignedUserCount !== assigned.size) return false
  const byId = new Map(d.units.map((u) => [u.id.toLowerCase(), u]))
  for (const u of d.units) {
    const seen = new Set([u.id.toLowerCase()])
    let parent = u.parentId?.toLowerCase()
    while (parent && byId.has(parent)) { if (seen.has(parent)) return false; seen.add(parent); parent = byId.get(parent).parentId?.toLowerCase() }
  }
  return true
}
function readError(e) { return { phase: 'error', status: Number.isInteger(e?.status) ? e.status : null } }
function useOrgChartFeedback() {
  const ref = useRef(null)
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const media = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)')
    const html = document.documentElement
    const enabled = () => media.matches && !document.hidden && html.dataset.vm !== 'off' && html.dataset.vcMicro !== 'off' && !html.hasAttribute('data-vm-lite')
    let frame = 0, target = null, x = 0, y = 0
    const clear = () => {
      if (frame) cancelAnimationFrame(frame)
      frame = 0
      target?.style.removeProperty('--oc-px')
      target?.style.removeProperty('--oc-py')
      target = null
    }
    function move(event) {
      if (!enabled() || event.pointerType === 'touch') { clear(); return }
      const next = event.target.closest?.('.oc-toolbar button,.oc-net-tab,.oc-view-btn,.oc-tree-item,.oc-dots,.oc-presence,.oc-jump-chart,.oc-filter-toggle')
      if (!next || !root.contains(next) || next.disabled) { clear(); return }
      if (target !== next) { clear(); target = next }
      x = event.clientX; y = event.clientY
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        if (!enabled() || !target?.isConnected) { clear(); return }
        const box = target.getBoundingClientRect()
        target.style.setProperty('--oc-px', (x - box.left) + 'px')
        target.style.setProperty('--oc-py', (y - box.top) + 'px')
      })
    }
    const policy = new MutationObserver(clear)
    policy.observe(html, { attributes: true, attributeFilter: ['data-vm', 'data-vc-micro', 'data-vm-lite'] })
    root.addEventListener('pointermove', move, { passive: true })
    root.addEventListener('pointerleave', clear)
    document.addEventListener('visibilitychange', clear)
    if (media.addEventListener) media.addEventListener('change', clear)
    else media.addListener?.(clear)
    return () => { policy.disconnect(); root.removeEventListener('pointermove', move); root.removeEventListener('pointerleave', clear); document.removeEventListener('visibilitychange', clear); if (media.removeEventListener) media.removeEventListener('change', clear); else media.removeListener?.(clear); clear() }
  }, [])
  return ref
}
export default function OrgChartFlexPage({ authUser }) {
  const tt = useTt()
  const actor = orgActorKey(authUser)
  if (!actor) return <section className="oc-workspace oc-page"><div className="oc-read-error" role="alert">{tt('org.unknown_actor', 'Không xác định được phiên xem sơ đồ tổ chức.')}</div></section>
  return <OrgChartWorkspace key={actor} authUser={authUser} />
}
function OrgChartWorkspace({ authUser }) {
  const tt = useTt()
  const { lang } = useVinaI18n()
  const localText = (vi, en) => String(lang).toLowerCase().startsWith('vi') ? vi : en
  const workspaceRef = useOrgChartFeedback()
  const navigate = useNavigate()
  const isAdmin = !!authUser?.roles?.some((r) => r === 'Admin' || r === 'SuperAdmin')
  const [asOf, setAsOf] = useState(today())
  const [planned, setPlanned] = useState(true)
  const [dissolvedOn, setDissolvedOn] = useState(true)
  const [selectedNetworkId, setSelectedNetworkIdState] = useState('')
  const [showDepartments, setShowDepartments] = useState(false)
  const [chartRequest, setChartRequest] = useState({ phase: 'loading' })
  const [catalog, setCatalog] = useState({ networks: { phase: 'loading' }, units: { phase: 'loading' } })
  const [msg, setMsg] = useState(null)
  const [zoom, setZoom] = useState(100)
  const [compactFilters, setCompactFilters] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(ORG_COMPACT_FILTER_QUERY).matches === true)
  const [leftPreference, setLeftOpen] = useState(null)
  const leftOpen = leftPreference ?? !compactFilters
  const [search, setSearch] = useState('')
  const [hl, setHl] = useState(null)
  const [menuId, setMenuId] = useState(null)
  const [formDraft, setFormState] = useState(null)       // { mode: 'add'|'edit', unit }
  const [networkDraft, setNetFormState] = useState(null)
  const [dissolveDraft, setDissolveState] = useState(null)
  const [historyRequest, setHist] = useState(null)       // { unit, rows, params }
  const [usersDraft, setUsersForState] = useState(null)
  const [pick, setPickState] = useState('')
  const [busy, setBusy] = useState(false)
  const params = useMemo(() => ({ asOfDate: asOf, includePlanned: planned, includeDissolved: dissolvedOn, networkId: selectedNetworkId || undefined, includeDepartments: showDepartments }), [asOf, planned, dissolvedOn, selectedNetworkId, showDepartments])
  const currentParams = useRef(params)
  currentParams.current = params
  const formOwner = useRef(null), networkOwner = useRef(null), dissolveOwner = useRef(null), usersOwner = useRef(null), writeLock = useRef(false), draftSequence = useRef(0)
  const lifetime = useRef(false), chartRef = useRef(null), catalogRef = useRef(null), historyRef = useRef(null), timerRef = useRef(null), canvasRef = useRef(null)
  const filterPanelRef = useRef(null)
  const form = formDraft?.value ?? null, netForm = networkDraft?.value ?? null, dissolve = dissolveDraft?.value ?? null, usersFor = usersDraft?.value ?? null
  const formToken = formDraft?.token ?? null, networkToken = networkDraft?.token ?? null, dissolveToken = dissolveDraft?.token ?? null, usersToken = usersDraft?.token ?? null
  const setForm = bindDraft(formOwner, formToken, params, currentParams, lifetime, draftSequence, setFormState)
  const setNetForm = bindDraft(networkOwner, networkToken, params, currentParams, lifetime, draftSequence, setNetFormState)
  const setDissolve = bindDraft(dissolveOwner, dissolveToken, params, currentParams, lifetime, draftSequence, setDissolveState)
  const setUsersFor = bindDraft(usersOwner, usersToken, params, currentParams, lifetime, draftSequence, setUsersForState)
  // Native submit continuations keep their original bodies, but cannot clear
  // a later drawer's selection or switch the filter for a detached network draft.
  const setPick = bindDraftValue(usersOwner, usersToken, params, currentParams, lifetime, setPickState)
  const setSelectedNetworkId = bindDraftValue(networkOwner, networkToken, params, currentParams, lifetime, setSelectedNetworkIdState)
  const chartView = chartRequest.params === params && chartRequest.request === chartRef.current ? chartRequest : { phase: 'loading' }
  const chartReady = chartView.phase === 'ready'
  const data = chartReady ? chartView.data : EMPTY_CHART
  const catalogCurrent = catalog.controller === catalogRef.current
  const networks = catalogCurrent && catalog.networks.phase === 'ready' ? catalog.networks.data : []
  const allUnits = catalogCurrent && catalog.units.phase === 'ready' ? catalog.units.data : []
  const catalogReady = catalogCurrent && catalog.networks.phase === 'ready' && catalog.units.phase === 'ready'
  const hist = historyRequest?.params === params && chartReady ? historyRequest : null
  useEffect(() => {
    lifetime.current = true
    return () => { lifetime.current = false; clearTimeout(timerRef.current); chartRef.current?.controller.abort(); catalogRef.current?.abort(); historyRef.current?.abort() }
  }, [])
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const media = window.matchMedia(ORG_COMPACT_FILTER_QUERY)
    const sync = () => {
      // Resize must not hide the field the user is currently editing.
      if (media.matches && filterPanelRef.current?.contains(document.activeElement)) setLeftOpen(v => v ?? true)
      setCompactFilters(media.matches)
    }
    sync()
    if (media.addEventListener) media.addEventListener('change', sync)
    else media.addListener?.(sync)
    return () => {
      if (media.removeEventListener) media.removeEventListener('change', sync)
      else media.removeListener?.(sync)
    }
  }, [])

  const typeLbl = (k) => tt(`org.type.${k}`, ORG_TYPE_FB[k] || k)
  const headLbl = (k) => tt(`org.head_state.${k}`, HEAD_STATE_FB[k] || k)
  const changeLbl = (k) => tt(`org.change.${k}`, CHANGE_TYPE_FB[k] || k)

  const loadNetworksAndAllUnits = useCallback(() => {
    if (!lifetime.current) return
    catalogRef.current?.abort()
    const controller = new AbortController()
    catalogRef.current = controller
    setCatalog({ controller, networks: { phase: 'loading' }, units: { phase: 'loading' } })
    const publish = (kind, next) => {
      if (lifetime.current && catalogRef.current === controller && !controller.signal.aborted) setCatalog((previous) => ({ ...previous, [kind]: next }))
    }
    const read = (kind, request) => request.then((r) => publish(kind, validCatalog(r?.data, kind) ? { phase: 'ready', data: r.data } : { phase: 'error' }))
      .catch((e) => publish(kind, readError(e)))
    read('networks', api.networks(readOptions(controller.signal)))
    read('units', api.orgUnits(undefined, readOptions(controller.signal)))
  }, [])
  useEffect(() => { loadNetworksAndAllUnits() }, [loadNetworksAndAllUnits])

  const load = useCallback(async () => {
    if (!lifetime.current) return
    clearTimeout(timerRef.current)
    chartRef.current?.controller.abort()
    historyRef.current?.abort()
    setHist(null)
    setMenuId(null)
    const p = currentParams.current, controller = new AbortController(), request = { params: p, controller }
    chartRef.current = request
    const publish = (next) => {
      if (lifetime.current && chartRef.current === request && currentParams.current === p && !controller.signal.aborted) setChartRequest({ params: p, request, ...next })
    }
    setChartRequest({ params: p, request, phase: 'loading' })
    try {
      const { data: d } = await api.orgChart(p, readOptions(controller.signal))
      publish(validChart(d, p) ? { phase: 'ready', data: d } : { phase: 'error' })
    } catch (e) { publish(readError(e)) }
  }, [])
  useEffect(() => {
    setMenuId(null)
    setHl(null)
    setHist(null)
    const timer = setTimeout(load, 150)
    timerRef.current = timer
    return () => { clearTimeout(timer); if (chartRef.current?.params === params) chartRef.current.controller.abort(); historyRef.current?.abort() }
  }, [load, params])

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
    const canvas = canvasRef.current, target = document.getElementById('oc-' + id)
    if (!chartReady || !canvas || !target || !canvas.contains(target)) return
    setHl(id)
    const outer = canvas.getBoundingClientRect(), inner = target.getBoundingClientRect()
    const root = document.documentElement
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches || root.dataset.vm === 'off' || root.dataset.vcMicro === 'off' || root.hasAttribute('data-vm-lite')
    canvas.scrollTo({ left: Math.max(0, canvas.scrollLeft + inner.left - outer.left - (canvas.clientWidth - inner.width) / 2), top: Math.max(0, canvas.scrollTop + inner.top - outer.top - (canvas.clientHeight - inner.height) / 2), behavior: still ? 'auto' : 'smooth' })
  }

  const goToChart = () => {
    const canvas = canvasRef.current
    if (!canvas?.isConnected) return
    const root = document.documentElement
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches || root.dataset.vm === 'off' || root.dataset.vcMicro === 'off' || root.hasAttribute('data-vm-lite')
    canvas.focus({ preventScroll: true })
    canvas.scrollIntoView({ block: 'center', inline: 'nearest', behavior: still ? 'auto' : 'smooth' })
  }

  const run = async (fn, okText) => {
    setBusy(true)
    try { await fn(); setMsg({ ok: true, text: okText }); await load(); loadNetworksAndAllUnits(); return true }
    catch (e) { setMsg({ ok: false, text: e.message }); return false }
    finally { setBusy(false) }
  }

  const onMenu = async (act, node) => {
    setMenuId(null)
    if (!lifetime.current || !chartReady || currentParams.current !== params || chartRef.current !== chartView.request || !data.units.some((u) => sameId(u.id, node.id))) return
    if (act === 'detail') navigate(`/org-chart/units/${node.id}`)
    else if (act === 'copy') { navigator.clipboard?.writeText(node.code); setMsg({ ok: true, text: tt('org.copied', 'Đã sao chép mã {code}', { code: node.code }) }) }
    else if (act === 'history') {
      historyRef.current?.abort()
      const controller = new AbortController(), p = params
      historyRef.current = controller
      const current = () => lifetime.current && historyRef.current === controller && currentParams.current === p && !controller.signal.aborted
      setHist({ unit: node, params: p, phase: 'loading' })
      try {
        const { data: rows } = await api.orgHistory(node.id, readOptions(controller.signal))
        if (current()) {
          setHist(validHistory(rows, node.id) ? { unit: node, rows, params: p, phase: 'ready' } : { unit: node, params: p, phase: 'error' })
        }
      } catch (e) { if (current()) setHist({ unit: node, params: p, ...readError(e) }) }
    }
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
  const uf = usersFor && draftOwned(usersOwner, usersToken, params) ? data.units.find((u) => u.id === usersFor) : null
  const parentPool = catalog.units.phase === 'ready' && allUnits.length > 0 ? allUnits : data.units
  const parentOptions = parentPool.filter((u) => u.lifecycleState !== 'Dissolved' && u.id !== form?.unit?.id)
  const offset = dayDiff(asOf)
  const summary = chartReady ? data.summary : EMPTY_SUMMARY
  const totalAllLegal = catalog.networks.phase === 'ready' ? networks.reduce((s, n) => s + n.legalOrgCount, 0) : '—'
  const totalAllUnits = catalog.networks.phase === 'ready' ? networks.reduce((s, n) => s + n.orgCount, 0) : '—'
  const networkCount = catalog.networks.phase === 'ready' ? networks.length : '—'
  const activeNetwork = networks.find((n) => n.id === selectedNetworkId)
  const currentWriteView = () => isAdmin && !busy && lifetime.current && currentParams.current === params && chartReady &&
    chartRef.current === chartView.request && !chartView.request.controller.signal.aborted
  const currentTarget = (node) => node && data.units.find((u) => sameId(u.id, node.id) && u.versionNo === node.versionNo && u.lifecycleState !== 'Dissolved')
  const catalogVerified = () => catalogReady && catalogRef.current === catalog.controller && !catalog.controller.signal.aborted
  const canEditTarget = () => currentWriteView() && draftOwned(formOwner, formToken, params) && form?.mode === 'edit' && catalogVerified() && !!currentTarget(form.unit)
  const canForm = () => currentWriteView() && draftOwned(formOwner, formToken, params) && !!form && catalogVerified() &&
    (form.mode === 'add' || canEditTarget()) &&
    (!form.v.parentId || parentOptions.some((u) => sameId(u.id, form.v.parentId))) &&
    (!form.v.networkId || networks.some((u) => sameId(u.id, form.v.networkId)))
  const canNetwork = () => currentWriteView() && draftOwned(networkOwner, networkToken, params) && !!netForm
  const canDissolve = () => currentWriteView() && draftOwned(dissolveOwner, dissolveToken, params) && !!currentTarget(dissolve?.unit)
  const canRemoveMember = (id) => currentWriteView() && draftOwned(usersOwner, usersToken, params) && !!uf && uf.members.some((m) => sameId(m.id, id))
  const canAssignMember = (id) => currentWriteView() && draftOwned(usersOwner, usersToken, params) && !!uf && uf.lifecycleState !== 'Dissolved' && validId(id) &&
    !uf.members.some((m) => sameId(m.id, id)) &&
    (data.unassigned.some((u) => sameId(u.id, id)) || data.units.some((u) => u.id !== uf.id && u.members.some((m) => sameId(m.id, id))))
  const guardedWrite = (allowed, action) => async (e) => {
    if (writeLock.current || !allowed()) { e.preventDefault(); return }
    writeLock.current = true
    try { return await action(e) } finally { writeLock.current = false }
  }
  const guardedImageChange = (apply) => (url) => { if (!writeLock.current && canEditTarget()) apply(url) }
  const guardedImageRemove = (reload) => () => {
    if (writeLock.current || !canEditTarget()) return
    // Native uploader calls onRemove then onChange('') synchronously. Defer
    // the read invalidation until the current draft receives its blank value.
    return Promise.resolve().then(() => { if (!writeLock.current && canEditTarget()) return reload() })
  }
  const writeHold = () => <p className="oc-catalog-state" role="status" style={{ gridColumn: '1 / -1' }}>{tt('org.write_scope_held', 'Dữ liệu hoặc bộ lọc chưa xác minh được mục đang chọn. Giữ bản nháp, chưa gửi thay đổi.')}</p>
  return (
    <div className="oc-page oc-workspace" ref={workspaceRef} data-no-row-detail="true" data-chart-phase={chartView.phase}>
      <div className="row" style={{ marginBottom: 10, alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <h1 style={{ margin: 0, fontSize: 20, display: 'flex', alignItems: 'center', gap: 10 }}>
            <Network size={20} strokeWidth={2} aria-hidden="true" style={{ color: '#04654c' }} />{tt('org.title', 'Sơ đồ Tổ chức & Đa Mạng lưới')}
          </h1>
          <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
            {tt('org.subtitle', 'Quản lý đa mạng lưới tổ chức, phân tách Pháp nhân với Khối / Phòng ban nội bộ & lịch sử cơ cấu.')}
          </div>
          {compactFilters && <button type="button" className="btn ghost sm oc-jump-chart" aria-controls="oc-chart-canvas" onClick={goToChart}><Network size={18} aria-hidden="true" />{tt('org.jump_chart', localText('Đến sơ đồ', 'Go to chart'))}</button>}
        </div>
        <div className="oc-toolbar">
          {isAdmin && <button type="button" className="btn ghost sm" style={btnIcon} onClick={() => setNetForm({ ...EMPTY_NET })}><Globe2 size={16} aria-hidden="true" />{tt('org.add_network', 'Thêm Mạng lưới')}</button>}
          {isAdmin && <button type="button" className="btn sm" style={btnIcon} disabled={!catalogReady || !chartReady} onClick={() => setForm({ mode: 'add', v: { ...EMPTY, networkId: selectedNetworkId || networks[0]?.id || '', orgType: showDepartments ? 'PhongBan' : 'CongTyCon' } })}><Plus size={18} aria-hidden="true" />{tt('org.add_unit', 'Thêm đơn vị')}</button>}
          <button type="button" className="btn gray sm" style={btnIcon} onClick={() => setZoom((z) => Math.max(40, z - 10))} aria-label={tt('org.zoom_out', 'Thu nhỏ')}><Minus size={18} /></button>
          <button type="button" className="btn gray sm" style={btnIcon} onClick={() => setZoom(100)} title={tt('org.reset', 'Đặt lại')}><RotateCcw size={18} aria-hidden="true" />{zoom}%</button>
          <button type="button" className="btn gray sm" style={btnIcon} onClick={() => setZoom((z) => Math.min(150, z + 10))} aria-label={tt('org.zoom_in', 'Phóng to')}><Plus size={18} /></button>
          <button type="button" className="btn gray sm" style={btnIcon} disabled={!chartReady} onClick={() => window.print()}><Printer size={18} aria-hidden="true" />{tt('org.print', 'In sơ đồ')}</button>
        </div>
      </div>

      {/* Summary Badges */}
      <div className="oc-summary">
        <span className="oc-stat-pill"><Globe2 size={14} style={{ color: '#04654c' }} />Mạng lưới: <strong>{summary.networkCount}</strong></span>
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
              onClick={() => setSelectedNetworkIdState('')}
            >
              <Globe2 size={14} aria-hidden="true" />
              <span>{tt('org.all_networks', 'Tất cả Mạng lưới ({n})', { n: networkCount })}</span>
              <span className="oc-cnt">{showDepartments ? totalAllUnits : totalAllLegal}</span>
            </button>
            {networks.map((n) => {
              const cnt = showDepartments ? n.orgCount : n.legalOrgCount
              return (
                <button
                  key={n.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedNetworkId === n.id}
                  className={`oc-net-tab${selectedNetworkId === n.id ? ' active' : ''}`}
                  onClick={() => setSelectedNetworkIdState(n.id)}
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
              aria-pressed={!showDepartments}
              onClick={() => setShowDepartments(false)}
            >
              <Building2 size={14} aria-hidden="true" />
              <span>{tt('org.view_legal_only', 'Chỉ Tổ chức & Pháp nhân ({n})', { n: summary.legalOrgCount })}</span>
            </button>
            <button
              type="button"
              className={`oc-view-btn${showDepartments ? ' active' : ''}`}
              aria-pressed={showDepartments}
              onClick={() => setShowDepartments(true)}
            >
              <Layers size={14} aria-hidden="true" />
              <span>{tt('org.view_all_with_depts', 'Hiện cả Khối & Phòng ban nội bộ (+{n})', { n: summary.departmentCount })}</span>
            </button>
          </div>
        </div>

        <div className="oc-mode-hint">
          {!chartReady ? <span>{chartView.phase === 'loading' ? tt('org.loading_chart', 'Đang tải sơ đồ...') : tt('org.chart_unavailable', 'Chưa xác minh được sơ đồ theo bộ lọc này.')}</span> : <span>
            {activeNetwork
              ? <>Đang xem mạng lưới <strong>{activeNetwork.name}</strong> (<span className="mono">{activeNetwork.code}</span>){activeNetwork.description ? ` — ${activeNetwork.description}` : ''}.{' '}</>
              : selectedNetworkId ? <>{tt('org.network_selected_unknown', 'Mạng lưới đã chọn chưa xác minh được từ danh mục.')} </> : <>Đang xem toàn bộ <strong>{networkCount} mạng lưới</strong> trong hệ sinh thái.{' '}</>}
            {!showDepartments
              ? <>Đang lọc <strong>Chỉ Tổ chức &amp; Pháp nhân</strong> (Công ty mẹ, Công ty con, Chi nhánh, Đại lý); đã ẩn <strong>{summary.departmentCount}</strong> Khối &amp; Phòng ban nội bộ.</>
              : <>Đang hiển thị đầy đủ cả <strong>{summary.legalOrgCount}</strong> Tổ chức/Pháp nhân và <strong>{summary.departmentCount}</strong> Khối &amp; Phòng ban nội bộ.</>}
          </span>}
          {chartReady && !showDepartments && summary.departmentCount > 0 && (
            <button type="button" className="btn gray sm" style={{ flex: 'none' }} onClick={() => setShowDepartments(true)}>
              Hiện cả Khối &amp; Phòng ban nội bộ (+{summary.departmentCount})
            </button>
          )}
        </div>
      </div>

      {!catalogReady && <div className="oc-catalog-state" role="status">
        {catalog.networks.phase === 'error' || catalog.units.phase === 'error' ? <>{tt('org.catalog_unavailable', 'Danh mục mạng lưới hoặc đơn vị chưa đọc được.')} <button type="button" className="btn gray sm" onClick={loadNetworksAndAllUnits}>{tt('portal.catalog_retry', 'Thử lại')}</button></> : tt('org.catalog_loading', 'Đang tải danh mục mạng lưới và đơn vị…')}
      </div>}
      <Flash msg={msg} />
      <div className={`oc-layout${leftOpen ? '' : ' left-closed'}`}>
        {compactFilters && <div className="oc-filter-dock">
          <button type="button" className="btn gray sm oc-filter-toggle" aria-expanded={leftOpen} aria-controls="oc-filter-panel" onClick={() => setLeftOpen(!leftOpen)}>
            <SlidersHorizontal size={18} aria-hidden="true" />{tt('org.filters', 'Bộ lọc')}<ChevronRight size={18} className="oc-filter-caret" aria-hidden="true" />
          </button>
          <div className="oc-filter-summary" role="group" aria-label={localText('Bộ lọc đang chọn', 'Selected filters')}>
            <time dateTime={asOf}>{asOf}</time>
            <span>{selectedNetworkId ? (activeNetwork?.name ?? localText('Mạng lưới đã chọn', 'Selected network')) : localText('Tất cả mạng lưới', 'All networks')}</span>
            <span>{showDepartments ? localText('Có phòng ban', 'Departments included') : localText('Chỉ pháp nhân', 'Legal entities only')}</span>
            <span>{planned ? localText('Có kế hoạch', 'Planned included') : localText('Ẩn kế hoạch', 'Planned hidden')}</span>
            <span>{dissolvedOn ? localText('Có đơn vị giải thể', 'Dissolved included') : localText('Ẩn đơn vị giải thể', 'Dissolved hidden')}</span>
            {search.trim() && <span>{localText('Có lọc tên/mã', 'Name/code filter active')}</span>}
          </div>
        </div>}
        <aside className="oc-left card" id="oc-filter-panel" ref={filterPanelRef}>
          {!compactFilters && <div className="row" style={{ alignItems: 'center' }}>
            <strong style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8 }}><SlidersHorizontal size={18} aria-hidden="true" />{tt('org.filters', 'Bộ lọc')}</strong>
            <button type="button" className="btn gray sm" style={{ flex: 'none' }} onClick={() => setLeftOpen(false)} aria-expanded={true} aria-controls="oc-filter-panel" aria-label={tt('org.collapse', 'Thu gọn')}><ChevronLeft size={18} /></button>
          </div>}
          <label>{tt('org.f.network', 'Mạng lưới tổ chức')}</label>
          <select value={selectedNetworkId} onChange={(e) => setSelectedNetworkIdState(e.target.value)} aria-label="Lọc theo mạng lưới">
            <option value="">Tất cả Mạng lưới ({networkCount})</option>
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
              <button type="button" key={u.id} className={`oc-tree-item${hl === u.id ? ' on' : ''}`} aria-pressed={hl === u.id} style={{ paddingLeft: 8 + (u.orgLevel - 1) * 14 }} onClick={() => focus(u.id)} onDoubleClick={() => navigate(`/org-chart/units/${u.id}`)}>
                {u.name} <span className="oc-muted">{u.code}</span>
              </button>
            ))}
            {chartReady && matches.length === 0 && <div className="oc-muted">{tt('org.no_match', 'Không có đơn vị phù hợp.')}</div>}
          </div>
        </aside>
        <section className="oc-right card" aria-busy={chartView.phase === 'loading'}>
          {!compactFilters && !leftOpen && <button type="button" className="btn gray sm" style={btnIcon} aria-expanded={false} aria-controls="oc-filter-panel" onClick={() => setLeftOpen(true)}><ChevronRight size={18} aria-hidden="true" />{tt('org.filters', 'Bộ lọc')}</button>}
          <div className="oc-canvas" id="oc-chart-canvas" ref={canvasRef} tabIndex={0} role="region" aria-label={tt('org.title', 'Sơ đồ tổ chức')}>
          {chartView.phase === 'loading' ? <SsoLoadingStage scene="workspace" label={tt('org.loading_chart', 'Đang tải sơ đồ...')} />
          : chartView.phase === 'error' ? <div className="oc-read-error" role="alert"><strong>{chartView.status === 401 ? tt('org.session_required', 'Phiên xem sơ đồ không còn hiệu lực.') : tt('org.chart_unavailable', 'Chưa xác minh được sơ đồ theo bộ lọc này.')}</strong><button type="button" className="btn gray sm" onClick={load}>{tt('portal.catalog_retry', 'Thử lại')}</button></div>
          : roots.length === 0 ? <div className="oc-empty-chart" role="status">{tt('org.no_units_at', 'Không có đơn vị nào tại ngày {date}.', { date: asOf })}</div>
          : <div className="oc-zoom" style={{ '--oc-zoom': zoom / 100 }}>
              <div className="oc-children root">
                {roots.map((r) => (
                  <div key={r.id} className="oc-child">
                    <OrgCard node={r} isAdmin={isAdmin} hl={hl} onMenu={onMenu} menuId={menuId} setMenuId={setMenuId} />
                  </div>
                ))}
              </div>
            </div>}
          </div>
        </section>
      </div>

      {netForm && (
        <Modal title="Thêm Mạng lưới Tổ chức mới" onClose={() => setNetForm(null)}>
          <form onSubmit={guardedWrite(canNetwork, submitNetwork)} className="oc-form">
            {!busy && !canNetwork() && writeHold()}
            <div><label>Mã mạng lưới *</label><input required value={netForm.code} onChange={(e) => setNetForm((p) => ({ ...p, code: e.target.value }))} placeholder="NET-..." /></div>
            <div><label>Tên mạng lưới *</label><input required value={netForm.name} onChange={(e) => setNetForm((p) => ({ ...p, name: e.target.value }))} placeholder="Tên mạng lưới..." /></div>
            <div style={{ gridColumn: '1 / -1' }}><label>Mô tả phạm vi</label><input value={netForm.description} onChange={(e) => setNetForm((p) => ({ ...p, description: e.target.value }))} placeholder="Mô tả các pháp nhân, công ty trực thuộc..." /></div>
            <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8 }}>
              <button className="btn" style={btnIcon} disabled={!canNetwork()}>{busy ? <Loader2 size={18} aria-hidden="true" className="spin" /> : <Save size={18} aria-hidden="true" />}Tạo mạng lưới</button>
              <button type="button" className="btn gray" style={btnIcon} onClick={() => setNetForm(null)}><X size={18} aria-hidden="true" />{tt('common.cancel', 'Hủy')}</button>
            </div>
          </form>
        </Modal>
      )}

      {form && (
        <Modal title={form.mode === 'add' ? tt('org.form_add_title', 'Thêm đơn vị tổ chức') : tt('org.form_edit_title', 'Quyết định thay đổi cơ cấu: {name}', { name: form.unit.name })} wide onClose={() => setForm(null)}>
          <form onSubmit={guardedWrite(canForm, submitForm)} className="oc-form">
            {!busy && !canForm() && writeHold()}
            {form.mode === 'edit' && canEditTarget() && (
              <div style={{ gridColumn: '1 / -1' }}>
                <VinaImageUploader key={formToken.id} label={tt('org.f.logo', 'Logo đơn vị')} shape="rounded" value={form.v.logoUrl || ''} removable={true} uploadEndpoint="/api/v1/media/upload" useEdgeR2={false}
                  ownerType="org" ownerId={form.unit.id} disabled={!canEditTarget()} onChange={guardedImageChange((url) => setForm((f) => ({ ...f, v: { ...f.v, logoUrl: url || '' } })))} onRemove={guardedImageRemove(load)} />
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
              <button className="btn" style={btnIcon} disabled={!canForm()}>{busy ? <Loader2 size={18} aria-hidden="true" className="spin" /> : <Save size={18} aria-hidden="true" />}{busy ? tt('common.saving', 'Đang lưu...') : tt('org.save_history', 'Lưu & ghi lịch sử')}</button>
              <button type="button" className="btn gray" style={btnIcon} onClick={() => setForm(null)}><X size={18} aria-hidden="true" />{tt('common.cancel', 'Hủy')}</button>
            </div>
          </form>
        </Modal>
      )}

      {dissolve && (
        <Modal title={tt('org.dissolve_title', 'Giải thể đơn vị: {name}', { name: dissolve.unit.name })} onClose={() => setDissolve(null)}>
          <form onSubmit={guardedWrite(canDissolve, submitDissolve)}>
            {!busy && !canDissolve() && writeHold()}
            <p className="oc-muted">{tt('org.dissolve_note', 'Thành viên của đơn vị sẽ được chuyển về trạng thái chưa gán đơn vị.')}</p>
            <label>{tt('org.dissolve_date', 'Ngày hiệu lực giải thể')} *</label><input type="date" required value={dissolve.v.effectiveDate} onChange={setD('effectiveDate')} />
            <label>{tt('org.f.decision_no', 'Số quyết định')}</label><input value={dissolve.v.decisionNo} onChange={setD('decisionNo')} />
            <label>{tt('org.dissolve_reason', 'Lý do')}</label><input value={dissolve.v.reason} onChange={setD('reason')} />
            <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
              <button className="btn danger" style={btnIcon} disabled={!canDissolve()}><Trash2 size={18} aria-hidden="true" />{tt('org.dissolve_confirm', 'Xác nhận giải thể')}</button>
              <button type="button" className="btn gray" style={btnIcon} onClick={() => setDissolve(null)}><X size={18} aria-hidden="true" />{tt('common.cancel', 'Hủy')}</button>
            </div>
          </form>
        </Modal>
      )}

      {hist && (
        <Drawer title={tt('org.hist_title', 'Lịch sử thay đổi: {name}', { name: hist.unit.name })} onClose={() => { historyRef.current?.abort(); setHist(null) }}>
          {hist.phase === 'loading' ? <SsoLoadingStage scene="workspace" label={tt('org.history_loading', 'Đang tải lịch sử thay đổi…')} />
          : hist.phase === 'error' ? <div className="oc-read-error" role="alert"><strong>{tt('org.history_read_failed', 'Không đọc được lịch sử thay đổi.')}</strong><button type="button" className="btn gray sm" onClick={() => onMenu('history', hist.unit)}>{tt('portal.catalog_retry', 'Thử lại')}</button></div>
          : <>{hist.rows.length === 0 && <div className="oc-muted">{tt('org.hist_empty', 'Chưa có lịch sử.')}</div>}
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
          </ol></>}
        </Drawer>
      )}

      {usersFor && !uf && (
        <Drawer title={tt('org.users_loading_title', 'Thành viên đơn vị')} onClose={() => setUsersFor(null)}>
          {chartView.phase === 'loading' ? <SsoLoadingStage scene="workspace" label={tt('org.loading_chart', 'Đang tải sơ đồ...')} /> : <div role="status">{tt('org.unit_not_verified', 'Đơn vị chưa xác minh được trong bộ lọc hiện tại.')}{chartView.phase === 'error' && <button type="button" className="btn gray sm" onClick={load}>{tt('portal.catalog_retry', 'Thử lại')}</button>}</div>}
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
              {isAdmin && <button type="button" className="btn gray sm" style={btnIcon} disabled={!canRemoveMember(m.id)} onClick={guardedWrite(() => canRemoveMember(m.id), () => run(() => api.assignOrgUsers(uf.id, { remove: [m.id] }), tt('org.msg_user_removed', 'Đã gỡ user khỏi đơn vị.')))}><UserMinus size={18} aria-hidden="true" />{tt('org.remove', 'Gỡ')}</button>}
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
              <button type="button" className="btn sm" style={{ flex: 'none', ...btnIcon }} disabled={!canAssignMember(pick)}
                onClick={guardedWrite(() => canAssignMember(pick), async () => { if (await run(() => api.assignOrgUsers(uf.id, { add: [pick] }), tt('org.msg_user_assigned', 'Đã gán user vào đơn vị.'))) setPick('') })}><UserPlus size={18} aria-hidden="true" />{tt('org.assign', 'Gán')}</button>
            </div>
          )}
        </Drawer>
      )}
    </div>
  )
}
