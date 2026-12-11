import React, { useCallback, useEffect, useState } from 'react'
import { BadgeCheck, ScrollText, KeyRound, Plus, Pencil, CalendarPlus, Ban, RotateCcw, Trash2, RefreshCw, Copy, Users, ShieldAlert } from 'lucide-react'
import { api } from '../api'
import { Badge, ExportToolbarButtons, Field, Flash, Modal, Pagination, fmtDateTime, RowDetail, dblRow } from '../components/Ui'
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

export default function LicensesPage({ onExport, exporting }) {
  const { t } = useVinaI18n()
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
    const input = window.prompt(t('lic.prompt_renew', 'Gia hạn bản quyền cho {owner} thêm bao nhiêu ngày?').replace('{owner}', lic.ownerName), '365')
    if (!input) return
    const days = Number(input)
    if (!Number.isFinite(days) || days <= 0) {
      setMsg({ ok: false, text: t('lic.msg_invalid_days', 'Số ngày gia hạn không hợp lệ.') })
      return
    }
    try {
      await api.renewLicense(lic.id, days)
      setMsg({ ok: true, text: t('lic.msg_renewed', 'Đã gia hạn thêm {days} ngày.').replace('{days}', days) })
      loadLicenses()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const revoke = async (lic) => {
    try {
      await api.revokeLicense(lic.id)
      setMsg({ ok: true, text: lic.isActive ? t('lic.msg_revoked', 'Đã thu hồi bản quyền.') : t('lic.msg_restored', 'Đã khôi phục bản quyền.') })
      loadLicenses()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const remove = async (lic) => {
    if (!window.confirm(t('lic.confirm_delete', 'Xóa bản quyền của {owner}?').replace('{owner}', lic.ownerName))) return
    try {
      await api.deleteLicense(lic.id)
      setMsg({ ok: true, text: t('lic.msg_deleted', 'Đã xóa bản quyền.') })
      loadLicenses()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const statusText = (l) => (!l.isActive ? t('lic.status_revoked', 'Đã thu hồi') : l.isExpired ? t('lic.status_expired', 'Hết hạn') : t('lic.status_active', 'Hợp lệ'))
  const activeCount = licenses.filter((l) => l.isActive && !l.isExpired).length
  const expiredCount = licenses.filter((l) => l.isActive && l.isExpired).length
  const seatSum = licenses.reduce((a, l) => a + (Number(l.maxSeats) || 0), 0)
  const deniedCount = logs.filter((x) => !x.result).length

  return (
    <>
      <div className="toolbar" style={{ alignItems: 'center', gap: 12 }}>
        <span style={BADGE_BOX}><BadgeCheck size={22} strokeWidth={2} aria-hidden="true" /></span>
        <div style={{ flex: 1 }}>
          <h1 style={{ margin: 0 }}>{t('lic.title', 'Bản quyền sử dụng & Nhật ký Kiểm tra')}</h1>
          <div className="muted" style={{ fontSize: 13 }}>{t('lic.subtitle', 'Cấp phát, gia hạn và giám sát việc xác thực bản quyền của các ứng dụng')}</div>
        </div>
        <ExportToolbarButtons exporting={exporting} onExport={onExport} />
        {tab === 'licenses' && (
          <button type="button" className="btn sm" style={BTN_ICON} onClick={() => setShowIssue(true)}>
            <Plus size={14} aria-hidden="true" />{t('lic.issue', 'Cấp bản quyền')}
          </button>
        )}
      </div>

      <Flash msg={msg} />

      <div style={KPI_GRID}>
        {tab === 'licenses' ? (
          <>
            <Kpi icon={<KeyRound {...ICON} />} label={t('lic.kpi_total', 'Tổng bản quyền')} value={licTotal} />
            <Kpi icon={<BadgeCheck {...ICON} />} label={t('lic.kpi_active_page', 'Hợp lệ (trang này)')} value={activeCount} />
            <Kpi icon={<ShieldAlert {...ICON} />} label={t('lic.kpi_expired_page', 'Hết hạn (trang này)')} value={expiredCount} tone="#dc2626" />
            <Kpi icon={<Users {...ICON} />} label={t('lic.kpi_seats_page', 'Tổng Seats (trang này)')} value={seatSum} tone="#0369a1" />
          </>
        ) : (
          <>
            <Kpi icon={<ScrollText {...ICON} />} label={t('lic.kpi_checks', 'Tổng lượt kiểm tra')} value={logTotal} />
            <Kpi icon={<ShieldAlert {...ICON} />} label={t('lic.kpi_denied_page', 'Bị từ chối (trang này)')} value={deniedCount} tone="#dc2626" />
          </>
        )}
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'licenses' ? 'active' : ''}`} style={BTN_ICON} onClick={() => setTab('licenses')}>
          <KeyRound {...ICON} />{t('lic.tab_licenses', 'Danh sách Bản quyền')} ({licTotal})
        </button>
        <button type="button" className={`tab-btn ${tab === 'logs' ? 'active' : ''}`} style={BTN_ICON} onClick={() => setTab('logs')}>
          <ScrollText {...ICON} />{t('lic.tab_logs', 'Nhật ký kiểm tra bản quyền')}
        </button>
      </div>

      {tab === 'licenses' ? (
        <>
          <div className="filter-bar">
            <input
              placeholder={t('lic.search_licenses', 'Tìm theo chủ sở hữu, gói cước, app...')}
              value={licQ}
              onChange={(e) => { setLicQ(e.target.value); setLicPage(1) }}
            />
            <select value={licStatus} onChange={(e) => { setLicStatus(e.target.value); setLicPage(1) }}>
              <option value="">{t('lic.all_status', 'Tất cả trạng thái')}</option>
              <option value="active">{t('lic.status_active', 'Hợp lệ')}</option>
              <option value="expired">{t('lic.status_expired', 'Hết hạn')}</option>
              <option value="revoked">{t('lic.status_revoked', 'Đã thu hồi')}</option>
            </select>
          </div>

          <div className="card" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('lic.col_key', 'License (Đã che)')}</th>
                    <th>{t('lic.col_owner', 'Chủ sở hữu / Tổ chức')}</th>
                    <th>{t('lic.col_plan', 'Gói cước')}</th>
                    <th>{t('lic.col_seats', 'Seats')}</th>
                    <th>{t('lic.col_app_host', 'App / Host')}</th>
                    <th>{t('lic.col_expires', 'Hết hạn')}</th>
                    <th>{t('lic.col_status', 'Trạng thái')}</th>
                    <th className="right">{t('lic.col_actions', 'Thao tác')}</th>
                  </tr>
                </thead>
                <tbody>
                  {licenses.map((l) => (
                    <tr key={l.id} className="dbl" title={t('lic.dbl_hint', 'Nhấp đúp để xem chi tiết')} onDoubleClick={() => setEditLic(l)}>
                      <td className="mono">{l.licenseKeyMasked}</td>
                      <td><strong>{l.ownerName}</strong></td>
                      <td><span className="pill">{l.planName}</span></td>
                      <td>{l.maxSeats}</td>
                      <td className="muted" style={{ fontSize: 12 }}>
                        <div>{t('lic.app', 'App')}: {l.allowedAppSlugs || t('lic.all_apps', 'Tất cả')}</div>
                        <div>{t('lic.host', 'Host')}: {l.allowedHosts || t('lic.no_host_lock', 'Không khóa')}</div>
                      </td>
                      <td className="muted" style={{ fontSize: 12.5 }}>{l.expiresAt ? fmtDateTime(l.expiresAt) : t('lic.perpetual', 'Vĩnh viễn')}</td>
                      <td>
                        <Badge
                          text={statusText(l)}
                          css={!l.isActive ? 'dark' : l.isExpired ? 'danger' : 'success'}
                        />
                      </td>
                      <td className="right">
                        <div className="actions-cell">
                          <button type="button" className="btn gray sm" style={BTN_ICON} onClick={() => setEditLic(l)}>
                            <Pencil size={14} aria-hidden="true" />{t('lic.edit', 'Sửa')}
                          </button>
                          <button type="button" className="btn gray sm" style={BTN_ICON} onClick={() => renew(l)}>
                            <CalendarPlus size={14} aria-hidden="true" />{t('lic.renew', 'Gia hạn')}
                          </button>
                          <button type="button" className="btn gray sm" style={BTN_ICON} onClick={() => revoke(l)}>
                            {l.isActive ? <Ban size={14} aria-hidden="true" /> : <RotateCcw size={14} aria-hidden="true" />}
                            {l.isActive ? t('lic.revoke', 'Thu hồi') : t('lic.restore', 'Khôi phục')}
                          </button>
                          <button type="button" className="btn danger sm" style={BTN_ICON} onClick={() => remove(l)}>
                            <Trash2 size={14} aria-hidden="true" />{t('lic.delete', 'Xóa')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {licenses.length === 0 && (
                    <tr><td colSpan={8} className="muted" style={{ padding: 24, textAlign: 'center' }}>{t('lic.empty_licenses', 'Chưa có bản quyền nào.')}</td></tr>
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
              placeholder={t('lic.search_logs', 'Tìm theo host, IP, thông điệp...')}
              value={logQ}
              onChange={(e) => { setLogQ(e.target.value); setLogPage(1) }}
            />
            <input
              style={{ maxWidth: 180 }}
              placeholder={t('lic.filter_slug', 'Lọc App Slug (vd: minidms)')}
              value={logAppSlug}
              onChange={(e) => { setLogAppSlug(e.target.value); setLogPage(1) }}
            />
            <select value={logResult} onChange={(e) => { setLogResult(e.target.value); setLogPage(1) }}>
              <option value="">{t('lic.all_results', 'Tất cả kết quả')}</option>
              <option value="valid">{t('lic.result_valid', 'Hợp lệ')}</option>
              <option value="invalid">{t('lic.result_denied', 'Từ chối')}</option>
            </select>
            <button type="button" className="btn gray sm" style={BTN_ICON} onClick={loadLogs}>
              <RefreshCw size={14} aria-hidden="true" />{t('lic.refresh', 'Làm mới')}
            </button>
          </div>

          <div className="card" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('lic.col_time', 'Thời gian')}</th>
                    <th>{t('lic.col_slug', 'App Slug')}</th>
                    <th>{t('lic.col_key', 'License (Đã che)')}</th>
                    <th>{t('lic.col_instance', 'Instance Host')}</th>
                    <th>{t('lic.col_remote_ip', 'Remote IP')}</th>
                    <th>{t('lic.col_seats', 'Seats')}</th>
                    <th>{t('lic.col_result', 'Kết quả')}</th>
                    <th>{t('lic.col_message', 'Thông điệp')}</th>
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
                        <Badge text={log.result ? t('lic.result_valid', 'Hợp lệ') : t('lic.result_denied', 'Từ chối')} css={log.result ? 'success' : 'danger'} />
                        {log.alertFlag && log.alertFlag !== 'Normal' && (
                          <span className="pill" style={{ marginLeft: 4 }}>{log.alertFlag}</span>
                        )}
                      </td>
                      <td style={{ fontSize: 12.5 }}>{log.message || '—'}</td>
                    </tr>
                  ))}
                  {logs.length === 0 && (
                    <tr><td colSpan={8} className="muted" style={{ padding: 24, textAlign: 'center' }}>{t('lic.empty_logs', 'Chưa có nhật ký kiểm tra bản quyền.')}</td></tr>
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
            setMsg({ ok: true, text: t('lic.msg_issued', 'Đã cấp bản quyền mới.') })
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
            setMsg({ ok: true, text: t('lic.msg_updated', 'Đã cập nhật bản quyền.') })
            loadLicenses()
          }}
        />
      )}

      {issuedKey && (
        <Modal title={t('lic.issued_title', 'License Key vừa cấp (Chỉ hiện 1 lần)')} onClose={() => setIssuedKey('')}>
          <p className="muted" style={{ fontSize: 13 }}>
            {t('lic.issued_note', 'Sao chép và lưu trữ License Key này ngay. Trên bảng quản trị key sẽ luôn được che.')}
          </p>
          <div className="secret-box">{issuedKey}</div>
          <div className="row" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn"
              style={BTN_ICON}
              onClick={() => { navigator.clipboard?.writeText(issuedKey); setMsg({ ok: true, text: t('lic.msg_copied', 'Đã sao chép License Key.') }) }}
            >
              <Copy size={14} aria-hidden="true" />{t('lic.copy_key', 'Sao chép Key')}
            </button>
            <button type="button" className="btn gray" onClick={() => setIssuedKey('')}>{t('lic.close', 'Đóng')}</button>
          </div>
        </Modal>
      )}
      <RowDetail title={t('lic.detail', 'Chi tiết')} item={detail} onClose={() => setDetail(null)} />
    </>
  )
}

function LicenseModal({ license, onClose, onSaved }) {
  const { t } = useVinaI18n()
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
      if (!f.ownerName.trim()) { setErr(t('lic.err_owner', 'Cần tên chủ sở hữu.')); return }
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
    <Modal
      title={isEdit ? t('lic.modal_edit', 'Sửa bản quyền: {key}').replace('{key}', license.licenseKeyMasked) : t('lic.modal_issue', 'Cấp bản quyền sử dụng mới')}
      onClose={onClose}
      wide
    >
      {err && <Flash msg={{ ok: false, text: err }} />}
      <div className="row">
        <Field label={t('lic.f_owner', 'Chủ sở hữu / Tổ chức *')}><input value={f.ownerName} onChange={(e) => up('ownerName', e.target.value)} /></Field>
        <Field label={t('lic.f_plan', 'Gói cước')}><input value={f.planName} onChange={(e) => up('planName', e.target.value)} /></Field>
      </div>
      <div className="row">
        <Field label={t('lic.f_seats', 'Số Seats tối đa')}><input type="number" min={1} value={f.maxSeats} onChange={(e) => up('maxSeats', e.target.value)} /></Field>
        <Field label={t('lic.f_expires', 'Ngày hết hạn (để trống = vĩnh viễn)')}><input type="date" value={f.expiresAt} onChange={(e) => up('expiresAt', e.target.value)} /></Field>
      </div>
      <Field label={t('lic.f_slugs', 'App Slugs được phép (csv, để trống = tất cả)')}>
        <input value={f.allowedAppSlugs} onChange={(e) => up('allowedAppSlugs', e.target.value)} placeholder={t('lic.f_slugs_ph', 'vd: minidms,minihtc,qinvoicelite')} />
      </Field>
      <Field label={t('lic.f_hosts', 'Allowed Hosts (csv, để trống = không khóa domain)')}>
        <input value={f.allowedHosts} onChange={(e) => up('allowedHosts', e.target.value)} placeholder={t('lic.f_hosts_ph', 'vd: minidms-tk.onrender.com')} />
      </Field>
      <Field label={t('lic.f_notes', 'Ghi chú')}>
        <input value={f.notes} onChange={(e) => up('notes', e.target.value)} />
      </Field>
      <div className="row" style={{ marginTop: 16 }}>
        <button type="button" className="btn gray" onClick={onClose}>{t('lic.cancel', 'Hủy')}</button>
        <button type="button" className="btn" onClick={save}>{isEdit ? t('lic.save_changes', 'Lưu thay đổi') : t('lic.issue_key', 'Cấp mã bản quyền')}</button>
      </div>
    </Modal>
  )
}
