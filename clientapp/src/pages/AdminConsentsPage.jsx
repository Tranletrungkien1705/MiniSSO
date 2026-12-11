import React, { useCallback, useEffect, useState } from 'react'
import { RefreshCw, ScrollText } from 'lucide-react'
import { consentApi } from '../api'
import { Badge, ExportToolbarButtons, Flash, Pagination, fmtDateTime, RowDetail, dblRow } from '../components/Ui'
import { useVinaI18n } from '../vinacore-ui/i18n/VinaI18nProvider.jsx'

const iconRow = { display: 'inline-flex', alignItems: 'center', gap: 6 }

export default function AdminConsentsPage({ onExport, exporting }) {
  const { t, lang } = useVinaI18n()
  const tr = useCallback((key, vi, en) => t(key, lang === 'en' ? en : vi), [t, lang])

  const [detail, setDetail] = useState(null)
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [stats, setStats] = useState({})
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(15)
  const [q, setQ] = useState('')
  const [tier2, setTier2] = useState('')
  const [status, setStatus] = useState('')
  const [msg, setMsg] = useState(null)

  const load = useCallback(() => {
    consentApi.adminRecords({ q, tier2, status, page, pageSize })
      .then((r) => {
        setRows(r.data.items || [])
        setTotal(r.data.total || 0)
        setStats(r.data.stats || {})
      })
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [q, tier2, status, page, pageSize])

  useEffect(() => {
    document.title = `${tr('consent.docTitle', 'Nhật ký Đồng thuận NĐ 13/2023', 'Consent Log (Decree 13/2023)')} — MiniSSO`
    load()
  }, [load, tr])

  return (
    <>
      <div className="toolbar">
        <h1 style={{ margin: 0, flex: 1, ...iconRow }}>
          <ScrollText size={24} color="#00703c" /> {tr('consent.title', 'Nhật ký Đồng thuận NĐ 13/2023/NĐ-CP', 'Consent Log (Decree 13/2023/ND-CP)')}
        </h1>
        <ExportToolbarButtons exporting={exporting} onExport={onExport} />
      </div>

      <Flash msg={msg} />

      <div className="grid kpis" style={{ marginBottom: 16 }}>
        <div className="kpi">
          <div className="v">{stats.total || 0}</div>
          <div className="l">{tr('consent.kpi.total', 'Tổng bản ghi đồng thuận', 'Total consent records')}</div>
          <div className="s">{tr('consent.kpi.policy', 'Chính sách v2026.1', 'Policy v2026.1')}</div>
        </div>
        <div className="kpi">
          <div className="v" style={{ color: '#16a34a' }}>{stats.activeTier1 || 0}</div>
          <div className="l">{tr('consent.kpi.tier1', 'Hiệu lực Mức 1 (Bắt buộc)', 'Active Tier 1 (required)')}</div>
          <div className="s">{tr('consent.kpi.tier1Hint', 'Hồ sơ & Phiên SSO', 'Profile & SSO session')}</div>
        </div>
        <div className="kpi">
          <div className="v" style={{ color: '#2563eb' }}>{stats.activeTier2 || 0}</div>
          <div className="l">{tr('consent.kpi.tier2', 'Đồng ý Mức 2 (AI/UI)', 'Tier 2 opt-in (AI/UI)')}</div>
          <div className="s">{tr('consent.kpi.tier2Hint', 'Tùy chọn trợ lý Chatbot', 'Chatbot assistant option')}</div>
        </div>
        <div className="kpi">
          <div className="v" style={{ color: '#dc2626' }}>{stats.revoked || 0}</div>
          <div className="l">{tr('consent.kpi.revoked', 'Đã rút lại / Cập nhật', 'Withdrawn / Updated')}</div>
          <div className="s">{tr('consent.kpi.revokedHint', 'Ghi vết bất biến UTC', 'Immutable UTC audit trail')}</div>
        </div>
      </div>

      <div className="filter-bar">
        <input
          placeholder={tr('consent.filter.search', 'Tìm theo email, họ tên, SĐT, phiên bản...', 'Search by email, name, phone, version...')}
          value={q}
          onChange={(e) => { setQ(e.target.value); setPage(1) }}
        />
        <select value={tier2} onChange={(e) => { setTier2(e.target.value); setPage(1) }}>
          <option value="">{tr('consent.filter.tier2All', 'Tất cả Mức 2', 'All Tier 2')}</option>
          <option value="true">{tr('consent.filter.tier2On', 'Có bật Mức 2 (AI/UI)', 'Tier 2 enabled (AI/UI)')}</option>
          <option value="false">{tr('consent.filter.tier2Off', 'Không bật Mức 2', 'Tier 2 disabled')}</option>
        </select>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
          <option value="">{tr('consent.filter.statusAll', 'Tất cả trạng thái', 'All statuses')}</option>
          <option value="active">{tr('consent.filter.active', 'Đang hiệu lực', 'In effect')}</option>
          <option value="revoked">{tr('consent.filter.revoked', 'Đã thu hồi', 'Revoked')}</option>
        </select>
        <button type="button" className="btn gray sm" style={iconRow} onClick={load}>
          <RefreshCw size={14} /> {tr('consent.refresh', 'Làm mới', 'Refresh')}
        </button>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{tr('consent.col.emailName', 'Email / Họ tên', 'Email / Full name')}</th>
                <th>{tr('consent.col.phoneRole', 'SĐT / Vai trò', 'Phone / Role')}</th>
                <th>{tr('consent.col.tier1', 'Mức 1 (Bắt buộc)', 'Tier 1 (Required)')}</th>
                <th>{tr('consent.col.tier2', 'Mức 2 (AI & UI)', 'Tier 2 (AI & UI)')}</th>
                <th>{tr('consent.col.version', 'Phiên bản', 'Version')}</th>
                <th>{tr('consent.col.ipUa', 'IP / User-Agent', 'IP / User-Agent')}</th>
                <th>{tr('consent.col.timeUtc', 'Thời điểm (UTC)', 'Time (UTC)')}</th>
                <th>{tr('consent.col.status', 'Trạng thái', 'Status')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} {...dblRow(setDetail, r)}>
                  <td>
                    <div className="mono">{r.email}</div>
                    <div className="muted" style={{ fontSize: 12 }}>{r.fullName}</div>
                  </td>
                  <td style={{ fontSize: 12.5 }}>
                    <div>{r.phone || '—'}</div>
                    <span className="pill">{r.role || 'User'}</span>
                  </td>
                  <td>{r.consentProfileAndLogin ? <Badge text={tr('consent.badge.agree', 'Đồng ý', 'Agreed')} css="success" /> : <Badge text={tr('consent.badge.notYet', 'Chưa', 'Not yet')} css="danger" />}</td>
                  <td>{r.consentPreferencesAndAiHistory ? <Badge text={tr('consent.badge.yes', 'Có', 'Yes')} css="info" /> : <Badge text={tr('consent.badge.no', 'Không', 'No')} css="secondary" />}</td>
                  <td><span className="pill">v{r.policyVersion}</span></td>
                  <td style={{ fontSize: 12 }}>
                    <div className="mono">{r.ipAddress || '—'}</div>
                    <div className="muted" style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.userAgent}>
                      {r.userAgent || '—'}
                    </div>
                  </td>
                  <td className="mono" style={{ fontSize: 12 }}>{fmtDateTime(r.acceptedAtUtc)}</td>
                  <td>
                    {r.revokedAtUtc
                      ? <Badge text={tr('consent.badge.revoked', 'Đã thu hồi', 'Revoked')} css="dark" />
                      : <Badge text={tr('consent.badge.effective', 'Hiệu lực', 'In effect')} css="success" />}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={8} className="muted" style={{ padding: 24, textAlign: 'center' }}>{tr('consent.empty', 'Chưa có bản ghi đồng thuận nào.', 'No consent records yet.')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          pageSize={pageSize}
          total={total}
          onPageChange={setPage}
          onPageSizeChange={(ps) => { setPageSize(ps); setPage(1) }}
        />
      </div>
      <RowDetail title={tr('consent.detail', 'Chi tiết', 'Details')} item={detail} onClose={() => setDetail(null)} />
    </>
  )
}
