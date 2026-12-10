import React from 'react'

export function Badge({ text, css }) {
  return <span className={`badge ${css || 'secondary'}`}>{text}</span>
}

export function Flash({ msg }) {
  if (!msg) return null
  return <div className={`flash ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div>
}

export function Modal({ title, onClose, wide, children }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" style={wide ? { maxWidth: 660 } : undefined} onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ marginBottom: 12 }}>
          <h2 style={{ flex: 1, margin: 0 }}>{title}</h2>
          <button type="button" className="btn gray sm" style={{ flex: 'none' }} onClick={onClose}>Đóng</button>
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
  const totalPages = Math.max(1, Math.ceil((total || 0) / (pageSize || 15)))
  return (
    <div className="pager">
      <div>
        Trang <strong>{page}</strong> / <strong>{totalPages}</strong> · Tổng <strong>{total || 0}</strong> bản ghi
      </div>
      <div className="pager-controls">
        <span>Hiển thị</span>
        <select
          aria-label="Số dòng mỗi trang"
          value={pageSize}
          onChange={(e) => onPageSizeChange(Number(e.target.value))}
        >
          <option value={15}>15 / trang</option>
          <option value={25}>25 / trang</option>
          <option value={50}>50 / trang</option>
        </select>
        <button type="button" className="btn gray sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          ‹ Trước
        </button>
        <button type="button" className="btn gray sm" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>
          Sau ›
        </button>
      </div>
    </div>
  )
}

export function ExportToolbarButtons({ exporting, onExport }) {
  return (
    <>
      <button
        type="button"
        className="btn sm teal"
        disabled={!!exporting}
        onClick={() => onExport('xlsx')}
      >
        {exporting === 'xlsx' ? 'Đang xuất...' : 'Xuất Excel (.xlsx)'}
      </button>
      <button
        type="button"
        className="btn sm sky"
        disabled={!!exporting}
        onClick={() => onExport('pdf')}
      >
        {exporting === 'pdf' ? 'Đang tạo...' : 'In / Tải PDF'}
      </button>
    </>
  )
}

export const fmtDate = (s) => (s ? new Date(s).toLocaleDateString('vi-VN') : '—')
export const fmtDateTime = (s) => (s ? new Date(s).toLocaleString('vi-VN') : '—')

// Nhấp đúp vào dòng bảng → mở modal chi tiết (xem toàn bộ trường của dòng).
export const dblRow = (setter, row) => ({ className: 'dbl', title: 'Nhấp đúp để xem chi tiết', onDoubleClick: () => setter(row) })

export function RowDetail({ title = 'Chi tiết', item, onClose }) {
  if (!item) return null
  const show = (v) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v))
  return (
    <Modal title={title} onClose={onClose}>
      <table><tbody>
        {Object.entries(item).map(([k, v]) => (
          <tr key={k}><td className="muted" style={{ width: 180, fontWeight: 600 }}>{k}</td><td style={{ wordBreak: 'break-all' }}>{show(v)}</td></tr>
        ))}
      </tbody></table>
      <div className="modal-actions"><button type="button" className="btn gray" onClick={onClose}>Đóng</button></div>
    </Modal>
  )
}
