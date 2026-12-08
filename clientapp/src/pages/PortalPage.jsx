import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { downloadExportFile } from '../api'

const STORAGE_KEY = 'vinacore_cloud_portal_urls_v1'

const DEFAULT_APPS = [
  {
    id: 'dropshipopsvn',
    name: 'DropshipOpsVN (Public)',
    cat: 'dropship',
    catLabel: 'Dropshipping Public & TMĐT',
    url: 'https://dropshipopsvn.onrender.com',
    healthPath: '/api/v1/health',
    desc: 'Cổng Public cho User Quản lý Dropshipping TQ → VN (12 khối vận hành, 120 SKU 1688/TikTok/Shopee, Đơn COD, Kho, Video/KOC, TT78 XML/Hilo, Excel & PDF).',
    login: 'Public (Không trỏ ngược Portal nội bộ)'
  },
  {
    id: 'minidms',
    name: 'MiniDMS',
    cat: 'auto',
    catLabel: 'Ô tô & Đại lý',
    url: 'https://minidms-tk.onrender.com',
    desc: 'Quản lý Bán hàng & Đại lý (189 phân hệ, 89/89 Báo cáo Rpt*, SOR/DC/Car-VIN/LXX/Thanh toán/Bảo lãnh).',
    login: 'admin@minidms.com / Admin@123'
  },
  {
    id: 'minihtc',
    name: 'MiniHTC',
    cat: 'auto',
    catLabel: 'Ô tô & Đại lý',
    url: 'https://minihtc.onrender.com',
    desc: 'Hệ thống lõi HTC 7 phân hệ + Operations + 952 màn hình & 107 báo cáo (Bán hàng, Kho, Tài chính, Xưởng, BH).',
    login: 'SSO Token / ApiKey'
  },
  {
    id: 'miniservice',
    name: 'MiniService',
    cat: 'auto',
    catLabel: 'Ô tô & Đại lý',
    url: 'https://miniservice-hytf.onrender.com',
    desc: 'Dịch vụ Xưởng sửa chữa (110 phân hệ, 52 báo cáo, RO đa dòng CV/PT tới FNS, Kho PT, Đặt hẹn, BCBH NPP).',
    login: 'Đăng nhập ĐL trên UI'
  },
  {
    id: 'minimobile',
    name: 'MiniMobile',
    cat: 'auto',
    catLabel: 'Ô tô & Đại lý',
    url: 'https://minimobile-tk.onrender.com',
    desc: 'Cổng Mobile/Tablet responsive (Đặt hẹn, ĐK Hội viên 39 cột, RO, Điểm thưởng, 14 HTCReport, Showroom 360).',
    login: 'SSO / Gateway'
  },
  {
    id: 'miniwms',
    name: 'MiniWMS',
    cat: 'supply',
    catLabel: 'Kho & Chuỗi cung ứng',
    url: 'https://miniwms.onrender.com',
    desc: 'Quản lý Kho đa dòng (Nhập/Xuất kiểm tồn live/Chuyển kho/Kiểm kê, Thẻ kho CSV, 21 danh mục, 25 báo cáo).',
    login: 'kien.nguyen@hyundai.vn'
  },
  {
    id: 'ministamp',
    name: 'MiniStamp',
    cat: 'supply',
    catLabel: 'Kho & Chuỗi cung ứng',
    url: 'https://ministamp.onrender.com',
    desc: 'Tem chống giả InBrand & Bảo hành điện tử (Sinh lô QR, Nhập/Xuất gán QR, Đơn tem, Quét GPS, 19 báo cáo).',
    login: 'admin@lamthao.vn'
  },
  {
    id: 'minipim',
    name: 'MiniPIM',
    cat: 'supply',
    catLabel: 'Kho & Chuỗi cung ứng',
    url: 'https://minipim.onrender.com',
    desc: 'Quản trị Dữ liệu Sản phẩm (Mst_Product 4 tab, L2PRD, BOM đa dòng, Khách hàng, OrderPO, Import hàng loạt).',
    login: 'Multi-tenant Org'
  },
  {
    id: 'minitrace',
    name: 'MiniTrace',
    cat: 'supply',
    catLabel: 'Kho & Chuỗi cung ứng',
    url: 'https://minitrace.onrender.com',
    desc: 'Truy xuất nguồn gốc GS1/InBrand (Lô 8 chặng, Tồn Serial 45 cột, 9 luồng quét, Nhập/Xuất TP, Báo cáo XNT).',
    login: 'Multi-tenant Org'
  },
  {
    id: 'qinvoicelite',
    name: 'QinvoiceLite',
    cat: 'finance',
    catLabel: 'Hóa đơn & Hợp đồng',
    url: 'https://qinvoicelite.onrender.com',
    desc: 'Hóa đơn điện tử TT78 (Ký số XAdES-BES, 4 cổng CQT Hilo/EFY/CyberLotus/Mock, PDF, 04/SS, 209 phân hệ EQR).',
    login: 'Cấu hình CQT / Hilo / SSO'
  },
  {
    id: 'minitvan',
    name: 'MiniTVAN',
    cat: 'finance',
    catLabel: 'Hóa đơn & Hợp đồng',
    url: 'https://minitvan-tk.onrender.com',
    desc: 'Cổng truyền nhận HĐĐT TVAN (NVAT/1VAT đa dòng, gửi TCT 202, QR/XML/PDF, Mst_NNT, CKS, 24 danh mục).',
    login: 'admin@dongdo.vn'
  },
  {
    id: 'minicontract',
    name: 'MiniContract',
    cat: 'finance',
    catLabel: 'Hóa đơn & Hợp đồng',
    url: 'https://minicontract-512u.onrender.com',
    desc: 'Hợp đồng điện tử QContract (Đa bên ký, Ký CKS/OTP/ESign, Tạo & Ký hàng loạt, 14 danh mục, 14 báo cáo CSV).',
    login: 'Chuyển tài khoản Sys_User'
  },
  {
    id: 'minicskh',
    name: 'MiniCSKH',
    cat: 'crm',
    catLabel: 'CSKH & Loyalty',
    url: 'https://minicskh-4pir.onrender.com',
    desc: 'Chăm sóc khách hàng 360° (210 phân hệ, 35 báo cáo, eTicket V20 SLA, Tổng đài CTI tự tạo Ticket, Chat & Video Call WebRTC).',
    login: 'ha@cskh.vn'
  },
  {
    id: 'miniloyalty',
    name: 'MiniLoyalty',
    cat: 'crm',
    catLabel: 'CSKH & Loyalty',
    url: 'https://miniloyalty-pj9w.onrender.com',
    desc: 'Khách hàng thân thiết & Tích điểm (79 phân hệ, Hội viên 89 cột, CT Ưu đãi đa dòng, Quyết toán RO, CSV).',
    login: 'admin@htv.vn (SSO / Quản trị)'
  },
  {
    id: 'minigate',
    name: 'MiniGate',
    cat: 'infra',
    catLabel: 'Hạ tầng & SSO',
    url: 'https://minigate-pasj.onrender.com',
    desc: 'API Gateway & MobileGate Hub (Routes, API Keys, Fleet BI, Playground, Kho/InBrand/DMS/QContract/iGoss).',
    login: 'Multi-tenant / Bearer'
  },
  {
    id: 'minisso',
    name: 'MiniSSO',
    cat: 'infra',
    catLabel: 'Hạ tầng & SSO',
    url: 'https://minisso.onrender.com',
    desc: 'Identity Provider OIDC/OAuth2 RS256 dùng chung (User, OAuth Client, License Check, CORS *.onrender.com).',
    login: 'IdP Admin'
  },
  {
    id: 'macroflowatlas',
    name: 'MacroFlowAtlas',
    cat: 'macro',
    catLabel: 'Kinh tế Vĩ mô & 10Y',
    url: 'https://macroflowatlas.onrender.com',
    healthPath: '/api/v1/health',
    desc: 'Bản đồ dòng chảy kinh tế thế giới kiểu Windy (-3000 TCN → 2026 → Dự báo 2027–2036), 74 Sản phẩm, 103 vùng tới cấp Xã/Phường, tự quét World Bank 6h/lần.',
    login: 'Mở công khai'
  },
  {
    id: 'personalopshub',
    name: 'PersonalOpsHub',
    cat: 'macro',
    catLabel: 'Job Cá nhân & TMĐT',
    url: 'https://personalopshub.onrender.com',
    desc: 'Trung tâm Tự động hóa Cá nhân: Quản lý Job (Part-time/Remote, Email KH, Quét Kinh tế, Webhook), 5 Workflow TMĐT chạy thật & Tính lãi ròng SKU.',
    login: 'Mở công khai'
  }
]

const CATEGORY_DEFS = [
  { id: 'all', title: 'Tất cả' },
  { id: 'dropship', title: 'TMĐT & Dropshipping' },
  { id: 'auto', title: 'Ô tô & Đại lý' },
  { id: 'supply', title: 'Kho & Chuỗi cung ứng' },
  { id: 'finance', title: 'Hóa đơn & Hợp đồng' },
  { id: 'crm', title: 'CSKH & Loyalty' },
  { id: 'infra', title: 'Hạ tầng & SSO' },
  { id: 'macro', title: 'Vĩ mô & Cá nhân' }
]

const PORTAL_CSS = `
.vp-shell {
  background: #0f172a;
  color: #f1f5f9;
  border-radius: 16px;
  border: 1px solid #1e293b;
  overflow: hidden;
  box-shadow: 0 18px 42px rgba(15, 23, 42, 0.22);
}
.vp-header {
  background: rgba(15, 23, 42, 0.96);
  border-bottom: 1px solid #334155;
  padding: 16px 22px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  justify-content: space-between;
}
.vp-brand { display: flex; align-items: center; gap: 12px; }
.vp-logo {
  width: 38px; height: 38px; border-radius: 10px;
  background: linear-gradient(135deg, #2563eb, #0ea5e9);
  display: grid; place-items: center; font-weight: 800; font-size: 18px; color: #fff; flex-shrink: 0;
}
.vp-brand h1 { margin: 0; font-size: 18px; font-weight: 700; color: #f8fafc; }
.vp-brand p { margin: 2px 0 0; font-size: 12px; color: #94a3b8; }
.vp-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.vp-btn {
  border: 1px solid #334155; background: #1e293b; color: #f1f5f9;
  padding: 8px 13px; border-radius: 8px; font-size: 13px; font-weight: 600; font-family: inherit;
  cursor: pointer; display: inline-flex; align-items: center; gap: 6px; text-decoration: none;
  transition: background .15s, border-color .15s, transform .05s;
}
.vp-btn:hover { background: #273549; border-color: #475569; }
.vp-btn:active { transform: translateY(1px); }
.vp-btn:disabled { opacity: .55; cursor: not-allowed; }
.vp-btn.primary { background: #3b82f6; border-color: #3b82f6; color: #fff; }
.vp-btn.primary:hover { background: #2563eb; }
.vp-btn.ok { background: rgba(16, 185, 129, 0.16); border-color: rgba(16, 185, 129, 0.45); color: #6ee7b7; }
.vp-btn.teal { background: #0f766e; border-color: #14b8a6; color: #fff; }
.vp-btn.sky { background: #0284c7; border-color: #38bdf8; color: #fff; }
.vp-btn.sm { padding: 5px 10px; font-size: 12px; }

.vp-body { padding: 20px 22px 28px; }
.vp-summary {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; margin-bottom: 16px;
}
.vp-kpi {
  background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 14px 16px;
}
.vp-kpi .label { font-size: 12px; color: #94a3b8; }
.vp-kpi .val { font-size: 24px; font-weight: 800; margin-top: 4px; color: #f8fafc; }
.vp-kpi .sub { font-size: 11px; color: #94a3b8; margin-top: 2px; word-break: break-word; }

.vp-tip {
  background: rgba(59, 130, 246, 0.12); border: 1px solid rgba(59, 130, 246, 0.32);
  color: #bfdbfe; border-radius: 10px; padding: 10px 14px; font-size: 12.5px; margin-bottom: 16px;
  line-height: 1.5;
}
.vp-toolbar {
  display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between;
  margin-bottom: 16px;
}
.vp-tabs { display: flex; flex-wrap: wrap; gap: 6px; }
.vp-tab {
  background: #1e293b; border: 1px solid #334155; color: #94a3b8; font-family: inherit;
  padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 600; cursor: pointer;
}
.vp-tab:hover { color: #e2e8f0; border-color: #475569; }
.vp-tab.active { background: #3b82f6; border-color: #3b82f6; color: #fff; }
.vp-search {
  background: #1e293b; border: 1px solid #334155; color: #f1f5f9;
  padding: 8px 12px; border-radius: 8px; width: 280px; max-width: 100%; font-size: 13px;
}
.vp-search:focus { outline: none; border-color: #3b82f6; }

.vp-grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 14px;
}
.vp-card {
  background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 16px;
  display: flex; flex-direction: column; gap: 10px; transition: border-color .15s;
}
.vp-card:hover { border-color: #60a5fa; }
.vp-card.highlight {
  border-color: rgba(16, 185, 129, 0.55);
  background: linear-gradient(180deg, #1e293b 0%, #152536 100%);
}
.vp-card-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.vp-app-name { font-size: 15.5px; font-weight: 700; display: flex; flex-wrap: wrap; align-items: center; gap: 7px; color: #f8fafc; }
.vp-cat-tag {
  font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em;
  padding: 2px 7px; border-radius: 6px; background: rgba(148, 163, 184, 0.16); color: #cbd5e1;
}
.vp-status {
  font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 999px; white-space: nowrap;
  display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0;
}
.vp-status .dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.vp-status.idle { background: rgba(148, 163, 184, 0.14); color: #94a3b8; }
.vp-status.waking { background: rgba(245, 158, 11, 0.18); color: #fcd34d; }
.vp-status.ready { background: rgba(16, 185, 129, 0.18); color: #6ee7b7; }
.vp-status.fail { background: rgba(239, 68, 68, 0.18); color: #fca5a5; }
.vp-desc { font-size: 12.5px; color: #cbd5e1; line-height: 1.48; flex: 1; }
.vp-url-line {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11.5px; color: #93c5fd;
  background: #162033; border: 1px solid #283548; border-radius: 6px; padding: 5px 8px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.vp-meta { font-size: 11.5px; color: #94a3b8; display: flex; justify-content: space-between; gap: 6px; }
.vp-card-actions { display: flex; gap: 8px; margin-top: 2px; }
.vp-card-actions .open { flex: 1; justify-content: center; }

.vp-modal-bg {
  position: fixed; inset: 0; background: rgba(2, 6, 23, 0.78); display: grid;
  place-items: center; padding: 16px; z-index: 60;
}
.vp-modal {
  background: #1e293b; border: 1px solid #334155; border-radius: 14px; color: #f1f5f9;
  width: min(820px, 100%); max-height: 88vh; display: flex; flex-direction: column; overflow: hidden;
}
.vp-modal-head {
  padding: 14px 18px; border-bottom: 1px solid #334155;
  display: flex; justify-content: space-between; align-items: center;
}
.vp-modal-head h2 { margin: 0; font-size: 16px; color: #f8fafc; }
.vp-modal-body { padding: 16px 18px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
.vp-url-row { display: grid; grid-template-columns: 160px 1fr; gap: 10px; align-items: center; }
.vp-url-row label { font-size: 13px; font-weight: 600; color: #e2e8f0; margin: 0; }
.vp-url-row input {
  width: 100%; background: #162033; border: 1px solid #334155; color: #f1f5f9;
  padding: 7px 10px; border-radius: 7px; font-family: ui-monospace, Consolas, monospace; font-size: 12.5px;
}
.vp-import-box {
  background: #162033; border: 1px solid #334155; border-radius: 10px; padding: 12px;
  display: flex; flex-direction: column; gap: 8px;
}
.vp-import-box textarea {
  width: 100%; min-height: 92px; background: #0f172a; border: 1px solid #334155; color: #f1f5f9;
  font-family: ui-monospace, Consolas, monospace; font-size: 12px; border-radius: 8px; padding: 8px;
}
.vp-modal-foot {
  padding: 12px 18px; border-top: 1px solid #334155;
  display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px;
}
.vp-toast {
  position: fixed; bottom: 18px; right: 18px; background: #1e293b; border: 1px solid #3b82f6;
  color: #fff; padding: 10px 16px; border-radius: 10px; font-size: 13px; z-index: 70;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
}
@media (max-width: 640px) {
  .vp-url-row { grid-template-columns: 1fr; gap: 4px; }
}
`

function loadStoredUrls() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function saveStoredUrls(map) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map))
  } catch {
    // ignore storage failures
  }
}

export default function PortalPage() {
  const [overrides, setOverrides] = useState(() => {
    const cur = loadStoredUrls()
    if (
      typeof window !== 'undefined' &&
      window.location.origin.startsWith('http') &&
      !cur.minisso &&
      (window.location.hostname.includes('minisso') ||
        window.location.hostname === '127.0.0.1' ||
        window.location.hostname === 'localhost')
    ) {
      const next = { ...cur, minisso: window.location.origin }
      saveStoredUrls(next)
      return next
    }
    return cur
  })

  const [activeCat, setActiveCat] = useState('all')
  const [query, setQuery] = useState('')
  const [stateMap, setStateMap] = useState({})
  const [ssoStatus, setSsoStatus] = useState({
    text: 'Chưa kiểm tra',
    color: '#f8fafc',
    sub: 'RS256 + CORS *.onrender.com'
  })
  const [cfgOpen, setCfgOpen] = useState(false)
  const [draftUrls, setDraftUrls] = useState({})
  const [showImport, setShowImport] = useState(false)
  const [importJson, setImportJson] = useState('')
  const [toast, setToast] = useState('')
  const [exporting, setExporting] = useState('')
  const toastTimerRef = useRef(null)

  useEffect(() => {
    document.title = 'VinaCore Cloud — Cổng Dịch vụ Doanh nghiệp Tập trung'
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  const showToast = (msg) => {
    setToast(msg)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(''), 3400)
  }

  const apps = useMemo(
    () =>
      DEFAULT_APPS.map((a) => ({
        ...a,
        url: String(overrides[a.id] || a.url).trim().replace(/\/+$/, '')
      })),
    [overrides]
  )

  const categories = useMemo(
    () =>
      CATEGORY_DEFS.map((c) => {
        const count = c.id === 'all' ? apps.length : apps.filter((a) => a.cat === c.id).length
        return { ...c, label: `${c.title} (${count})` }
      }),
    [apps]
  )

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase()
    return apps.filter((a) => {
      if (activeCat !== 'all' && a.cat !== activeCat) return false
      if (!q) return true
      return `${a.name} ${a.desc} ${a.url} ${a.catLabel} ${a.login}`.toLowerCase().includes(q)
    })
  }, [apps, activeCat, query])

  const readyCount = useMemo(
    () => apps.filter((a) => stateMap[a.id]?.status === 'ready').length,
    [apps, stateMap]
  )
  const wakingCount = useMemo(
    () => apps.filter((a) => stateMap[a.id]?.status === 'waking').length,
    [apps, stateMap]
  )

  const wakeApp = async (id) => {
    const app = apps.find((a) => a.id === id)
    if (!app) return false
    setStateMap((prev) => ({ ...prev, [id]: { status: 'waking' } }))
    const started = performance.now()
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 55000)
    try {
      const healthPath = app.healthPath || '/healthz'
      await fetch(`${app.url}${healthPath}?t=${Date.now()}`, {
        mode: 'no-cors',
        cache: 'no-store',
        signal: ctrl.signal
      })
      const ms = Math.round(performance.now() - started)
      setStateMap((prev) => ({ ...prev, [id]: { status: 'ready', ms } }))
      return true
    } catch (e) {
      setStateMap((prev) => ({
        ...prev,
        [id]: { status: 'fail', note: e?.name === 'AbortError' ? 'Timeout 55s' : 'Lỗi kết nối' }
      }))
      return false
    } finally {
      clearTimeout(timer)
    }
  }

  const wakeAll = async () => {
    showToast(`Đang kiểm tra trạng thái ${apps.length} dịch vụ...`)
    const results = await Promise.allSettled(apps.map((a) => wakeApp(a.id)))
    const okCount = results.filter((r) => r.status === 'fulfilled' && r.value).length
    showToast(`Hoàn tất kiểm tra: ${okCount}/${apps.length} dịch vụ phản hồi.`)
  }

  const checkSso = async () => {
    const sso = apps.find((a) => a.id === 'minisso')
    if (!sso) return
    setSsoStatus({ text: 'Đang kiểm tra...', color: '#f59e0b', sub: 'Đang gọi /.well-known/openid-configuration' })
    try {
      const res = await fetch(`${sso.url}/.well-known/openid-configuration`, {
        mode: 'cors',
        cache: 'no-store'
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const doc = await res.json()
      setSsoStatus({
        text: 'OIDC + CORS OK',
        color: '#10b981',
        sub: `Issuer: ${doc.issuer}`
      })
      setStateMap((prev) => ({ ...prev, minisso: { status: 'ready', ms: 1 } }))
      showToast('MiniSSO hoạt động tốt & đã bật CORS!')
    } catch (e) {
      setSsoStatus({
        text: 'Chưa mở CORS / Đang ngủ',
        color: '#ef4444',
        sub: String(e?.message || e)
      })
    }
  }

  const openCfg = () => {
    const map = {}
    apps.forEach((a) => {
      map[a.id] = a.url
    })
    setDraftUrls(map)
    setShowImport(false)
    setCfgOpen(true)
  }

  const saveCfg = () => {
    const next = {}
    DEFAULT_APPS.forEach((a) => {
      const v = String(draftUrls[a.id] || '').trim().replace(/\/+$/, '')
      if (v && v !== a.url) next[a.id] = v
    })
    saveStoredUrls(next)
    setOverrides(next)
    setCfgOpen(false)
    showToast('Đã lưu cấu hình URL dịch vụ!')
  }

  const resetCfg = () => {
    try {
      window.localStorage.removeItem(STORAGE_KEY)
    } catch {
      // ignore
    }
    setOverrides({})
    const defaults = {}
    DEFAULT_APPS.forEach((a) => {
      defaults[a.id] = a.url
    })
    setDraftUrls(defaults)
    showToast('Đã khôi phục URL mặc định.')
  }

  const copyCfgJson = async () => {
    const map = {}
    DEFAULT_APPS.forEach((a) => {
      map[a.id] = String(draftUrls[a.id] || a.url).trim().replace(/\/+$/, '')
    })
    const txt = JSON.stringify(map, null, 2)
    try {
      await navigator.clipboard.writeText(txt)
      showToast('Đã sao chép JSON cấu hình vào clipboard.')
    } catch {
      setImportJson(txt)
      setShowImport(true)
      showToast('Không thể truy cập clipboard — đã hiển thị JSON bên dưới.')
    }
  }

  const applyImportJson = () => {
    try {
      const parsed = JSON.parse(importJson)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        showToast('JSON không hợp lệ.')
        return
      }
      const next = {}
      Object.entries(parsed).forEach(([k, v]) => {
        if (typeof v === 'string' && v.trim()) next[k] = v.trim().replace(/\/+$/, '')
      })
      saveStoredUrls(next)
      setOverrides(next)
      const merged = {}
      DEFAULT_APPS.forEach((a) => {
        merged[a.id] = next[a.id] || a.url
      })
      setDraftUrls(merged)
      setShowImport(false)
      showToast('Đã nhập cấu hình URL thành công!')
    } catch {
      showToast('JSON không hợp lệ.')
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

  return (
    <div className="vp-shell">
      <style>{PORTAL_CSS}</style>

      <header className="vp-header">
        <div className="vp-brand">
          <div className="vp-logo">V</div>
          <div>
            <h1>VinaCore Cloud · Cổng Ứng dụng Tập trung</h1>
            <p>Điều hướng một cửa toàn bộ hệ sinh thái ứng dụng quản trị doanh nghiệp &amp; định danh SSO</p>
          </div>
        </div>
        <div className="vp-actions">
          <Link className="vp-btn ok" to="/customer">
            Trung tâm Khách hàng ↗
          </Link>
          <button type="button" className="vp-btn primary" onClick={wakeAll}>
            Kiểm tra toàn hệ thống
          </button>
          <button type="button" className="vp-btn" onClick={checkSso}>
            Kiểm tra MiniSSO
          </button>
          <button type="button" className="vp-btn" onClick={openCfg}>
            Cấu hình URL dịch vụ
          </button>
          <button
            type="button"
            className="vp-btn teal"
            disabled={!!exporting}
            onClick={() => handleExport('xlsx')}
          >
            {exporting === 'xlsx' ? 'Đang xuất...' : 'Xuất Excel (.xlsx)'}
          </button>
          <button
            type="button"
            className="vp-btn sky"
            disabled={!!exporting}
            onClick={() => handleExport('pdf')}
          >
            {exporting === 'pdf' ? 'Đang tạo...' : 'In / Tải PDF'}
          </button>
        </div>
      </header>

      <div className="vp-body">
        <section className="vp-summary">
          <div className="vp-kpi">
            <div className="label">Tổng số dịch vụ</div>
            <div className="val">{apps.length}</div>
            <div className="sub">{apps.length - 1} React SPA + MiniSSO</div>
          </div>
          <div className="vp-kpi">
            <div className="label">Đang sẵn sàng</div>
            <div className="val" style={{ color: '#10b981' }}>{readyCount}</div>
            <div className="sub">Phản hồi health endpoint</div>
          </div>
          <div className="vp-kpi">
            <div className="label">Đang khởi tạo kết nối</div>
            <div className="val" style={{ color: '#f59e0b' }}>{wakingCount}</div>
            <div className="sub">Đồng bộ trạng thái dịch vụ</div>
          </div>
          <div className="vp-kpi">
            <div className="label">MiniSSO OIDC</div>
            <div className="val" style={{ fontSize: 16, marginTop: 8, color: ssoStatus.color }}>
              {ssoStatus.text}
            </div>
            <div className="sub">{ssoStatus.sub}</div>
          </div>
        </section>

        <div className="vp-tip">
          <strong>Hướng dẫn vận hành:</strong> Bấm <strong>Kiểm tra toàn hệ thống</strong> hoặc{' '}
          <strong>Kiểm tra</strong> từng ứng dụng để xác nhận dịch vụ sẵn sàng. Cổng{' '}
          <strong>DropshipOpsVN (Public)</strong> mở một chiều từ Portal nội bộ cho người dùng Dropshipping TQ → VN và{' '}
          <strong>không trỏ ngược</strong> về MiniSSO/Portal. Nếu đơn vị sử dụng tên miền riêng, bấm{' '}
          <strong>Cấu hình URL dịch vụ</strong> để cập nhật và lưu trên trình duyệt.
        </div>

        <div className="vp-toolbar">
          <div className="vp-tabs" role="tablist" aria-label="Nhóm ứng dụng">
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={c.id === activeCat}
                className={`vp-tab ${c.id === activeCat ? 'active' : ''}`}
                onClick={() => setActiveCat(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>
          <input
            className="vp-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm nhanh app, nghiệp vụ, URL..."
            aria-label="Tìm kiếm ứng dụng"
          />
        </div>

        <section className="vp-grid">
          {filteredApps.length === 0 ? (
            <div style={{ gridColumn: '1 / -1', textAlign: 'center', color: '#94a3b8', padding: 32 }}>
              Không tìm thấy ứng dụng phù hợp.
            </div>
          ) : (
            filteredApps.map((a) => {
              const st = stateMap[a.id] || { status: 'idle' }
              return (
                <article
                  key={a.id}
                  className={`vp-card ${a.id === 'dropshipopsvn' ? 'highlight' : ''}`}
                  data-app={a.id}
                >
                  <div className="vp-card-top">
                    <div className="vp-app-name">
                      <span>{a.name}</span>
                      <span className="vp-cat-tag">{a.catLabel}</span>
                    </div>
                    {st.status === 'waking' ? (
                      <span className="vp-status waking">
                        <span className="dot" />
                        Đang kiểm tra...
                      </span>
                    ) : st.status === 'ready' ? (
                      <span className="vp-status ready">
                        <span className="dot" />
                        Sẵn sàng ({st.ms}ms)
                      </span>
                    ) : st.status === 'fail' ? (
                      <span className="vp-status fail">
                        <span className="dot" />
                        {st.note || 'Chưa phản hồi'}
                      </span>
                    ) : (
                      <span className="vp-status idle">
                        <span className="dot" />
                        Chưa kiểm tra
                      </span>
                    )}
                  </div>

                  <div className="vp-desc">{a.desc}</div>
                  <div className="vp-url-line" title={a.url}>
                    {a.url}
                  </div>
                  <div className="vp-meta">
                    <span>TK / Truy cập: {a.login}</span>
                  </div>
                  <div className="vp-card-actions">
                    <button type="button" className="vp-btn sm" onClick={() => wakeApp(a.id)}>
                      Kiểm tra
                    </button>
                    <a
                      className="vp-btn primary sm open"
                      href={a.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Mở ứng dụng ↗
                    </a>
                  </div>
                </article>
              )
            })
          )}
        </section>
      </div>

      {cfgOpen && (
        <div
          className="vp-modal-bg"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCfgOpen(false)
          }}
        >
          <div className="vp-modal" role="dialog" aria-modal="true" aria-labelledby="vp-cfg-title">
            <div className="vp-modal-head">
              <h2 id="vp-cfg-title">Cấu hình URL thực tế của từng ứng dụng</h2>
              <button type="button" className="vp-btn sm" onClick={() => setCfgOpen(false)}>
                Đóng
              </button>
            </div>
            <div className="vp-modal-body">
              {DEFAULT_APPS.map((a) => (
                <div key={a.id} className="vp-url-row">
                  <label htmlFor={`vp_cfg_${a.id}`}>{a.name}</label>
                  <input
                    id={`vp_cfg_${a.id}`}
                    value={draftUrls[a.id] ?? a.url}
                    onChange={(e) => setDraftUrls((prev) => ({ ...prev, [a.id]: e.target.value }))}
                    placeholder={a.url}
                  />
                </div>
              ))}

              {showImport && (
                <div className="vp-import-box">
                  <label htmlFor="vp_import_json" style={{ margin: 0, color: '#cbd5e1', fontSize: 12 }}>
                    Dán JSON cấu hình URL (dạng {`{"dropshipopsvn":"https://..."}`}):
                  </label>
                  <textarea
                    id="vp_import_json"
                    value={importJson}
                    onChange={(e) => setImportJson(e.target.value)}
                  />
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <button type="button" className="vp-btn sm" onClick={() => setShowImport(false)}>
                      Hủy
                    </button>
                    <button type="button" className="vp-btn primary sm" onClick={applyImportJson}>
                      Áp dụng JSON
                    </button>
                  </div>
                </div>
              )}
            </div>
            <div className="vp-modal-foot">
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="vp-btn sm" onClick={resetCfg}>
                  Khôi phục mặc định
                </button>
                <button type="button" className="vp-btn sm" onClick={copyCfgJson}>
                  Sao chép JSON cấu hình
                </button>
                <button
                  type="button"
                  className="vp-btn sm"
                  onClick={() => {
                    setShowImport((v) => !v)
                    if (!importJson) {
                      const cur = {}
                      DEFAULT_APPS.forEach((a) => {
                        cur[a.id] = draftUrls[a.id] || a.url
                      })
                      setImportJson(JSON.stringify(cur, null, 2))
                    }
                  }}
                >
                  Nhập JSON
                </button>
              </div>
              <button type="button" className="vp-btn primary sm" onClick={saveCfg}>
                Lưu cấu hình
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="vp-toast">{toast}</div>}
    </div>
  )
}
