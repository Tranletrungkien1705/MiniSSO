import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft, Building2, ChevronDown, ChevronRight, Clock, FilePenLine, GitFork, Loader2,
  Network, Plus, RefreshCw, Save, Trash2, UserMinus, UserPlus, Users, X
} from 'lucide-react'
import { api } from '../api'
import { Badge, Flash } from '../components/Ui'
import { VinaAvatar, VinaImageUploader, useVinaI18n } from '../vinacore-ui/index.js'

import './orgUnitWorkspace.css'

const BRAND = '#04654c'
const REL_FB = { PARENT_SUBSIDIARY: 'Công ty mẹ - con', DISTRIBUTOR: 'Đại lý phân phối', JOINT_VENTURE: 'Liên doanh' }
const LIFECYCLE_FB = { Dissolved: 'Đã giải thể', Scheduled: 'Sắp hiệu lực', Active: 'Đang hoạt động' }
const ORG_TYPE_FB = { TapDoan: 'Tập đoàn / Công ty mẹ', CongTyCon: 'Công ty con', ChiNhanh: 'Chi nhánh', DaiLy: 'Đại lý / Đối tác', PhongBan: 'Phòng ban / Khối' }
const CHANGE_TYPE_FB = { ESTABLISH: 'Thành lập', RENAME: 'Đổi tên', REPARENT: 'Đổi cấp trên', CHANGE_HEAD: 'Đổi trưởng đơn vị', UPDATE_INFO: 'Cập nhật thông tin', MERGE: 'Sáp nhập', DISSOLVE: 'Giải thể' }
const d10 = (s) => (s ? String(s).slice(0, 10) : '—')
const ib = { display: 'inline-flex', alignItems: 'center', gap: 6 }

export default function OrgUnitDetailPage({ authUser }) {
  const { id } = useParams()
  const actor = authUser?.id || authUser?.email || ''
  const roles = (authUser?.roles || []).join(':')
  return <OrgUnitWorkspace key={JSON.stringify([id, actor, roles, authUser?.orgUnitId, authUser?.networkId, authUser?.tenant])} id={id} authUser={authUser} />
}

function OrgUnitWorkspace({ id, authUser }) {
  const navigate = useNavigate()
  const active = useRef(false)
  const generation = useRef(0)
  const tabButtons = useRef({})
  const [showBranches, setShowBranches] = useState(false)
  const { t } = useVinaI18n()
  const isAdmin = !!authUser?.roles?.some((r) => r === 'Admin' || r === 'SuperAdmin')

  const tr = useCallback((k, fb, vars) => {
    let s = t(k, fb)
    if (vars) Object.entries(vars).forEach(([a, b]) => { s = String(s).split(`{${a}}`).join(b) })
    return s
  }, [t])

  const [d, setD] = useState(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('info')
  const [msg, setMsg] = useState(null)
  const [nets, setNets] = useState([])
  const [orgs, setOrgs] = useState([])
  const [rf, setRf] = useState(null)
  const [editInfo, setEditInfo] = useState(null)
  const [savingInfo, setSavingInfo] = useState(false)
  const [allUsers, setAllUsers] = useState([])
  const [pickUser, setPickUser] = useState('')
  const [assignBusy, setAssignBusy] = useState(false)

  const typeLbl = (k) => tr(`org.type.${k}`, ORG_TYPE_FB[k] || k)
  const lifeLbl = (k) => tr(`org.lifecycle.${k}`, LIFECYCLE_FB[k] || k)
  const relLbl = (k) => tr(`org.rel.${k}`, REL_FB[k] || k)
  const changeLbl = (k) => tr(`org.change.${k}`, CHANGE_TYPE_FB[k] || k)

  const load = useCallback(async () => {
    if (!active.current) return
    const request = ++generation.current
    setLoading(true)
    try {
      const r = await api.orgDetail(id)
      if (!active.current || request !== generation.current) return
      if (String(r.data?.unit?.id || '').toLowerCase() !== id.toLowerCase()) throw new Error('Hồ sơ trả về không khớp với đơn vị đang mở.')
      setD(r.data)
      if (r.data?.unit?.name) document.title = `MiniSSO — ${r.data.unit.name}`
    } catch (e) {
      if (!active.current || request !== generation.current) return
      setD(null)
      setMsg({ ok: false, text: e.message || 'Không thể tải thông tin đơn vị tổ chức.' })
    } finally {
      if (active.current && request === generation.current) setLoading(false)
    }
  }, [id])

  useEffect(() => {
    active.current = true
    setEditInfo(null)
    setRf(null)
    setMsg(null)
    load()
    return () => { active.current = false; ++generation.current }
  }, [load])

  useEffect(() => {
    if (!isAdmin) return
    api.networks().then((r) => setNets(r.data || [])).catch(() => {})
    api.orgUnits().then((r) => setOrgs(r.data || [])).catch(() => {})
    api.scopedUsers({ page: 1, pageSize: 50 }).then((r) => setAllUsers(r.data?.items || [])).catch(() => {})
  }, [isAdmin])

  const addRel = async (e) => {
    e.preventDefault()
    try {
      const out = rf.dir === 'OUT'
      const payload = {
        networkId: rf.networkId,
        sourceOrgId: out ? id : rf.otherId,
        targetOrgId: out ? rf.otherId : id,
        relationType: rf.relationType,
        ownershipPercent: rf.ownershipPercent === '' ? null : Number(rf.ownershipPercent),
        note: rf.note,
        effectiveDate: rf.effectiveDate || null,
        expireDate: rf.expireDate || null
      }
      if (rf.id) await api.updateRelationship(rf.id, payload)
      else await api.createRelationship(payload)
      setRf(null)
      setMsg({ ok: true, text: rf.id ? 'Đã cập nhật quan hệ liên kết.' : 'Đã thêm quan hệ liên kết.' })
      await load()
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    }
  }

  const delRel = async (relId) => {
    if (!window.confirm('Xác nhận xóa quan hệ liên kết này?')) return
    try {
      await api.deleteRelationship(relId)
      setMsg({ ok: true, text: 'Đã xóa quan hệ liên kết.' })
      await load()
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    }
  }

  const assignUser = async () => {
    if (!pickUser) return
    setAssignBusy(true)
    try {
      await api.assignOrgUsers(id, { add: [pickUser] })
      setPickUser('')
      setMsg({ ok: true, text: 'Đã gán nhân sự vào đơn vị.' })
      await load()
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    } finally {
      setAssignBusy(false)
    }
  }

  const removeUser = async (userId) => {
    setAssignBusy(true)
    try {
      await api.assignOrgUsers(id, { remove: [userId] })
      setMsg({ ok: true, text: 'Đã gỡ nhân sự khỏi đơn vị.' })
      await load()
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    } finally {
      setAssignBusy(false)
    }
  }

  if (!d?.unit) {
    return (
      <section className="org-workspace org-arrival" aria-busy={loading}>
        <Link to="/org-chart" className="org-back"><ArrowLeft size={16} /> Sơ đồ tổ chức</Link>
        {loading ? <div className="org-arrival-body" role="status"><span className="org-signal" aria-hidden="true"><GitFork size={28} /></span><div><h2>Đang mở hồ sơ đơn vị…</h2><p>Đang tải cơ cấu và thông tin tổ chức.</p></div></div>
          : <div className="org-arrival-body"><div><h2>Không mở được hồ sơ đơn vị</h2><Flash msg={msg || { ok: false, text: 'Không tìm thấy đơn vị tổ chức.' }} /><button type="button" className="org-action" onClick={() => { setMsg(null); load() }}><RefreshCw size={15} /> Thử lại</button></div></div>}
      </section>
    )
  }

  const u = d.unit
  const startEdit = () => {
    setTab('info')
    setEditInfo({
      name: u.name || '',
      legalName: u.legalName || '',
      orgType: u.orgType || 'PhongBan',
      networkId: u.networkId || '',
      taxCode: u.taxCode || '',
      address: u.address || '',
      phone: u.phone || '',
      email: u.email || '',
      website: u.website || '',
      representativeName: u.representativeName || '',
      headName: u.headName || '',
      headJobTitle: u.headJobTitle || '',
      costCenterCode: u.costCenterCode || '',
      seatCount: u.seatCount ?? 0,
      reason: 'Cập nhật hồ sơ tổ chức'
    })
  }

  const setE = (k) => (e) => setEditInfo({ ...editInfo, [k]: e.target.value })
  const memberIds = new Set((d.users || []).map((m) => m.id))
  const assignableUsers = allUsers.filter((usr) => !memberIds.has(usr.id))

  const tabs = [
    ['info', 'Hồ sơ pháp nhân', Building2, null],
    ['rel', 'Cơ cấu & liên kết', GitFork, d.children.length + d.relationships.length],
    ['staff', 'Nhân sự', Users, d.users.length],
    ['hist', 'Lịch sử', Clock, d.history.length]
  ]
  const onTabKey = (e, index) => {
    const next = { ArrowRight: (index + 1) % 4, ArrowLeft: (index + 3) % 4, Home: 0, End: 3 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    const key = tabs[next][0]
    setTab(key)
    tabButtons.current[key]?.focus()
  }
  const selected = tabs.findIndex(([key]) => key === tab)

  return (
    <div className="org-workspace ws-page" data-no-row-detail="true">
      <header className="org-mast">
        <nav className="org-crumb" aria-label="Đường dẫn tổ chức">
          <Link to="/">MiniSSO</Link><ChevronRight size={13} aria-hidden="true" />
          <Link to="/org-chart">Sơ đồ tổ chức</Link>
        </nav>
        <div className="org-mast-content">
          <div className="org-identity">
            <div className="org-meta"><Building2 size={15} aria-hidden="true" /><span>{u.orgType ? typeLbl(u.orgType) : 'Đơn vị tổ chức'}</span>{u.code && <code>{u.code}</code>}</div>
            <h1>{u.name}</h1>
            <div className="org-statusline">
              <span className="org-status" data-state={u.lifecycleState || ''}>{u.lifecycleState ? lifeLbl(u.lifecycleState) : 'Chưa rõ trạng thái'}</span>
              {d.network && <span>{d.network.name}</span>}
              {u.orgLevel != null && <span>Cấp {u.orgLevel}</span>}
            </div>
            <div className="org-actions">
              <button type="button" className="org-action" disabled={loading} onClick={() => { setMsg(null); load() }}>
                <RefreshCw size={15} className={loading ? 'org-turn' : undefined} /> {loading ? 'Đang tải…' : 'Làm mới'}
              </button>
              {isAdmin && !editInfo && u.lifecycleState !== 'Dissolved' && (
                <button type="button" className="org-action org-action-primary" onClick={startEdit}><FilePenLine size={15} /> Sửa hồ sơ</button>
              )}
            </div>
          </div>
          <section className="org-lineage" aria-label="Vị trí trong cơ cấu">
            <h2>Vị trí trong cơ cấu</h2>
            <div className="org-track">
              <div className="org-ancestor">
                {d.parent ? <Link to={`/org-chart/units/${d.parent.id}`}><span>Cấp trên</span><strong>{d.parent.name}</strong></Link> : <span>{u.parentId ? 'Chưa có thông tin cấp trên' : 'Đơn vị gốc'}</span>}
              </div>
              <div className="org-here" aria-current="page"><span className="org-bead" aria-hidden="true" /><strong>{u.name}</strong></div>
              <div className="org-branch-end">
                {d.children.length ? <button type="button" className="org-branch-toggle" aria-controls="org-branches" aria-expanded={showBranches} onClick={() => setShowBranches((open) => !open)}>
                  <GitFork size={15} /><span>{d.children.length} đơn vị trực thuộc</span><ChevronDown size={16} className="org-chevron" />
                </button> : <span>Không có đơn vị trực thuộc</span>}
              </div>
            </div>
            {d.children.length > 0 && <div id="org-branches" className="org-branches" hidden={!showBranches}>
              {d.children.map((c) => <Link key={c.id} to={`/org-chart/units/${c.id}`}><span>{c.name}</span><ChevronRight size={14} /></Link>)}
            </div>}
          </section>
        </div>
      </header>
      <Flash msg={msg} />
      <section className="org-desk" aria-label="Nội dung hồ sơ đơn vị">
        <div className="org-sections" role="tablist" aria-label="Mục hồ sơ" style={{ '--org-section': selected }}>
          {tabs.map(([k, label, Icon, count], index) => (
            <button type="button" key={k} id={`org-tab-${k}`} ref={(el) => { tabButtons.current[k] = el }}
              role="tab" aria-selected={tab === k} tabIndex={tab === k ? 0 : -1} aria-controls={`org-panel-${k}`}
              onKeyDown={(e) => onTabKey(e, index)} onClick={() => setTab(k)}>
              <Icon size={16} aria-hidden="true" /><span>{label}</span>{count !== null && <small>{count}</small>}
            </button>
          ))}
        </div>
        {tabs.filter(([k]) => k !== tab).map(([k]) => <div key={k} id={`org-panel-${k}`} role="tabpanel" aria-labelledby={`org-tab-${k}`} hidden />)}
        <div key={tab} className="org-panel" role="tabpanel" id={`org-panel-${tab}`} aria-labelledby={`org-tab-${tab}`} tabIndex={0}>

      {/* TAB 1: Pháp nhân, MST & Logo */}
      {tab === 'info' && (
        <div className="org-record">
          <div className="org-record-head">
            <div><h2>Hồ sơ pháp nhân</h2><p>Thông tin đăng ký, liên hệ và định biên của đơn vị.</p></div>
            <div>
              {isAdmin ? (
                <VinaImageUploader
                  label="Logo tổ chức"
                  shape="rounded"
                  value={u.logoUrl || ''}
                  removable={true}
                  uploadEndpoint="/api/v1/media/upload" useEdgeR2={false}
                  ownerType="org"
                  ownerId={u.id}
                  onChange={() => load()}
                  onRemove={() => load()}
                />
              ) : (
                <VinaAvatar src={u.logoUrl} name={u.name} size={64} shape="rounded" />
              )}
            </div>
          </div>

          {editInfo ? (
            <form
              className="oc-form"
              onSubmit={async (e) => {
                e.preventDefault()
                setSavingInfo(true)
                setMsg(null)
                try {
                  await api.updateOrgUnit(u.id, {
                    ...editInfo,
                    networkId: editInfo.networkId || null,
                    clearNetwork: !editInfo.networkId,
                    seatCount: Number(editInfo.seatCount) || 0,
                    effectiveDate: new Date().toISOString().slice(0, 10)
                  })
                  setEditInfo(null)
                  setMsg({ ok: true, text: 'Đã lưu hồ sơ tổ chức vào DB và ghi nhận lịch sử phiên bản mới.' })
                  await load()
                } catch (err) {
                  setMsg({ ok: false, text: err.message || 'Không thể lưu hồ sơ tổ chức.' })
                } finally {
                  setSavingInfo(false)
                }
              }}
            >
              <div><label>Tên đơn vị *</label><input required value={editInfo.name} onChange={setE('name')} /></div>
              <div><label>Tên pháp nhân</label><input value={editInfo.legalName} onChange={setE('legalName')} /></div>
              <div>
                <label>Loại hình tổ chức</label>
                <select value={editInfo.orgType} onChange={setE('orgType')}>
                  {Object.keys(ORG_TYPE_FB).map((k) => <option key={k} value={k}>{typeLbl(k)}</option>)}
                </select>
              </div>
              <div>
                <label>Mạng lưới</label>
                <select value={editInfo.networkId} onChange={setE('networkId')}>
                  <option value="">— Chọn mạng lưới —</option>
                  {nets.map((n) => <option key={n.id} value={n.id}>{n.name} ({n.code})</option>)}
                </select>
              </div>
              <div><label>Mã số thuế (MST)</label><input value={editInfo.taxCode} onChange={setE('taxCode')} /></div>
              <div><label>Người đại diện pháp luật</label><input value={editInfo.representativeName} onChange={setE('representativeName')} /></div>
              <div><label>Số điện thoại</label><input value={editInfo.phone} onChange={setE('phone')} /></div>
              <div><label>Email liên hệ</label><input type="email" value={editInfo.email} onChange={setE('email')} /></div>
              <div><label>Website</label><input value={editInfo.website} onChange={setE('website')} /></div>
              <div><label>Mã trung tâm chi phí</label><input value={editInfo.costCenterCode} onChange={setE('costCenterCode')} /></div>
              <div><label>Trưởng đơn vị</label><input value={editInfo.headName} onChange={setE('headName')} /></div>
              <div><label>Chức danh trưởng đơn vị</label><input value={editInfo.headJobTitle} onChange={setE('headJobTitle')} /></div>
              <div><label>Định biên nhân sự (Seats)</label><input type="number" min="0" value={editInfo.seatCount} onChange={setE('seatCount')} /></div>
              <div><label>Lý do cập nhật (ghi lịch sử)</label><input value={editInfo.reason} onChange={setE('reason')} /></div>
              <div style={{ gridColumn: '1 / -1' }}><label>Địa chỉ trụ sở</label><input value={editInfo.address} onChange={setE('address')} /></div>
              <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, marginTop: 6 }}>
                <button type="submit" className="btn sm" style={{ ...ib, background: BRAND }} disabled={savingInfo}>
                  {savingInfo ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
                  {savingInfo ? 'Đang lưu...' : 'Lưu hồ sơ tổ chức'}
                </button>
                <button type="button" className="btn gray sm" style={ib} onClick={() => setEditInfo(null)}>
                  <X size={15} /> Hủy
                </button>
              </div>
            </form>
          ) : (
            <dl className="org-register">
              <div><dt>Tên pháp nhân</dt><dd>{u.legalName || u.name}</dd></div>
              <div><dt>Loại hình tổ chức</dt><dd>{u.orgType ? typeLbl(u.orgType) : '—'}</dd></div>
              <div><dt>Mã số thuế (MST)</dt><dd className="mono">{u.taxCode || '—'}</dd></div>
              <div><dt>Người đại diện pháp luật</dt><dd>{u.representativeName || '—'}</dd></div>
              <div><dt>Địa chỉ trụ sở</dt><dd>{u.address || '—'}</dd></div>
              <div><dt>Số điện thoại</dt><dd>{u.phone || '—'}</dd></div>
              <div><dt>Email liên hệ</dt><dd>{u.email || '—'}</dd></div>
              <div><dt>Website</dt><dd>{u.website || '—'}</dd></div>
              <div><dt>Mạng lưới</dt><dd>{d.network ? `${d.network.name} (${d.network.code})` : '—'}</dd></div>
              <div>
                <dt>Đơn vị cấp trên</dt>
                <dd>
                  {d.parent ? (
                    <Link to={`/org-chart/units/${d.parent.id}`} style={{ fontWeight: 700 }}>
                      {d.parent.name} ({d.parent.code})
                    </Link>
                  ) : u.parentId ? 'Chưa có thông tin cấp trên' : 'Đơn vị gốc'}
                </dd>
              </div>
              <div><dt>Trưởng đơn vị</dt><dd>{u.headName || '—'}{u.headJobTitle ? ` · ${u.headJobTitle}` : ''}</dd></div>
              <div><dt>Mã trung tâm chi phí</dt><dd className="mono">{u.costCenterCode || '—'}</dd></div>
              <div><dt>Nhân sự hiển thị / định biên</dt><dd>{d.users.length} / {u.seatCount}</dd></div>
              <div><dt>Trạng thái</dt><dd>{u.lifecycleState ? lifeLbl(u.lifecycleState) : 'Chưa rõ trạng thái'}</dd></div>
              <div><dt>Hiệu lực từ</dt><dd>{d10(u.effectiveDate)}</dd></div>
            </dl>
          )}
        </div>
      )}

      {/* TAB 2: Đơn vị con & Quan hệ liên kết */}
      {tab === 'rel' && (
        <>
          <div className="org-sheet">
            <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0' }}>
              <h2 style={{ margin: 0, ...ib }}><Building2 size={18} /> Công ty con / đơn vị trực thuộc ({d.children.length})</h2>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Mã</th><th>Tên đơn vị</th><th>MST</th><th>Trạng thái</th><th className="right">Điều hướng</th></tr>
                </thead>
                <tbody>
                  {d.children.map((c) => (
                    <tr key={c.id} className="dbl" onDoubleClick={() => navigate(`/org-chart/units/${c.id}`)}>
                      <td className="mono"><Link to={`/org-chart/units/${c.id}`} style={{ fontWeight: 700 }}>{c.code}</Link></td>
                      <td>
                        <Link to={`/org-chart/units/${c.id}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                          <VinaAvatar src={c.logoUrl} name={c.name} size={26} shape="rounded" />{c.name}
                        </Link>
                      </td>
                      <td className="mono">{c.taxCode || '—'}</td>
                      <td><Badge text={c.lifecycleState ? lifeLbl(c.lifecycleState) : 'Chưa rõ trạng thái'} css={c.lifecycleState === 'Active' ? 'success' : c.lifecycleState === 'Scheduled' ? 'warning' : 'dark'} /></td>
                      <td className="right"><Link to={`/org-chart/units/${c.id}`} className="btn gray sm">Mở hồ sơ</Link></td>
                    </tr>
                  ))}
                  {d.children.length === 0 && (
                    <tr><td colSpan={5} className="muted" style={{ textAlign: 'center', padding: 20 }}>Không có đơn vị trực thuộc.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="org-sheet">
            <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <h2 style={{ margin: 0, ...ib }}><Network size={18} /> Quan hệ liên kết ({d.relationships.length})</h2>
              {isAdmin && (
                <button
                  type="button"
                  className="btn sm"
                  style={{ ...ib, background: BRAND }}
                  onClick={() => setRf({
                    dir: 'OUT',
                    networkId: d.network?.id || nets[0]?.id || '',
                    otherId: '',
                    relationType: 'PARENT_SUBSIDIARY',
                    ownershipPercent: '',
                    note: '',
                    effectiveDate: new Date().toISOString().slice(0, 10),
                    expireDate: ''
                  })}
                >
                  <Plus size={15} /> Thêm quan hệ
                </button>
              )}
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Loại</th><th>Chiều</th><th>Tổ chức liên kết</th><th>Mạng lưới</th><th>Sở hữu</th><th>Hiệu lực</th><th className="right">Thao tác</th></tr>
                </thead>
                <tbody>
                  {d.relationships.map((r) => (
                    <tr key={r.id} className="dbl" onDoubleClick={() => navigate(`/org-chart/units/${r.otherId}`)}>
                      <td><Badge text={relLbl(r.relationType)} css="primary" /></td>
                      <td>{r.direction === 'OUT' ? 'Đến →' : '← Từ'}</td>
                      <td>
                        <Link to={`/org-chart/units/${r.otherId}`} style={{ fontWeight: 600 }}>
                          {r.otherName}
                        </Link>
                      </td>
                      <td>{r.networkName}</td>
                      <td>{r.ownershipPercent != null ? `${r.ownershipPercent}%` : '—'}</td>
                      <td className="muted">{d10(r.effectiveDate)}{r.expireDate ? ` → ${d10(r.expireDate)}` : ''}</td>
                      <td className="right">
                        {isAdmin ? (
                          <div className="actions-cell">
                            <button
                              type="button"
                              className="btn gray sm"
                              style={ib}
                              onClick={() => setRf({
                                id: r.id,
                                dir: r.direction,
                                networkId: r.networkId,
                                otherId: r.otherId,
                                relationType: r.relationType,
                                ownershipPercent: r.ownershipPercent ?? '',
                                note: r.note || '',
                                effectiveDate: d10(r.effectiveDate) === '—' ? '' : d10(r.effectiveDate),
                                expireDate: d10(r.expireDate) === '—' ? '' : d10(r.expireDate)
                              })}
                            >
                              <FilePenLine size={13} /> Sửa
                            </button>
                            <button type="button" className="btn danger sm" style={ib} onClick={() => delRel(r.id)}>
                              <Trash2 size={13} /> Xóa
                            </button>
                          </div>
                        ) : <span className="muted">—</span>}
                      </td>
                    </tr>
                  ))}
                  {d.relationships.length === 0 && (
                    <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 20 }}>Chưa có quan hệ liên kết.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            {rf && (
              <div style={{ padding: 18, borderTop: '1px solid #e2e8f0', background: '#f8fafc' }}>
                <form onSubmit={addRel} className="oc-form">
                  <div>
                    <label>Loại quan hệ</label>
                    <select value={rf.relationType} onChange={(e) => setRf({ ...rf, relationType: e.target.value })}>
                      {Object.keys(REL_FB).map((k) => <option key={k} value={k}>{relLbl(k)}</option>)}
                    </select>
                  </div>
                  <div>
                    <label>Chiều</label>
                    <select value={rf.dir} onChange={(e) => setRf({ ...rf, dir: e.target.value })}>
                      <option value="OUT">{u.name} → tổ chức khác</option>
                      <option value="IN">Tổ chức khác → {u.name}</option>
                    </select>
                  </div>
                  <div>
                    <label>Tổ chức liên kết *</label>
                    <select required value={rf.otherId} onChange={(e) => setRf({ ...rf, otherId: e.target.value })}>
                      <option value="">— Chọn —</option>
                      {orgs.filter((o) => o.id !== id).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label>Mạng lưới *</label>
                    <select required value={rf.networkId} onChange={(e) => setRf({ ...rf, networkId: e.target.value })}>
                      <option value="">— Chọn —</option>
                      {nets.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
                    </select>
                  </div>
                  <div><label>Tỷ lệ sở hữu (%)</label><input type="number" min="0" max="100" step="0.01" value={rf.ownershipPercent} onChange={(e) => setRf({ ...rf, ownershipPercent: e.target.value })} /></div>
                  <div><label>Hiệu lực từ</label><input type="date" value={rf.effectiveDate || ''} onChange={(e) => setRf({ ...rf, effectiveDate: e.target.value })} /></div>
                  <div><label>Hết hạn</label><input type="date" value={rf.expireDate || ''} onChange={(e) => setRf({ ...rf, expireDate: e.target.value })} /></div>
                  <div><label>Ghi chú</label><input value={rf.note} onChange={(e) => setRf({ ...rf, note: e.target.value })} /></div>
                  <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8 }}>
                    <button className="btn sm" style={{ ...ib, background: BRAND }}><Save size={15} /> Lưu quan hệ</button>
                    <button type="button" className="btn gray sm" style={ib} onClick={() => setRf(null)}><X size={15} /> Hủy</button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </>
      )}

      {/* TAB 3: Nhân sự thuộc đơn vị (click jumps to /users/:id) */}
      {tab === 'staff' && (
        <div className="org-sheet">
          <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2 style={{ margin: 0 }}>Nhân sự thuộc đơn vị ({d.users.length} / {u.seatCount})</h2>
              <div className="muted" style={{ fontSize: 12.5 }}>Nhấp vào nhân sự hoặc nhấp đúp dòng để mở Hồ sơ Tài khoản 360°.</div>
            </div>
            {isAdmin && u.lifecycleState !== 'Dissolved' && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <select style={{ width: 'auto', minWidth: 240 }} value={pickUser} onChange={(e) => setPickUser(e.target.value)}>
                  <option value="">— Gán / điều chuyển nhân sự vào đơn vị —</option>
                  {assignableUsers.map((usr) => (
                    <option key={usr.id} value={usr.id}>{usr.fullName || usr.email} ({usr.email})</option>
                  ))}
                </select>
                <button type="button" className="btn sm" style={{ ...ib, background: BRAND }} disabled={!pickUser || assignBusy} onClick={assignUser}>
                  <UserPlus size={14} /> Gán
                </button>
              </div>
            )}
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Họ tên</th>
                  <th>Email</th>
                  <th>Chức danh</th>
                  <th>Mã NV</th>
                  <th>Trạng thái</th>
                  <th className="right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {d.users.map((m) => (
                  <tr key={m.id} className="dbl" onDoubleClick={() => navigate(`/users/${m.id}`)}>
                    <td>
                      <Link to={`/users/${m.id}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                        <VinaAvatar src={m.avatarUrl} name={m.fullName || m.email} size={28} />
                        {m.fullName || m.email}
                      </Link>
                    </td>
                    <td className="mono"><Link to={`/users/${m.id}`}>{m.email}</Link></td>
                    <td>{m.jobTitle || '—'}</td>
                    <td className="mono">{m.employeeCode || '—'}</td>
                    <td><Badge text={m.isActive ? 'Hoạt động' : 'Đã khóa'} css={m.isActive ? 'success' : 'dark'} /></td>
                    <td className="right">
                      <div className="actions-cell">
                        <Link to={`/users/${m.id}`} className="btn gray sm">Hồ sơ 360°</Link>
                        {isAdmin && (
                          <button type="button" className="btn gray sm" style={ib} disabled={assignBusy} onClick={() => removeUser(m.id)}>
                            <UserMinus size={13} /> Gỡ
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {d.users.length === 0 && (
                  <tr><td colSpan={6} className="muted" style={{ textAlign: 'center', padding: 24 }}>Chưa có nhân sự trong đơn vị này.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: Lịch sử biến động tổ chức */}
      {tab === 'hist' && (
        <div className="org-record">
          <h2 style={{ marginTop: 0 }}>Lịch sử biến động tổ chức ({d.history.length} phiên bản)</h2>
          <ol className="oc-timeline">
            {d.history.map((h) => (
              <li key={h.id}>
                <div><span className="badge primary">v{h.versionNo}</span> <strong>{changeLbl(h.changeType)}</strong> — {h.name}</div>
                <div className="oc-muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                  Hiệu lực {d10(h.effectiveDate)}{h.expireDate ? ` → ${d10(h.expireDate)}` : ' → hiện tại'}
                  {h.decisionNo ? ` · ${h.decisionNo}` : ''} · {h.changedBy || '—'}
                </div>
                {h.reason && <div style={{ fontSize: 13, marginTop: 3 }}>Lý do: {h.reason}</div>}
                {h.diffSummary && (
                  <div className="table-wrap" style={{ marginTop: 6 }}>
                    <table className="oc-diff">
                      <thead><tr><th>Trường</th><th>Trước</th><th>Sau</th></tr></thead>
                      <tbody>
                        {h.diffSummary.split('; ').map((s, i) => {
                          const m = s.match(/^(.*?): «(.*)» → «(.*)»$/)
                          return m ? <tr key={i}><td>{m[1]}</td><td>{m[2]}</td><td>{m[3]}</td></tr> : <tr key={i}><td colSpan={3}>{s}</td></tr>
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </li>
            ))}
            {d.history.length === 0 && <li className="oc-muted">Chưa có lịch sử biến động.</li>}
          </ol>
        </div>
      )}
        </div>
      </section>
    </div>
  )
}
