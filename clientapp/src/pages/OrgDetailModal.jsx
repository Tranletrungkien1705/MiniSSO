import React, { useCallback, useEffect, useState } from 'react'
import { Building2, Clock, FilePenLine, GitFork, Loader2, Network, Plus, Save, Trash2, Users, X } from 'lucide-react'
import { api } from '../api'
import { Badge, Flash, RowDetail, dblRow } from '../components/Ui'
import { VinaAvatar, VinaImageUploader, useVinaI18n } from '../vinacore-ui/index.js'

const REL_FB = { PARENT_SUBSIDIARY: 'Công ty mẹ - con', DISTRIBUTOR: 'Đại lý phân phối', JOINT_VENTURE: 'Liên doanh' }
const LIFECYCLE_FB = { Dissolved: 'Đã giải thể', Scheduled: 'Sắp hiệu lực', Active: 'Đang hoạt động' }
const ORG_TYPE_FB = { TapDoan: 'Tập đoàn / Công ty mẹ', CongTyCon: 'Công ty con', ChiNhanh: 'Chi nhánh', DaiLy: 'Đại lý / Đối tác', PhongBan: 'Phòng ban / Khối' }
const CHANGE_TYPE_FB = { ESTABLISH: 'Thành lập', RENAME: 'Đổi tên', REPARENT: 'Đổi cấp trên', CHANGE_HEAD: 'Đổi trưởng đơn vị', UPDATE_INFO: 'Cập nhật thông tin', MERGE: 'Sáp nhập', DISSOLVE: 'Giải thể' }
const TABS = [
  ['info', 'org.tab_info', 'Thông tin & Logo', Building2],
  ['rel', 'org.tab_rel', 'Công ty con & Quan hệ liên kết', GitFork],
  ['staff', 'org.tab_staff', 'Nhân sự', Users],
  ['hist', 'org.tab_hist', 'Lịch sử Tổ chức', Clock]
]
const d10 = (s) => (s ? String(s).slice(0, 10) : '—')
const ib = { display: 'inline-flex', alignItems: 'center', gap: 6 }
const sectionTitle = { margin: 0, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, color: '#0f172a' }

/** Màn chi tiết Tổ chức (mở bằng double-click) – 4 tab, cho phép sửa trực tiếp hồ sơ doanh nghiệp. */
export default function OrgDetailModal({ unitId, isAdmin, onClose, onChanged }) {
  const { t } = useVinaI18n()
  const tr = (k, fb, vars) => {
    let s = t(k, fb)
    if (vars) Object.entries(vars).forEach(([a, b]) => { s = String(s).split(`{${a}}`).join(b) })
    return s
  }
  const [d, setD] = useState(null)
  const [tab, setTab] = useState('info')
  const [msg, setMsg] = useState(null)
  const [nets, setNets] = useState([])
  const [rf, setRf] = useState(null)
  const [sub, setSub] = useState(null)
  const [orgs, setOrgs] = useState([])
  const [editInfo, setEditInfo] = useState(null)
  const [savingInfo, setSavingInfo] = useState(false)

  const typeLbl = (k) => tr(`org.type.${k}`, ORG_TYPE_FB[k] || k)
  const lifeLbl = (k) => tr(`org.lifecycle.${k}`, LIFECYCLE_FB[k] || k)
  const relLbl = (k) => tr(`org.rel.${k}`, REL_FB[k] || k)
  const changeLbl = (k) => tr(`org.change.${k}`, CHANGE_TYPE_FB[k] || k)

  const load = useCallback(() => api.orgDetail(unitId).then((r) => setD(r.data)).catch((e) => setMsg({ ok: false, text: e.message })), [unitId])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (isAdmin) { api.networks().then((r) => setNets(r.data)).catch(() => {}); api.orgUnits().then((r) => setOrgs(r.data)).catch(() => {}) } }, [isAdmin])

  const addRel = async (e) => {
    e.preventDefault()
    try {
      const out = rf.dir === 'OUT'
      const payload = {
        networkId: rf.networkId,
        sourceOrgId: out ? unitId : rf.otherId,
        targetOrgId: out ? rf.otherId : unitId,
        relationType: rf.relationType,
        ownershipPercent: rf.ownershipPercent === '' ? null : Number(rf.ownershipPercent),
        note: rf.note,
        effectiveDate: rf.effectiveDate || null,
        expireDate: rf.expireDate || null
      }
      if (rf.id) await api.updateRelationship(rf.id, payload)
      else await api.createRelationship(payload)
      setRf(null); setMsg({ ok: true, text: rf.id ? tr('org.msg_rel_updated', 'Đã cập nhật quan hệ liên kết.') : tr('org.msg_rel_added', 'Đã thêm quan hệ liên kết.') }); load()
    } catch (err) { setMsg({ ok: false, text: err.message }) }
  }
  const delRel = async (id) => {
    if (!window.confirm(tr('org.confirm_del_rel', 'Xóa quan hệ liên kết này?'))) return
    try { await api.deleteRelationship(id); load() } catch (err) { setMsg({ ok: false, text: err.message }) }
  }

  const u = d?.unit
  const setE = (k) => (e) => setEditInfo({ ...editInfo, [k]: e.target.value })
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal xl" role="dialog" aria-label={tr('org.detail_title', 'Chi tiết tổ chức')} onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ marginBottom: 14, alignItems: 'center', paddingBottom: 12, borderBottom: '1px solid #e2e8f0' }}>
          {u && <VinaAvatar src={u.logoUrl} name={u.name} size={40} shape="rounded" />}
          <h2 style={{ flex: 1, margin: 0 }}>{u ? u.name : tr('org.detail_title', 'Chi tiết tổ chức')} {u && <span className="muted mono" style={{ fontSize: 13 }}>{u.code}</span>}</h2>
          <button type="button" className="btn gray sm" style={{ flex: 'none', ...ib }} onClick={onClose}><X size={18} aria-hidden="true" />{tr('common.close', 'Đóng')}</button>
        </div>
        <Flash msg={msg} />
        {!d && !msg && <p className="muted" style={ib}><Loader2 size={18} aria-hidden="true" className="spin" />{tr('common.loading', 'Đang tải…')}</p>}
        {d && (
          <>
            <div className="tabs" role="tablist">
              {TABS.map(([k, key, fb, Icon]) => (
                <button type="button" key={k} role="tab" aria-selected={tab === k} className={`tab-btn${tab === k ? ' active' : ''}`} style={ib} onClick={() => setTab(k)}>
                  <Icon size={18} aria-hidden="true" />{tr(key, fb)}
                  {k === 'rel' && <span className="badge primary" style={{ marginLeft: 6 }}>{d.children.length + d.relationships.length}</span>}
                  {k === 'staff' && <span className="badge primary" style={{ marginLeft: 6 }}>{d.users.length}</span>}
                </button>
              ))}
            </div>

            {tab === 'info' && (
              <>
                <div className="row" style={{ alignItems: 'center', marginBottom: 10 }}>
                  <div style={{ flex: 1 }}>
                    {isAdmin && (
                      <VinaImageUploader label={tr('org.f.org_logo', 'Logo tổ chức')} shape="rounded" value={u.logoUrl || ''} removable={true} uploadEndpoint="/api/v1/media/upload"
                        ownerType="org" ownerId={u.id} onChange={() => { load(); onChanged?.() }} onRemove={() => { load(); onChanged?.() }} />
                    )}
                  </div>
                  {isAdmin && !editInfo && u.lifecycleState !== 'Dissolved' && (
                    <button
                      type="button"
                      className="btn sm"
                      style={ib}
                      onClick={() => setEditInfo({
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
                        reason: tr('org.default_reason', 'Cập nhật hồ sơ tổ chức')
                      })}
                    >
                      <FilePenLine size={18} aria-hidden="true" />{tr('org.edit_info', 'Sửa thông tin tổ chức')}
                    </button>
                  )}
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
                        setMsg({ ok: true, text: tr('org.msg_saved', 'Đã lưu hồ sơ tổ chức vào DB và ghi nhận lịch sử.') })
                        await load()
                        onChanged?.()
                      } catch (err) {
                        setMsg({ ok: false, text: err.message || tr('org.msg_save_failed', 'Không thể lưu hồ sơ tổ chức.') })
                      } finally {
                        setSavingInfo(false)
                      }
                    }}
                  >
                    <div><label>{tr('org.f.name', 'Tên đơn vị')} *</label><input required value={editInfo.name} onChange={setE('name')} /></div>
                    <div><label>{tr('org.f.legal_name', 'Tên pháp nhân')}</label><input value={editInfo.legalName} onChange={setE('legalName')} /></div>
                    <div><label>{tr('org.f.org_type', 'Loại hình tổ chức')}</label>
                      <select value={editInfo.orgType} onChange={setE('orgType')}>
                        {Object.keys(ORG_TYPE_FB).map((k) => <option key={k} value={k}>{typeLbl(k)}</option>)}
                      </select></div>
                    <div><label>{tr('org.f.network_short', 'Mạng lưới')}</label>
                      <select value={editInfo.networkId} onChange={setE('networkId')}>
                        <option value="">{tr('org.f.network_pick', '— Chọn mạng lưới —')}</option>
                        {nets.map((n) => <option key={n.id} value={n.id}>{n.name} ({n.code})</option>)}
                      </select></div>
                    <div><label>{tr('org.f.tax_code', 'Mã số thuế (MST)')}</label><input value={editInfo.taxCode} onChange={setE('taxCode')} /></div>
                    <div><label>{tr('org.f.representative', 'Người đại diện pháp luật')}</label><input value={editInfo.representativeName} onChange={setE('representativeName')} /></div>
                    <div><label>{tr('org.f.phone', 'Số điện thoại')}</label><input value={editInfo.phone} onChange={setE('phone')} /></div>
                    <div><label>{tr('org.f.email', 'Email liên hệ')}</label><input type="email" value={editInfo.email} onChange={setE('email')} /></div>
                    <div><label>{tr('org.f.website', 'Website')}</label><input value={editInfo.website} onChange={setE('website')} /></div>
                    <div><label>{tr('org.f.cost_center', 'Mã trung tâm chi phí')}</label><input value={editInfo.costCenterCode} onChange={setE('costCenterCode')} /></div>
                    <div><label>{tr('org.f.head', 'Trưởng đơn vị')}</label><input value={editInfo.headName} onChange={setE('headName')} /></div>
                    <div><label>{tr('org.f.head_job_title', 'Chức danh trưởng đơn vị')}</label><input value={editInfo.headJobTitle} onChange={setE('headJobTitle')} /></div>
                    <div style={{ gridColumn: '1 / -1' }}><label>{tr('org.f.address', 'Địa chỉ trụ sở')}</label><input value={editInfo.address} onChange={setE('address')} /></div>
                    <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8 }}>
                      <button type="submit" className="btn sm" style={ib} disabled={savingInfo}>
                        {savingInfo ? <Loader2 size={18} aria-hidden="true" className="spin" /> : <Save size={18} aria-hidden="true" />}
                        {savingInfo ? tr('common.saving', 'Đang lưu...') : tr('org.save_profile', 'Lưu hồ sơ tổ chức')}
                      </button>
                      <button type="button" className="btn gray sm" style={ib} onClick={() => setEditInfo(null)}><X size={18} aria-hidden="true" />{tr('common.cancel', 'Hủy')}</button>
                    </div>
                  </form>
                ) : (
                  <dl className="detail-grid">
                    <div><dt>{tr('org.f.legal_name', 'Tên pháp nhân')}</dt><dd>{u.legalName || u.name}</dd></div>
                    <div><dt>{tr('org.f.org_type', 'Loại hình tổ chức')}</dt><dd>{u.orgType ? typeLbl(u.orgType) : '—'}</dd></div>
                    <div><dt>{tr('org.f.tax_code_short', 'Mã số thuế')}</dt><dd>{u.taxCode || '—'}</dd></div>
                    <div><dt>{tr('org.f.representative', 'Người đại diện pháp luật')}</dt><dd>{u.representativeName || '—'}</dd></div>
                    <div><dt>{tr('org.f.address', 'Địa chỉ trụ sở')}</dt><dd>{u.address || '—'}</dd></div>
                    <div><dt>{tr('org.f.phone', 'Số điện thoại')}</dt><dd>{u.phone || '—'}</dd></div>
                    <div><dt>{tr('org.f.email', 'Email liên hệ')}</dt><dd>{u.email || '—'}</dd></div>
                    <div><dt>{tr('org.f.website', 'Website')}</dt><dd>{u.website || '—'}</dd></div>
                    <div><dt>{tr('org.f.network_short', 'Mạng lưới')}</dt><dd>{d.network ? `${d.network.name} (${d.network.code})` : '—'}</dd></div>
                    <div><dt>{tr('org.f.parent_company', 'Công ty / đơn vị cấp trên')}</dt><dd>{d.parent ? `${d.parent.name} (${d.parent.code})` : tr('org.f.root_unit', '— (đơn vị gốc)')}</dd></div>
                    <div><dt>{tr('org.f.head', 'Trưởng đơn vị')}</dt><dd>{u.headName || '—'}{u.headJobTitle ? ` · ${u.headJobTitle}` : ''}</dd></div>
                    <div><dt>{tr('org.f.cost_center', 'Mã trung tâm chi phí')}</dt><dd>{u.costCenterCode || '—'}</dd></div>
                    <div><dt>{tr('org.seats', 'Định biên')}</dt><dd>{d.users.length} / {u.seatCount}</dd></div>
                    <div><dt>{tr('org.status', 'Trạng thái')}</dt><dd>{lifeLbl(u.lifecycleState || 'Active')}</dd></div>
                    <div><dt>{tr('org.effective_from', 'Hiệu lực từ')}</dt><dd>{d10(u.effectiveDate)}</dd></div>
                  </dl>
                )}
              </>
            )}

            {tab === 'rel' && (
              <>
                <h3 style={{ ...sectionTitle, margin: '4px 0 8px' }}><Building2 size={18} aria-hidden="true" />{tr('org.children_title', 'Công ty con / đơn vị trực thuộc')} ({d.children.length})</h3>
                <div className="table-wrap"><table><thead><tr><th>{tr('org.col_code', 'Mã')}</th><th>{tr('org.col_name', 'Tên')}</th><th>{tr('org.tax_short', 'MST')}</th><th>{tr('org.status', 'Trạng thái')}</th></tr></thead><tbody>
                  {d.children.map((c) => <tr key={c.id} {...dblRow(setSub, c)}><td className="mono">{c.code}</td><td>{c.name}</td><td>{c.taxCode || '—'}</td><td>{lifeLbl(c.lifecycleState)}</td></tr>)}
                  {d.children.length === 0 && <tr><td colSpan={4} className="muted">{tr('org.children_empty', 'Không có đơn vị trực thuộc.')}</td></tr>}
                </tbody></table></div>
                <div className="row" style={{ alignItems: 'center', margin: '16px 0 8px' }}>
                  <h3 style={{ ...sectionTitle, flex: 1 }}><Network size={18} aria-hidden="true" />{tr('org.rel_title', 'Quan hệ liên kết')} ({d.relationships.length})</h3>
                  {isAdmin && <button type="button" className="btn sm" style={{ flex: 'none', ...ib }} onClick={() => setRf({ dir: 'OUT', networkId: d.network?.id || nets[0]?.id || '', otherId: '', relationType: 'PARENT_SUBSIDIARY', ownershipPercent: '', note: '', effectiveDate: new Date().toISOString().slice(0, 10), expireDate: '' })}><Plus size={18} aria-hidden="true" />{tr('org.add_rel', 'Thêm quan hệ')}</button>}
                </div>
                <div className="table-wrap"><table><thead><tr><th>{tr('org.col_type', 'Loại')}</th><th>{tr('org.col_direction', 'Chiều')}</th><th>{tr('org.col_linked_org', 'Tổ chức liên kết')}</th><th>{tr('org.f.network_short', 'Mạng lưới')}</th><th>{tr('org.col_ownership', 'Sở hữu')}</th><th>{tr('org.col_effective', 'Hiệu lực')}</th><th /></tr></thead><tbody>
                  {d.relationships.map((r) => (
                    <tr key={r.id} {...dblRow(setSub, r)}>
                      <td><Badge text={relLbl(r.relationType)} css="primary" /></td>
                      <td>{r.direction === 'OUT' ? tr('org.dir_to', 'Đến →') : tr('org.dir_from', '← Từ')}</td>
                      <td>{r.otherName}</td><td>{r.networkName}</td>
                      <td>{r.ownershipPercent != null ? `${r.ownershipPercent}%` : '—'}</td>
                      <td className="muted">{d10(r.effectiveDate)}{r.expireDate ? ` → ${d10(r.expireDate)}` : ''}</td>
                      <td className="right">{isAdmin && <>
                        <button type="button" className="btn gray sm" style={ib} onClick={() => setRf({ id: r.id, dir: r.direction, networkId: r.networkId, otherId: r.otherId, relationType: r.relationType, ownershipPercent: r.ownershipPercent ?? '', note: r.note || '', effectiveDate: d10(r.effectiveDate) === '—' ? '' : d10(r.effectiveDate), expireDate: d10(r.expireDate) === '—' ? '' : d10(r.expireDate) })}><FilePenLine size={18} aria-hidden="true" />{tr('common.edit', 'Sửa')}</button>{' '}
                        <button type="button" className="btn danger sm" style={ib} onClick={() => delRel(r.id)}><Trash2 size={18} aria-hidden="true" />{tr('common.delete', 'Xóa')}</button></>}</td>
                    </tr>
                  ))}
                  {d.relationships.length === 0 && <tr><td colSpan={7} className="muted">{tr('org.rel_empty', 'Chưa có quan hệ liên kết.')}</td></tr>}
                </tbody></table></div>
                {rf && (
                  <form onSubmit={addRel} className="oc-form" style={{ marginTop: 12 }}>
                    <div><label>{tr('org.rel_type', 'Loại quan hệ')}</label><select value={rf.relationType} onChange={(e) => setRf({ ...rf, relationType: e.target.value })}>{Object.keys(REL_FB).map((k) => <option key={k} value={k}>{relLbl(k)}</option>)}</select></div>
                    <div><label>{tr('org.col_direction', 'Chiều')}</label><select value={rf.dir} onChange={(e) => setRf({ ...rf, dir: e.target.value })}><option value="OUT">{u.name} → {tr('org.other_org', 'tổ chức khác')}</option><option value="IN">{tr('org.other_org_cap', 'Tổ chức khác')} → {u.name}</option></select></div>
                    <div><label>{tr('org.col_linked_org', 'Tổ chức liên kết')} *</label><select required value={rf.otherId} onChange={(e) => setRf({ ...rf, otherId: e.target.value })}><option value="">{tr('org.pick', '— Chọn —')}</option>{orgs.filter((o) => o.id !== unitId).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></div>
                    <div><label>{tr('org.f.network_short', 'Mạng lưới')} *</label><select required value={rf.networkId} onChange={(e) => setRf({ ...rf, networkId: e.target.value })}><option value="">{tr('org.pick', '— Chọn —')}</option>{nets.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select></div>
                    <div><label>{tr('org.ownership_pct', 'Tỷ lệ sở hữu (%)')}</label><input type="number" min="0" max="100" step="0.01" value={rf.ownershipPercent} onChange={(e) => setRf({ ...rf, ownershipPercent: e.target.value })} /></div>
                    <div><label>{tr('org.effective_from', 'Hiệu lực từ')}</label><input type="date" value={rf.effectiveDate || ''} onChange={(e) => setRf({ ...rf, effectiveDate: e.target.value })} /></div>
                    <div><label>{tr('org.expire', 'Hết hạn')}</label><input type="date" value={rf.expireDate || ''} onChange={(e) => setRf({ ...rf, expireDate: e.target.value })} /></div>
                    <div><label>{tr('org.note', 'Ghi chú')}</label><input value={rf.note} onChange={(e) => setRf({ ...rf, note: e.target.value })} /></div>
                    <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8 }}>
                      <button className="btn sm" style={ib}><Save size={18} aria-hidden="true" />{tr('org.save_rel', 'Lưu quan hệ')}</button>
                      <button type="button" className="btn gray sm" style={ib} onClick={() => setRf(null)}><X size={18} aria-hidden="true" />{tr('common.cancel', 'Hủy')}</button>
                    </div>
                  </form>
                )}
              </>
            )}

            {tab === 'staff' && (
              <div className="table-wrap"><table><thead><tr><th>{tr('org.col_fullname', 'Họ tên')}</th><th>{tr('org.col_email', 'Email')}</th><th>{tr('org.f.head_title', 'Chức danh')}</th><th>{tr('org.col_emp_code', 'Mã NV')}</th><th>{tr('org.status', 'Trạng thái')}</th></tr></thead><tbody>
                {d.users.map((m) => (
                  <tr key={m.id} {...dblRow(setSub, m)}>
                    <td><span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><VinaAvatar src={m.avatarUrl} name={m.fullName || m.email} size={26} />{m.fullName}</span></td>
                    <td className="mono">{m.email}</td><td>{m.jobTitle || '—'}</td><td>{m.employeeCode || '—'}</td>
                    <td><Badge text={m.isActive ? tr('org.user_active', 'Hoạt động') : tr('org.user_locked', 'Đã khóa')} css={m.isActive ? 'success' : 'dark'} /></td>
                  </tr>
                ))}
                {d.users.length === 0 && <tr><td colSpan={5} className="muted">{tr('org.staff_empty', 'Chưa có nhân sự trong phạm vi bạn được xem.')}</td></tr>}
              </tbody></table></div>
            )}

            {tab === 'hist' && (
              <ol className="oc-timeline">
                {d.history.map((h) => (
                  <li key={h.id}>
                    <div><span className="badge primary">v{h.versionNo}</span> <strong>{changeLbl(h.changeType)}</strong> — {h.name}</div>
                    <div className="oc-muted" style={{ fontSize: 12 }}>{tr('org.hist_effective', 'Hiệu lực')} {d10(h.effectiveDate)}{h.expireDate ? ` → ${d10(h.expireDate)}` : ` → ${tr('org.hist_current', 'hiện tại')}`}{h.decisionNo ? ` · ${h.decisionNo}` : ''} · {h.changedBy || '—'}</div>
                    {h.reason && <div style={{ fontSize: 13 }}>{tr('org.hist_reason', 'Lý do')}: {h.reason}</div>}
                    {h.diffSummary && <div style={{ fontSize: 13 }}>{h.diffSummary}</div>}
                  </li>
                ))}
                {d.history.length === 0 && <li className="oc-muted">{tr('org.hist_empty', 'Chưa có lịch sử.')}</li>}
              </ol>
            )}
          </>
        )}
        <RowDetail title={tr('common.detail', 'Chi tiết')} item={sub} onClose={() => setSub(null)} />
      </div>
    </div>
  )
}
