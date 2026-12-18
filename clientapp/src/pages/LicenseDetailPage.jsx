import React, { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft, BadgeCheck, Ban, CalendarPlus, ChevronRight, Copy, KeyRound,
  Loader2, RefreshCw, RotateCcw, Save, ScrollText, ShieldAlert, Trash2, Users
} from 'lucide-react'
import { api } from '../api'
import { Badge, Field, Flash, fmtDateTime } from '../components/Ui'

const BRAND = '#00703c'
const ib = { display: 'inline-flex', alignItems: 'center', gap: 6 }

export default function LicenseDetailPage({ mode = 'detail' }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const isCreate = mode === 'create' || !id || id === 'new'

  const [loading, setLoading] = useState(!isCreate)
  const [saving, setSaving] = useState(false)
  const [tab, setTab] = useState('info')
  const [msg, setMsg] = useState(null)
  const [data, setData] = useState(null)
  const [issuedKey, setIssuedKey] = useState(location.state?.issuedKey || '')
  const [renewDays, setRenewDays] = useState(365)

  const [f, setF] = useState({
    ownerName: '',
    planName: 'Enterprise Fleet',
    maxSeats: 50,
    allowedAppSlugs: '',
    allowedHosts: '',
    notes: '',
    expiresAt: ''
  })

  const up = (k, v) => setF((p) => ({ ...p, [k]: v }))

  const loadDetail = useCallback(async () => {
    if (isCreate) return
    setLoading(true)
    try {
      const r = await api.licenseDetail(id)
      const d = r.data
      setData(d)
      const l = d.license
      setF({
        ownerName: l.ownerName || '',
        planName: l.planName || 'Enterprise Fleet',
        maxSeats: l.maxSeats || 50,
        allowedAppSlugs: l.allowedAppSlugs || '',
        allowedHosts: l.allowedHosts || '',
        notes: l.notes || '',
        expiresAt: l.expiresAt ? String(l.expiresAt).slice(0, 10) : ''
      })
      document.title = `MiniSSO — License ${l.ownerName}`
    } catch (e) {
      setMsg({ ok: false, text: e.message || 'Không thể tải chi tiết bản quyền.' })
    } finally {
      setLoading(false)
    }
  }, [id, isCreate])

  useEffect(() => {
    if (location.state?.issuedKey) {
      setIssuedKey(location.state.issuedKey)
    }
  }, [location.state?.issuedKey])

  useEffect(() => {
    if (isCreate) {
      document.title = 'MiniSSO — Cấp bản quyền sử dụng mới'
      setLoading(false)
    } else {
      loadDetail()
    }
  }, [isCreate, loadDetail])

  const save = async (e) => {
    if (e) e.preventDefault()
    if (saving) return
    setMsg(null)
    if (!f.ownerName.trim()) {
      setMsg({ ok: false, text: 'Cần nhập tên chủ sở hữu / tổ chức.' })
      return
    }
    setSaving(true)
    try {
      const payload = {
        ownerName: f.ownerName.trim(),
        planName: f.planName.trim(),
        maxSeats: Number(f.maxSeats) || 50,
        allowedAppSlugs: f.allowedAppSlugs.trim(),
        allowedHosts: f.allowedHosts.trim(),
        notes: f.notes,
        expiresAt: f.expiresAt ? new Date(`${f.expiresAt}T23:59:59Z`).toISOString() : null,
        clearExpiry: !isCreate && !f.expiresAt
      }
      if (isCreate) {
        const res = await api.issueLicense(payload)
        if (res.data?.licenseKey) setIssuedKey(res.data.licenseKey)
        navigate(`/licenses/${res.data.id}`, { replace: true, state: { issuedKey: res.data.licenseKey } })
      } else {
        await api.updateLicense(id, payload)
        setMsg({ ok: true, text: 'Đã lưu thay đổi bản quyền SaaS.' })
        await loadDetail()
      }
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    } finally {
      setSaving(false)
    }
  }

  const renew = async () => {
    const days = Number(renewDays)
    if (!Number.isFinite(days) || days <= 0) {
      setMsg({ ok: false, text: 'Số ngày gia hạn không hợp lệ.' })
      return
    }
    try {
      await api.renewLicense(id, days)
      setMsg({ ok: true, text: `Đã gia hạn thêm ${days} ngày.` })
      await loadDetail()
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    }
  }

  const toggleRevoke = async () => {
    try {
      await api.revokeLicense(id)
      setMsg({ ok: true, text: data?.license?.isActive ? 'Đã thu hồi bản quyền.' : 'Đã khôi phục bản quyền.' })
      await loadDetail()
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    }
  }

  const remove = async () => {
    if (!window.confirm(`Xác nhận xóa vĩnh viễn bản quyền của ${data?.license?.ownerName}?`)) return
    try {
      await api.deleteLicense(id)
      navigate('/licenses', { replace: true })
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    }
  }

  if (loading) {
    return (
      <div className="card" style={{ padding: 28, textAlign: 'center' }}>
        <p className="muted" style={{ ...ib, justifyContent: 'center', margin: 0 }}>
          <Loader2 size={18} className="spin" /> Đang tải chi tiết bản quyền SaaS…
        </p>
      </div>
    )
  }

  const l = data?.license
  const m = data?.metrics || {}
  if (!isCreate && !l) {
    return (
      <div className="card">
        <Flash msg={msg || { ok: false, text: 'Không tìm thấy bản quyền.' }} />
        <Link to="/licenses" className="btn gray sm" style={ib}><ArrowLeft size={15} /> Quay lại danh sách</Link>
      </div>
    )
  }

  const statusCss = !l?.isActive ? 'dark' : l?.isExpired ? 'danger' : 'success'

  return (
    <div className="ws-page" data-no-row-detail="true">
      <nav className="ws-breadcrumb" aria-label="Breadcrumb">
        <Link to="/">MiniSSO</Link>
        <ChevronRight size={14} />
        <Link to="/licenses">Bản quyền sử dụng & Hạn mức</Link>
        <ChevronRight size={14} />
        <span className="ws-bc-current">{isCreate ? 'Cấp bản quyền mới' : l.ownerName}</span>
      </nav>

      <div className="card ws-header-card">
        <div className="ws-header-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: '1 1 300px' }}>
            <Link to="/licenses" className="btn gray sm" style={{ ...ib, flex: 'none' }}>
              <ArrowLeft size={15} /> Quay lại danh sách
            </Link>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: '#e6f4ec', color: BRAND, display: 'grid', placeItems: 'center', flex: 'none' }}>
              <BadgeCheck size={22} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h1 style={{ margin: 0, fontSize: 20 }}>{isCreate ? 'Cấp bản quyền SaaS mới' : l.ownerName}</h1>
                {!isCreate && <span className="pill mono">{l.licenseKeyMasked}</span>}
                {!isCreate && <Badge text={l.statusLabel} css={statusCss} />}
              </div>
              <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                {isCreate ? 'Khởi tạo License Key cho tổ chức, cấu hình hạn mức Seats, ứng dụng và tên miền.' : `Gói ${l.planName} · Hạn mức ${l.maxSeats} seats · Hết hạn: ${l.expiresAt ? fmtDateTime(l.expiresAt) : 'Vĩnh viễn'}`}
              </div>
            </div>
          </div>

          <div className="ws-actions">
            {!isCreate && (
              <button type="button" className="btn gray sm" style={ib} onClick={loadDetail}>
                <RefreshCw size={14} /> Làm mới
              </button>
            )}
            <button type="button" className="btn sm" style={{ ...ib, background: BRAND }} disabled={saving} onClick={save}>
              {saving ? <Loader2 size={14} className="spin" /> : <Save size={14} />}
              {isCreate ? 'Cấp mã bản quyền' : 'Lưu thay đổi'}
            </button>
            {!isCreate && (
              <>
                <button type="button" className="btn gray sm" style={ib} onClick={toggleRevoke}>
                  {l.isActive ? <Ban size={14} /> : <RotateCcw size={14} />}
                  {l.isActive ? 'Thu hồi' : 'Khôi phục'}
                </button>
                <button type="button" className="btn danger sm" style={ib} onClick={remove}>
                  <Trash2 size={14} /> Xóa
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      <Flash msg={msg} />

      {issuedKey && (
        <div className="card" style={{ borderColor: '#f59e0b', background: '#fffbeb' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ color: '#92400e' }}>License Key vừa cấp (Chỉ hiển thị đầy đủ 1 lần)</strong>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn sm"
                style={{ ...ib, background: BRAND }}
                onClick={() => { navigator.clipboard?.writeText(issuedKey); setMsg({ ok: true, text: 'Đã sao chép License Key.' }) }}
              >
                <Copy size={14} /> Sao chép Key
              </button>
              <button type="button" className="btn gray sm" onClick={() => setIssuedKey('')}>Ẩn</button>
            </div>
          </div>
          <div className="secret-box">{issuedKey}</div>
        </div>
      )}

      {!isCreate && (
        <>
          <div className="grid kpis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', marginBottom: 16 }}>
            <div className="kpi">
              <span className="kpi-ico"><Users size={18} /></span>
              <div className="v">{m.maxReportedSeats ?? 0} / {l.maxSeats}</div>
              <div className="l">Hạn mức Seats (Peak / Max)</div>
              <div className="s" style={{ color: (m.seatOverage || 0) > 0 ? '#dc2626' : undefined }}>
                {(m.seatOverage || 0) > 0 ? `Vượt +${m.seatOverage} seats` : 'Trong hạn mức cấp phép'}
              </div>
            </div>
            <div className="kpi">
              <span className="kpi-ico"><KeyRound size={18} /></span>
              <div className="v">{m.totalChecks ?? 0}</div>
              <div className="l">Tổng lượt kiểm tra</div>
              <div className="s">{m.deniedChecks ?? 0} lượt bị từ chối</div>
            </div>
            <div className="kpi">
              <span className={`kpi-ico ${(m.overSeatChecks || 0) > 0 ? 'danger' : ''}`}><ShieldAlert size={18} /></span>
              <div className="v" style={{ color: (m.overSeatChecks || 0) > 0 ? '#dc2626' : BRAND }}>
                {m.overSeatChecks ?? 0}
              </div>
              <div className="l">Cảnh báo vượt Seat (OverSeat)</div>
              <div className="s">{m.shadowHostChecks ?? 0} cảnh báo ShadowHost</div>
            </div>
            <div className="kpi">
              <span className="kpi-ico"><BadgeCheck size={18} /></span>
              <div className="v">{l.planName}</div>
              <div className="l">Gói cước & Hạn dùng</div>
              <div className="s">{l.expiresAt ? fmtDateTime(l.expiresAt) : 'Vĩnh viễn'}</div>
            </div>
          </div>

          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'info'} className={`tab-btn${tab === 'info' ? ' active' : ''}`} style={ib} onClick={() => setTab('info')}>
              <KeyRound size={15} /> 1. Cấu hình Hạn mức & Gia hạn
            </button>
            <button type="button" role="tab" aria-selected={tab === 'logs'} className={`tab-btn${tab === 'logs' ? ' active' : ''}`} style={ib} onClick={() => setTab('logs')}>
              <ScrollText size={15} /> 2. Nhật ký kiểm tra & Vượt Seat ({(data?.checkLogs || []).length})
            </button>
            <button type="button" role="tab" aria-selected={tab === 'audit'} className={`tab-btn${tab === 'audit' ? ' active' : ''}`} style={ib} onClick={() => setTab('audit')}>
              <ShieldAlert size={15} /> 3. Nhật ký kiểm toán ({(data?.auditLogs || []).length})
            </button>
          </div>
        </>
      )}

      {(isCreate || tab === 'info') && (
        <>
          <form onSubmit={save} className="card">
            <h2 style={{ marginTop: 0 }}>{isCreate ? 'Thông tin cấp bản quyền mới' : 'Hồ sơ & Hạn mức bản quyền'}</h2>
            <div className="ws-form-grid">
              <Field label="Chủ sở hữu / Tổ chức *"><input required value={f.ownerName} onChange={(e) => up('ownerName', e.target.value)} placeholder="Công ty Cổ phần..." /></Field>
              <Field label="Gói cước"><input value={f.planName} onChange={(e) => up('planName', e.target.value)} placeholder="Enterprise Fleet" /></Field>
              <Field label="Số Seats tối đa"><input type="number" min={1} value={f.maxSeats} onChange={(e) => up('maxSeats', e.target.value)} /></Field>
              <Field label="Ngày hết hạn (để trống = Vĩnh viễn)"><input type="date" value={f.expiresAt} onChange={(e) => up('expiresAt', e.target.value)} /></Field>
              <div style={{ gridColumn: '1 / -1' }}>
                <Field label="App Slugs được phép (csv, để trống = tất cả 39 ứng dụng)">
                  <input className="mono" value={f.allowedAppSlugs} onChange={(e) => up('allowedAppSlugs', e.target.value)} placeholder="minidms,minihtc,qinvoicelite" />
                </Field>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <Field label="Allowed Hosts (csv, để trống = không khóa domain)">
                  <input className="mono" value={f.allowedHosts} onChange={(e) => up('allowedHosts', e.target.value)} placeholder="minidms-tk.onrender.com" />
                </Field>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <Field label="Ghi chú nội bộ"><input value={f.notes} onChange={(e) => up('notes', e.target.value)} /></Field>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
              <button type="submit" className="btn" style={{ ...ib, background: BRAND }} disabled={saving}>
                {saving ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
                {isCreate ? 'Cấp mã bản quyền' : 'Lưu thay đổi'}
              </button>
              <Link to="/licenses" className="btn gray" style={ib}>Hủy</Link>
            </div>
          </form>

          {!isCreate && (
            <div className="card">
              <h2 style={{ marginTop: 0 }}>Gia hạn nhanh bản quyền</h2>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <input type="number" min={1} max={3650} style={{ maxWidth: 160 }} value={renewDays} onChange={(e) => setRenewDays(e.target.value)} />
                <span className="muted" style={{ fontSize: 13 }}>ngày cộng thêm tính từ ngày hết hạn hiện tại (hoặc hôm nay nếu đã hết hạn)</span>
                <button type="button" className="btn sm" style={{ ...ib, background: BRAND }} onClick={renew}>
                  <CalendarPlus size={14} /> Gia hạn +{renewDays} ngày
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {!isCreate && tab === 'logs' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0' }}>
            <h2 style={{ margin: 0 }}>Nhật ký kiểm tra License ({(data?.checkLogs || []).length})</h2>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>App Slug</th>
                  <th>Instance Host</th>
                  <th>Remote IP</th>
                  <th>Seats báo cáo</th>
                  <th>Kết quả & Cờ cảnh báo</th>
                  <th>Thông điệp</th>
                </tr>
              </thead>
              <tbody>
                {(data?.checkLogs || []).map((log) => (
                  <tr key={log.id}>
                    <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(log.checkedAt)}</td>
                    <td className="mono">{log.appSlug || '—'}</td>
                    <td className="mono">{log.instanceHost || '—'}</td>
                    <td className="mono">{log.remoteIp || '—'}</td>
                    <td style={{ fontWeight: (log.reportedSeats || 0) > l.maxSeats ? 700 : 400, color: (log.reportedSeats || 0) > l.maxSeats ? '#dc2626' : undefined }}>
                      {log.reportedSeats ?? '—'}
                    </td>
                    <td>
                      <Badge text={log.result ? 'Hợp lệ' : 'Từ chối'} css={log.result ? 'success' : 'danger'} />
                      {log.alertFlag && log.alertFlag !== 'Normal' && (
                        <span className="pill" style={{ marginLeft: 4, background: '#fef2f2', color: '#b91c1c' }}>{log.alertFlag}</span>
                      )}
                    </td>
                    <td style={{ fontSize: 12.5 }}>{log.message || '—'}</td>
                  </tr>
                ))}
                {(data?.checkLogs || []).length === 0 && (
                  <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 24 }}>Chưa có lượt gọi kiểm tra bản quyền nào.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!isCreate && tab === 'audit' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0' }}>
            <h2 style={{ margin: 0 }}>Nhật ký kiểm toán bản quyền ({(data?.auditLogs || []).length})</h2>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Thời gian</th><th>Mức độ</th><th>Hành động</th><th>Tác nhân</th><th>Chi tiết</th></tr>
              </thead>
              <tbody>
                {(data?.auditLogs || []).map((a) => (
                  <tr key={a.id}>
                    <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(a.createdAt)}</td>
                    <td><Badge text={a.severity} css={a.severity === 'WARN' ? 'warning' : a.severity === 'CRITICAL' ? 'danger' : 'info'} /></td>
                    <td className="mono">{a.action}</td>
                    <td className="mono">{a.actorEmail || '—'}</td>
                    <td>{a.detail}</td>
                  </tr>
                ))}
                {(data?.auditLogs || []).length === 0 && (
                  <tr><td colSpan={5} className="muted" style={{ textAlign: 'center', padding: 24 }}>Chưa có nhật ký kiểm toán nào.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
