import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  QrCode, ScanBarcode, ReceiptText, FileSignature, CarFront, Headset, TrendingUp, ShieldCheck, ArrowUpRight, ArrowRight,
  Search, FileSpreadsheet, FileText, LifeBuoy, Video, Award, Layers, LogIn, Sparkles, BadgeCheck, HelpCircle
} from 'lucide-react'
import { downloadExportFile } from '../api'
import { VinaLanguageSwitcher, useVinaI18n } from '../vinacore-ui'
import { customerCatalogueLoading, readCustomerCatalogue, customerDestination, customerLookup } from './customerPortalTargets.mjs'

const IC = { size: 20, strokeWidth: 1.85, 'aria-hidden': true }
const IC_SM = { size: 16, strokeWidth: 1.85, 'aria-hidden': true }

const HERO_MODES = {
  warranty: {
    Icon: QrCode,
    label: ['cust.mode.warranty.label', 'Tem bảo hành QR'],
    placeholder: ['cust.mode.warranty.ph', 'Nhập mã tem QR hoặc mã bảo hành trên sản phẩm...'],
    sample: 'SP001',
    sampleLabel: ['cust.mode.warranty.sample', 'Dùng mã gợi ý SP001'],
    hint: ['cust.mode.warranty.hint', 'Chuyển thẳng tới trang kiểm tra hàng chính hãng & kích hoạt bảo hành.']
  },
  trace: {
    Icon: ScanBarcode,
    label: ['cust.mode.trace.label', 'Truy xuất nguồn gốc GS1'],
    placeholder: ['cust.mode.trace.ph', 'Nhập mã lô / mã vạch GS1 (vd: 89VGC2026001)...'],
    sample: '89VGC2026001',
    sampleLabel: ['cust.mode.trace.sample', 'Dùng mã gợi ý 89VGC2026001'],
    hint: ['cust.mode.trace.hint', 'Xem nhật ký hành trình sản phẩm qua từng chặng từ nhà máy đến điểm bán.']
  },
  invoice: {
    Icon: ReceiptText,
    label: ['cust.mode.invoice.label', 'Hóa đơn điện tử TT78'],
    placeholder: ['cust.mode.invoice.ph', 'Nhập mã CQT hoặc mã tra cứu hóa đơn (vd: 0026082500000012)...'],
    sample: '0026082500000012',
    sampleLabel: ['cust.mode.invoice.sample', 'Dùng mã gợi ý CQT'],
    hint: ['cust.mode.invoice.hint', 'Sao chép sẵn mã tra cứu vào bộ nhớ tạm và mở cổng tra cứu Hóa đơn điện tử TT78.']
  },
  faq: {
    Icon: HelpCircle,
    label: ['cust.mode.faq.label', 'Hỏi đáp & Hỗ trợ'],
    placeholder: ['cust.mode.faq.ph', 'Nhập từ khóa cần tìm trong Câu hỏi thường gặp (vd: bảo hành, hóa đơn)...'],
    sample: 'bảo hành',
    sampleLabel: ['cust.mode.faq.sample', 'Tìm gợi ý: bảo hành'],
    hint: ['cust.mode.faq.hint', 'Tìm nhanh bài hướng dẫn hoặc gửi phiếu yêu cầu hỗ trợ trực tiếp.']
  }
}

const CUSTOMER_CSS = `
.cp-root {
  --cp-brand: #04654c; --cp-brand-dark: #004e29; --cp-brand-soft: #ecf7f1;
  --cp-bg: #f6f8f7; --cp-surface: #ffffff; --cp-surface-muted: #f8fafc;
  --cp-border: #e2e8f0; --cp-border-strong: #cbd5e1; --cp-text: #0f172a; --cp-muted: #475569;
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  background: var(--cp-bg); color: var(--cp-text); line-height: 1.55; min-height: 100vh; display: flex; flex-direction: column;
}
.cp-root svg { flex-shrink: 0; }
.cp-root a:focus-visible, .cp-root button:focus-visible, .cp-root input:focus-visible { outline: 2px solid #04654c; outline-offset: 2px; }
.cp-topbar { position: sticky; top: 0; z-index: 30; background: rgba(0, 92, 49, 0.97); backdrop-filter: blur(8px); color: #fff; border-bottom: 1px solid rgba(255,255,255,0.12); }
.cp-topbar-inner { max-width: 1220px; margin: 0 auto; padding: 12px 20px; display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.cp-brand { display: flex; align-items: center; gap: 12px; text-decoration: none; color: #fff; min-width: 0; }
.cp-brand-mark { width: 40px; height: 40px; border-radius: 10px; background: rgba(255,255,255,0.16); border: 1px solid rgba(255,255,255,0.3); display: grid; place-items: center; }
.cp-brand-title { font-size: 16px; font-weight: 700; }
.cp-brand-sub { font-size: 12px; color: rgba(255,255,255,0.85); }
.cp-top-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.cp-top-btn { min-height: 36px; border: 1px solid rgba(255,255,255,0.3); background: rgba(255,255,255,0.12); color: #fff; padding: 6px 13px; border-radius: 9px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; gap: 6px; transition: background .15s, transform .15s; }
.cp-top-btn:hover:not(:disabled) { background: rgba(255,255,255,0.22); }
.cp-top-btn:disabled { opacity: .6; cursor: not-allowed; }
.cp-top-btn.solid { background: #fff; color: var(--cp-brand-dark); border-color: #fff; }
.cp-top-btn.solid:hover { background: #ecf7f1; }
.cp-hero { background: radial-gradient(circle at 85% 0%, rgba(255,255,255,0.10), transparent 45%), linear-gradient(135deg, #04654c 0%, #03532e 52%, #053e2c 100%); color: #fff; padding: 40px 20px 52px; }
.cp-hero-inner { max-width: 1220px; margin: 0 auto; }
.cp-eyebrow { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; padding: 4px 11px; border-radius: 999px; background: rgba(255,255,255,0.14); border: 1px solid rgba(255,255,255,0.25); margin-bottom: 14px; }
.cp-hero h1 { margin: 0 0 10px; font-size: clamp(24px, 3.4vw, 36px); font-weight: 800; color: #fff; line-height: 1.2; }
.cp-hero p { margin: 0 0 22px; max-width: 740px; font-size: 15px; color: rgba(255,255,255,0.92); }
.cp-hero-search { background: #fff; color: var(--cp-text); border-radius: 16px; padding: 16px; max-width: 880px; box-shadow: 0 18px 40px rgba(0, 0, 0, 0.18); }
.cp-hero-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
.cp-hero-tab { border: 1px solid var(--cp-border); background: var(--cp-surface-muted); color: var(--cp-muted); padding: 6px 13px; border-radius: 999px; font-family: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; transition: all .15s; }
.cp-hero-tab:hover:not(.active) { border-color: var(--cp-brand); color: var(--cp-brand); }
.cp-hero-tab.active { background: var(--cp-brand); border-color: var(--cp-brand); color: #fff; }
.cp-hero-form { display: flex; gap: 10px; flex-wrap: wrap; }
.cp-hero-form input { flex: 1; min-width: 240px; min-height: 44px; padding: 10px 14px; border-radius: 10px; border: 1.5px solid var(--cp-border-strong); font-family: inherit; }
.cp-hero-form input:focus { border-color: var(--cp-brand); box-shadow: 0 0 0 3px rgba(4,101,76,0.14); outline: none; }
.cp-hero-submit { min-height: 44px; border: none; background: var(--cp-brand); color: #fff; padding: 10px 20px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; transition: background .15s; }
.cp-hero-submit:hover { background: var(--cp-brand-dark); }
.cp-hero-hint { margin-top: 10px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 12.5px; color: var(--cp-muted); }
.cp-sample-chip { border: 1px dashed #059669; background: var(--cp-brand-soft); color: var(--cp-brand-dark); padding: 3px 10px; border-radius: 999px; font-family: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
.cp-trust { display: flex; flex-wrap: wrap; gap: 8px 18px; margin-top: 18px; font-size: 12.5px; color: rgba(255,255,255,0.9); }
.cp-trust span { display: inline-flex; align-items: center; gap: 6px; }
.cp-main { max-width: 1220px; width: 100%; margin: 0 auto; padding: 28px 20px 52px; flex: 1; }
.cp-section-title { margin: 0 0 4px; font-size: 20px; font-weight: 800; }
.cp-section-sub { margin: 0 0 18px; color: var(--cp-muted); font-size: 14px; }
.cp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr)); gap: 16px; }
@media (max-width: 768px) {
  .cp-topbar-inner { padding: 10px 12px; }
  .cp-main { padding: 16px 12px 32px; }
  .cp-hero { padding: 22px 12px 30px; }
  .cp-hero-form input, .cp-inline-form input { min-width: 0; font-size: 16px; }
  .cp-inline-form { flex-direction: column; }
}
.cp-card { background: var(--cp-surface); border: 1px solid var(--cp-border); border-radius: 16px; padding: 20px; display: flex; flex-direction: column; gap: 12px; transition: background-color .18s ease, box-shadow .18s ease, border-color .18s ease; }
.cp-card:hover { border-color: var(--cp-brand); box-shadow: 0 12px 28px rgba(4, 101, 76, 0.12); }
.cp-card-top { display: flex; align-items: flex-start; gap: 12px; }
.cp-icon-box { width: 46px; height: 46px; border-radius: 12px; background: var(--cp-brand-soft); color: var(--cp-brand); display: grid; place-items: center; flex-shrink: 0; }
.cp-card-tag { display: inline-block; font-size: 11px; font-weight: 700; color: var(--cp-brand-dark); background: var(--cp-brand-soft); padding: 2px 8px; border-radius: 999px; margin-bottom: 4px; }
.cp-card h3 { margin: 0; font-size: 16px; font-weight: 700; }
.cp-card-desc { margin: 0; font-size: 13.5px; color: var(--cp-muted); }
.cp-inline-form { display: flex; gap: 8px; }
.cp-inline-form input { flex: 1; min-width: 0; min-height: 38px; padding: 7px 11px; border-radius: 9px; border: 1.5px solid var(--cp-border-strong); font-family: inherit; font-size: 13px; }
.cp-inline-form input:focus { border-color: var(--cp-brand); box-shadow: 0 0 0 3px rgba(4,101,76,0.12); outline: none; }
.cp-card-actions { margin-top: auto; display: flex; flex-wrap: wrap; gap: 8px; }
.cp-btn { min-height: 38px; border: 1px solid var(--cp-border-strong); background: #fff; color: var(--cp-text); padding: 7px 13px; border-radius: 9px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; transition: background .15s, border-color .15s; }
.cp-btn:hover { border-color: var(--cp-brand); color: var(--cp-brand); }
.cp-btn.primary { background: var(--cp-brand); border-color: var(--cp-brand); color: #fff; }
.cp-btn.primary:hover { background: var(--cp-brand-dark); color: #fff; }
.cp-btn.soft { background: var(--cp-brand-soft); border-color: #b6dec9; color: var(--cp-brand-dark); }
.cp-btn.grow { flex: 1; }
.cp-footer { border-top: 1px solid var(--cp-border); background: #fff; padding: 20px; color: var(--cp-muted); font-size: 13px; }
.cp-footer-inner { max-width: 1220px; margin: 0 auto; display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
.cp-footer a { color: var(--cp-brand); text-decoration: none; font-weight: 600; display: inline-flex; align-items: center; gap: 5px; }
.cp-toast { position: fixed; bottom: 20px; right: 20px; background: #0f172a; color: #fff; padding: 12px 16px; border-radius: 10px; font-size: 13px; z-index: 70; max-width: calc(100vw - 40px); }
/* Customer controls stay on a stable layout during pointer and keyboard use. */
.cp-root .cp-top-btn, .cp-root .cp-hero-tab, .cp-root .cp-hero-submit, .cp-root .cp-sample-chip,
.cp-root .cp-btn, .cp-root .cp-footer a, .cp-root .cp-brand,
.cp-root .cp-hero-form input, .cp-root .cp-inline-form input {
  min-height: 45px;
  min-width: 45px;
  box-sizing: border-box;
}
.cp-root .cp-top-actions, .cp-root .cp-card-top > div:last-child, .cp-root .cp-card-actions { min-width: 0; max-width: 100%; }
.cp-root .cp-top-btn, .cp-root .cp-btn, .cp-root .cp-hero-tab { white-space: normal; justify-content: center; }
.cp-root .cp-hero-search { box-sizing: border-box; width: 100%; max-width: 900px; padding: 16px; }
.cp-root .cp-hero-tabs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  align-items: stretch;
  gap: 5px;
  padding: 5px;
  border: 1px solid #dbe8df;
  border-radius: 13px;
  background: #f2f7f3;
  margin-bottom: 12px;
}
.cp-root .cp-hero-tab { border-radius: 9px; padding: 7px 10px; text-align: center; line-height: 1.4; }
.cp-root .cp-hero-tab.active { box-shadow: 0 1px 3px #123c2b25; }
.cp-root .cp-hero-panel { min-width: 0; }
.cp-root .cp-hero-form { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px; }
.cp-root .cp-hero-form input, .cp-root .cp-inline-form input { min-width: 0; width: 100%; font-size: 16px; }
.cp-root .cp-hero-submit { justify-content: center; }
.cp-root .cp-hero-hint { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 8px; min-height: 80px; align-content: start; }
.cp-root .cp-hero-hint .cp-sample-chip { justify-self: start; text-align: left; white-space: normal; }
.cp-root .cp-hero-hint > span:last-child { grid-column: 1 / -1; overflow-wrap: anywhere; min-width: 0; }
.cp-root .cp-card { box-sizing: border-box; min-width: 0; overflow-wrap: anywhere; }
.cp-root .cp-top-btn, .cp-root .cp-hero-tab, .cp-root .cp-hero-submit, .cp-root .cp-sample-chip,
.cp-root .cp-btn, .cp-root .cp-hero-form input, .cp-root .cp-inline-form input {
  transition: background-color .16s ease, color .16s ease, border-color .16s ease, box-shadow .16s ease;
}
.cp-root .cp-topbar a:focus-visible, .cp-root .cp-topbar button:focus-visible { outline-color: #b9ebd1; }
.cp-root .cp-hero-form input:focus-visible, .cp-root .cp-inline-form input:focus-visible { outline: 2px solid #04654c; outline-offset: 2px; }
.cp-root .cp-footer-inner > div:last-child { display: flex; flex-wrap: wrap; }
.cp-root .cp-catalog-state { display:flex; align-items:center; gap:8px 14px; flex-wrap:wrap; margin:0 0 16px; padding:10px 12px; border:1px solid var(--cp-border); border-radius:10px; background:var(--cp-surface); color:var(--cp-muted); min-height:45px; font-size:13px; }
.cp-root .cp-target-held, .cp-root .cp-lookup-action:disabled { cursor:not-allowed; background:var(--cp-surface-muted); color:var(--cp-muted); border:1px solid var(--cp-border-strong); }
.cp-root .cp-target-held:hover, .cp-root .cp-lookup-action:disabled:hover { background:var(--cp-surface-muted); color:var(--cp-muted); border-color:var(--cp-border-strong); }
.cp-root .cp-topbar .cp-target-held { background:rgba(255,255,255,.12); color:#fff; border-color:rgba(255,255,255,.3); opacity:1; }
.cp-root .cp-held-suffix { font-size:11px; font-weight:600; }
@media (max-width: 820px) {
  .cp-root .cp-hero-tabs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .cp-root .cp-hero-form { grid-template-columns: minmax(0, 1fr); }
  .cp-root .cp-hero-hint { min-height: 116px; }
}
@media (max-width: 480px) {
  .cp-root .cp-hero-search { padding: 12px; border-radius: 13px; }
  .cp-root .cp-hero-tab { padding: 7px 6px; }
  .cp-root .cp-hero-hint { min-height: 130px; }
  .cp-root .cp-top-actions { width: 100%; }
  .cp-root .cp-card { padding: 16px; }
}
@media (prefers-reduced-motion: reduce) {
  .cp-root .cp-top-btn, .cp-root .cp-hero-tab, .cp-root .cp-hero-submit, .cp-root .cp-sample-chip,
  .cp-root .cp-btn, .cp-root .cp-hero-form input, .cp-root .cp-inline-form input, .cp-root .cp-card { transition: none; }
}
`

// External links belong to the exact immutable catalogue shown. No hover probe, cache
// override, or implicit navigation. Static fallbacks are labelled and root-only.
function CustomerLink({ catalogue, catalogueRef, action, className, children, heldLabel, fallbackLabel }) {
  const target = customerDestination(catalogue, action)
  if (!target) return <button type="button" disabled className={className + ' cp-target-held'}>{children}<span className="cp-held-suffix">· {heldLabel}</span></button>
  const check = event => { if (catalogueRef.current !== catalogue) event.preventDefault() }
  return <a className={className} href={target.href} target="_blank" rel="noopener noreferrer" onClick={check} onAuxClick={check}>
    {target.kind === 'fallback' ? fallbackLabel : children}
  </a>
}

export default function CustomerPortalPage({ authUser = null }) {
  const { t } = useVinaI18n()
  const isAdmin = !!authUser?.roles?.some((r) => r === 'Admin' || r === 'SuperAdmin')
  const [catalogue, setCatalogue] = useState(customerCatalogueLoading)
  const catalogueRef = useRef(catalogue)
  const catalogueRequest = useRef({ n: 0, abort: null })
  const [heroMode, setHeroMode] = useState('warranty')
  const [heroDrafts, setHeroDrafts] = useState({ warranty: '', trace: '', invoice: '', faq: '' })
  const heroCode = heroDrafts[heroMode]
  const setHeroCode = (value) => setHeroDrafts((prev) => ({ ...prev, [heroMode]: value }))
  const [stampCode, setStampCode] = useState('')
  const [traceCode, setTraceCode] = useState('')
  const [invoiceCode, setInvoiceCode] = useState('')
  const [faqCode, setFaqCode] = useState('')
  const [toast, setToast] = useState('')
  const [exporting, setExporting] = useState('')
  const toastRef = useRef(null)
  const lookupAttemptRef = useRef(0)

  const handleHeroTabKey = (event, mode) => {
    const modes = Object.keys(HERO_MODES)
    const index = modes.indexOf(mode)
    let next = index
    if (event.key === 'ArrowRight') next = (index + 1) % modes.length
    else if (event.key === 'ArrowLeft') next = (index + modes.length - 1) % modes.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = modes.length - 1
    else return
    event.preventDefault()
    const nextMode = modes[next]
    setHeroMode(nextMode)
    event.currentTarget.parentElement?.querySelector(`[data-cp-mode="${nextMode}"]`)?.focus()
  }

  const showToast = (msg) => {
    setToast(msg)
    if (toastRef.current) clearTimeout(toastRef.current)
    toastRef.current = setTimeout(() => setToast(''), 3600)
  }

  const loadCatalogue = useCallback(async () => {
    catalogueRequest.current.abort?.abort()
    const n = ++catalogueRequest.current.n
    const abort = new AbortController()
    catalogueRequest.current.abort = abort
    lookupAttemptRef.current += 1
    const loading = customerCatalogueLoading()
    catalogueRef.current = loading
    setCatalogue(loading)
    const result = await readCustomerCatalogue({ signal: abort.signal })
    if (abort.signal.aborted || n !== catalogueRequest.current.n) return
    catalogueRef.current = result
    setCatalogue(result)
  }, [])

  useEffect(() => {
    document.title = t('cust.doc_title', 'Trung tâm Dịch vụ Khách hàng · VinaCore')
    loadCatalogue()
    return () => {
      catalogueRequest.current.n += 1
      catalogueRequest.current.abort?.abort()
      lookupAttemptRef.current += 1
      if (toastRef.current) clearTimeout(toastRef.current)
    }
  }, [loadCatalogue])

  const lookupReady = mode => customerLookup(catalogue, mode, '') !== null
  const linkProps = { catalogue, catalogueRef,
    heldLabel: t('cust.catalog_target_held', 'Tạm giữ'),
    fallbackLabel: t('cust.catalog_fallback_link', 'Mở cổng mặc định (chưa xác minh)') }
  const catalogueStatus = catalogue.kind === 'loading'
    ? t('cust.catalog_loading', 'Đang đọc danh mục dịch vụ. Chưa chuyển mã tra cứu.')
    : catalogue.kind === 'network-error'
      ? t('cust.catalog_network', 'Không kết nối được danh mục. Chỉ mở cổng mặc định chưa xác minh cấu hình hiện tại hoặc tình trạng hoạt động; không chuyển mã tra cứu.')
      : catalogue.kind !== 'ready'
        ? t('cust.catalog_held', 'Chưa xác minh được danh mục dịch vụ. Tạm giữ các đường dẫn, không chuyển mã tra cứu.')
        : t('cust.catalog_ready', 'Chỉ dùng đường dẫn khớp danh mục hiện tại. Dịch vụ thiếu, trùng hoặc sai cấu hình được tạm giữ. Chưa xác minh tình trạng hoạt động.')

  const openTarget = (url) => {
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const runLookup = (mode, rawCode) => {
    const attempt = ++lookupAttemptRef.current
    const plan = catalogueRef.current === catalogue ? customerLookup(catalogue, mode, rawCode) : null
    if (!plan) {
      showToast(t('cust.catalog_lookup_hold', 'Chưa xác minh được đường dẫn. Mã tra cứu chưa được chuyển.'))
      return
    }
    if (mode === 'invoice' && plan.clipboardText) {
      if (toastRef.current) clearTimeout(toastRef.current)
      setToast('')
      const showCopyResult = (copied) => {
        if (lookupAttemptRef.current !== attempt || catalogueRef.current !== catalogue) return
        showToast(copied
          ? t('cust.toast_invoice_copy_ok', 'Đã sao chép mã hóa đơn. Dán vào ô tra cứu trên tab mới.')
          : t('cust.toast_invoice_copy_failed', 'Chưa sao chép được mã hóa đơn. Hãy sao chép thủ công từ ô nhập rồi dán vào ô tra cứu.'))
      }
      try {
        const clipboard = navigator.clipboard
        if (typeof clipboard?.writeText === 'function') {
          Promise.resolve(clipboard.writeText(plan.clipboardText)).then(() => showCopyResult(true), () => showCopyResult(false))
        } else showCopyResult(false)
      } catch {
        showCopyResult(false)
      }
    }
    openTarget(plan.href)
  }

  const handleExport = async (type) => {
    if (exporting) return
    setExporting(type)
    try {
      if (type === 'xlsx') await downloadExportFile('sso.xlsx', 'minisso-report.xlsx')
      else await downloadExportFile('sso.pdf', 'minisso-report.pdf')
    } catch (err) {
      showToast(err?.message || t('cust.export_fail', 'Không thể xuất báo cáo.'))
    } finally {
      setExporting('')
    }
  }

  const activeCfg = HERO_MODES[heroMode]
  const tt = (pair) => t(pair[0], pair[1])
  const ext = <ArrowUpRight {...IC_SM} />

  return (
    <div className="cp-root">
      <style>{CUSTOMER_CSS}</style>

      <header className="cp-topbar">
        <div className="cp-topbar-inner">
          <Link className="cp-brand" to="/customer">
            <div className="cp-brand-mark" aria-hidden="true"><Layers {...IC} /></div>
            <div>
              <div className="cp-brand-title">{t('cust.brand_title', 'Trung tâm Dịch vụ Khách hàng · VinaCore')}</div>
              <div className="cp-brand-sub">{t('cust.brand_sub', 'Cổng Tra cứu, Xác thực & Chăm sóc Khách hàng 24/7')}</div>
            </div>
          </Link>
          <nav className="cp-top-actions" aria-label={t('cust.nav_aria', 'Điều hướng nhanh')}>
            <a className="cp-top-btn" href="#services"><Layers {...IC_SM} />{t('cust.nav_services', 'Dịch vụ trực tuyến')}</a>
            {isAdmin && (
              <>
                <button type="button" className="cp-top-btn" disabled={!!exporting} onClick={() => handleExport('xlsx')}>
                  <FileSpreadsheet {...IC_SM} />{exporting === 'xlsx' ? t('cust.exporting', 'Đang xuất...') : t('cust.export_xlsx', 'Xuất Excel (.xlsx)')}
                </button>
                <button type="button" className="cp-top-btn" disabled={!!exporting} onClick={() => handleExport('pdf')}>
                  <FileText {...IC_SM} />{exporting === 'pdf' ? t('cust.creating', 'Đang tạo...') : t('cust.export_pdf', 'In / Tải PDF')}
                </button>
              </>
            )}
            <CustomerLink {...linkProps} action="support" className="cp-top-btn solid">
              <LifeBuoy {...IC_SM} />{t('cust.nav_support', 'Hỏi đáp & Hỗ trợ')}
            </CustomerLink>
            <VinaLanguageSwitcher />
          </nav>
        </div>
      </header>

      <section className="cp-hero">
        <div className="cp-hero-inner">
          <span className="cp-eyebrow"><Sparkles {...IC_SM} />{t('cust.eyebrow', 'Cổng Khách hàng VinaCore')}</span>
          <h1>{t('cust.hero_title', 'Xin chào Quý khách — Tra cứu & Xác thực chỉ trong 1 bước')}</h1>
          <p>
            {t('cust.hero_desc', 'Kiểm tra tem chống giả & kích hoạt bảo hành QR, truy xuất nguồn gốc GS1, xem hóa đơn điện tử TT78, ký hợp đồng trực tuyến, đặt lịch bảo dưỡng xe và kết nối tư vấn viên mọi lúc mọi nơi.')}
          </p>

          <div className="cp-hero-search" role="search" aria-label={t('cust.search_aria', 'Tra cứu nhanh dịch vụ')}>
            <div className="cp-hero-tabs" role="tablist" aria-label={t('cust.search_aria', 'Tra cứu nhanh dịch vụ')}>
              {Object.entries(HERO_MODES).map(([mode, info]) => (
                <button
                  key={mode}
                  type="button"
                  role="tab"
                  id={`cp-hero-tab-${mode}`}
                  data-cp-mode={mode}
                  aria-controls="cp-hero-panel"
                  tabIndex={heroMode === mode ? 0 : -1}
                  onKeyDown={(event) => handleHeroTabKey(event, mode)}
                  aria-selected={heroMode === mode}
                  className={`cp-hero-tab ${heroMode === mode ? 'active' : ''}`}
                  onClick={() => setHeroMode(mode)}
                >
                  <info.Icon {...IC_SM} />{tt(info.label)}
                </button>
              ))}
            </div>
            <div id="cp-hero-panel" className="cp-hero-panel" role="tabpanel" aria-labelledby={`cp-hero-tab-${heroMode}`}>
            <form className="cp-hero-form" onSubmit={(e) => { e.preventDefault(); runLookup(heroMode, heroCode) }}>
              <input
                type="text"
                value={heroCode}
                onChange={(e) => setHeroCode(e.target.value)}
                placeholder={tt(activeCfg.placeholder)}
                aria-label={t('cust.code_aria', 'Nhập mã tra cứu')}
                autoComplete="off"
              />
              <button type="submit" className="cp-hero-submit cp-lookup-action" disabled={!lookupReady(heroMode)}><Search {...IC_SM} />{t('cust.lookup_now', 'Tra cứu ngay')}<ArrowRight {...IC_SM} /></button>
            </form>
            <div className="cp-hero-hint">
              <span>{t('cust.hint_label', 'Gợi ý tra cứu:')}</span>
              <button type="button" className="cp-sample-chip" onClick={() => setHeroCode(activeCfg.sample)}>
                {tt(activeCfg.sampleLabel)}
              </button>
              <span>{lookupReady(heroMode) ? tt(activeCfg.hint) : t('cust.catalog_lookup_hold', 'Chưa xác minh được đường dẫn. Mã tra cứu chưa được chuyển.')}</span>
            </div>
            </div>
          </div>

          <div className="cp-trust">
            <span><ShieldCheck {...IC_SM} />{t('cust.trust_sso', 'Bảo mật bởi MiniSSO')}</span>
            <span><BadgeCheck {...IC_SM} />{t('cust.trust_genuine', 'Xác thực hàng chính hãng')}</span>
            <span><Headset {...IC_SM} />{t('cust.trust_247', 'Hỗ trợ 24/7')}</span>
          </div>
        </div>
      </section>

      <main className="cp-main" id="services">
        <h2 className="cp-section-title">{t('cust.services_title', 'Dịch vụ trực tuyến')}</h2>
        <p className="cp-section-sub">{t('cust.services_sub', 'Chọn dịch vụ bạn cần — mọi tra cứu mở trong tab mới, an toàn và nhanh chóng.')}</p>
        <div className="cp-catalog-state" role="status" aria-busy={catalogue.kind === 'loading'}>
          <span>{catalogueStatus}</span>
          <button type="button" className="cp-btn" onClick={loadCatalogue} disabled={catalogue.kind === 'loading'}>{t('cust.catalog_reload', 'Đọc lại danh mục')}</button>
        </div>
        <section className="cp-grid">
          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box"><QrCode {...IC} /></div>
              <div>
                <span className="cp-card-tag">{t('cust.c1.tag', 'Chống giả & Bảo hành')}</span>
                <h3>{t('cust.c1.title', '1. Tra cứu & Kích hoạt Tem QR')}</h3>
              </div>
            </div>
            <p className="cp-card-desc">{t('cust.c1.desc', 'Xác thực hàng chính hãng bằng mã QR, kích hoạt và kiểm tra thời hạn bảo hành điện tử.')}</p>
            <form className="cp-inline-form" onSubmit={(e) => { e.preventDefault(); runLookup('warranty', stampCode) }}>
              <input value={stampCode} onChange={(e) => setStampCode(e.target.value)} placeholder={t('cust.c1.ph', 'Nhập mã tem QR...')} aria-label={t('cust.c1.ph', 'Nhập mã tem QR...')} />
              <button type="submit" className="cp-btn primary cp-lookup-action" disabled={!lookupReady('warranty')}>{t('cust.c1.btn', 'Kiểm tra')}</button>
            </form>
            <div className="cp-card-actions">
              <CustomerLink {...linkProps} action="stamp" className="cp-btn soft grow">{t('cust.c1.open', 'Mở trang Quét Tem')}{ext}</CustomerLink>
            </div>
          </article>

          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box"><ScanBarcode {...IC} /></div>
              <div>
                <span className="cp-card-tag">{t('cust.c2.tag', 'Chuẩn GS1 Quốc tế')}</span>
                <h3>{t('cust.c2.title', '2. Truy xuất nguồn gốc (GS1)')}</h3>
              </div>
            </div>
            <p className="cp-card-desc">{t('cust.c2.desc', 'Theo dõi hành trình sản phẩm qua từng công đoạn sản xuất đến điểm bán.')}</p>
            <form className="cp-inline-form" onSubmit={(e) => { e.preventDefault(); runLookup('trace', traceCode) }}>
              <input value={traceCode} onChange={(e) => setTraceCode(e.target.value)} placeholder={t('cust.c2.ph', 'Nhập mã lô GS1...')} aria-label={t('cust.c2.ph', 'Nhập mã lô GS1...')} />
              <button type="submit" className="cp-btn primary cp-lookup-action" disabled={!lookupReady('trace')}>{t('cust.c2.btn', 'Truy xuất')}</button>
            </form>
            <div className="cp-card-actions">
              <CustomerLink {...linkProps} action="trace" className="cp-btn soft grow">{t('cust.c2.open', 'Mở Cổng GS1')}{ext}</CustomerLink>
            </div>
          </article>

          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box"><ReceiptText {...IC} /></div>
              <div>
                <span className="cp-card-tag">{t('cust.c3.tag', 'Thông tư 78 • CQT')}</span>
                <h3>{t('cust.c3.title', '3. Tra cứu Hóa đơn điện tử')}</h3>
              </div>
            </div>
            <p className="cp-card-desc">{t('cust.c3.desc', 'Tra cứu hóa đơn GTGT theo mã Cơ quan Thuế (CQT), tải PDF & XML gốc.')}</p>
            <form className="cp-inline-form" onSubmit={(e) => { e.preventDefault(); runLookup('invoice', invoiceCode) }}>
              <input value={invoiceCode} onChange={(e) => setInvoiceCode(e.target.value)} placeholder={t('cust.c3.ph', 'Nhập mã CQT...')} aria-label={t('cust.c3.ph', 'Nhập mã CQT...')} />
              <button type="submit" className="cp-btn primary cp-lookup-action" disabled={!lookupReady('invoice')}>{t('cust.c3.btn', 'Tra cứu')}</button>
            </form>
            <div className="cp-card-actions">
              <CustomerLink {...linkProps} action="invoice" className="cp-btn soft grow">{t('cust.c3.open_tvan', 'Cổng TVAN')}{ext}</CustomerLink>
              <CustomerLink {...linkProps} action="invoiceBusiness" className="cp-btn">{t('cust.c3.open_einv', 'HĐĐT DN')}{ext}</CustomerLink>
            </div>
          </article>

          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box"><FileSignature {...IC} /></div>
              <div>
                <span className="cp-card-tag">{t('cust.c4.tag', 'Chữ ký số & OTP')}</span>
                <h3>{t('cust.c4.title', '4. Ký Hợp đồng điện tử')}</h3>
              </div>
            </div>
            <p className="cp-card-desc">{t('cust.c4.desc', 'Xem trước nội dung và thực hiện ký kết hợp đồng từ xa qua OTP hoặc chữ ký số USB.')}</p>
            <div className="cp-card-actions">
              <CustomerLink {...linkProps} action="contract" className="cp-btn primary grow">{t('cust.c4.open', 'Mở Cổng Ký Hợp đồng')}{ext}</CustomerLink>
            </div>
          </article>

          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box"><CarFront {...IC} /></div>
              <div>
                <span className="cp-card-tag">{t('cust.c5.tag', 'Chủ xe & Hội viên')}</span>
                <h3>{t('cust.c5.title', '5. Đặt lịch bảo dưỡng & Hội viên')}</h3>
              </div>
            </div>
            <p className="cp-card-desc">{t('cust.c5.desc', 'Đặt hẹn bảo dưỡng tại đại lý gần nhất và kiểm tra điểm tích lũy thẻ hội viên.')}</p>
            <div className="cp-card-actions">
              <CustomerLink {...linkProps} action="mobile" className="cp-btn primary grow">{t('cust.c5.book', 'Đặt lịch bảo dưỡng')}{ext}</CustomerLink>
              <CustomerLink {...linkProps} action="loyalty" className="cp-btn soft grow"><Award {...IC_SM} />{t('cust.c5.points', 'Điểm Hội viên')}{ext}</CustomerLink>
            </div>
          </article>

          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box"><Headset {...IC} /></div>
              <div>
                <span className="cp-card-tag">{t('cust.c6.tag', 'Chăm sóc 24/7')}</span>
                <h3>{t('cust.c6.title', '6. Hỗ trợ Khách hàng & Video')}</h3>
              </div>
            </div>
            <p className="cp-card-desc">{t('cust.c6.desc', 'Tìm câu hỏi thường gặp, gửi phiếu hỗ trợ hoặc kết nối video với tư vấn viên.')}</p>
            <form className="cp-inline-form" onSubmit={(e) => { e.preventDefault(); runLookup('faq', faqCode) }}>
              <input value={faqCode} onChange={(e) => setFaqCode(e.target.value)} placeholder={t('cust.c6.ph', 'Tìm FAQ...')} aria-label={t('cust.c6.ph', 'Tìm FAQ...')} />
              <button type="submit" className="cp-btn primary cp-lookup-action" disabled={!lookupReady('faq')}>{t('cust.c6.btn', 'Tìm kiếm')}</button>
            </form>
            <div className="cp-card-actions">
              <CustomerLink {...linkProps} action="support" className="cp-btn soft grow">{t('cust.c6.portal', 'Cổng Hỗ trợ')}{ext}</CustomerLink>
              <CustomerLink {...linkProps} action="video" className="cp-btn"><Video {...IC_SM} />{t('cust.c6.video', 'Phòng Video')}</CustomerLink>
            </div>
          </article>

          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box"><TrendingUp {...IC} /></div>
              <div>
                <span className="cp-card-tag">{t('cust.c7.tag', 'Dữ liệu Vĩ mô')}</span>
                <h3>{t('cust.c7.title', '7. Bản đồ Kinh tế 10 năm')}</h3>
              </div>
            </div>
            <p className="cp-card-desc">{t('cust.c7.desc', 'Khám phá dòng chảy thương mại và kịch bản dự báo xu hướng kinh tế 10 năm.')}</p>
            <div className="cp-card-actions">
              <CustomerLink {...linkProps} action="atlas" className="cp-btn primary grow">{t('cust.c7.open', 'Khám phá Bản đồ')}{ext}</CustomerLink>
            </div>
          </article>
        </section>
      </main>

      <footer className="cp-footer">
        <div className="cp-footer-inner">
          <div>{t('cust.footer', '© 2026 VinaCore — Trung tâm Dịch vụ Khách hàng Trực tuyến')}</div>
          <div style={{ display: 'flex', gap: 16 }}>
            <Link to="/portal"><Layers {...IC_SM} />{t('cust.footer_portal', 'Cổng VinaCore Cloud')}</Link>
            <Link to="/login"><LogIn {...IC_SM} />{t('cust.footer_login', 'Đăng nhập')}</Link>
          </div>
        </div>
      </footer>

      {toast && <div className="cp-toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  )
}
