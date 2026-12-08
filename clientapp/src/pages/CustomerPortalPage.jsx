import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { downloadExportFile } from '../api'

const STORAGE_KEY = 'vinacore_customer_portal_urls_v1'

const DEFAULT_URLS = {
  ministamp: 'https://ministamp.onrender.com',
  minitrace: 'https://minitrace.onrender.com',
  minitvan: 'https://minitvan-tk.onrender.com',
  qinvoicelite: 'https://qinvoicelite.onrender.com',
  minicontract: 'https://minicontract-512u.onrender.com',
  minimobile: 'https://minimobile-tk.onrender.com',
  miniloyalty: 'https://miniloyalty-pj9w.onrender.com',
  minicskh: 'https://minicskh-4pir.onrender.com',
  macroatlas: 'https://macroflowatlas.onrender.com'
}

const URL_LABELS = [
  { key: 'ministamp', label: 'Tem bảo hành QR' },
  { key: 'minitrace', label: 'Truy xuất nguồn gốc GS1' },
  { key: 'minitvan', label: 'Tra cứu Hóa đơn TVAN' },
  { key: 'qinvoicelite', label: 'Hóa đơn Doanh nghiệp' },
  { key: 'minicontract', label: 'Ký Hợp đồng điện tử' },
  { key: 'minimobile', label: 'Đặt lịch bảo dưỡng xe' },
  { key: 'miniloyalty', label: 'Điểm Hội viên thân thiết' },
  { key: 'minicskh', label: 'Chăm sóc Khách hàng & Video' },
  { key: 'macroatlas', label: 'Bản đồ Kinh tế 10 năm' }
]

const HERO_MODES = {
  warranty: {
    label: 'Tem bảo hành QR',
    placeholder: 'Nhập mã tem QR hoặc mã bảo hành trên sản phẩm...',
    sample: 'SP001',
    sampleLabel: 'Dùng mã gợi ý SP001',
    hint: 'Chuyển thẳng tới trang kiểm tra hàng chính hãng & kích hoạt bảo hành.'
  },
  trace: {
    label: 'Truy xuất nguồn gốc GS1',
    placeholder: 'Nhập mã lô / mã vạch GS1 (vd: 89VGC2026001)...',
    sample: '89VGC2026001',
    sampleLabel: 'Dùng mã gợi ý 89VGC2026001',
    hint: 'Xem nhật ký hành trình sản phẩm qua từng chặng từ nhà máy đến điểm bán.'
  },
  invoice: {
    label: 'Hóa đơn điện tử TT78',
    placeholder: 'Nhập mã CQT hoặc mã tra cứu hóa đơn (vd: 0026082500000012)...',
    sample: '0026082500000012',
    sampleLabel: 'Dùng mã gợi ý CQT',
    hint: 'Sao chép sẵn mã tra cứu vào bộ nhớ tạm và mở cổng tra cứu Hóa đơn điện tử TT78.'
  },
  faq: {
    label: 'Hỏi đáp & Hỗ trợ',
    placeholder: 'Nhập từ khóa cần tìm trong Câu hỏi thường gặp (vd: bảo hành, hóa đơn)...',
    sample: 'bảo hành',
    sampleLabel: 'Tìm gợi ý: bảo hành',
    hint: 'Tìm nhanh bài hướng dẫn hoặc gửi phiếu yêu cầu hỗ trợ trực tiếp.'
  }
}

const CUSTOMER_CSS = `
.cp-root {
  --cp-brand: #006837;
  --cp-brand-dark: #004E29;
  --cp-brand-accent: #059669;
  --cp-brand-soft: #EAF6F0;
  --cp-brand-tint: #D3ECDF;
  --cp-bg: #F6F8F7;
  --cp-surface: #FFFFFF;
  --cp-surface-muted: #F8FAFC;
  --cp-border: #E2E8F0;
  --cp-border-strong: #CBD5E1;
  --cp-text: #0F172A;
  --cp-muted: #475569;
  --cp-subtle: #64748B;
  --cp-shadow-sm: 0 1px 3px rgba(15, 23, 42, 0.05), 0 1px 2px rgba(15, 23, 42, 0.03);
  --cp-shadow-md: 0 12px 28px -6px rgba(15, 23, 42, 0.1), 0 4px 10px -4px rgba(0, 104, 55, 0.08);
  --cp-shadow-hero: 0 20px 44px -10px rgba(0, 48, 25, 0.28);
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  background: var(--cp-bg);
  color: var(--cp-text);
  line-height: 1.55;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}
.cp-topbar {
  position: sticky; top: 0; z-index: 30;
  background: rgba(0, 92, 49, 0.96); backdrop-filter: blur(10px);
  color: #FFFFFF; border-bottom: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 4px 16px rgba(0, 56, 30, 0.16);
}
.cp-topbar-inner {
  max-width: 1220px; margin: 0 auto; padding: 12px 20px;
  display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;
}
.cp-brand { display: flex; align-items: center; gap: 12px; text-decoration: none; color: #FFFFFF; }
.cp-brand-mark {
  width: 42px; height: 42px; border-radius: 12px;
  background: linear-gradient(135deg, rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0.08));
  border: 1px solid rgba(255, 255, 255, 0.3);
  display: grid; place-items: center; flex-shrink: 0;
}
.cp-brand-title { font-size: 16px; font-weight: 700; line-height: 1.25; letter-spacing: -0.01em; }
.cp-brand-sub { font-size: 12px; color: rgba(255, 255, 255, 0.86); }
.cp-top-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.cp-top-btn {
  min-height: 38px; border: 1px solid rgba(255, 255, 255, 0.28);
  background: rgba(255, 255, 255, 0.12); color: #FFFFFF;
  padding: 7px 14px; border-radius: 10px; font-family: inherit; font-size: 13px; font-weight: 600;
  cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; gap: 7px;
  transition: background 0.18s, border-color 0.18s;
}
.cp-top-btn:hover { background: rgba(255, 255, 255, 0.22); border-color: rgba(255, 255, 255, 0.5); }
.cp-top-btn.solid { background: #FFFFFF; color: var(--cp-brand-dark); border-color: #FFFFFF; }
.cp-top-btn.solid:hover { background: #F0FDF4; }

.cp-hero {
  background: linear-gradient(135deg, #006837 0%, #03532E 52%, #053E2C 100%);
  color: #FFFFFF; padding: 38px 20px 46px; position: relative; overflow: hidden;
}
.cp-hero-inner { max-width: 1220px; margin: 0 auto; position: relative; z-index: 1; }
.cp-hero-badge {
  display: inline-flex; align-items: center; gap: 7px;
  background: rgba(255, 255, 255, 0.14); border: 1px solid rgba(255, 255, 255, 0.25);
  padding: 5px 13px; border-radius: 999px; font-size: 12.5px; font-weight: 600; margin-bottom: 14px;
}
.cp-hero h1 {
  margin: 0 0 12px; font-size: clamp(25px, 3.6vw, 35px); font-weight: 800;
  letter-spacing: -0.025em; line-height: 1.22; max-width: 820px; color: #FFFFFF;
}
.cp-hero p { margin: 0 0 22px; max-width: 740px; font-size: 15px; color: rgba(255, 255, 255, 0.92); }
.cp-hero-search {
  background: #FFFFFF; color: var(--cp-text); border-radius: 18px; padding: 16px;
  box-shadow: var(--cp-shadow-hero); max-width: 880px; border: 1px solid rgba(255, 255, 255, 0.4);
}
.cp-hero-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
.cp-hero-tab {
  min-height: 36px; border: 1px solid var(--cp-border); background: var(--cp-surface-muted);
  color: var(--cp-muted); padding: 6px 13px; border-radius: 999px; font-family: inherit;
  font-size: 12.5px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;
}
.cp-hero-tab.active { background: var(--cp-brand); border-color: var(--cp-brand); color: #FFFFFF; }
.cp-hero-form { display: flex; gap: 10px; flex-wrap: wrap; }
.cp-hero-form input {
  flex: 1; min-width: 240px; min-height: 46px; padding: 11px 14px; border-radius: 11px;
  border: 1.5px solid var(--cp-border-strong); font-family: inherit; font-size: 14.5px; color: var(--cp-text);
}
.cp-hero-submit {
  min-height: 46px; border: none; background: var(--cp-brand); color: #FFFFFF; padding: 11px 22px;
  border-radius: 11px; font-family: inherit; font-size: 14px; font-weight: 700; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center; gap: 8px; white-space: nowrap;
}
.cp-hero-submit:hover { background: var(--cp-brand-dark); }
.cp-hero-hint { margin-top: 10px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 12.5px; color: var(--cp-subtle); }
.cp-sample-chip {
  border: 1px dashed var(--cp-brand-accent); background: var(--cp-brand-soft); color: var(--cp-brand-dark);
  padding: 3px 10px; border-radius: 999px; font-family: inherit; font-size: 12px; font-weight: 600; cursor: pointer;
}

.cp-main { max-width: 1220px; width: 100%; margin: 0 auto; padding: 28px 20px 56px; flex: 1; }
.cp-trust-strip { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; margin-bottom: 28px; }
.cp-trust-item {
  background: var(--cp-surface); border: 1px solid var(--cp-border); border-radius: 13px;
  padding: 13px 15px; display: flex; align-items: center; gap: 12px; box-shadow: var(--cp-shadow-sm);
}
.cp-trust-icon {
  width: 38px; height: 38px; border-radius: 10px; background: var(--cp-brand-soft); color: var(--cp-brand);
  display: grid; place-items: center; flex-shrink: 0; font-weight: 700;
}
.cp-trust-item strong { display: block; font-size: 13px; font-weight: 700; }
.cp-trust-item span { display: block; font-size: 12px; color: var(--cp-muted); }

.cp-section-head { margin-bottom: 18px; }
.cp-section-head h2 { margin: 0; font-size: 21px; font-weight: 800; }
.cp-section-head p { margin: 4px 0 0; font-size: 14px; color: var(--cp-muted); }

.cp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 18px; }
.cp-card {
  background: var(--cp-surface); border: 1px solid var(--cp-border); border-radius: 16px; padding: 22px;
  box-shadow: var(--cp-shadow-sm); display: flex; flex-direction: column; gap: 14px;
  transition: transform 0.2s, box-shadow 0.2s, border-color 0.2s;
}
.cp-card:hover { transform: translateY(-3px); box-shadow: var(--cp-shadow-md); border-color: #9DD3B7; }
.cp-card.featured { border-color: #B4DFC9; background: linear-gradient(180deg, #FFFFFF 0%, #FAFDFB 100%); }
.cp-card-top { display: flex; align-items: flex-start; gap: 13px; }
.cp-icon-box {
  width: 46px; height: 46px; border-radius: 13px; background: var(--cp-brand-soft); border: 1px solid #D3ECDF;
  color: var(--cp-brand); display: grid; place-items: center; flex-shrink: 0; font-size: 19px;
}
.cp-card-tag {
  display: inline-block; font-size: 11px; font-weight: 700; color: var(--cp-brand-dark);
  background: var(--cp-brand-soft); padding: 2px 9px; border-radius: 999px; margin-bottom: 5px;
}
.cp-card h3 { margin: 0; font-size: 16.5px; font-weight: 700; line-height: 1.32; }
.cp-card-desc { margin: 0; font-size: 13.5px; color: var(--cp-muted); line-height: 1.6; }
.cp-inline-form { display: flex; gap: 8px; }
.cp-inline-form input {
  flex: 1; min-width: 0; min-height: 40px; padding: 8px 12px; border-radius: 10px;
  border: 1px solid var(--cp-border-strong); background: var(--cp-surface-muted); font-size: 13.5px;
}
.cp-card-actions { margin-top: auto; display: flex; flex-wrap: wrap; gap: 8px; padding-top: 4px; }
.cp-btn {
  min-height: 40px; border: 1px solid var(--cp-border-strong); background: #FFFFFF; color: var(--cp-text);
  padding: 8px 14px; border-radius: 10px; font-family: inherit; font-size: 13px; font-weight: 600;
  cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
}
.cp-btn:hover { background: var(--cp-surface-muted); }
.cp-btn.primary { background: var(--cp-brand); border-color: var(--cp-brand); color: #FFFFFF; }
.cp-btn.primary:hover { background: var(--cp-brand-dark); }
.cp-btn.soft { background: var(--cp-brand-soft); border-color: #B6DEC9; color: var(--cp-brand-dark); }
.cp-btn.soft:hover { background: var(--cp-brand-tint); }
.cp-btn.grow { flex: 1; }

.cp-steps {
  margin-top: 30px; background: #FFFFFF; border: 1px solid var(--cp-border); border-radius: 16px;
  padding: 22px; display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 18px;
  box-shadow: var(--cp-shadow-sm);
}
.cp-step-item { display: flex; gap: 12px; align-items: flex-start; }
.cp-step-num {
  width: 30px; height: 30px; border-radius: 50%; background: var(--cp-brand); color: #FFFFFF;
  font-size: 13px; font-weight: 700; display: grid; place-items: center; flex-shrink: 0;
}
.cp-step-item strong { display: block; font-size: 14px; margin-bottom: 3px; }
.cp-step-item span { font-size: 12.5px; color: var(--cp-muted); line-height: 1.5; }

.cp-footer { border-top: 1px solid var(--cp-border); background: #FFFFFF; padding: 22px 20px; color: var(--cp-muted); font-size: 13px; }
.cp-footer-inner {
  max-width: 1220px; margin: 0 auto; display: flex; align-items: center;
  justify-content: space-between; gap: 14px; flex-wrap: wrap;
}
.cp-footer-links { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
.cp-footer-links a, .cp-footer-links button {
  color: var(--cp-muted); background: none; border: none; padding: 4px 0;
  font-family: inherit; font-size: 13px; cursor: pointer; text-decoration: none;
}
.cp-footer-links a:hover, .cp-footer-links button:hover { color: var(--cp-brand); }

.cp-modal-bg {
  position: fixed; inset: 0; background: rgba(15, 23, 42, 0.56); backdrop-filter: blur(4px);
  display: grid; place-items: center; padding: 16px; z-index: 60;
}
.cp-modal {
  background: #FFFFFF; border: 1px solid var(--cp-border); border-radius: 16px;
  width: min(680px, 100%); max-height: 88vh; display: flex; flex-direction: column; overflow: hidden;
  box-shadow: 0 24px 52px rgba(15, 23, 42, 0.24);
}
.cp-modal-head { padding: 15px 18px; border-bottom: 1px solid var(--cp-border); display: flex; justify-content: space-between; align-items: center; }
.cp-modal-head h2 { margin: 0; font-size: 16px; font-weight: 700; }
.cp-modal-body { padding: 16px 18px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
.cp-cfg-row { display: grid; grid-template-columns: 195px 1fr; gap: 10px; align-items: center; }
.cp-cfg-row label { font-size: 13px; font-weight: 600; color: var(--cp-text); margin: 0; }
.cp-cfg-row input {
  width: 100%; min-height: 38px; padding: 7px 11px; border-radius: 9px;
  border: 1px solid var(--cp-border-strong); font-family: ui-monospace, Consolas, monospace; font-size: 12.5px;
}
.cp-modal-foot { padding: 12px 18px; border-top: 1px solid var(--cp-border); display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.cp-toast {
  position: fixed; bottom: 20px; right: 20px; background: #0F172A; color: #FFFFFF;
  padding: 12px 16px; border-radius: 12px; font-size: 13px; font-weight: 500;
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.28); z-index: 70; max-width: 390px;
}
@media (max-width: 640px) {
  .cp-grid { grid-template-columns: 1fr; }
  .cp-cfg-row { grid-template-columns: 1fr; gap: 4px; }
}
`

function loadOverrides() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function saveOverrides(map) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map))
  } catch {
    // ignore storage errors
  }
}

export default function CustomerPortalPage() {
  const [overrides, setOverrides] = useState(() => {
    const cur = loadOverrides()
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      const macro = params.get('macro') || params.get('macroUrl')
      if (macro && /^https?:\/\//i.test(macro.trim())) {
        const next = { ...cur, macroatlas: macro.trim().replace(/\/+$/, '') }
        saveOverrides(next)
        return next
      }
    }
    return cur
  })

  const [heroMode, setHeroMode] = useState('warranty')
  const [heroCode, setHeroCode] = useState('')
  const [stampCode, setStampCode] = useState('')
  const [traceCode, setTraceCode] = useState('')
  const [invoiceCode, setInvoiceCode] = useState('')
  const [faqCode, setFaqCode] = useState('')
  const [cfgOpen, setCfgOpen] = useState(false)
  const [draftUrls, setDraftUrls] = useState({})
  const [toast, setToast] = useState('')
  const [exporting, setExporting] = useState('')
  const toastRef = useRef(null)

  useEffect(() => {
    document.title = 'Trung tâm Dịch vụ Khách hàng · VinaCore — Tra cứu & Tiện ích Trực tuyến'
    return () => {
      if (toastRef.current) clearTimeout(toastRef.current)
    }
  }, [])

  const showToast = (msg) => {
    setToast(msg)
    if (toastRef.current) clearTimeout(toastRef.current)
    toastRef.current = setTimeout(() => setToast(''), 3600)
  }

  const urls = useMemo(() => {
    const res = {}
    for (const k of Object.keys(DEFAULT_URLS)) {
      res[k] = String(overrides[k] || DEFAULT_URLS[k]).trim().replace(/\/+$/, '')
    }
    return res
  }, [overrides])

  const openTarget = (url) => {
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const runLookup = (mode, rawCode) => {
    const code = String(rawCode || '').trim()
    if (mode === 'warranty') {
      openTarget(code ? `${urls.ministamp}/Verify?code=${encodeURIComponent(code)}` : `${urls.ministamp}/Verify`)
      return
    }
    if (mode === 'trace') {
      openTarget(code ? `${urls.minitrace}/Trace?code=${encodeURIComponent(code)}` : `${urls.minitrace}/Trace`)
      return
    }
    if (mode === 'invoice') {
      if (code && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).catch(() => {})
        showToast(`Đã sao chép mã "${code}" — dán vào ô tra cứu Hóa đơn trên tab mới.`)
      }
      openTarget(`${urls.minitvan}/#/lookup`)
      return
    }
    if (mode === 'faq') {
      openTarget(code ? `${urls.minicskh}/Portal?q=${encodeURIComponent(code)}` : `${urls.minicskh}/Portal`)
    }
  }

  const handleExport = async (type) => {
    if (exporting) return
    setExporting(type)
    try {
      if (type === 'xlsx') await downloadExportFile('sso.xlsx', 'minisso-report.xlsx')
      else await downloadExportFile('sso.pdf', 'minisso-report.pdf')
    } catch (err) {
      showToast(err?.message || 'Không thể xuất báo cáo.')
    } finally {
      setExporting('')
    }
  }

  const openCfg = () => {
    setDraftUrls({ ...urls })
    setCfgOpen(true)
  }

  const saveCfg = () => {
    const next = { ...overrides }
    URL_LABELS.forEach(({ key }) => {
      const val = String(draftUrls[key] || '').trim().replace(/\/+$/, '')
      if (val) next[key] = val
    })
    saveOverrides(next)
    setOverrides(next)
    setCfgOpen(false)
    showToast('Đã lưu cấu hình đường dẫn dịch vụ.')
  }

  const resetCfg = () => {
    try {
      window.localStorage.removeItem(STORAGE_KEY)
    } catch {
      // ignore
    }
    setOverrides({})
    setDraftUrls({ ...DEFAULT_URLS })
    showToast('Đã khôi phục đường dẫn mặc định.')
  }

  const activeCfg = HERO_MODES[heroMode]

  return (
    <div className="cp-root">
      <style>{CUSTOMER_CSS}</style>

      <header className="cp-topbar">
        <div className="cp-topbar-inner">
          <Link className="cp-brand" to="/customer">
            <div className="cp-brand-mark" aria-hidden="true">
              V
            </div>
            <div>
              <div className="cp-brand-title">Trung tâm Dịch vụ Khách hàng · VinaCore</div>
              <div className="cp-brand-sub">Cổng Tra cứu, Xác thực &amp; Chăm sóc Khách hàng 24/7</div>
            </div>
          </Link>
          <nav className="cp-top-actions" aria-label="Điều hướng nhanh">
            <a className="cp-top-btn" href="#services">
              Dịch vụ trực tuyến
            </a>
            <button
              type="button"
              className="cp-top-btn"
              disabled={!!exporting}
              onClick={() => handleExport('xlsx')}
            >
              {exporting === 'xlsx' ? 'Đang xuất...' : 'Xuất Excel (.xlsx)'}
            </button>
            <button
              type="button"
              className="cp-top-btn"
              disabled={!!exporting}
              onClick={() => handleExport('pdf')}
            >
              {exporting === 'pdf' ? 'Đang tạo...' : 'In / Tải PDF'}
            </button>
            <a
              className="cp-top-btn solid"
              href={`${urls.minicskh}/Portal`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Hỏi đáp &amp; Hỗ trợ
            </a>
          </nav>
        </div>
      </header>

      <section className="cp-hero">
        <div className="cp-hero-inner">
          <div className="cp-hero-badge">Dịch vụ Khách hàng Tự phục vụ 24/7 • Xác thực tức thì</div>
          <h1>Xin chào Quý khách — Tra cứu &amp; Xác thực chỉ trong 1 bước</h1>
          <p>
            Kiểm tra tem chống giả &amp; kích hoạt bảo hành QR, truy xuất nguồn gốc GS1, xem hóa đơn điện tử TT78,
            ký hợp đồng trực tuyến, đặt lịch bảo dưỡng xe và kết nối tư vấn viên mọi lúc mọi nơi.
          </p>

          <div className="cp-hero-search" role="search" aria-label="Tra cứu nhanh dịch vụ">
            <div className="cp-hero-tabs" role="tablist" aria-label="Loại tra cứu">
              {Object.entries(HERO_MODES).map(([mode, info]) => (
                <button
                  key={mode}
                  type="button"
                  role="tab"
                  aria-selected={heroMode === mode}
                  className={`cp-hero-tab ${heroMode === mode ? 'active' : ''}`}
                  onClick={() => setHeroMode(mode)}
                >
                  {info.label}
                </button>
              ))}
            </div>
            <form
              className="cp-hero-form"
              onSubmit={(e) => {
                e.preventDefault()
                runLookup(heroMode, heroCode)
              }}
            >
              <input
                type="text"
                value={heroCode}
                onChange={(e) => setHeroCode(e.target.value)}
                placeholder={activeCfg.placeholder}
                aria-label="Nhập mã tra cứu"
              />
              <button type="submit" className="cp-hero-submit">
                Tra cứu ngay →
              </button>
            </form>
            <div className="cp-hero-hint">
              <span>Gợi ý tra cứu:</span>
              <button
                type="button"
                className="cp-sample-chip"
                onClick={() => setHeroCode(activeCfg.sample)}
              >
                {activeCfg.sampleLabel}
              </button>
              <span>{activeCfg.hint}</span>
            </div>
          </div>
        </div>
      </section>

      <main className="cp-main" id="services">
        <section className="cp-trust-strip" aria-label="Cam kết chất lượng dịch vụ">
          <div className="cp-trust-item">
            <div className="cp-trust-icon">✓</div>
            <div>
              <strong>Xác thực chính hãng</strong>
              <span>Đối chiếu dữ liệu trực tiếp từ nhà sản xuất</span>
            </div>
          </div>
          <div className="cp-trust-item">
            <div className="cp-trust-icon">§</div>
            <div>
              <strong>Chuẩn pháp lý số</strong>
              <span>Hóa đơn TT78 &amp; Hợp đồng ký số hợp lệ</span>
            </div>
          </div>
          <div className="cp-trust-item">
            <div className="cp-trust-icon">24h</div>
            <div>
              <strong>Tư vấn đa kênh 24/7</strong>
              <span>Tiếp nhận yêu cầu &amp; hỗ trợ video trực tiếp</span>
            </div>
          </div>
          <div className="cp-trust-item">
            <div className="cp-trust-icon">SSL</div>
            <div>
              <strong>An toàn thông tin</strong>
              <span>Mã hóa truyền tải SSL &amp; bảo mật quyền riêng tư</span>
            </div>
          </div>
        </section>

        <div className="cp-section-head">
          <h2>Tiện ích dành cho Quý khách</h2>
          <p>Chọn dịch vụ cần thực hiện hoặc nhập mã trực tiếp ngay trên từng thẻ bên dưới</p>
        </div>

        <section className="cp-grid">
          <article className="cp-card featured">
            <div className="cp-card-top">
              <div className="cp-icon-box">QR</div>
              <div>
                <span className="cp-card-tag">Chống giả &amp; Bảo hành</span>
                <h3>1. Tra cứu &amp; Kích hoạt Tem bảo hành QR</h3>
              </div>
            </div>
            <p className="cp-card-desc">
              Xác thực hàng chính hãng bằng mã QR trên bao bì sản phẩm, kích hoạt bảo hành điện tử theo số điện thoại và kiểm tra thời hạn bảo hành.
            </p>
            <form
              className="cp-inline-form"
              onSubmit={(e) => {
                e.preventDefault()
                runLookup('warranty', stampCode)
              }}
            >
              <input
                type="text"
                value={stampCode}
                onChange={(e) => setStampCode(e.target.value)}
                placeholder="Nhập mã tem QR cần kiểm tra..."
              />
              <button type="submit" className="cp-btn primary">Kiểm tra</button>
            </form>
            <div className="cp-card-actions">
              <a className="cp-btn soft grow" href={`${urls.ministamp}/Verify`} target="_blank" rel="noopener noreferrer">
                Mở trang Quét &amp; Kích hoạt Tem ↗
              </a>
            </div>
          </article>

          <article className="cp-card featured">
            <div className="cp-card-top">
              <div className="cp-icon-box">GS1</div>
              <div>
                <span className="cp-card-tag">Chuẩn GS1 Quốc tế</span>
                <h3>2. Truy xuất nguồn gốc sản phẩm (GS1)</h3>
              </div>
            </div>
            <p className="cp-card-desc">
              Theo dõi minh bạch hành trình sản phẩm qua từng công đoạn sản xuất, đóng gói, kiểm định chất lượng đến tay người tiêu dùng.
            </p>
            <form
              className="cp-inline-form"
              onSubmit={(e) => {
                e.preventDefault()
                runLookup('trace', traceCode)
              }}
            >
              <input
                type="text"
                value={traceCode}
                onChange={(e) => setTraceCode(e.target.value)}
                placeholder="Nhập mã lô / mã QR (vd: 89VGC2026001)"
              />
              <button type="submit" className="cp-btn primary">Truy xuất</button>
            </form>
            <div className="cp-card-actions">
              <button
                type="button"
                className="cp-btn"
                onClick={() => {
                  setTraceCode('89VGC2026001')
                  runLookup('trace', '89VGC2026001')
                }}
              >
                Thử mã 89VGC2026001
              </button>
              <a className="cp-btn soft grow" href={`${urls.minitrace}/Trace`} target="_blank" rel="noopener noreferrer">
                Mở Cổng Truy xuất GS1 ↗
              </a>
            </div>
          </article>

          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box">TT78</div>
              <div>
                <span className="cp-card-tag">Thông tư 78 • CQT</span>
                <h3>3. Tra cứu Hóa đơn điện tử TT78</h3>
              </div>
            </div>
            <p className="cp-card-desc">
              Tra cứu hóa đơn giá trị gia tăng theo mã Cơ quan Thuế (CQT) hoặc mã tra cứu trên email, tải file PDF và XML gốc nhanh chóng.
            </p>
            <form
              className="cp-inline-form"
              onSubmit={(e) => {
                e.preventDefault()
                runLookup('invoice', invoiceCode)
              }}
            >
              <input
                type="text"
                value={invoiceCode}
                onChange={(e) => setInvoiceCode(e.target.value)}
                placeholder="Nhập mã CQT / mã tra cứu hóa đơn..."
              />
              <button type="submit" className="cp-btn primary">Tra cứu</button>
            </form>
            <div className="cp-card-actions">
              <a className="cp-btn soft grow" href={`${urls.minitvan}/#/lookup`} target="_blank" rel="noopener noreferrer">
                Tra cứu Hóa đơn TVAN ↗
              </a>
              <a className="cp-btn" href={urls.qinvoicelite} target="_blank" rel="noopener noreferrer">
                Hóa đơn Doanh nghiệp ↗
              </a>
            </div>
          </article>

          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box">CKS</div>
              <div>
                <span className="cp-card-tag">Chữ ký số &amp; OTP</span>
                <h3>4. Ký Hợp đồng điện tử trực tuyến</h3>
              </div>
            </div>
            <p className="cp-card-desc">
              Xem trước nội dung hợp đồng, xác nhận điều khoản và thực hiện ký kết hợp pháp từ xa qua mã xác thực OTP, Email hoặc USB Token chữ ký số.
            </p>
            <div className="cp-card-actions">
              <a className="cp-btn primary grow" href={`${urls.minicontract}/#/esign-portal`} target="_blank" rel="noopener noreferrer">
                Mở Cổng Ký Hợp đồng Trực tuyến ↗
              </a>
            </div>
          </article>

          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box">VIP</div>
              <div>
                <span className="cp-card-tag">Chủ xe &amp; Hội viên</span>
                <h3>5. Đặt lịch bảo dưỡng &amp; Điểm Hội viên</h3>
              </div>
            </div>
            <p className="cp-card-desc">
              Đặt hẹn bảo dưỡng định kỳ tại đại lý ủy quyền gần nhất, theo dõi tiến độ sửa chữa và kiểm tra điểm tích lũy thẻ Hội viên thân thiết.
            </p>
            <div className="cp-card-actions">
              <a className="cp-btn primary grow" href={urls.minimobile} target="_blank" rel="noopener noreferrer">
                Đặt lịch bảo dưỡng ↗
              </a>
              <a className="cp-btn soft grow" href={urls.miniloyalty} target="_blank" rel="noopener noreferrer">
                Điểm Hội viên ↗
              </a>
            </div>
          </article>

          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box">CSKH</div>
              <div>
                <span className="cp-card-tag">Chăm sóc 24/7</span>
                <h3>6. Hỗ trợ Khách hàng, FAQ &amp; Video Tư vấn</h3>
              </div>
            </div>
            <p className="cp-card-desc">
              Tìm kiếm câu hỏi thường gặp, gửi phiếu yêu cầu hỗ trợ hoặc tham gia phòng họp Video trực tuyến với tư vấn viên ngay trên trình duyệt.
            </p>
            <form
              className="cp-inline-form"
              onSubmit={(e) => {
                e.preventDefault()
                runLookup('faq', faqCode)
              }}
            >
              <input
                type="text"
                value={faqCode}
                onChange={(e) => setFaqCode(e.target.value)}
                placeholder="Tìm câu hỏi thường gặp hoặc nhập từ khóa..."
              />
              <button type="submit" className="cp-btn primary">Tìm kiếm</button>
            </form>
            <div className="cp-card-actions">
              <a className="cp-btn soft grow" href={`${urls.minicskh}/Portal`} target="_blank" rel="noopener noreferrer">
                Cổng Hỗ trợ &amp; FAQ ↗
              </a>
              <a className="cp-btn" href={`${urls.minicskh}/#/meeting`} target="_blank" rel="noopener noreferrer">
                Phòng Video
              </a>
              <a className="cp-btn" href={`${urls.minicskh}/Call/WebRtc`} target="_blank" rel="noopener noreferrer">
                Gọi trực tiếp
              </a>
            </div>
          </article>

          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box">10Y</div>
              <div>
                <span className="cp-card-tag">Dữ liệu Vĩ mô</span>
                <h3>7. Bản đồ Kinh tế &amp; Dự báo Xu hướng 10 năm</h3>
              </div>
            </div>
            <p className="cp-card-desc">
              Khám phá trực quan dòng chảy thương mại, chỉ báo thị trường theo khu vực và các kịch bản dự báo xu hướng 10 năm trên bản đồ tương tác.
            </p>
            <div className="cp-card-actions">
              <a className="cp-btn primary grow" href={urls.macroatlas} target="_blank" rel="noopener noreferrer">
                Khám phá Bản đồ Kinh tế ↗
              </a>
            </div>
          </article>
        </section>

        <section className="cp-steps" aria-label="Hướng dẫn sử dụng nhanh">
          <div className="cp-step-item">
            <div className="cp-step-num">1</div>
            <div>
              <strong>Chuẩn bị mã tra cứu</strong>
              <span>Mã QR trên tem chống giả, mã lô GS1, mã CQT trên hóa đơn điện tử hoặc mã hợp đồng cần ký.</span>
            </div>
          </div>
          <div className="cp-step-item">
            <div className="cp-step-num">2</div>
            <div>
              <strong>Tra cứu hoặc xác thực tức thì</strong>
              <span>Nhập mã vào thanh tìm kiếm đầu trang hoặc chọn trực tiếp dịch vụ tương ứng bên trên.</span>
            </div>
          </div>
          <div className="cp-step-item">
            <div className="cp-step-num">3</div>
            <div>
              <strong>Kết nối tư vấn trực tiếp</strong>
              <span>Chọn mục Hỗ trợ Khách hàng để gửi yêu cầu 24/7 hoặc tham gia cuộc gọi Video ngay trên trình duyệt.</span>
            </div>
          </div>
        </section>
      </main>

      <footer className="cp-footer">
        <div className="cp-footer-inner">
          <div>© 2026 VinaCore — Trung tâm Dịch vụ Khách hàng Trực tuyến</div>
          <div className="cp-footer-links">
            <button type="button" onClick={openCfg}>Tùy chỉnh đường dẫn dịch vụ</button>
            <Link to="/portal">Cổng VinaCore Cloud</Link>
          </div>
        </div>
      </footer>

      {cfgOpen && (
        <div
          className="cp-modal-bg"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCfgOpen(false)
          }}
        >
          <div className="cp-modal" role="dialog" aria-modal="true" aria-labelledby="cp-cfg-title">
            <div className="cp-modal-head">
              <h2 id="cp-cfg-title">Tùy chỉnh đường dẫn dịch vụ Khách hàng</h2>
              <button type="button" className="cp-btn" onClick={() => setCfgOpen(false)}>Đóng</button>
            </div>
            <div className="cp-modal-body">
              {URL_LABELS.map((item) => (
                <div key={item.key} className="cp-cfg-row">
                  <label htmlFor={`cp_cfg_${item.key}`}>{item.label}</label>
                  <input
                    id={`cp_cfg_${item.key}`}
                    value={draftUrls[item.key] ?? DEFAULT_URLS[item.key]}
                    onChange={(e) => setDraftUrls((prev) => ({ ...prev, [item.key]: e.target.value }))}
                    placeholder={DEFAULT_URLS[item.key]}
                  />
                </div>
              ))}
            </div>
            <div className="cp-modal-foot">
              <button type="button" className="cp-btn" onClick={resetCfg}>Khôi phục mặc định</button>
              <button type="button" className="cp-btn primary" onClick={saveCfg}>Lưu cấu hình</button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="cp-toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  )
}
