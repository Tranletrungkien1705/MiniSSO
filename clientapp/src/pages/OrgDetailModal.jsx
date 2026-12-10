import React, { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { Badge, Flash, RowDetail, dblRow } from '../components/Ui'
import { VinaAvatar, VinaImageUploader, useVinaI18n } from '../vinacore-ui/index.js'

const REL_LABEL = { PARENT_SUBSIDIARY: 'Công ty mẹ - con', DISTRIBUTOR: 'Đại lý phân phối', JOINT_VENTURE: 'Liên doanh' }
const LIFECYCLE_LABEL = { Dissolved: 'Đã giải thể', Scheduled: 'Sắp hiệu lực', Active: 'Đang hoạt động' }
const ORG_TYPE = { TapDoan: 'Tập đoàn / Công ty mẹ', CongTyCon: 'Công ty con', ChiNhanh: 'Chi nhánh', DaiLy: 'Đại lý / Đối tác', PhongBan: 'Phòng ban / Khối' }
const CHANGE_TYPE = { ESTABLISH: 'Thành lập', RENAME: 'Đổi tên', REPARENT: 'Đổi cấp trên', CHANGE_HEAD: 'Đổi trưởng đơn vị', UPDATE_INFO: 'Cập nhật thông tin', MERGE: 'Sáp nhập', DISSOLVE: 'Giải thể' }
const TABS = [['info', 'Thông tin & Logo'], ['rel', 'Công ty con & Quan hệ liên kết'], ['staff', 'Nhân sự'], ['hist', 'Lịch sử Tổ chức']]
const d10 = (s) => (s ? String(s).slice(0, 10) : '—')

/** Màn chi tiết Tổ chức (mở bằng double-click) – 4 tab, cho phép sửa trực tiếp hồ sơ doanh nghiệp. */
export default function OrgDetailModal({ unitId, isAdmin, onClose, onChanged }) {
  const { t: tr } = useVinaI18n()
  const [d, setD] = useState(null)
  const [tab, setTab] = useState('info')
  const [msg, setMsg] = useState(null)
  const [nets, setNets] = useState([])
  const [rf, setRf] = useState(null)
  const [sub, setSub] = useState(null)
  const [orgs, setOrgs] = useState([])
  const [editInfo, setEditInfo] = useState(null)
  const [savingInfo, setSavingInfo] = useState(false)

  const load = useCallback(() => api.orgDetail(unitId).then((r) => setD(r.data)).catch((e) => setMsg({ ok: false, text: e.message })), [unitId])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (isAdmin) { api.networks().then((r) => setNets(r.data)).catch(() => {}); api.orgUnits().then((r) => setOrgs(r.data)).catch(() => {}) } }, [isAdmin])

  const addRel = async (e) => {
    e.preventDefault()
    try {
      const out = rf.dir === 'OUT'
      const common = {
        ownershipPercent: rf.ownershipPercent === '' ? null : Number(rf.ownershipPercent), note: rf.note,
        effectiveDate: rf.effectiveDate || null, expireDate: rf.expireDate || null
      }
      if (rf.id) await api.updateRelationship(rf.id, common)
      else await api.createRelationship({
        networkId: rf.networkId, sourceOrgId: out ? unitId : rf.otherId, targetOrgId: out ? rf.otherId : unitId,
        relationType: rf.relationType, ...common
      })
      setRf(null); setMsg({ ok: true, text: rf.id ? 'Đã cập nhật quan hệ liên kết.' : 'Đã thêm quan hệ liên kết.' }); load()
    } catch (err) { setMsg({ ok: false, text: err.message }) }
  }
  const delRel = async (id) => {
    if (!window.confirm('Xóa quan hệ liên kết này?')) return
    try { await api.deleteRelationship(id); load() } catch (err) { setMsg({ ok: false, text: err.message }) }
  }

  const u = d?.unit
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal xl" role="dialog" aria-label="Chi tiết tổ chức" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ marginBottom: 12, alignItems: 'center' }}>
          {u && <VinaAvatar src={u.logoUrl} name={u.name} size={40} shape="rounded" />}
          <h2 style={{ flex: 1, margin: 0 }}>{u ? u.name : 'Chi tiết tổ chức'} {u && <span className="muted mono" style={{ fontSize: 13 }}>{u.code}</span>}</h2>
          <button type="button" className="btn gray sm" style={{ flex: 'none' }} onClick={onClose}>Đóng</button>
        </div>
        <Flash msg={msg} />
        {!d && !msg && <p className="muted">Đang tải…</p>}
        {d && (
          <>
            <div className="tabs" role="tablist">
              {TABS.map(([k, t]) => <button type="button" key={k} role="tab" aria-selected={tab === k} className={`tab-btn${tab === k ? ' active' : ''}`} onClick={() => setTab(k)}>{t}</button>)}
            </div>

            {tab === 'info' && (
              <>
                <div className="row" style={{ alignItems: 'center', marginBottom: 10 }}>
                  <div style={{ flex: 1 }}>
                    {isAdmin && (
                      <VinaImageUploader label="Logo tổ chức" shape="rounded" value={u.logoUrl || ''} removable={true} uploadEndpoint="/api/v1/media/upload"
                        ownerType="org" ownerId={u.id} onChange={() => { load(); onChanged?.() }} onRemove={() => { load(); onChanged?.() }} />
                    )}
                  </div>
                  {isAdmin && !editInfo && u.lifecycleState !== 'Dissolved' && (
                    <button
                      type="button"
                      className="btn sm"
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
                        reason: 'Cập nhật hồ sơ tổ chức'
                      })}
                    >
                      ✏️ Sửa thông tin tổ chức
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
                          seatCount: Number(editInfo.seatCount) || 0,
                          effectiveDate: new Date().toISOString().slice(0, 10)
                        })
                        setEditInfo(null)
                        setMsg({ ok: true, text: 'Đã lưu hồ sơ tổ chức vào DB và ghi nhận lịch sử.' })
                        await load()
                        onChanged?.()
                      } catch (err) {
                        setMsg({ ok: false, text: err.message || 'Không thể lưu hồ sơ tổ chức.' })
                      } finally {
                        setSavingInfo(false)
                      }
                    }}
                  >
                    <div><label>Tên đơn vị *</label><input required value={editInfo.name} onChange={(e) => setEditInfo({ ...editInfo, name: e.target.value })} /></div>
                    <div><label>Tên pháp nhân</label><input value={editInfo.legalName} onChange={(e) => setEditInfo({ ...editInfo, legalName: e.target.value })} /></div>
                    <div><label>Loại hình tổ chức</label>
                      <select value={editInfo.orgType} onChange={(e) => setEditInfo({ ...editInfo, orgType: e.target.value })}>
                        {Object.entries(ORG_TYPE).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                      </select></div>
                    <div><label>Mạng lưới</label>
                      <select value={editInfo.networkId} onChange={(e) => setEditInfo({ ...editInfo, networkId: e.target.value })}>
                        <option value="">— Chọn mạng lưới —</option>
                        {nets.map((n) => <option key={n.id} value={n.id}>{n.name} ({n.code})</option>)}
                      </select></div>
                    <div><label>Mã số thuế (MST)</label><input value={editInfo.taxCode} onChange={(e) => setEditInfo({ ...editInfo, taxCode: e.target.value })} /></div>
                    <div><label>Người đại diện pháp luật</label><input value={editInfo.representativeName} onChange={(e) => setEditInfo({ ...editInfo, representativeName: e.target.value })} /></div>
                    <div><label>Số điện thoại</label><input value={editInfo.phone} onChange={(e) => setEditInfo({ ...editInfo, phone: e.target.value })} /></div>
                    <div><label>Email liên hệ</label><input type="email" value={editInfo.email} onChange={(e) => setEditInfo({ ...editInfo, email: e.target.value })} /></div>
                    <div><label>Website</label><input value={editInfo.website} onChange={(e) => setEditInfo({ ...editInfo, website: e.target.value })} /></div>
                    <div><label>Mã trung tâm chi phí</label><input value={editInfo.costCenterCode} onChange={(e) => setEditInfo({ ...editInfo, costCenterCode: e.target.value })} /></div>
                    <div><label>Trưởng đơn vị</label><input value={editInfo.headName} onChange={(e) => setEditInfo({ ...editInfo, headName: e.target.value })} /></div>
                    <div><label>Chức danh trưởng đơn vị</label><input value={editInfo.headJobTitle} onChange={(e) => setEditInfo({ ...editInfo, headJobTitle: e.target.value })} /></div>
                    <div style={{ gridColumn: '1 / -1' }}><label>Địa chỉ trụ sở</label><input value={editInfo.address} onChange={(e) => setEditInfo({ ...editInfo, address: e.target.value })} /></div>
                    <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8 }}>
                      <button type="submit" className="btn sm" disabled={savingInfo}>{savingInfo ? 'Đang lưu...' : 'Lưu hồ sơ tổ chức'}</button>
                      <button type="button" className="btn gray sm" onClick={() => setEditInfo(null)}>Hủy</button>
                    </div>
                  </form>
                ) : (
                  <dl className="detail-grid">
                    <div><dt>Tên pháp nhân</dt><dd>{u.legalName || u.name}</dd></div>
                    <div><dt>Loại hình tổ chức</dt><dd>{ORG_TYPE[u.orgType] || u.orgType || '—'}</dd></div>
                    <div><dt>Mã số thuế</dt><dd>{u.taxCode || '—'}</dd></div>
                    <div><dt>Người đại diện pháp luật</dt><dd>{u.representativeName || '—'}</dd></div>
                    <div><dt>Địa chỉ trụ sở</dt><dd>{u.address || '—'}</dd></div>
                    <div><dt>Số điện thoại</dt><dd>{u.phone || '—'}</dd></div>
                    <div><dt>Email liên hệ</dt><dd>{u.email || '—'}</dd></div>
                    <div><dt>Website</dt><dd>{u.website || '—'}</dd></div>
                    <div><dt>Mạng lưới</dt><dd>{d.network ? `${d.network.name} (${d.network.code})` : '—'}</dd></div>
                    <div><dt>Công ty / đơn vị cấp trên</dt><dd>{d.parent ? `${d.parent.name} (${d.parent.code})` : '— (đơn vị gốc)'}</dd></div>
                    <div><dt>Trưởng đơn vị</dt><dd>{u.headName || '—'}{u.headJobTitle ? ` · ${u.headJobTitle}` : ''}</dd></div>
                    <div><dt>Mã trung tâm chi phí</dt><dd>{u.costCenterCode || '—'}</dd></div>
                    <div><dt>Định biên</dt><dd>{d.users.length} / {u.seatCount}</dd></div>
                    <div><dt>Trạng thái</dt><dd>{tr(`org.lifecycle.${u.lifecycleState}`, LIFECYCLE_LABEL[u.lifecycleState] || 'Đang hoạt động')}</dd></div>
                    <div><dt>Hiệu lực từ</dt><dd>{d10(u.effectiveDate)}</dd></div>
                  </dl>
                )}
              </>
            )}

            {tab === 'rel' && (
              <>
                <h3 style={{ margin: '4px 0 6px', fontSize: 14 }}>Công ty con / đơn vị trực thuộc ({d.children.length})</h3>
                <div className="table-wrap"><table><thead><tr><th>Mã</th><th>Tên</th><th>MST</th><th>Trạng thái</th></tr></thead><tbody>
                  {d.children.map((c) => <tr key={c.id} {...dblRow(setSub, c)}><td className="mono">{c.code}</td><td>{c.name}</td><td>{c.taxCode || '—'}</td><td>{tr(`org.lifecycle.${c.lifecycleState}`, LIFECYCLE_LABEL[c.lifecycleState] || c.lifecycleState)}</td></tr>)}
                  {d.children.length === 0 && <tr><td colSpan={4} className="muted">Không có đơn vị trực thuộc.</td></tr>}
                </tbody></table></div>
                <div className="row" style={{ alignItems: 'center', margin: '14px 0 6px' }}>
                  <h3 style={{ margin: 0, fontSize: 14, flex: 1 }}>Quan hệ liên kết ({d.relationships.length})</h3>
                  {isAdmin && <button type="button" className="btn sm" style={{ flex: 'none' }} onClick={() => setRf({ dir: 'OUT', networkId: d.network?.id || nets[0]?.id || '', otherId: '', relationType: 'PARENT_SUBSIDIARY', ownershipPercent: '', note: '', effectiveDate: new Date().toISOString().slice(0, 10), expireDate: '' })}>+ Thêm quan hệ</button>}
                </div>
                <div className="table-wrap"><table><thead><tr><th>Loại</th><th>Chiều</th><th>Tổ chức liên kết</th><th>Mạng lưới</th><th>Sở hữu</th><th>Hiệu lực</th><th /></tr></thead><tbody>
                  {d.relationships.map((r) => (
                    <tr key={r.id} {...dblRow(setSub, r)}>
                      <td><Badge text={REL_LABEL[r.relationType] || r.relationType} css="primary" /></td>
                      <td>{r.direction === 'OUT' ? 'Đến →' : '← Từ'}</td>
                      <td>{r.otherName}</td><td>{r.networkName}</td>
                      <td>{r.ownershipPercent != null ? `${r.ownershipPercent}%` : '—'}</td>
                      <td className="muted">{d10(r.effectiveDate)}{r.expireDate ? ` → ${d10(r.expireDate)}` : ''}</td>
                      <td className="right">{isAdmin && <>
                        <button type="button" className="btn gray sm" onClick={() => setRf({ id: r.id, dir: r.direction, networkId: r.networkId, otherId: r.otherId, relationType: r.relationType, ownershipPercent: r.ownershipPercent ?? '', note: r.note || '', effectiveDate: d10(r.effectiveDate) === '—' ? '' : d10(r.effectiveDate), expireDate: d10(r.expireDate) === '—' ? '' : d10(r.expireDate) })}>Sửa</button>{' '}
                        <button type="button" className="btn danger sm" onClick={() => delRel(r.id)}>Xóa</button></>}</td>
                    </tr>
                  ))}
                  {d.relationships.length === 0 && <tr><td colSpan={7} className="muted">Chưa có quan hệ liên kết.</td></tr>}
                </tbody></table></div>
                {rf && (
                  <form onSubmit={addRel} className="oc-form" style={{ marginTop: 12 }}>
                    <div><label>Loại quan hệ</label><select value={rf.relationType} onChange={(e) => setRf({ ...rf, relationType: e.target.value })}>{Object.entries(REL_LABEL).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
                    <div><label>Chiều</label><select value={rf.dir} onChange={(e) => setRf({ ...rf, dir: e.target.value })}><option value="OUT">{u.name} → tổ chức khác</option><option value="IN">Tổ chức khác → {u.name}</option></select></div>
                    <div><label>Tổ chức liên kết *</label><select required value={rf.otherId} onChange={(e) => setRf({ ...rf, otherId: e.target.value })}><option value="">— Chọn —</option>{orgs.filter((o) => o.id !== unitId).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></div>
                    <div><label>Mạng lưới *</label><select required value={rf.networkId} onChange={(e) => setRf({ ...rf, networkId: e.target.value })}>{nets.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select></div>
                    <div><label>Tỷ lệ sở hữu (%)</label><input type="number" min="0" max="100" step="0.01" value={rf.ownershipPercent} onChange={(e) => setRf({ ...rf, ownershipPercent: e.target.value })} /></div>
                    <div><label>Hiệu lực từ</label><input type="date" value={rf.effectiveDate || ''} onChange={(e) => setRf({ ...rf, effectiveDate: e.target.value })} /></div>
                    <div><label>Hết hạn</label><input type="date" value={rf.expireDate || ''} onChange={(e) => setRf({ ...rf, expireDate: e.target.value })} /></div>
                    <div><label>Ghi chú</label><input value={rf.note} onChange={(e) => setRf({ ...rf, note: e.target.value })} /></div>
                    <div style={{ gridColumn: '1 / -1' }}><button className="btn sm">Lưu quan hệ</button> <button type="button" className="btn gray sm" onClick={() => setRf(null)}>Hủy</button></div>
                  </form>
                )}
              </>
            )}

            {tab === 'staff' && (
              <div className="table-wrap"><table><thead><tr><th>Họ tên</th><th>Email</th><th>Chức danh</th><th>Mã NV</th><th>Trạng thái</th></tr></thead><tbody>
                {d.users.map((m) => (
                  <tr key={m.id} {...dblRow(setSub, m)}>
                    <td><span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><VinaAvatar src={m.avatarUrl} name={m.fullName || m.email} size={26} />{m.fullName}</span></td>
                    <td className="mono">{m.email}</td><td>{m.jobTitle || '—'}</td><td>{m.employeeCode || '—'}</td>
                    <td><Badge text={m.isActive ? 'Hoạt động' : 'Đã khóa'} css={m.isActive ? 'success' : 'dark'} /></td>
                  </tr>
                ))}
                {d.users.length === 0 && <tr><td colSpan={5} className="muted">Chưa có nhân sự trong phạm vi bạn được xem.</td></tr>}
              </tbody></table></div>
            )}

            {tab === 'hist' && (
              <ol className="oc-timeline">
                {d.history.map((h) => (
                  <li key={h.id}>
                    <div><span className="badge primary">v{h.versionNo}</span> <strong>{CHANGE_TYPE[h.changeType] || h.changeType}</strong> — {h.name}</div>
                    <div className="oc-muted" style={{ fontSize: 12 }}>Hiệu lực {d10(h.effectiveDate)}{h.expireDate ? ` → ${d10(h.expireDate)}` : ' → hiện tại'}{h.decisionNo ? ` · ${h.decisionNo}` : ''} · {h.changedBy || '—'}</div>
                    {h.reason && <div style={{ fontSize: 13 }}>Lý do: {h.reason}</div>}
                    {h.diffSummary && <div style={{ fontSize: 13 }}>{h.diffSummary}</div>}
                  </li>
                ))}
                {d.history.length === 0 && <li className="oc-muted">Chưa có lịch sử.</li>}
              </ol>
            )}
          </>
        )}
        <RowDetail title="Chi tiết" item={sub} onClose={() => setSub(null)} />
      </div>
    </div>
  )
}
