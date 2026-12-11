import React from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useVinaI18n } from '../vinacore-ui/i18n/VinaI18nProvider.jsx'

export function Badge({ text, css }) {
  return <span className={`badge ${css || 'secondary'}`}>{text}</span>
}

export function Flash({ msg }) {
  if (!msg) return null
  return <div className={`flash ${msg.ok ? 'ok' : 'err'}`} role={msg.ok ? 'status' : 'alert'}>{msg.text}</div>
}

export function Modal({ title, onClose, wide, children }) {
  const { t } = useVinaI18n()
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} style={wide ? { maxWidth: 660 } : undefined} onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ marginBottom: 12 }}>
          <h2 style={{ flex: 1, margin: 0 }}>{title}</h2>
          <button type="button" className="btn gray sm" style={{ flex: 'none' }} onClick={onClose} aria-label={t('ui.close', 'Đóng')}>
            <X size={14} aria-hidden="true" /> {t('ui.close', 'Đóng')}
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Field({ label, children }) {
  return (
    <div style={{ flex: 1 }}>
      <label>{label}</label>
      {children}
    </div>
  )
}

export function Pagination({ page, pageSize, total, onPageChange, onPageSizeChange }) {
  const { t } = useVinaI18n()
  const totalPages = Math.max(1, Math.ceil((total || 0) / (pageSize || 15)))
  const perPage = t('ui.perPage', '/ trang')
  return (
    <div className="pager">
      <div>
        {t('ui.page', 'Trang')} <strong>{page}</strong> / <strong>{totalPages}</strong> · {t('ui.total', 'Tổng')} <strong>{total || 0}</strong> {t('ui.records', 'bản ghi')}
      </div>
      <div className="pager-controls">
        <span>{t('ui.show', 'Hiển thị')}</span>
        <select
          aria-label={t('ui.rowsPerPage', 'Số dòng mỗi trang')}
          value={pageSize}
          onChange={(e) => onPageSizeChange(Number(e.target.value))}
        >
          <option value={15}>15 {perPage}</option>
          <option value={25}>25 {perPage}</option>
          <option value={50}>50 {perPage}</option>
        </select>
        <button type="button" className="btn gray sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          <ChevronLeft size={14} aria-hidden="true" /> {t('ui.prev', 'Trước')}
        </button>
        <button type="button" className="btn gray sm" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>
          {t('ui.next', 'Sau')} <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

export function ExportToolbarButtons({ exporting, onExport }) {
  const { t } = useVinaI18n()
  return (
    <>
      <button
        type="button"
        className="btn sm teal"
        disabled={!!exporting}
        onClick={() => onExport('xlsx')}
      >
        {exporting === 'xlsx' ? t('ui.exporting', 'Đang xuất...') : t('ui.exportExcel', 'Xuất Excel (.xlsx)')}
      </button>
      <button
        type="button"
        className="btn sm sky"
        disabled={!!exporting}
        onClick={() => onExport('pdf')}
      >
        {exporting === 'pdf' ? t('ui.creating', 'Đang tạo...') : t('ui.printPdf', 'In / Tải PDF')}
      </button>
    </>
  )
}

export const fmtDate = (s) => (s ? new Date(s).toLocaleDateString('vi-VN') : '—')
export const fmtDateTime = (s) => (s ? new Date(s).toLocaleString('vi-VN') : '—')

// Nhấp đúp vào dòng bảng → mở modal chi tiết (xem toàn bộ trường của dòng).
// Lưu ý: hàm thuần (không phải hook) nên tooltip chỉ nhận chuỗi tuỳ chọn `hint` để i18n từ nơi gọi.
export const dblRow = (setter, row, hint) => ({ className: 'dbl', title: hint || 'Nhấp đúp để xem chi tiết', onDoubleClick: () => setter(row) })

export function RowDetail({ title, item, onClose }) {
  const { t } = useVinaI18n()
  if (!item) return null
  const show = (v) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v))
  return (
    <Modal title={title || t('ui.detail', 'Chi tiết')} onClose={onClose}>
      <table><tbody>
        {Object.entries(item).map(([k, v]) => (
          <tr key={k}><td className="muted" style={{ width: 180, fontWeight: 600 }}>{k}</td><td style={{ wordBreak: 'break-all' }}>{show(v)}</td></tr>
        ))}
      </tbody></table>
      <div className="modal-actions"><button type="button" className="btn gray" onClick={onClose}>{t('ui.close', 'Đóng')}</button></div>
    </Modal>
  )
}
