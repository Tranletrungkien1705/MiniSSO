import React, { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { Badge, ExportToolbarButtons, Field, Flash, Modal, Pagination, fmtDateTime, RowDetail, dblRow } from '../components/Ui'

export default function LicensesPage({ onExport, exporting }) {
  const [tab, setTab] = useState('licenses')
  const [detail, setDetail] = useState(null)
  const [msg, setMsg] = useState(null)

  // Licenses state
  const [licenses, setLicenses] = useState([])
  const [licTotal, setLicTotal] = useState(0)
  const [licPage, setLicPage] = useState(1)
  const [licPageSize, setLicPageSize] = useState(15)
  const [licQ, setLicQ] = useState('')
  const [licStatus, setLicStatus] = useState('')
  const [showIssue, setShowIssue] = useState(false)
  const [editLic, setEditLic] = useState(null)
  const [issuedKey, setIssuedKey] = useState('')

  // Logs state
  const [logs, setLogs] = useState([])
  const [logTotal, setLogTotal] = useState(0)
  const [logPage, setLogPage] = useState(1)
  const [logPageSize, setLogPageSize] = useState(15)
  const [logQ, setLogQ] = useState('')
  const [logAppSlug, setLogAppSlug] = useState('')
  const [logResult, setLogResult] = useState('')

  const loadLicenses = useCallback(() => {
    api.licenses({ q: licQ, status: licStatus, page: licPage, pageSize: licPageSize })
      .then((r) => {
        setLicenses(r.data.items || [])
        setLicTotal(r.data.total || 0)
      })
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [licQ, licStatus, licPage, licPageSize])

  const loadLogs = useCallback(() => {
    api.licenseLogs({ q: logQ, appSlug: logAppSlug, result: logResult, page: logPage, pageSize: logPageSize })
      .then((r) => {
        setLogs(r.data.items || [])
        setLogTotal(r.data.total || 0)
      })
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [logQ, logAppSlug, logResult, logPage, logPageSize])

  useEffect(() => {
    if (tab === 'licenses') loadLicenses()
    else loadLogs()
  }, [tab, loadLicenses, loadLogs])

  const renew = async (lic) => {
    const input = window.prompt(`Gia hạn bản quyền cho ${lic.ownerName} thêm bao nhiêu ngày?`, '365')
    if (!input) return
    const days = Number(input)
    if (!Number.isFinite(days) || days <= 0) {
      setMsg({ ok: false, text: 'Số ngày gia hạn không hợp lệ.' })
      return
    }
    try {
      await api.renewLicense(lic.id, days)
      setMsg({ ok: true, text: `Đã gia hạn thêm ${days} ngày.` })
      loadLicenses()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const revoke = async (lic) => {
    try {
      await api.revokeLicense(lic.id)
      setMsg({ ok: true, text: lic.isActive ? 'Đã thu hồi bản quyền.' : 'Đã khôi phục bản quyền.' })
      loadLicenses()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const remove = async (lic) => {
    if (!window.confirm(`Xóa bản quyền của ${lic.ownerName}?`)) return
    try {
      await api.deleteLicense(lic.id)
      setMsg({ ok: true, text: 'Đã xóa bản quyền.' })
      loadLicenses()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  return (
    <>
      <div className="toolbar">
        <h1 style={{ margin: 0, flex: 1 }}>Bản quyền sử dụng &amp; Nhật ký Kiểm tra</h1>
        <ExportToolbarButtons exporting={exporting} onExport={onExport} />
        {tab === 'licenses' && (
          <button type="button" className="btn sm" onClick={() => setShowIssue(true)}>+ Cấp bản quyền</button>
        )}
      </div>

      <Flash msg={msg} />

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'licenses' ? 'active' : ''}`} onClick={() => setTab('licenses')}>
          Danh sách Bản quyền ({licTotal})
        </button>
        <button type="button" className={`tab-btn ${tab === 'logs' ? 'active' : ''}`} onClick={() => setTab('logs')}>
          Nhật ký kiểm tra bản quyền
        </button>
      </div>

      {tab === 'licenses' ? (
        <>
          <div className="filter-bar">
            <input
              placeholder="Tìm theo chủ sở hữu, gói cước, app..."
              value={licQ}
              onChange={(e) => { setLicQ(e.target.value); setLicPage(1) }}
            />
            <select value={licStatus} onChange={(e) => { setLicStatus(e.target.value); setLicPage(1) }}>
              <option value="">Tất cả trạng thái</option>
              <option value="active">Hợp lệ</option>
              <option value="expired">Hết hạn</option>
              <option value="revoked">Đã thu hồi</option>
            </select>
          </div>

          <div className="card" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>License (Đã che)</th>
                    <th>Chủ sở hữu / Tổ chức</th>
                    <th>Gói cước</th>
                    <th>Seats</th>
                    <th>App / Host</th>
                    <th>Hết hạn</th>
                    <th>Trạng thái</th>
                    <th className="right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {licenses.map((l) => (
                    <tr key={l.id} className="dbl" title="Nhấp đúp để xem chi tiết" onDoubleClick={() => setEditLic(l)}>
                      <td className="mono">{l.licenseKeyMasked}</td>
                      <td><strong>{l.ownerName}</strong></td>
                      <td><span className="pill">{l.planName}</span></td>
                      <td>{l.maxSeats}</td>
                      <td className="muted" style={{ fontSize: 12 }}>
                        <div>App: {l.allowedAppSlugs || 'Tất cả'}</div>
                        <div>Host: {l.allowedHosts || 'Không khóa'}</div>
                      </td>
                      <td className="muted" style={{ fontSize: 12.5 }}>{l.expiresAt ? fmtDateTime(l.expiresAt) : 'Vĩnh viễn'}</td>
                      <td>
                        <Badge
                          text={l.statusLabel}
                          css={!l.isActive ? 'dark' : l.isExpired ? 'danger' : 'success'}
                        />
                      </td>
                      <td className="right">
                        <div className="actions-cell">
                          <button type="button" className="btn gray sm" onClick={() => setEditLic(l)}>Sửa</button>
                          <button type="button" className="btn gray sm" onClick={() => renew(l)}>Gia hạn</button>
                          <button type="button" className="btn gray sm" onClick={() => revoke(l)}>
                            {l.isActive ? 'Thu hồi' : 'Khôi phục'}
                          </button>
                          <button type="button" className="btn danger sm" onClick={() => remove(l)}>Xóa</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {licenses.length === 0 && (
                    <tr><td colSpan={8} className="muted" style={{ padding: 24, textAlign: 'center' }}>Chưa có bản quyền nào.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={licPage}
              pageSize={licPageSize}
              total={licTotal}
              onPageChange={setLicPage}
              onPageSizeChange={(ps) => { setLicPageSize(ps); setLicPage(1) }}
            />
          </div>
        </>
      ) : (
        <>
          <div className="filter-bar">
            <input
              placeholder="Tìm theo host, IP, thông điệp..."
              value={logQ}
              onChange={(e) => { setLogQ(e.target.value); setLogPage(1) }}
            />
            <input
              style={{ maxWidth: 180 }}
              placeholder="Lọc App Slug (vd: minidms)"
              value={logAppSlug}
              onChange={(e) => { setLogAppSlug(e.target.value); setLogPage(1) }}
            />
            <select value={logResult} onChange={(e) => { setLogResult(e.target.value); setLogPage(1) }}>
              <option value="">Tất cả kết quả</option>
              <option value="valid">Hợp lệ</option>
              <option value="invalid">Từ chối</option>
            </select>
            <button type="button" className="btn gray sm" onClick={loadLogs}>Làm mới</button>
          </div>

          <div className="card" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Thời gian</th>
                    <th>App Slug</th>
                    <th>License (Đã che)</th>
                    <th>Instance Host</th>
                    <th>Remote IP</th>
                    <th>Seats</th>
                    <th>Kết quả</th>
                    <th>Thông điệp</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id} {...dblRow(setDetail, log)}>
                      <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(log.checkedAt)}</td>
                      <td className="mono">{log.appSlug || '—'}</td>
                      <td className="mono">{log.licenseKeyMasked}</td>
                      <td className="mono">{log.instanceHost || '—'}</td>
                      <td className="mono">{log.remoteIp || '—'}</td>
                      <td>{log.reportedSeats ?? '—'}</td>
                      <td>
                        <Badge text={log.result ? 'Hợp lệ' : 'Từ chối'} css={log.result ? 'success' : 'danger'} />
                        {log.alertFlag && log.alertFlag !== 'Normal' && (
                          <span className="pill" style={{ marginLeft: 4 }}>{log.alertFlag}</span>
                        )}
                      </td>
                      <td style={{ fontSize: 12.5 }}>{log.message || '—'}</td>
                    </tr>
                  ))}
                  {logs.length === 0 && (
                    <tr><td colSpan={8} className="muted" style={{ padding: 24, textAlign: 'center' }}>Chưa có nhật ký kiểm tra bản quyền.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={logPage}
              pageSize={logPageSize}
              total={logTotal}
              onPageChange={setLogPage}
              onPageSizeChange={(ps) => { setLogPageSize(ps); setLogPage(1) }}
            />
          </div>
        </>
      )}

      {showIssue && (
        <LicenseModal
          onClose={() => setShowIssue(false)}
          onSaved={(res) => {
            setShowIssue(false)
            if (res?.licenseKey) setIssuedKey(res.licenseKey)
            setMsg({ ok: true, text: 'Đã cấp bản quyền mới.' })
            loadLicenses()
          }}
        />
      )}

      {editLic && (
        <LicenseModal
          license={editLic}
          onClose={() => setEditLic(null)}
          onSaved={() => {
            setEditLic(null)
            setMsg({ ok: true, text: 'Đã cập nhật bản quyền.' })
            loadLicenses()
          }}
        />
      )}

      {issuedKey && (
        <Modal title="License Key vừa cấp (Chỉ hiện 1 lần)" onClose={() => setIssuedKey('')}>
          <p className="muted" style={{ fontSize: 13 }}>
            Sao chép và lưu trữ License Key này ngay. Trên bảng quản trị key sẽ luôn được che.
          </p>
          <div className="secret-box">{issuedKey}</div>
          <div className="row" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn"
              onClick={() => { navigator.clipboard?.writeText(issuedKey); setMsg({ ok: true, text: 'Đã sao chép License Key.' }) }}
            >
              Sao chép Key
            </button>
            <button type="button" className="btn gray" onClick={() => setIssuedKey('')}>Đóng</button>
          </div>
        </Modal>
      )}
      <RowDetail title="Chi tiết" item={detail} onClose={() => setDetail(null)} />
    </>
  )
}

function LicenseModal({ license, onClose, onSaved }) {
  const isEdit = !!license
  const [f, setF] = useState({
    ownerName: license?.ownerName || '',
    planName: license?.planName || 'Enterprise Fleet',
    maxSeats: license?.maxSeats || 50,
    allowedAppSlugs: license?.allowedAppSlugs || '',
    allowedHosts: license?.allowedHosts || '',
    notes: license?.notes || '',
    expiresAt: license?.expiresAt ? String(license.expiresAt).slice(0, 10) : ''
  })
  const [err, setErr] = useState('')
  const up = (k, v) => setF({ ...f, [k]: v })

  const save = async () => {
    try {
      if (!f.ownerName.trim()) { setErr('Cần tên chủ sở hữu.'); return }
      const payload = {
        ownerName: f.ownerName,
        planName: f.planName,
        maxSeats: Number(f.maxSeats) || 50,
        allowedAppSlugs: f.allowedAppSlugs,
        allowedHosts: f.allowedHosts,
        notes: f.notes,
        expiresAt: f.expiresAt ? new Date(`${f.expiresAt}T23:59:59Z`).toISOString() : null,
        clearExpiry: isEdit && !f.expiresAt
      }
      if (isEdit) {
        await api.updateLicense(license.id, payload)
        onSaved(null)
      } else {
        const res = await api.issueLicense(payload)
        onSaved(res.data)
      }
    } catch (e) {
      setErr(e.message)
    }
  }

  return (
    <Modal title={isEdit ? `Sửa bản quyền: ${license.licenseKeyMasked}` : 'Cấp bản quyền sử dụng mới'} onClose={onClose} wide>
      {err && <Flash msg={{ ok: false, text: err }} />}
      <div className="row">
        <Field label="Chủ sở hữu / Tổ chức *"><input value={f.ownerName} onChange={(e) => up('ownerName', e.target.value)} /></Field>
        <Field label="Gói cước"><input value={f.planName} onChange={(e) => up('planName', e.target.value)} /></Field>
      </div>
      <div className="row">
        <Field label="Số Seats tối đa"><input type="number" min={1} value={f.maxSeats} onChange={(e) => up('maxSeats', e.target.value)} /></Field>
        <Field label="Ngày hết hạn (để trống = vĩnh viễn)"><input type="date" value={f.expiresAt} onChange={(e) => up('expiresAt', e.target.value)} /></Field>
      </div>
      <Field label="App Slugs được phép (csv, để trống = tất cả)">
        <input value={f.allowedAppSlugs} onChange={(e) => up('allowedAppSlugs', e.target.value)} placeholder="vd: minidms,minihtc,qinvoicelite" />
      </Field>
      <Field label="Allowed Hosts (csv, để trống = không khóa domain)">
        <input value={f.allowedHosts} onChange={(e) => up('allowedHosts', e.target.value)} placeholder="vd: minidms-tk.onrender.com" />
      </Field>
      <Field label="Ghi chú">
        <input value={f.notes} onChange={(e) => up('notes', e.target.value)} />
      </Field>
      <div className="row" style={{ marginTop: 16 }}>
        <button type="button" className="btn gray" onClick={onClose}>Hủy</button>
        <button type="button" className="btn" onClick={save}>{isEdit ? 'Lưu thay đổi' : 'Cấp mã bản quyền'}</button>
      </div>
    </Modal>
  )
}
