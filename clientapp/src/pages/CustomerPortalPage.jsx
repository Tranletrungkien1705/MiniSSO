import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, downloadExportFile } from '../api'

const DEFAULT_URLS = {
  ministamp: 'https://ministamp-adcz.onrender.com',
  minitrace: 'https://minitrace-pfb4.onrender.com',
  minitvan: 'https://minitvan-tk.onrender.com',
  qinvoicelite: 'https://qinvoicelite.onrender.com',
  minicontract: 'https://minicontract-512u.onrender.com',
  minimobile: 'https://minimobile-tk.onrender.com',
  miniloyalty: 'https://miniloyalty-28im.onrender.com',
  minicskh: 'https://minicskh-2afa.onrender.com',
  macroflowatlas: 'https://macroflowatlas.onrender.com'
}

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
  --cp-brand: #006837; --cp-brand-dark: #004E29; --cp-brand-soft: #EAF6F0;
  --cp-bg: #F6F8F7; --cp-surface: #FFFFFF; --cp-surface-muted: #F8FAFC;
  --cp-border: #E2E8F0; --cp-border-strong: #CBD5E1; --cp-text: #0F172A; --cp-muted: #475569;
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  background: var(--cp-bg); color: var(--cp-text); line-height: 1.55; min-height: 100vh; display: flex; flex-direction: column;
}
.cp-topbar { position: sticky; top: 0; z-index: 30; background: rgba(0, 92, 49, 0.96); color: #fff; border-bottom: 1px solid rgba(255,255,255,0.12); }
.cp-topbar-inner { max-width: 1220px; margin: 0 auto; padding: 12px 20px; display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.cp-brand { display: flex; align-items: center; gap: 12px; text-decoration: none; color: #fff; }
.cp-brand-mark { width: 40px; height: 40px; border-radius: 10px; background: rgba(255,255,255,0.16); border: 1px solid rgba(255,255,255,0.3); display: grid; place-items: center; font-weight: 800; }
.cp-brand-title { font-size: 16px; font-weight: 700; }
.cp-brand-sub { font-size: 12px; color: rgba(255,255,255,0.85); }
.cp-top-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.cp-top-btn { min-height: 36px; border: 1px solid rgba(255,255,255,0.3); background: rgba(255,255,255,0.12); color: #fff; padding: 6px 13px; border-radius: 9px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; gap: 6px; }
.cp-top-btn.solid { background: #fff; color: var(--cp-brand-dark); border-color: #fff; }
.cp-hero { background: linear-gradient(135deg, #006837 0%, #03532E 52%, #053E2C 100%); color: #fff; padding: 34px 20px 42px; }
.cp-hero-inner { max-width: 1220px; margin: 0 auto; }
.cp-hero h1 { margin: 0 0 10px; font-size: clamp(24px, 3.4vw, 34px); font-weight: 800; color: #fff; }
.cp-hero p { margin: 0 0 20px; max-width: 740px; font-size: 15px; color: rgba(255,255,255,0.92); }
.cp-hero-search { background: #fff; color: var(--cp-text); border-radius: 16px; padding: 16px; max-width: 880px; }
.cp-hero-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
.cp-hero-tab { border: 1px solid var(--cp-border); background: var(--cp-surface-muted); color: var(--cp-muted); padding: 6px 13px; border-radius: 999px; font-family: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; }
.cp-hero-tab.active { background: var(--cp-brand); border-color: var(--cp-brand); color: #fff; }
.cp-hero-form { display: flex; gap: 10px; flex-wrap: wrap; }
.cp-hero-form input { flex: 1; min-width: 240px; min-height: 44px; padding: 10px 14px; border-radius: 10px; border: 1.5px solid var(--cp-border-strong); }
.cp-hero-submit { min-height: 44px; border: none; background: var(--cp-brand); color: #fff; padding: 10px 20px; border-radius: 10px; font-family: inherit; font-size: 14px; font-weight: 700; cursor: pointer; }
.cp-hero-hint { margin-top: 10px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 12.5px; color: var(--cp-muted); }
.cp-sample-chip { border: 1px dashed #059669; background: var(--cp-brand-soft); color: var(--cp-brand-dark); padding: 3px 10px; border-radius: 999px; font-family: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
.cp-main { max-width: 1220px; width: 100%; margin: 0 auto; padding: 26px 20px 50px; flex: 1; }
.cp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr)); gap: 16px; }
@media (max-width: 768px) {
  .cp-topbar-inner { padding: 10px 12px; }
  .cp-main { padding: 16px 12px 32px; }
  .cp-hero { padding: 22px 12px 28px; }
  .cp-hero-form input, .cp-inline-form input { min-width: 0; font-size: 16px; }
  .cp-inline-form { flex-direction: column; }
}
.cp-card { background: var(--cp-surface); border: 1px solid var(--cp-border); border-radius: 14px; padding: 20px; display: flex; flex-direction: column; gap: 12px; }
.cp-card-top { display: flex; align-items: flex-start; gap: 12px; }
.cp-icon-box { width: 44px; height: 44px; border-radius: 12px; background: var(--cp-brand-soft); color: var(--cp-brand); display: grid; place-items: center; font-weight: 800; flex-shrink: 0; }
.cp-card-tag { display: inline-block; font-size: 11px; font-weight: 700; color: var(--cp-brand-dark); background: var(--cp-brand-soft); padding: 2px 8px; border-radius: 999px; margin-bottom: 4px; }
.cp-card h3 { margin: 0; font-size: 16px; font-weight: 700; }
.cp-card-desc { margin: 0; font-size: 13.5px; color: var(--cp-muted); }
.cp-inline-form { display: flex; gap: 8px; }
.cp-card-actions { margin-top: auto; display: flex; flex-wrap: wrap; gap: 8px; }
.cp-btn { min-height: 38px; border: 1px solid var(--cp-border-strong); background: #fff; color: var(--cp-text); padding: 7px 13px; border-radius: 9px; font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; }
.cp-btn.primary { background: var(--cp-brand); border-color: var(--cp-brand); color: #fff; }
.cp-btn.soft { background: var(--cp-brand-soft); border-color: #B6DEC9; color: var(--cp-brand-dark); }
.cp-btn.grow { flex: 1; }
.cp-footer { border-top: 1px solid var(--cp-border); background: #fff; padding: 20px; color: var(--cp-muted); font-size: 13px; }
.cp-footer-inner { max-width: 1220px; margin: 0 auto; display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
.cp-toast { position: fixed; bottom: 20px; right: 20px; background: #0F172A; color: #fff; padding: 12px 16px; border-radius: 10px; font-size: 13px; z-index: 70; }
`

export default function CustomerPortalPage() {
  const [dbUrls, setDbUrls] = useState({})
  const [heroMode, setHeroMode] = useState('warranty')
  const [heroCode, setHeroCode] = useState('')
  const [stampCode, setStampCode] = useState('')
  const [traceCode, setTraceCode] = useState('')
  const [invoiceCode, setInvoiceCode] = useState('')
  const [faqCode, setFaqCode] = useState('')
  const [toast, setToast] = useState('')
  const [exporting, setExporting] = useState('')
  const toastRef = useRef(null)

  const showToast = (msg) => {
    setToast(msg)
    if (toastRef.current) clearTimeout(toastRef.current)
    toastRef.current = setTimeout(() => setToast(''), 3600)
  }

  useEffect(() => {
    document.title = 'Trung tâm Dịch vụ Khách hàng · VinaCore'
    api.portalApps('customer')
      .then((r) => {
        const map = {}
        ;(r.data || []).forEach((a) => {
          map[a.slug] = String(a.url || '').trim().replace(/\/+$/, '')
        })
        setDbUrls(map)
      })
      .catch(() => {})
    return () => {
      if (toastRef.current) clearTimeout(toastRef.current)
    }
  }, [])

  const urls = useMemo(() => ({ ...DEFAULT_URLS, ...dbUrls }), [dbUrls])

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
      if (code && navigator.clipboard?.writeText) {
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

  const activeCfg = HERO_MODES[heroMode]

  return (
    <div className="cp-root">
      <style>{CUSTOMER_CSS}</style>

      <header className="cp-topbar">
        <div className="cp-topbar-inner">
          <Link className="cp-brand" to="/customer">
            <div className="cp-brand-mark" aria-hidden="true">V</div>
            <div>
              <div className="cp-brand-title">Trung tâm Dịch vụ Khách hàng · VinaCore</div>
              <div className="cp-brand-sub">Cổng Tra cứu, Xác thực &amp; Chăm sóc Khách hàng 24/7</div>
            </div>
          </Link>
          <nav className="cp-top-actions" aria-label="Điều hướng nhanh">
            <a className="cp-top-btn" href="#services">Dịch vụ trực tuyến</a>
            <button type="button" className="cp-top-btn" disabled={!!exporting} onClick={() => handleExport('xlsx')}>
              {exporting === 'xlsx' ? 'Đang xuất...' : 'Xuất Excel (.xlsx)'}
            </button>
            <button type="button" className="cp-top-btn" disabled={!!exporting} onClick={() => handleExport('pdf')}>
              {exporting === 'pdf' ? 'Đang tạo...' : 'In / Tải PDF'}
            </button>
            <a className="cp-top-btn solid" href={`${urls.minicskh}/Portal`} target="_blank" rel="noopener noreferrer">
              Hỏi đáp &amp; Hỗ trợ
            </a>
          </nav>
        </div>
      </header>

      <section className="cp-hero">
        <div className="cp-hero-inner">
          <h1>Xin chào Quý khách — Tra cứu &amp; Xác thực chỉ trong 1 bước</h1>
          <p>
            Kiểm tra tem chống giả &amp; kích hoạt bảo hành QR, truy xuất nguồn gốc GS1, xem hóa đơn điện tử TT78,
            ký hợp đồng trực tuyến, đặt lịch bảo dưỡng xe và kết nối tư vấn viên mọi lúc mọi nơi.
          </p>

          <div className="cp-hero-search" role="search" aria-label="Tra cứu nhanh dịch vụ">
            <div className="cp-hero-tabs" role="tablist">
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
            <form className="cp-hero-form" onSubmit={(e) => { e.preventDefault(); runLookup(heroMode, heroCode) }}>
              <input
                type="text"
                value={heroCode}
                onChange={(e) => setHeroCode(e.target.value)}
                placeholder={activeCfg.placeholder}
                aria-label="Nhập mã tra cứu"
              />
              <button type="submit" className="cp-hero-submit">Tra cứu ngay →</button>
            </form>
            <div className="cp-hero-hint">
              <span>Gợi ý tra cứu:</span>
              <button type="button" className="cp-sample-chip" onClick={() => setHeroCode(activeCfg.sample)}>
                {activeCfg.sampleLabel}
              </button>
              <span>{activeCfg.hint}</span>
            </div>
          </div>
        </div>
      </section>

      <main className="cp-main" id="services">
        <section className="cp-grid">
          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box">QR</div>
              <div>
                <span className="cp-card-tag">Chống giả &amp; Bảo hành</span>
                <h3>1. Tra cứu &amp; Kích hoạt Tem QR</h3>
              </div>
            </div>
            <p className="cp-card-desc">Xác thực hàng chính hãng bằng mã QR, kích hoạt và kiểm tra thời hạn bảo hành điện tử.</p>
            <form className="cp-inline-form" onSubmit={(e) => { e.preventDefault(); runLookup('warranty', stampCode) }}>
              <input value={stampCode} onChange={(e) => setStampCode(e.target.value)} placeholder="Nhập mã tem QR..." />
              <button type="submit" className="cp-btn primary">Kiểm tra</button>
            </form>
            <div className="cp-card-actions">
              <a className="cp-btn soft grow" href={`${urls.ministamp}/Verify`} target="_blank" rel="noopener noreferrer">Mở trang Quét Tem ↗</a>
            </div>
          </article>

          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box">GS1</div>
              <div>
                <span className="cp-card-tag">Chuẩn GS1 Quốc tế</span>
                <h3>2. Truy xuất nguồn gốc (GS1)</h3>
              </div>
            </div>
            <p className="cp-card-desc">Theo dõi hành trình sản phẩm qua từng công đoạn sản xuất đến điểm bán.</p>
            <form className="cp-inline-form" onSubmit={(e) => { e.preventDefault(); runLookup('trace', traceCode) }}>
              <input value={traceCode} onChange={(e) => setTraceCode(e.target.value)} placeholder="Nhập mã lô GS1..." />
              <button type="submit" className="cp-btn primary">Truy xuất</button>
            </form>
            <div className="cp-card-actions">
              <a className="cp-btn soft grow" href={`${urls.minitrace}/Trace`} target="_blank" rel="noopener noreferrer">Mở Cổng GS1 ↗</a>
            </div>
          </article>

          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box">TT78</div>
              <div>
                <span className="cp-card-tag">Thông tư 78 • CQT</span>
                <h3>3. Tra cứu Hóa đơn điện tử</h3>
              </div>
            </div>
            <p className="cp-card-desc">Tra cứu hóa đơn GTGT theo mã Cơ quan Thuế (CQT), tải PDF &amp; XML gốc.</p>
            <form className="cp-inline-form" onSubmit={(e) => { e.preventDefault(); runLookup('invoice', invoiceCode) }}>
              <input value={invoiceCode} onChange={(e) => setInvoiceCode(e.target.value)} placeholder="Nhập mã CQT..." />
              <button type="submit" className="cp-btn primary">Tra cứu</button>
            </form>
            <div className="cp-card-actions">
              <a className="cp-btn soft grow" href={`${urls.minitvan}/#/lookup`} target="_blank" rel="noopener noreferrer">Cổng TVAN ↗</a>
              <a className="cp-btn" href={urls.qinvoicelite} target="_blank" rel="noopener noreferrer">HĐĐT DN ↗</a>
            </div>
          </article>

          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box">CKS</div>
              <div>
                <span className="cp-card-tag">Chữ ký số &amp; OTP</span>
                <h3>4. Ký Hợp đồng điện tử</h3>
              </div>
            </div>
            <p className="cp-card-desc">Xem trước nội dung và thực hiện ký kết hợp đồng từ xa qua OTP hoặc chữ ký số USB.</p>
            <div className="cp-card-actions">
              <a className="cp-btn primary grow" href={`${urls.minicontract}/#/esign-portal`} target="_blank" rel="noopener noreferrer">Mở Cổng Ký Hợp đồng ↗</a>
            </div>
          </article>

          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box">VIP</div>
              <div>
                <span className="cp-card-tag">Chủ xe &amp; Hội viên</span>
                <h3>5. Đặt lịch bảo dưỡng &amp; Hội viên</h3>
              </div>
            </div>
            <p className="cp-card-desc">Đặt hẹn bảo dưỡng tại đại lý gần nhất và kiểm tra điểm tích lũy thẻ hội viên.</p>
            <div className="cp-card-actions">
              <a className="cp-btn primary grow" href={urls.minimobile} target="_blank" rel="noopener noreferrer">Đặt lịch bảo dưỡng ↗</a>
              <a className="cp-btn soft grow" href={urls.miniloyalty} target="_blank" rel="noopener noreferrer">Điểm Hội viên ↗</a>
            </div>
          </article>

          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box">CSKH</div>
              <div>
                <span className="cp-card-tag">Chăm sóc 24/7</span>
                <h3>6. Hỗ trợ Khách hàng &amp; Video</h3>
              </div>
            </div>
            <p className="cp-card-desc">Tìm câu hỏi thường gặp, gửi phiếu hỗ trợ hoặc kết nối video với tư vấn viên.</p>
            <form className="cp-inline-form" onSubmit={(e) => { e.preventDefault(); runLookup('faq', faqCode) }}>
              <input value={faqCode} onChange={(e) => setFaqCode(e.target.value)} placeholder="Tìm FAQ..." />
              <button type="submit" className="cp-btn primary">Tìm kiếm</button>
            </form>
            <div className="cp-card-actions">
              <a className="cp-btn soft grow" href={`${urls.minicskh}/Portal`} target="_blank" rel="noopener noreferrer">Cổng Hỗ trợ ↗</a>
              <a className="cp-btn" href={`${urls.minicskh}/#/meeting`} target="_blank" rel="noopener noreferrer">Phòng Video</a>
            </div>
          </article>

          <article className="cp-card">
            <div className="cp-card-top">
              <div className="cp-icon-box">10Y</div>
              <div>
                <span className="cp-card-tag">Dữ liệu Vĩ mô</span>
                <h3>7. Bản đồ Kinh tế 10 năm</h3>
              </div>
            </div>
            <p className="cp-card-desc">Khám phá dòng chảy thương mại và kịch bản dự báo xu hướng kinh tế 10 năm.</p>
            <div className="cp-card-actions">
              <a className="cp-btn primary grow" href={urls.macroflowatlas} target="_blank" rel="noopener noreferrer">Khám phá Bản đồ ↗</a>
            </div>
          </article>
        </section>
      </main>

      <footer className="cp-footer">
        <div className="cp-footer-inner">
          <div>© 2026 VinaCore — Trung tâm Dịch vụ Khách hàng Trực tuyến</div>
          <div style={{ display: 'flex', gap: 16 }}>
            <Link to="/portal">Cổng VinaCore Cloud</Link>
            <Link to="/login">Đăng nhập</Link>
          </div>
        </div>
      </footer>

      {toast && <div className="cp-toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  )
}
