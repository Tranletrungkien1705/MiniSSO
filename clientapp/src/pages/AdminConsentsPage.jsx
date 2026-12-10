import React, { useCallback, useEffect, useState } from 'react'
import { consentApi } from '../api'
import { Badge, ExportToolbarButtons, Flash, Pagination, fmtDateTime, RowDetail, dblRow } from '../components/Ui'

export default function AdminConsentsPage({ onExport, exporting }) {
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
    document.title = 'Nhật ký Đồng thuận NĐ 13/2023 — MiniSSO'
    load()
  }, [load])

  return (
    <>
      <div className="toolbar">
        <h1 style={{ margin: 0, flex: 1 }}>Nhật ký Đồng thuận NĐ 13/2023/NĐ-CP</h1>
        <ExportToolbarButtons exporting={exporting} onExport={onExport} />
      </div>

      <Flash msg={msg} />

      <div className="grid kpis" style={{ marginBottom: 16 }}>
        <div className="kpi">
          <div className="v">{stats.total || 0}</div>
          <div className="l">Tổng bản ghi đồng thuận</div>
          <div className="s">Chính sách v2026.1</div>
        </div>
        <div className="kpi">
          <div className="v" style={{ color: '#16a34a' }}>{stats.activeTier1 || 0}</div>
          <div className="l">Hiệu lực Mức 1 (Bắt buộc)</div>
          <div className="s">Hồ sơ &amp; Phiên SSO</div>
        </div>
        <div className="kpi">
          <div className="v" style={{ color: '#2563eb' }}>{stats.activeTier2 || 0}</div>
          <div className="l">Đồng ý Mức 2 (AI/UI)</div>
          <div className="s">Tùy chọn trợ lý Chatbot</div>
        </div>
        <div className="kpi">
          <div className="v" style={{ color: '#dc2626' }}>{stats.revoked || 0}</div>
          <div className="l">Đã rút lại / Cập nhật</div>
          <div className="s">Ghi vết bất biến UTC</div>
        </div>
      </div>

      <div className="filter-bar">
        <input
          placeholder="Tìm theo email, họ tên, SĐT, phiên bản..."
          value={q}
          onChange={(e) => { setQ(e.target.value); setPage(1) }}
        />
        <select value={tier2} onChange={(e) => { setTier2(e.target.value); setPage(1) }}>
          <option value="">Tất cả Mức 2</option>
          <option value="true">Có bật Mức 2 (AI/UI)</option>
          <option value="false">Không bật Mức 2</option>
        </select>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>
          <option value="">Tất cả trạng thái</option>
          <option value="active">Đang hiệu lực</option>
          <option value="revoked">Đã thu hồi</option>
        </select>
        <button type="button" className="btn gray sm" onClick={load}>Làm mới</button>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Email / Họ tên</th>
                <th>SĐT / Vai trò</th>
                <th>Mức 1 (Bắt buộc)</th>
                <th>Mức 2 (AI &amp; UI)</th>
                <th>Phiên bản</th>
                <th>IP / User-Agent</th>
                <th>Thời điểm (UTC)</th>
                <th>Trạng thái</th>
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
                  <td>{r.consentProfileAndLogin ? <Badge text="Đồng ý" css="success" /> : <Badge text="Chưa" css="danger" />}</td>
                  <td>{r.consentPreferencesAndAiHistory ? <Badge text="Có" css="info" /> : <Badge text="Không" css="secondary" />}</td>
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
                      ? <Badge text="Đã thu hồi" css="dark" />
                      : <Badge text="Hiệu lực" css="success" />}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={8} className="muted" style={{ padding: 24, textAlign: 'center' }}>Chưa có bản ghi đồng thuận nào.</td></tr>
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
      <RowDetail title="Chi tiết" item={detail} onClose={() => setDetail(null)} />
    </>
  )
}
