import React, { useCallback, useEffect, useState } from 'react'
import { ShieldCheck, Activity, KeyRound, ScrollText, RefreshCw, Search, LogOut, Ban, Smartphone, ShieldAlert } from 'lucide-react'
import { api } from '../api'
import { Badge, ExportToolbarButtons, Flash, Pagination, fmtDateTime, RowDetail, dblRow } from '../components/Ui'
import { useVinaI18n } from '../vinacore-ui/index.js'

const ICON = { size: 16, strokeWidth: 2, 'aria-hidden': true }
const BADGE_BOX = { width: 40, height: 40, borderRadius: 10, background: '#e6f4ec', color: '#00703c', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 auto' }
const KPI_GRID = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, margin: '4px 0 16px' }
const KPI_CARD = { background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: '14px 16px', display: 'flex', gap: 12, alignItems: 'center' }
const BTN_ICON = { display: 'inline-flex', alignItems: 'center', gap: 6 }

function Kpi({ icon, label, value, tone = '#00703c' }) {
  return (
    <div style={KPI_CARD}>
      <span style={{ ...BADGE_BOX, width: 36, height: 36, background: `${tone}14`, color: tone }}>{icon}</span>
      <div>
        <div className="muted" style={{ fontSize: 12 }}>{label}</div>
        <div style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2 }}>{value}</div>
      </div>
    </div>
  )
}

function NotificationsAndDlqPanel({
  deliveries, dlqStatusFilter, setDlqStatusFilter, dlqBusy, pingWebhook, loadDeliveries, replayDelivery, setDetail
}) {
  return (
    <>
      <div className="filter-bar">
        <select value={dlqStatusFilter} onChange={(e) => setDlqStatusFilter(e.target.value)}>
          <option value="">Tất cả trạng thái phát</option>
          <option value="DELIVERED">Đã phát (200)</option>
          <option value="DLQ">Lỗi DLQ</option>
          <option value="REPLAYED">Đã phát lại</option>
        </select>
        <button type="button" className="btn sm" style={BTN_ICON} disabled={dlqBusy} onClick={pingWebhook}>
          <Activity size={14} aria-hidden="true" />{dlqBusy ? 'Đang gửi...' : 'Gửi Ping Thử'}
        </button>
        <button type="button" className="btn gray sm" style={BTN_ICON} onClick={loadDeliveries}>
          <RefreshCw size={14} aria-hidden="true" />Làm mới
        </button>
      </div>
      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Sự kiện / Kênh</th>
                <th>Trạng thái</th>
                <th>Chi tiết</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {deliveries.map((d) => (
                <tr key={d.id} {...dblRow(setDetail, d)}>
                  <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(d.createdAt)}</td>
                  <td className="mono">{d.eventCode} · {d.target}</td>
                  <td>
                    <Badge text={`${d.status} (${d.httpStatus})`} css={d.status === 'DLQ' ? 'danger' : 'info'} />
                  </td>
                  <td style={{ fontSize: 12.5 }}>{d.detail}</td>
                  <td>
                    {d.status === 'DLQ' ? (
                      <button type="button" className="btn sm" onClick={() => replayDelivery(d.id)}>Phát lại</button>
                    ) : (
                      <span className="muted" style={{ fontSize: 12 }}>Hoàn tất</span>
                    )}
                  </td>
                </tr>
              ))}
              {deliveries.length === 0 && (
                <tr><td colSpan={5} className="muted" style={{ padding: 24, textAlign: 'center' }}>Chưa có bản ghi phát Webhook/DLQ nào. Bấm "Gửi Ping Thử" để kiểm tra luồng.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

export default function SecurityPage({ onExport, exporting }) {
  const { t } = useVinaI18n()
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

  // Webhook / Notification DLQ state
  const [deliveries, setDeliveries] = useState([])
  const [dlqStats, setDlqStats] = useState({ total: 0, dlqCount: 0, deliveredCount: 0 })
  const [dlqStatusFilter, setDlqStatusFilter] = useState('')
  const [dlqBusy, setDlqBusy] = useState(false)

  const loadDeliveries = useCallback(() => {
    api.notificationDeliveries({ status: dlqStatusFilter })
      .then((r) => {
        setDeliveries(r.data?.items || [])
        setDlqStats({
          total: r.data?.total || 0,
          dlqCount: r.data?.dlqCount || 0,
          deliveredCount: r.data?.deliveredCount || 0
        })
      })
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [dlqStatusFilter])

  useEffect(() => {
    if (tab === 'sessions') loadSessions()
    else if (tab === 'dlq') loadDeliveries()
    else loadAudit()
  }, [tab, loadSessions, loadAudit, loadDeliveries])

  const pingWebhook = async () => {
    if (dlqBusy) return
    setDlqBusy(true)
    try {
      await api.pingNotificationWebhook()
      setMsg({ ok: true, text: 'Đã gửi sự kiện Webhook kiểm thử thành công.' })
      loadDeliveries()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    } finally {
      setDlqBusy(false)
    }
  }

  const replayDelivery = async (id) => {
    try {
      await api.replayNotificationDelivery(id)
      setMsg({ ok: true, text: `Đã phát lại bản ghi DLQ #${id}.` })
      loadDeliveries()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const revokeSession = async (s) => {
    try {
      await api.revokeSession(s.id)
      setMsg({ ok: true, text: t('sec.msg_revoked', 'Đã thu hồi phiên của {email}.').replace('{email}', s.userEmail) })
      loadSessions()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const revokeAllForUser = async (s) => {
    if (!window.confirm(t('sec.confirm_kill_all', 'Thu hồi TOÀN BỘ phiên và quyền gia hạn phiên của {email}?').replace('{email}', s.userEmail))) return
    try {
      await api.revokeAllUserSessions(s.userId)
      setMsg({ ok: true, text: t('sec.msg_revoked_all', 'Đã thu hồi toàn bộ phiên của {email}.').replace('{email}', s.userEmail) })
      loadSessions()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const activeCount = sessions.filter((s) => s.isActive && !s.isExpired).length
  const mfaCount = sessions.filter((s) => s.mfaVerified).length
  const criticalCount = logs.filter((a) => a.severity === 'CRITICAL').length
  const warnCount = logs.filter((a) => a.severity === 'WARN').length

  return (
    <>
      <div className="toolbar" style={{ alignItems: 'center', gap: 12 }}>
        <span style={BADGE_BOX}><ShieldCheck size={22} strokeWidth={2} aria-hidden="true" /></span>
        <div style={{ flex: 1 }}>
          <h1 style={{ margin: 0 }}>{t('sec.title', 'Phiên Đăng nhập & Nhật ký An ninh')}</h1>
          <div className="muted" style={{ fontSize: 13 }}>{t('sec.subtitle', 'Giám sát phiên SSO, thu hồi quyền truy cập và truy vết sự kiện bảo mật')}</div>
        </div>
        <ExportToolbarButtons exporting={exporting} onExport={onExport} />
      </div>

      <Flash msg={msg} />

      <div style={KPI_GRID}>
        {tab === 'sessions' ? (
          <>
            <Kpi icon={<Activity {...ICON} />} label={t('sec.kpi_total_sessions', 'Tổng số phiên')} value={sesTotal} />
            <Kpi icon={<ShieldCheck {...ICON} />} label={t('sec.kpi_active_page', 'Đang hoạt động (trang này)')} value={activeCount} />
            <Kpi icon={<Smartphone {...ICON} />} label={t('sec.kpi_mfa_page', 'Xác thực 2 lớp (trang này)')} value={mfaCount} tone="#0369a1" />
          </>
        ) : (
          <>
            <Kpi icon={<ScrollText {...ICON} />} label={t('sec.kpi_total_events', 'Tổng sự kiện')} value={logTotal} />
            <Kpi icon={<ShieldAlert {...ICON} />} label={t('sec.kpi_critical_page', 'Nghiêm trọng (trang này)')} value={criticalCount} tone="#dc2626" />
            <Kpi icon={<ShieldAlert {...ICON} />} label={t('sec.kpi_warn_page', 'Cảnh báo (trang này)')} value={warnCount} tone="#d97706" />
          </>
        )}
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'sessions' ? 'active' : ''}`} style={BTN_ICON} onClick={() => setTab('sessions')}>
          <KeyRound {...ICON} />{t('sec.tab_sessions', 'Phiên SSO')} ({sesTotal})
        </button>
        <button type="button" className={`tab-btn ${tab === 'audit' ? 'active' : ''}`} style={BTN_ICON} onClick={() => setTab('audit')}>
          <ScrollText {...ICON} />{t('sec.tab_audit', 'Nhật ký Kiểm toán Bảo mật')}
        </button>
        <button type="button" className={`tab-btn ${tab === 'dlq' ? 'active' : ''}`} style={BTN_ICON} onClick={() => setTab('dlq')}>
          <RefreshCw {...ICON} />Hàng đợi Webhook &amp; DLQ ({dlqStats.total})
        </button>
      </div>

      {tab === 'dlq' ? (
        <NotificationsAndDlqPanel
          deliveries={deliveries}
          dlqStatusFilter={dlqStatusFilter}
          setDlqStatusFilter={setDlqStatusFilter}
          dlqBusy={dlqBusy}
          pingWebhook={pingWebhook}
          loadDeliveries={loadDeliveries}
          replayDelivery={replayDelivery}
          setDetail={setDetail}
        />
      ) : tab === 'sessions' ? (
        <>
          <div className="filter-bar">
            <input
              placeholder={t('sec.search_sessions', 'Tìm theo email, IP, thiết bị...')}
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
              {t('sec.active_only', 'Chỉ phiên đang hoạt động')}
            </label>
            <button type="button" className="btn gray sm" style={BTN_ICON} onClick={loadSessions}>
              <RefreshCw size={14} aria-hidden="true" />{t('sec.refresh', 'Làm mới')}
            </button>
          </div>

          <div className="card" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('sec.col_account', 'Tài khoản')}</th>
                    <th>{t('sec.col_device', 'Thiết bị / Trình duyệt')}</th>
                    <th>{t('sec.col_ip_geo', 'IP / Vị trí địa lý')}</th>
                    <th>{t('sec.col_last_activity', 'Hoạt động cuối')}</th>
                    <th>{t('sec.col_refresh', 'Quyền gia hạn phiên')}</th>
                    <th>{t('sec.col_status', 'Trạng thái')}</th>
                    <th className="right">{t('sec.col_revoke', 'Thu hồi')}</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((s) => (
                    <tr key={s.id} {...dblRow(setDetail, s)}>
                      <td className="mono">{s.userEmail}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{s.deviceOsBrowser || t('sec.browser', 'Trình duyệt')}</div>
                        <div className="muted" style={{ fontSize: 11.5, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={s.userAgent}>
                          {s.userAgent || '—'}
                        </div>
                      </td>
                      <td>
                        <div>{s.geoLocation || t('sec.local', 'Nội bộ')} {s.mfaVerified && <Badge text={t('sec.mfa', '2 lớp')} css="success" />}</div>
                        <div className="mono muted" style={{ fontSize: 11.5 }}>{s.ipAddress || '—'}</div>
                      </td>
                      <td className="muted" style={{ fontSize: 12.5 }}>{fmtDateTime(s.lastActivityAt)}</td>
                      <td><span className="pill">{s.activeRefreshTokens}</span></td>
                      <td>
                        {s.isActive && !s.isExpired
                          ? <Badge text={t('sec.status_active', 'Đang hoạt động')} css="success" />
                          : <Badge text={s.revokedReason || t('sec.status_revoked', 'Đã thu hồi')} css="dark" />}
                      </td>
                      <td className="right">
                        <div className="actions-cell">
                          {s.isActive && !s.isExpired && (
                            <button type="button" className="btn danger sm" style={BTN_ICON} onClick={() => revokeSession(s)}>
                              <Ban size={14} aria-hidden="true" />{t('sec.revoke_session', 'Thu hồi phiên')}
                            </button>
                          )}
                          <button type="button" className="btn gray sm" style={BTN_ICON} onClick={() => revokeAllForUser(s)}>
                            <LogOut size={14} aria-hidden="true" />{t('sec.kill_all', 'Thu hồi mọi phiên')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {sessions.length === 0 && (
                    <tr><td colSpan={7} className="muted" style={{ padding: 24, textAlign: 'center' }}>{t('sec.empty_sessions', 'Không có phiên nào.')}</td></tr>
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
              placeholder={t('sec.search_audit', 'Tìm theo email, hành động, đối tượng, chi tiết...')}
              value={logQ}
              onChange={(e) => { setLogQ(e.target.value); setLogPage(1) }}
            />
            <select value={severity} onChange={(e) => { setSeverity(e.target.value); setLogPage(1) }}>
              <option value="">{t('sec.all_severity', 'Tất cả mức độ')}</option>
              <option value="INFO">INFO</option>
              <option value="WARN">WARN</option>
              <option value="CRITICAL">CRITICAL</option>
            </select>
            <button type="button" className="btn gray sm" style={BTN_ICON} onClick={loadAudit}>
              <RefreshCw size={14} aria-hidden="true" />{t('sec.refresh', 'Làm mới')}
            </button>
          </div>

          <div className="card" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('sec.col_time', 'Thời gian')}</th>
                    <th>{t('sec.col_severity', 'Mức độ')}</th>
                    <th>{t('sec.col_action', 'Hành động')}</th>
                    <th>{t('sec.col_actor', 'Tác nhân')}</th>
                    <th>{t('sec.col_target', 'Đối tượng')}</th>
                    <th>{t('sec.col_ip', 'IP')}</th>
                    <th>{t('sec.col_detail', 'Chi tiết')}</th>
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
                    <tr><td colSpan={7} className="muted" style={{ padding: 24, textAlign: 'center' }}>{t('sec.empty_audit', 'Chưa có sự kiện bảo mật nào.')}</td></tr>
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
      <RowDetail title={t('sec.detail', 'Chi tiết')} item={detail} onClose={() => setDetail(null)} />
    </>
  )
}
