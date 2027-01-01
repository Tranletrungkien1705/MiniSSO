import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { ShieldCheck, Activity, KeyRound, ScrollText, RefreshCw, Search, LogOut, Ban, Smartphone, ShieldAlert, AlertTriangle, Eye } from 'lucide-react'
import { api } from '../api'
import { Badge, ExportToolbarButtons, Flash, Pagination, fmtDateTime, RowDetail, dblRow } from '../components/Ui'
import SsoLoadingStage from '../components/SsoLoadingStage.jsx'
import { useVinaI18n } from '../vinacore-ui/index.js'
import './securityWorkspace.css'

const ICON = { size: 17, strokeWidth: 1.9, 'aria-hidden': true }
const BTN_ICON = { display: 'inline-flex', alignItems: 'center', gap: 6 }
const count = (n) => Number.isSafeInteger(n) && n >= 0
const guid = (v) => typeof v === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v)
const text = (v) => typeof v === 'string'
const optionalText = (v) => v === null || text(v)
const date = (v) => text(v) && v.length > 0 && Number.isFinite(Date.parse(v))

// Exact native ApiV1Controller paginated projections. No inferred zero or stale actions on malformed data.
function validSecurityPage(data, kind, page, pageSize) {
  if (!data || !Array.isArray(data.items) || !count(data.total) || data.page !== page || data.pageSize !== pageSize ||
      data.items.length > pageSize || data.items.length > data.total || !['sessions', 'audit'].includes(kind)) return false
  for (const row of data.items) {
    if (!row || typeof row !== 'object') return false
    if (kind === 'sessions') {
      if (!guid(row.id) || !guid(row.userId) || ![row.userEmail, row.ipAddress, row.userAgent].every(text) ||
          ![row.deviceOsBrowser, row.geoLocation, row.revokedReason].every(optionalText) ||
          ![row.mfaVerified, row.isActive, row.isExpired].every((v) => typeof v === 'boolean') ||
          ![row.createdAt, row.lastActivityAt, row.expiresAt].every(date) ||
          !(row.revokedAt === null || date(row.revokedAt)) || !count(row.activeRefreshTokens)) return false
    } else if (!Number.isSafeInteger(row.id) || row.id <= 0 || ![row.correlationId, row.actorEmail, row.action, row.targetType, row.targetId, row.ipAddress, row.severity, row.detail].every(text) ||
        !(row.actorUserId === null || guid(row.actorUserId)) || !date(row.createdAt)) return false
  }
  return new Set(data.items.map((row) => String(row.id).toLowerCase())).size === data.items.length
}

function securityViewFor(request, key, attempt) {
  return !key ? { phase: 'unknown-actor' } : request.key === key && request.attempt === attempt ? request : { phase: 'loading' }
}

function Kpi({ icon, label, value, tone = 'normal' }) {
  return (
    <div className="sec-metric" data-tone={tone}>
      <span className="sec-metric-icon">{icon}</span>
      <div><span className="sec-metric-label">{label}</span><strong>{value}</strong></div>
    </div>
  )
}

export default function SecurityPage({ onExport, exporting, actorScope }) {
  const { t } = useVinaI18n()
  const [detail, setDetail] = useState(null)
  const [tab, setTab] = useState('sessions')
  const [msg, setMsg] = useState(null)
  const [sesPage, setSesPage] = useState(1)
  const [sesPageSize, setSesPageSize] = useState(15)
  const [sesQ, setSesQ] = useState('')
  const [activeOnly, setActiveOnly] = useState(true)
  const [logPage, setLogPage] = useState(1)
  const [logPageSize, setLogPageSize] = useState(15)
  const [logQ, setLogQ] = useState('')
  const [severity, setSeverity] = useState('')
  const [sesAttempt, setSesAttempt] = useState(0)
  const [logAttempt, setLogAttempt] = useState(0)
  const [request, setRequest] = useState({ key: null, attempt: -1, phase: 'loading' })

  const params = useMemo(() => tab === 'sessions'
    ? { q: sesQ, activeOnly, page: sesPage, pageSize: sesPageSize }
    : { q: logQ, severity, page: logPage, pageSize: logPageSize },
    [tab, sesQ, activeOnly, sesPage, sesPageSize, logQ, severity, logPage, logPageSize])
  const requestKey = actorScope ? JSON.stringify([actorScope, tab, params]) : null
  const attempt = tab === 'sessions' ? sesAttempt : logAttempt
  const loadSessions = useCallback(() => setSesAttempt((n) => n + 1), [])
  const loadAudit = useCallback(() => setLogAttempt((n) => n + 1), [])

  useEffect(() => {
    if (!requestKey) return
    const controller = new AbortController()
    let current = true
    setDetail(null)
    setRequest({ key: requestKey, attempt, phase: 'loading' })
    const read = tab === 'sessions' ? api.sessions : api.auditLogs
    read(params, { method: 'GET', cache: 'no-store', redirect: 'error', signal: controller.signal, _vcRefreshRetried: true })
      .then((r) => {
        if (!current) return
        if (!validSecurityPage(r?.data, tab, params.page, params.pageSize)) {
          setRequest({ key: requestKey, attempt, phase: 'error', malformed: true })
          return
        }
        setRequest({ key: requestKey, attempt, phase: 'ready', data: r.data })
      })
      .catch((e) => { if (current) setRequest({ key: requestKey, attempt, phase: 'error', status: Number.isInteger(e?.status) ? e.status : null }) })
    return () => { current = false; controller.abort() }
  }, [requestKey, attempt])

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

  const view = securityViewFor(request, requestKey, attempt)
  const data = view.phase === 'ready' ? view.data : null
  const items = data?.items || []
  const sessions = tab === 'sessions' ? items : []
  const logs = tab === 'audit' ? items : []
  const openDetail = (row) => setDetail({ data, row })
  const currentDetail = data && detail?.data === data ? detail.row : null
  const retry = tab === 'sessions' ? loadSessions : loadAudit
  const labels = tab === 'sessions' ? [
    t('sec.col_account', 'Tài khoản'), t('sec.col_device', 'Thiết bị / Trình duyệt'),
    t('sec.col_ip_geo', 'IP / Vị trí địa lý'), t('sec.col_last_activity', 'Hoạt động cuối'),
    t('sec.col_refresh', 'Quyền gia hạn phiên'), t('sec.col_status', 'Trạng thái'), t('sec.col_revoke', 'Thu hồi')
  ] : [
    t('sec.col_time', 'Thời gian'), t('sec.col_severity', 'Mức độ'), t('sec.col_action', 'Hành động'),
    t('sec.col_actor', 'Tác nhân'), t('sec.col_target', 'Đối tượng'), t('sec.col_ip', 'IP'), t('sec.col_detail', 'Chi tiết')
  ]
  const detailLabel = t('sec.detail_open', 'Xem chi tiết')

  return (
    <section className="sec-workspace" data-security-tab={tab} data-security-state={view.phase}>
      <header className="sec-head">
        <span className="sec-mark"><ShieldCheck size={25} strokeWidth={1.7} aria-hidden="true" /></span>
        <div className="sec-heading">
          <p>MiniSSO / {t('sec.workspace', 'An ninh')}</p>
          <h1>{t('sec.title', 'Phiên đăng nhập & Nhật ký An ninh')}</h1>
          <small>{t('sec.subtitle', 'Giám sát phiên SSO, thu hồi quyền truy cập và truy vết sự kiện bảo mật')}</small>
        </div>
        <div className="sec-exports"><ExportToolbarButtons exporting={exporting || !requestKey} onExport={onExport} /></div>
      </header>
      <Flash msg={msg} />
      <div className="sec-tabs" role="group" aria-label={t('sec.workspace', 'An ninh')}>
        <button type="button" className="sec-tab" aria-pressed={tab === 'sessions'} onClick={() => setTab('sessions')}>
          <KeyRound {...ICON} />{t('sec.tab_sessions', 'Phiên SSO')}
        </button>
        <button type="button" className="sec-tab" aria-pressed={tab === 'audit'} onClick={() => setTab('audit')}>
          <ScrollText {...ICON} />{t('sec.tab_audit', 'Nhật ký Kiểm toán Bảo mật')}
        </button>
      </div>
      <div className="sec-filters">
        <label className="sec-search">
          <Search {...ICON} />
          {tab === 'sessions' ? <input aria-label={t('sec.search_sessions', 'Tìm theo email, IP, thiết bị...')} placeholder={t('sec.search_sessions', 'Tìm theo email, IP, thiết bị...')} value={sesQ} onChange={(e) => { setSesQ(e.target.value); setSesPage(1) }} />
          : <input aria-label={t('sec.search_audit', 'Tìm theo email, hành động, đối tượng, chi tiết...')} placeholder={t('sec.search_audit', 'Tìm theo email, hành động, đối tượng, chi tiết...')} value={logQ} onChange={(e) => { setLogQ(e.target.value); setLogPage(1) }} />}
        </label>
        {tab === 'sessions' ? <label className="sec-active"><input type="checkbox" checked={activeOnly} onChange={(e) => { setActiveOnly(e.target.checked); setSesPage(1) }} />{t('sec.active_only', 'Chỉ phiên đang hoạt động')}</label>
        : <select aria-label={t('sec.all_severity', 'Tất cả mức độ')} value={severity} onChange={(e) => { setSeverity(e.target.value); setLogPage(1) }}>
          <option value="">{t('sec.all_severity', 'Tất cả mức độ')}</option><option value="INFO">INFO</option><option value="WARN">WARN</option><option value="CRITICAL">CRITICAL</option>
        </select>}
        <button type="button" className="btn gray sec-refresh" onClick={retry} disabled={!requestKey}><RefreshCw {...ICON} />{t('sec.refresh', 'Làm mới')}</button>
      </div>
      <div className="sec-content" aria-busy={view.phase === 'loading'}>
        {view.phase === 'loading' ? <SsoLoadingStage scene="workspace" label={tab === 'sessions' ? t('sec.loading_sessions', 'Đang tải phiên đăng nhập…') : t('sec.loading_audit', 'Đang tải nhật ký bảo mật…')} />
        : view.phase === 'unknown-actor' ? <div className="sec-state sec-state-error" role="alert"><ShieldAlert {...ICON} /><div><strong>{t('sec.unknown_actor', 'Không xác định được phiên quản trị.')}</strong><p>{t('sec.no_stale', 'Chưa hiển thị dữ liệu của phiên này.')}</p></div></div>
        : view.phase === 'error' ? <div className="sec-state sec-state-error" role="alert"><AlertTriangle {...ICON} /><div><strong>{view.malformed ? t('sec.invalid_data', 'Dữ liệu bảo mật không hợp lệ.') : t('sec.load_failed', 'Không tải được dữ liệu bảo mật.')}</strong><p>{view.status ? 'HTTP ' + view.status + ' · ' : ''}{t('sec.no_stale', 'Chưa hiển thị dữ liệu của phiên này.')}</p></div><button type="button" className="btn sec-retry" onClick={retry}>{t('portal.catalog_retry', 'Thử lại')}</button></div>
        : <>
          <div className="sec-metrics">
            {tab === 'sessions' ? <>
              <Kpi icon={<Activity {...ICON} />} label={t('sec.kpi_total_filtered_sessions', 'Phiên khớp bộ lọc')} value={data.total} />
              <Kpi icon={<ShieldCheck {...ICON} />} label={t('sec.kpi_active_page', 'Đang hoạt động (trang này)')} value={sessions.filter((s) => s.isActive && !s.isExpired).length} />
              <Kpi icon={<Smartphone {...ICON} />} label={t('sec.kpi_mfa_page', 'Xác thực 2 lớp (trang này)')} value={sessions.filter((s) => s.mfaVerified).length} tone="info" />
            </> : <>
              <Kpi icon={<ScrollText {...ICON} />} label={t('sec.kpi_total_filtered_events', 'Sự kiện khớp bộ lọc')} value={data.total} />
              <Kpi icon={<ShieldAlert {...ICON} />} label={t('sec.kpi_critical_page', 'Nghiêm trọng (trang này)')} value={logs.filter((a) => a.severity === 'CRITICAL').length} tone="critical" />
              <Kpi icon={<AlertTriangle {...ICON} />} label={t('sec.kpi_warn_page', 'Cảnh báo (trang này)')} value={logs.filter((a) => a.severity === 'WARN').length} tone="warning" />
            </>}
          </div>
          {items.length === 0 ? <div className="sec-state sec-state-empty" role="status"><Search {...ICON}/><div><strong>{data.total > 0 ? t('sec.empty_page', 'Trang này không có bản ghi.') : tab === 'sessions' ? t('sec.empty_sessions', 'Không có phiên nào.') : t('sec.empty_audit', 'Chưa có sự kiện bảo mật nào.')}</strong><p>{t('sec.empty_filter', 'Kiểm tra bộ lọc hoặc làm mới để đọc lại dữ liệu.')}</p></div></div> :
            <div className="sec-table-wrap" role="region" aria-label={tab === 'sessions' ? t('sec.tab_sessions', 'Phiên SSO') : t('sec.tab_audit', 'Nhật ký Kiểm toán Bảo mật')} tabIndex={0}>
              <table role="table" className="sec-table" data-no-row-detail="true">
                <thead role="rowgroup"><tr role="row">{labels.map((label, i) => <th scope="col" role="columnheader" key={i}>{label}</th>)}</tr></thead>
                <tbody role="rowgroup">
                  {tab === 'sessions' ? sessions.map((s) => (
                    <tr key={s.id} role="row" {...dblRow(openDetail, s)}>
                      <td role="cell" data-label={labels[0]} className="sec-primary mono">{s.userEmail}</td>
                      <td role="cell" data-label={labels[1]}><strong>{s.deviceOsBrowser || t('sec.browser', 'Trình duyệt')}</strong><small title={s.userAgent}>{s.userAgent || '—'}</small></td>
                      <td role="cell" data-label={labels[2]}><div>{s.geoLocation || '—'} {s.mfaVerified && <Badge text={t('sec.mfa', '2 lớp')} css="success" />}</div><small className="mono">{s.ipAddress || '—'}</small></td>
                      <td role="cell" data-label={labels[3]}>{fmtDateTime(s.lastActivityAt)}</td>
                      <td role="cell" data-label={labels[4]}><span className="pill">{s.activeRefreshTokens}</span></td>
                      <td role="cell" data-label={labels[5]}>{s.isActive && !s.isExpired ? <Badge text={t('sec.status_active', 'Đang hoạt động')} css="success" /> : <Badge text={s.revokedReason || (s.revokedAt ? t('sec.status_revoked', 'Đã thu hồi') : s.isExpired ? t('sec.status_expired', 'Đã hết hạn') : t('sec.status_inactive', 'Không hoạt động'))} css="dark" />}</td>
                      <td role="cell" data-label={labels[6]} className="sec-row-actions">
                        <button type="button" className="btn gray sm sec-detail" style={BTN_ICON} onClick={() => openDetail(s)}><Eye {...ICON}/>{detailLabel}</button>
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
                  )) : logs.map((a) => (
                    <tr key={a.id} role="row" {...dblRow(openDetail, a)}>
                      <td role="cell" data-label={labels[0]} className="sec-primary">{fmtDateTime(a.createdAt)}</td>
                      <td role="cell" data-label={labels[1]}><Badge text={a.severity || '—'} css={a.severity === 'CRITICAL' ? 'danger' : a.severity === 'WARN' ? 'warning' : a.severity === 'INFO' ? 'info' : 'dark'} /></td>
                      <td role="cell" data-label={labels[2]} className="mono">{a.action}</td>
                      <td role="cell" data-label={labels[3]} className="mono">{a.actorEmail || '—'}</td>
                      <td role="cell" data-label={labels[4]}>{a.targetType}: {a.targetId}</td>
                      <td role="cell" data-label={labels[5]} className="mono">{a.ipAddress || '—'}</td>
                      <td role="cell" data-label={labels[6]} className="sec-row-actions"><span>{a.detail}</span><button type="button" className="btn gray sm sec-detail" style={BTN_ICON} onClick={() => openDetail(a)}><Eye {...ICON}/>{detailLabel}</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>}
          <Pagination page={tab === 'sessions' ? sesPage : logPage} pageSize={tab === 'sessions' ? sesPageSize : logPageSize} total={data.total}
            onPageChange={tab === 'sessions' ? setSesPage : setLogPage}
            onPageSizeChange={(ps) => { if (tab === 'sessions') { setSesPageSize(ps); setSesPage(1) } else { setLogPageSize(ps); setLogPage(1) } }} />
        </>}
      </div>
      <RowDetail title={t('sec.detail', 'Chi tiết')} item={currentDetail} onClose={() => setDetail(null)} />
    </section>
  )
}
