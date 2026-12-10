import React, { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { Badge, ExportToolbarButtons, Flash, Pagination, fmtDateTime, RowDetail, dblRow } from '../components/Ui'

export default function SecurityPage({ onExport, exporting }) {
  const [detail, setDetail] = useState(null)
  const [tab, setTab] = useState('sessions')
  const [msg, setMsg] = useState(null)

  // Sessions state
  const [sessions, setSessions] = useState([])
  const [sesTotal, setSesTotal] = useState(0)
  const [sesPage, setSesPage] = useState(1)
  const [sesPageSize, setSesPageSize] = useState(15)
  const [sesQ, setSesQ] = useState('')
  const [activeOnly, setActiveOnly] = useState(true)

  // Audit logs state
  const [logs, setLogs] = useState([])
  const [logTotal, setLogTotal] = useState(0)
  const [logPage, setLogPage] = useState(1)
  const [logPageSize, setLogPageSize] = useState(15)
  const [logQ, setLogQ] = useState('')
  const [severity, setSeverity] = useState('')

  const loadSessions = useCallback(() => {
    api.sessions({ q: sesQ, activeOnly, page: sesPage, pageSize: sesPageSize })
      .then((r) => {
        setSessions(r.data.items || [])
        setSesTotal(r.data.total || 0)
      })
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [sesQ, activeOnly, sesPage, sesPageSize])

  const loadAudit = useCallback(() => {
    api.auditLogs({ q: logQ, severity, page: logPage, pageSize: logPageSize })
      .then((r) => {
        setLogs(r.data.items || [])
        setLogTotal(r.data.total || 0)
      })
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [logQ, severity, logPage, logPageSize])

  useEffect(() => {
    if (tab === 'sessions') loadSessions()
    else loadAudit()
  }, [tab, loadSessions, loadAudit])

  const revokeSession = async (s) => {
    try {
      await api.revokeSession(s.id)
      setMsg({ ok: true, text: `Đã thu hồi phiên của ${s.userEmail}.` })
      loadSessions()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const revokeAllForUser = async (s) => {
    if (!window.confirm(`Thu hồi TOÀN BỘ phiên và quyền gia hạn phiên của ${s.userEmail}?`)) return
    try {
      await api.revokeAllUserSessions(s.userId)
      setMsg({ ok: true, text: `Đã thu hồi toàn bộ phiên của ${s.userEmail}.` })
      loadSessions()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  return (
    <>
      <div className="toolbar">
        <h1 style={{ margin: 0, flex: 1 }}>Phiên Đăng nhập &amp; Nhật ký An ninh</h1>
        <ExportToolbarButtons exporting={exporting} onExport={onExport} />
      </div>

      <Flash msg={msg} />

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'sessions' ? 'active' : ''}`} onClick={() => setTab('sessions')}>
          Phiên SSO ({sesTotal})
        </button>
        <button type="button" className={`tab-btn ${tab === 'audit' ? 'active' : ''}`} onClick={() => setTab('audit')}>
          Nhật ký Kiểm toán Bảo mật
        </button>
      </div>

      {tab === 'sessions' ? (
        <>
          <div className="filter-bar">
            <input
              placeholder="Tìm theo email, IP, thiết bị..."
              value={sesQ}
              onChange={(e) => { setSesQ(e.target.value); setSesPage(1) }}
            />
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', margin: 0, width: 'auto' }}>
              <input
                type="checkbox"
                style={{ width: 'auto' }}
                checked={activeOnly}
                onChange={(e) => { setActiveOnly(e.target.checked); setSesPage(1) }}
              />
              Chỉ phiên đang hoạt động
            </label>
            <button type="button" className="btn gray sm" onClick={loadSessions}>Làm mới</button>
          </div>

          <div className="card" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Tài khoản</th>
                    <th>Thiết bị / Trình duyệt</th>
                    <th>IP / Vị trí địa lý</th>
                    <th>Hoạt động cuối</th>
                    <th>Quyền gia hạn phiên</th>
                    <th>Trạng thái</th>
                    <th className="right">Thu hồi</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((s) => (
                    <tr key={s.id} {...dblRow(setDetail, s)}>
                      <td className="mono">{s.userEmail}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{s.deviceOsBrowser || 'Browser'}</div>
                        <div className="muted" style={{ fontSize: 11.5, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={s.userAgent}>
                          {s.userAgent || '—'}
                        </div>
                      </td>
                      <td>
                        <div>{s.geoLocation || 'Local'} {s.mfaVerified && <Badge text="2 lớp" css="success" />}</div>
                        <div className="mono muted" style={{ fontSize: 11.5 }}>{s.ipAddress || '—'}</div>
                      </td>
                      <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(s.lastActivityAt)}</td>
                      <td><span className="pill">{s.activeRefreshTokens}</span></td>
                      <td>
                        {s.isActive && !s.isExpired
                          ? <Badge text="Đang hoạt động" css="success" />
                          : <Badge text={s.revokedReason || 'Đã thu hồi'} css="dark" />}
                      </td>
                      <td className="right">
                        <div className="actions-cell">
                          {s.isActive && !s.isExpired && (
                            <button type="button" className="btn danger sm" onClick={() => revokeSession(s)}>Thu hồi phiên</button>
                          )}
                          <button type="button" className="btn gray sm" onClick={() => revokeAllForUser(s)}>Kill tất cả user</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {sessions.length === 0 && (
                    <tr><td colSpan={7} className="muted" style={{ padding: 24, textAlign: 'center' }}>Không có phiên nào.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={sesPage}
              pageSize={sesPageSize}
              total={sesTotal}
              onPageChange={setSesPage}
              onPageSizeChange={(ps) => { setSesPageSize(ps); setSesPage(1) }}
            />
          </div>
        </>
      ) : (
        <>
          <div className="filter-bar">
            <input
              placeholder="Tìm theo email, hành động, đối tượng, chi tiết..."
              value={logQ}
              onChange={(e) => { setLogQ(e.target.value); setLogPage(1) }}
            />
            <select value={severity} onChange={(e) => { setSeverity(e.target.value); setLogPage(1) }}>
              <option value="">Tất cả mức độ</option>
              <option value="INFO">INFO</option>
              <option value="WARN">WARN</option>
              <option value="CRITICAL">CRITICAL</option>
            </select>
            <button type="button" className="btn gray sm" onClick={loadAudit}>Làm mới</button>
          </div>

          <div className="card" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Thời gian</th>
                    <th>Mức độ</th>
                    <th>Hành động</th>
                    <th>Tác nhân</th>
                    <th>Đối tượng</th>
                    <th>IP</th>
                    <th>Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((a) => (
                    <tr key={a.id} {...dblRow(setDetail, a)}>
                      <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(a.createdAt)}</td>
                      <td>
                        <Badge
                          text={a.severity}
                          css={a.severity === 'CRITICAL' ? 'danger' : a.severity === 'WARN' ? 'warning' : 'info'}
                        />
                      </td>
                      <td className="mono">{a.action}</td>
                      <td className="mono">{a.actorEmail || '—'}</td>
                      <td className="muted" style={{ fontSize: 12.5 }}>{a.targetType}: {a.targetId}</td>
                      <td className="mono">{a.ipAddress || '—'}</td>
                      <td style={{ fontSize: 12.5 }}>{a.detail}</td>
                    </tr>
                  ))}
                  {logs.length === 0 && (
                    <tr><td colSpan={7} className="muted" style={{ padding: 24, textAlign: 'center' }}>Chưa có sự kiện bảo mật nào.</td></tr>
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
      <RowDetail title="Chi tiết" item={detail} onClose={() => setDetail(null)} />
    </>
  )
}
