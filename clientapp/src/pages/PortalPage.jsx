import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, downloadExportFile } from '../api'
import {
  Network, Handshake, Activity, ShieldCheck, FileSpreadsheet, FileText, LogIn, ArrowUpRight, RefreshCw, Pencil, Search, Layers,
  LayoutGrid, ShoppingCart, Car, Warehouse, ReceiptText, HeartHandshake, ServerCog, Globe2, Boxes
} from 'lucide-react'
import {
  VinaWorkflowMap,
  VinaCountUp,
  VinaLedMatrixTicker,
  useVinaI18n,
  resolveSmartAppUrl,
  resolveSmartRenderFallbackUrl,
  probeAndCacheVercelFirst,
  lazyPrewarmRenderApp,
  markAppEdgeTarget
} from '../vinacore-ui'

const IC = { size: 19, strokeWidth: 1.85, 'aria-hidden': true }
const IC_SM = { size: 16, strokeWidth: 1.85, 'aria-hidden': true }

const CATEGORY_DEFS = [
  { id: 'all', title: 'Tất cả', Icon: LayoutGrid },
  { id: 'dropship', title: 'TMĐT & Dropshipping', Icon: ShoppingCart },
  { id: 'auto', title: 'Ô tô & Đại lý', Icon: Car },
  { id: 'supply', title: 'Kho & Chuỗi cung ứng', Icon: Warehouse },
  { id: 'finance', title: 'Hóa đơn & Hợp đồng', Icon: ReceiptText },
  { id: 'crm', title: 'CSKH & Loyalty', Icon: HeartHandshake },
  { id: 'infra', title: 'Hạ tầng & SSO', Icon: ServerCog },
  { id: 'macro', title: 'Vĩ mô & Cá nhân', Icon: Globe2 }
]
const CAT_ICON = Object.fromEntries(CATEGORY_DEFS.map((c) => [c.id, c.Icon]))

const PORTAL_CSS = `
.vp-shell {
  background: #ffffff;
  color: #0f172a;
  border-radius: 12px;
  border: 1px solid #e2e8f0;
  overflow: hidden;
  max-width: 100%;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04), 0 4px 16px rgba(15, 23, 42, 0.04);
}
.vp-shell h1, .vp-shell p { overflow-wrap: anywhere; }
.vp-brand { min-width: 0; }
.vp-btn svg, .vp-tab svg { flex-shrink: 0; }
.vp-btn { min-height: 36px; }
.vp-btn:focus-visible, .vp-tab:focus-visible, .vp-search input:focus-visible { outline: 2px solid #00703c; outline-offset: 2px; }
.vp-kpi { box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03); }
.vp-search-wrap { position: relative; width: 280px; max-width: 100%; }
.vp-search-wrap > svg { position: absolute; left: 11px; top: 50%; transform: translateY(-50%); color: #64748b; pointer-events: none; }
.vp-search-wrap .vp-search { width: 100%; padding-left: 36px; min-height: 38px; }
.vp-search:focus { outline: none; border-color: #00703c; box-shadow: 0 0 0 3px rgba(0, 112, 60, 0.12); }
.vp-empty { grid-column: 1 / -1; text-align: center; color: #64748b; padding: 40px 16px; display: flex; flex-direction: column; align-items: center; gap: 8px; }
.vp-card-actions { flex-wrap: wrap; }
.vp-card-actions .vp-btn { min-height: 34px; }
.vp-card-actions .open { min-width: 120px; }
.vp-cat-tag { max-width: 100%; }
.vp-status { max-width: 60%; white-space: normal; }
@media (prefers-reduced-motion: reduce) { .vp-card, .vp-btn { transition: none; } }
.vp-header {
  background: #ffffff;
  border-bottom: 1px solid #e2e8f0;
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
  background: linear-gradient(135deg, #008a4a, #00703c);
  display: grid; place-items: center; font-weight: 800; font-size: 18px; color: #fff; flex-shrink: 0;
}
.vp-brand h1 { margin: 0; font-size: 18px; font-weight: 800; color: #0f172a; }
.vp-brand p { margin: 2px 0 0; font-size: 12.5px; color: #64748b; }
.vp-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.vp-btn {
  border: 1px solid #cbd5e1; background: #ffffff; color: #0f172a;
  padding: 7px 13px; border-radius: 8px; font-size: 13px; font-weight: 600; font-family: inherit;
  cursor: pointer; display: inline-flex; align-items: center; gap: 6px; text-decoration: none;
  transition: background .15s, border-color .15s, color .15s;
}
.vp-btn:hover { background: #f8fafc; border-color: #94a3b8; color: #00703c; }
.vp-btn:disabled { opacity: .55; cursor: not-allowed; }
.vp-btn.primary { background: #00703c; border-color: #00703c; color: #ffffff; }
.vp-btn.primary:hover { background: #005a30; border-color: #005a30; color: #ffffff; }
.vp-btn.ok { background: #ecfdf5; border-color: #a7f3d0; color: #00703c; }
.vp-btn.teal { background: #00703c; border-color: #00703c; color: #ffffff; }
.vp-btn.sky { background: #f8fafc; border-color: #cbd5e1; color: #0f172a; }
.vp-btn.sm { padding: 5px 10px; font-size: 12px; }
.vp-body { padding: 20px 22px 28px; background: #f8fafc; }
.vp-summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; margin-bottom: 16px; }
.vp-kpi { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; }
.vp-kpi .label { font-size: 12px; color: #64748b; font-weight: 600; }
.vp-kpi .val { font-size: 24px; font-weight: 800; margin-top: 4px; color: #00703c; }
.vp-kpi .sub { font-size: 11.5px; color: #64748b; margin-top: 2px; word-break: break-word; }
.vp-tip {
  background: #ecfdf5; border: 1px solid #a7f3d0;
  color: #065f46; border-radius: 10px; padding: 10px 14px; font-size: 12.5px; margin-bottom: 16px; line-height: 1.5;
}
.vp-toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; margin-bottom: 16px; }
.vp-tabs { display: flex; flex-wrap: wrap; gap: 6px; }
.vp-tab {
  background: #ffffff; border: 1px solid #cbd5e1; color: #475569; font-family: inherit;
  padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 600; cursor: pointer;
}
.vp-tab.active { background: #00703c; border-color: #00703c; color: #ffffff; }
.vp-search {
  background: #ffffff; border: 1px solid #cbd5e1; color: #0f172a;
  padding: 8px 12px; border-radius: 8px; width: 280px; max-width: 100%; font-size: 13px;
}
.vp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr)); gap: 14px; }
@media (max-width: 768px) {
  .vp-header { padding: 12px; gap: 10px; }
  .vp-body { padding: 14px 12px 24px; }
  .vp-search-wrap { width: 100%; }
  .vp-search { width: 100%; font-size: 16px; }
  .vp-actions { width: 100%; }
  .vp-actions > .vp-btn { flex: 1 1 auto; justify-content: center; }
  .vp-tabs { max-width: 100%; overflow-x: auto; flex-wrap: nowrap; padding-bottom: 4px; }
  .vp-tab { flex: 0 0 auto; }
  .vp-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
}
@media (max-width: 480px) {
  .vp-summary { grid-template-columns: 1fr; }
}
.vp-card {
  background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 16px;
  display: flex; flex-direction: column; gap: 10px;
  transition: transform .2s ease, border-color .2s ease, box-shadow .2s ease;
}
.vp-card:hover { transform: translateY(-3px); border-color: #00703c; box-shadow: 0 12px 28px rgba(0, 112, 60, 0.12); }
.vp-card-ico { width: 38px; height: 38px; border-radius: 10px; background: #ecfdf5; color: #00703c; display: grid; place-items: center; flex-shrink: 0; }
.vp-card-head { display: flex; gap: 10px; align-items: flex-start; min-width: 0; }
.vp-tab { display: inline-flex; align-items: center; gap: 6px; transition: background .15s, border-color .15s, color .15s; }
.vp-tab:hover:not(.active) { border-color: #00703c; color: #00703c; }
.vp-cat-tag.warn { background: #fffbeb; color: #b45309; }
.vp-status.idle .dot { background: #94a3b8; }
.vp-status.ready .dot { background: #16a34a; box-shadow: 0 0 0 3px rgba(22, 163, 74, 0.18); }
.vp-status.waking .dot { background: #f59e0b; animation: vp-pulse 1.2s ease-in-out infinite; }
.vp-status.fail .dot { background: #dc2626; }
@keyframes vp-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }
@media (prefers-reduced-motion: reduce) { .vp-card:hover { transform: none; } .vp-status .dot { animation: none !important; } }
.vp-card.highlight { border-color: #00703c; background: linear-gradient(180deg, #ffffff 0%, #f0fdf4 100%); }
.vp-card-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.vp-app-name { font-size: 15px; font-weight: 700; display: flex; flex-wrap: wrap; align-items: center; gap: 7px; color: #0f172a; }
.vp-cat-tag {
  font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em;
  padding: 2px 7px; border-radius: 6px; background: #f1f5f9; color: #475569;
}
.vp-status { font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 999px; white-space: nowrap; display: inline-flex; align-items: center; gap: 5px; }
.vp-status .dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.vp-status.idle { background: #f1f5f9; color: #64748b; }
.vp-status.waking { background: #fffbeb; color: #b45309; }
.vp-status.ready { background: #ecfdf5; color: #00703c; }
.vp-status.fail { background: #fef2f2; color: #dc2626; }
.vp-desc { font-size: 12.5px; color: #475569; line-height: 1.48; flex: 1; }
.vp-url-line {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11.5px; color: #00703c;
  background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 5px 8px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.vp-card-actions { display: flex; gap: 8px; margin-top: 2px; }
.vp-card-actions .open { flex: 1; justify-content: center; }
.vp-toast {
  position: fixed; bottom: 18px; right: 18px; background: #00703c; border: 1px solid #005a30;
  color: #fff; padding: 10px 16px; border-radius: 10px; font-size: 13px; z-index: 70;
  box-shadow: 0 10px 24px rgba(0, 112, 60, 0.25);
}
`

export default function PortalPage({ authUser = null }) {
  const { t } = useVinaI18n()
  const navigate = useNavigate()
  const [apps, setApps] = useState([])
  const [activeCat, setActiveCat] = useState('all')
  const [query, setQuery] = useState('')
  const [stateMap, setStateMap] = useState({})
  const [edgeMap, setEdgeMap] = useState({})
  const probedIdsRef = useRef(new Set())
  const [ssoState, setSsoState] = useState({ key: 'idle', detail: '' })
  const ssoView = {
    idle: { text: t('portal.sso_idle', 'Chưa kiểm tra'), color: '#64748b', sub: t('portal.sso_idle_sub', 'Chữ ký số & kết nối an toàn') },
    checking: { text: t('portal.sso_checking', 'Đang kiểm tra...'), color: '#d97706', sub: t('portal.sso_checking_sub', 'Đang gọi /.well-known/openid-configuration') },
    ok: { text: t('portal.sso_ok', 'Kết nối an toàn'), color: '#00703c', sub: `${t('portal.sso_issuer', 'Địa chỉ')}: ${ssoState.detail}` },
    fail: { text: t('portal.sso_fail', 'Lỗi kết nối'), color: '#dc2626', sub: ssoState.detail }
  }[ssoState.key]
  const [toast, setToast] = useState('')
  const [exporting, setExporting] = useState('')
  const [activeWfStep, setActiveWfStep] = useState('sso-b4-portal')
  const toastTimerRef = useRef(null)

  const showToast = (msg) => {
    setToast(msg)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(''), 3400)
  }

  useEffect(() => {
    document.title = t('portal.doc_title', 'VinaCore Cloud — Cổng Dịch vụ Doanh nghiệp Tập trung')
    api.portalApps()
      .then((r) => {
        const list = r.data || []
        setApps(list)
        const initial = {}
        const initialEdge = {}
        list.forEach((a) => {
          const primaryUrl = resolveSmartAppUrl(a, a.renderUrl || a.url)
          const fallbackUrl = resolveSmartRenderFallbackUrl(a, a.renderUrl || a.url)
          const target = String(a.preferredHost || '').toLowerCase() === 'render' ? 'render' : 'vercel'
          initialEdge[a.id] = {
            target,
            url: target === 'render' && fallbackUrl ? fallbackUrl : primaryUrl,
            vercelUrl: a.vercelUrl || primaryUrl,
            renderUrl: a.renderUrl || fallbackUrl
          }
          if (a.lastHealthStatus) {
            const norm = String(a.lastHealthStatus).trim().toLowerCase()
            const isHealthy = norm === 'healthy' || norm === 'ok' || norm === 'ổn định'
            const isPending = a.lastHealthStatus === 'Chờ deploy Render'
            initial[a.id] = {
              status: isHealthy ? 'ready' : (isPending ? 'pending' : 'fail'),
              ms: a.lastLatencyMs,
              note: isPending ? t('portal.st_pending', 'Chờ deploy Render') : a.lastHealthStatus,
              activeTarget: target
            }
          }
        })
        setEdgeMap(initialEdge)
        setStateMap(initial)
      })
      .catch((e) => showToast(e.message || t('portal.load_fail', 'Không thể tải danh sách ứng dụng.')))
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  const categories = useMemo(
    () =>
      CATEGORY_DEFS.map((c) => {
        const count = c.id === 'all' ? apps.length : apps.filter((a) => a.cat === c.id).length
        return { ...c, label: `${t('portal.cat.' + c.id, c.title)} (${count})` }
      }),
    [apps, t]
  )

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase()
    return apps.filter((a) => {
      if (activeCat !== 'all' && a.cat !== activeCat) return false
      if (!q) return true
      return `${a.name} ${a.description} ${a.url} ${a.catLabel}`.toLowerCase().includes(q)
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

  const wakeApp = async (id, allowAutoRecheck = true) => {
    setStateMap((prev) => ({ ...prev, [id]: { status: 'waking', note: t('portal.note_ping', 'Đang ping qua Cloudflare Edge...') } }))
    try {
      const r = await api.pingPortalApp(id)
      const ok = Boolean(r.data?.ok)
      const pending = r.data?.pendingDeploy || r.data?.status === 'Chờ deploy Render'
      const waking = !ok && !pending && (r.data?.waking || r.data?.sleeping || String(r.data?.status || '').includes('Đang'))
      const appItem = apps.find((x) => x.id === id)
      const activeTarget = String(r.data?.activeTarget || (r.data?.fallbackUsed ? 'render' : 'vercel')).toLowerCase() === 'render' ? 'render' : 'vercel'
      const activeUrl = String(r.data?.activeUrl || (activeTarget === 'render'
        ? resolveSmartRenderFallbackUrl(appItem, appItem?.renderUrl || appItem?.url)
        : resolveSmartAppUrl(appItem, appItem?.renderUrl || appItem?.url))).trim()
      if (appItem?.slug && activeUrl) {
        markAppEdgeTarget(appItem.slug, activeTarget, activeUrl)
      }
      setEdgeMap((prev) => ({
        ...prev,
        [id]: {
          ...(prev[id] || {}),
          target: activeTarget,
          url: activeUrl || prev[id]?.url,
          vercelUrl: r.data?.vercelUrl || prev[id]?.vercelUrl,
          renderUrl: r.data?.renderUrl || prev[id]?.renderUrl
        }
      }))
      setStateMap((prev) => ({
        ...prev,
        [id]: {
          status: ok ? 'ready' : (waking ? 'waking' : (pending ? 'pending' : 'fail')),
          ms: r.data?.ms,
          note: r.data?.status,
          activeTarget,
          fallbackUsed: Boolean(r.data?.fallbackUsed)
        }
      }))
      if (waking && allowAutoRecheck) {
        setTimeout(async () => {
          try {
            const r2 = await api.pingPortalApp(id)
            const ok2 = Boolean(r2.data?.ok)
            const stillWaking = !ok2 && (r2.data?.waking || r2.data?.sleeping)
            setStateMap((prev) => ({
              ...prev,
              [id]: {
                status: ok2 ? 'ready' : (stillWaking ? 'pending' : 'fail'),
                ms: r2.data?.ms,
                note: ok2 ? t('portal.note_stable', 'ổn định') : (stillWaking ? t('portal.note_starting_retry', 'Đang khởi động (bấm Kiểm tra lại)') : r2.data?.status)
              }
            }))
          } catch (err) {
            setStateMap((prev) => ({
              ...prev,
              [id]: { status: 'fail', note: err?.message || t('portal.note_retry_fail', 'Không phản hồi') }
            }))
          }
        }, 14000)
      }
      return { ok, waking }
    } catch {
      setStateMap((prev) => ({ ...prev, [id]: { status: 'pending', note: t('portal.note_waking_cf', 'Đang đánh thức qua Cloudflare...') } }))
      return { ok: false, waking: true }
    }
  }

  const wakeAll = async () => {
    if (!apps.length) return
    // Immediately clear stale status badges before probing
    const resetMap = {}
    apps.forEach((a) => {
      resetMap[a.id] = { status: 'idle', note: t('portal.note_wait_ping', 'Đang chờ Cloudflare Edge ping...') }
    })
    setStateMap(resetMap)

    const liveApps = [...apps]
    showToast(`${t('portal.toast_wake_start', 'MiniSSO → Cloudflare Edge → kiểm tra & đánh thức container Render')}: ${liveApps.length}...`)
    const queue = [...liveApps]
    let okCount = 0
    const wakingIds = []
    const workerCount = Math.min(5, queue.length)
    const workers = Array.from({ length: workerCount }, async () => {
      while (queue.length > 0) {
        const nextApp = queue.shift()
        if (!nextApp) break
        const res = await wakeApp(nextApp.id, false)
        if (res.ok) okCount++
        else if (res.waking) wakingIds.push(nextApp.id)
        await new Promise((r) => setTimeout(r, 150))
      }
    })
    await Promise.all(workers)

    if (wakingIds.length > 0) {
      showToast(`${t('portal.toast_round1', 'Đợt 1 sẵn sàng')}: ${okCount}/${liveApps.length} · ${t('portal.toast_waking', 'đang đánh thức container ngủ, tự kiểm tra lại sau 15s')}: ${wakingIds.length}...`)
      await new Promise((r) => setTimeout(r, 15000))
      const recheckQueue = [...wakingIds]
      const recheckWorkers = Array.from({ length: Math.min(5, recheckQueue.length) }, async () => {
        while (recheckQueue.length > 0) {
          const id = recheckQueue.shift()
          if (!id) break
          const res2 = await wakeApp(id, false)
          if (res2.ok) okCount++
          else {
            setStateMap((prev) => ({
              ...prev,
              [id]: { status: 'pending', ms: prev[id]?.ms, note: t('portal.note_starting', 'Đang khởi động (Render Free)') }
            }))
          }
          await new Promise((r) => setTimeout(r, 150))
        }
      })
      await Promise.all(recheckWorkers)
    }

    showToast(`${t('portal.toast_done', 'Hoàn tất kiểm tra qua Cloudflare Edge — dịch vụ live phản hồi Healthy')}: ${okCount}/${liveApps.length}`)
  }

  const checkSso = async () => {
    setSsoState({ key: 'checking', detail: '' })
    try {
      const res = await fetch('/.well-known/openid-configuration', { cache: 'no-store' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const doc = await res.json()
      setSsoState({ key: 'ok', detail: doc.issuer })
      showToast(t('portal.toast_sso_ok', 'MiniSSO hoạt động tốt!'))
    } catch (e) {
      setSsoState({ key: 'fail', detail: String(e?.message || e) })
    }
  }

  const handleExport = async (type) => {
    if (exporting) return
    setExporting(type)
    try {
      if (type === 'xlsx') await downloadExportFile('portal.xlsx', 'vinacore-portal-39-apps.xlsx')
      else await downloadExportFile('portal.pdf', 'vinacore-portal-39-apps.pdf')
    } catch (err) {
      showToast(err?.message || t('portal.export_fail', 'Không thể xuất báo cáo.'))
    } finally {
      setExporting('')
    }
  }

  return (
    <div className="vp-shell">
      <style>{PORTAL_CSS}</style>

      <header className="vp-header">
        <div className="vp-brand">
          <div className="vp-logo"><Layers {...IC} /></div>
          <div>
            <h1>{t('portal.heading', 'VinaCore Cloud · Cổng Ứng dụng Tập trung')}</h1>
            <p>{t('portal.subheading', 'Điều hướng một cửa toàn bộ hệ sinh thái ứng dụng quản trị doanh nghiệp & định danh SSO')}</p>
          </div>
        </div>
        <div className="vp-actions">
          <Link className="vp-btn ok" to="/org-chart"><Network {...IC_SM} />{t('dash.org_chart_btn', 'Sơ đồ Tổ chức')}</Link>
          <Link className="vp-btn ok" to="/customer"><Handshake {...IC_SM} />{t('portal.customer_center', 'Trung tâm Khách hàng')}</Link>
          <button type="button" className="vp-btn primary" onClick={wakeAll}><Activity {...IC_SM} />{t('portal.check_all', 'Kiểm tra toàn hệ thống')}</button>
          <button type="button" className="vp-btn" onClick={checkSso}><ShieldCheck {...IC_SM} />{t('portal.check_sso', 'Kiểm tra MiniSSO')}</button>
          <button type="button" className="vp-btn teal" disabled={!!exporting} onClick={() => handleExport('xlsx')}>
            <FileSpreadsheet {...IC_SM} />{exporting === 'xlsx' ? t('portal.exporting', 'Đang xuất...') : t('portal.export_xlsx', 'Xuất Excel (.xlsx)')}
          </button>
          <button type="button" className="vp-btn sky" disabled={!!exporting} onClick={() => handleExport('pdf')}>
            <FileText {...IC_SM} />{exporting === 'pdf' ? t('portal.creating', 'Đang tạo...') : t('portal.export_pdf', 'In / Tải PDF')}
          </button>
          {!authUser && <Link className="vp-btn" to="/login"><LogIn {...IC_SM} />{t('portal.login', 'Đăng nhập')}</Link>}
        </div>
      </header>

      <div className="vp-body">
        <div style={{ marginBottom: 12 }}>
          <VinaLedMatrixTicker
            badge="PORTAL"
            text={`VINACORE CLOUD  |  ${apps.length} APPS CONNECTED  |  SAN SANG: ${readyCount}  |  VERCEL EDGE + RENDER FALLBACK`}
          />
        </div>
        <section className="vp-summary">
          <div className="vp-kpi">
            <div className="label">{t('portal.kpi_total', 'Tổng số dịch vụ')}</div>
            <div className="val"><VinaCountUp value={apps.length} /></div>
            <div className="sub">{t('portal.kpi_total_sub', '100% React SPA + MiniSSO')}</div>
          </div>
          <div className="vp-kpi">
            <div className="label">{t('portal.kpi_ready', 'Đang sẵn sàng')}</div>
            <div className="val"><VinaCountUp value={readyCount} /></div>
            <div className="sub">{t('portal.kpi_ready_sub', 'HTTP 2xx từ backend health check')}</div>
          </div>
          <div className="vp-kpi">
            <div className="label">{t('portal.kpi_checking', 'Đang kiểm tra')}</div>
            <div className="val" style={{ color: '#d97706' }}><VinaCountUp value={wakingCount} /></div>
            <div className="sub">{t('portal.kpi_checking_sub', 'Đồng bộ trạng thái dịch vụ')}</div>
          </div>
          <div className="vp-kpi">
            <div className="label">{t('portal.kpi_sso', 'Đăng nhập tập trung')}</div>
            <div className="val" style={{ fontSize: 16, marginTop: 8, color: ssoView.color }}>{ssoView.text}</div>
            <div className="sub">{ssoView.sub}</div>
          </div>
        </section>

        <div className="vp-tip">
          <strong>{t('portal.tip_title', 'Hướng dẫn vận hành:')}</strong> {t('portal.tip_body', 'Mọi ứng dụng ưu tiên chạy qua Vercel Edge (ví dụ https://vinacore-dropshipopsvn.vercel.app) và tự động dự phòng sang Render khi Edge gián đoạn. Thông tin đăng nhập nhạy cảm đã được gỡ bỏ khỏi giao diện công khai để đảm bảo an toàn hệ thống.')}
        </div>

        <VinaWorkflowMap
          compact
          title={t('dash.wf_title_portal', 'Luồng Định danh Doanh nghiệp & Cổng 39 Ứng dụng VinaCore (8 Bước)')}
          subtitle={t('dash.wf_subtitle_portal', 'Theo dõi luồng từ Sơ đồ Tổ chức → Mạng lưới & Công ty → Người dùng → Bảo mật 2 lớp → Cổng 39 Ứng dụng → Bảo mật Phiên → Bản quyền → Giám sát kết nối.')}
          activeStepId={activeWfStep}
          steps={[
            { id: 'sso-b0-org', stepNo: 1, phase: 'input', title: 'Sơ đồ Tổ chức & Đa Mạng lưới', subtitle: 'Dựng cây tổ chức & phân quyền', role: 'Quản trị', countLabel: 'đơn vị', route: '/org-chart' },
            { id: 'sso-b1-clients', stepNo: 2, phase: 'input', title: 'Mạng lưới & Công ty', subtitle: 'Ứng dụng kết nối', role: 'Quản trị', countLabel: 'ứng dụng', route: '/clients' },
            { id: 'sso-b2-users', stepNo: 3, phase: 'input', title: 'Người dùng & Đồng thuận NĐ 13/2023', subtitle: 'Quản lý danh bạ & đồng thuận 2 mức v2026.1', role: 'HR/Admin', countLabel: 'NĐ 13', route: '/users', passLabel: 'Xác thực 2 lớp', passRoute: '/identity-hub', failLabel: 'Đồng thuận NĐ 13', failRoute: '/consents' },
            { id: 'sso-b3-mfa', stepNo: 4, phase: 'process', title: 'Xác thực SSO, Bảo mật 2 lớp & Khóa truy cập', subtitle: 'Bảo vệ tài khoản bằng mã xác thực & khóa truy cập', role: 'Người dùng', countLabel: '2 lớp', route: '/identity-hub', passLabel: 'Mở Cổng 39 App', passRoute: '/portal', failLabel: 'Nhật ký An ninh', failRoute: '/security' },
            { id: 'sso-b4-portal', stepNo: 5, phase: 'process', title: 'Cổng Truy cập 39 Ứng dụng VinaCore', subtitle: 'Điều hướng một cửa toàn bộ hệ sinh thái', role: 'Tất cả', count: apps.length || 39, countLabel: 'ứng dụng', status: 'ok', route: '/portal' },
            { id: 'sso-b5-security', stepNo: 6, phase: 'approve', title: 'Giám sát Phiên, Thu hồi quyền & Bảo mật', subtitle: 'Theo dõi phiên sống & thu hồi quyền tức thì', role: 'Bảo mật', countLabel: 'Nhật ký', route: '/security', passLabel: 'Kiểm soát Bản quyền', passRoute: '/licenses', failLabel: 'Phân quyền RBAC', failRoute: '/rbac' },
            { id: 'sso-b6-licenses', stepNo: 7, phase: 'finance', phaseLabel: '4. Bản quyền sử dụng', title: 'Quản lý Bản quyền sử dụng & Hạn mức người dùng', subtitle: 'Kiểm soát bản quyền & vượt hạn mức người dùng', role: 'Kinh doanh', countLabel: 'bản quyền', route: '/licenses', passLabel: 'Giám sát Kết nối', passRoute: '/oidc', failLabel: 'Cấu hình Hệ thống', failRoute: '/system-config' },
            { id: 'sso-b7-oidc', stepNo: 8, phase: 'done', title: 'Báo cáo & Giám sát kết nối', subtitle: 'Kiểm tra kết nối ứng dụng & xuất báo cáo kiểm toán', role: 'Quản lý', count: readyCount, countLabel: 'ổn định', status: 'ok', route: '/oidc', passLabel: 'Mở Cổng 39 App', passRoute: '/portal', failLabel: 'Kiểm tra An ninh', failRoute: '/security' }
          ].map((s) => ({
            ...s,
            title: t(`wf.${s.id}.title`, s.title),
            subtitle: t(`wf.${s.id}.subtitle`, s.subtitle),
            role: t(`wf.${s.id}.role`, s.role),
            countLabel: t(`wf.${s.id}.count_label`, s.countLabel),
            ...(s.phaseLabel ? { phaseLabel: t(`wf.${s.id}.phase`, s.phaseLabel) } : {})
          }))}
          onSelectStep={(step) => {
            setActiveWfStep(step.id)
            if (step?.route && step.route !== '/portal') navigate(step.route)
          }}
        />

        <div className="vp-toolbar">
          <div className="vp-tabs" role="tablist" aria-label={t('portal.groups_aria', 'Nhóm ứng dụng')}>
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
          <div className="vp-search-wrap">
            <Search size={17} strokeWidth={1.85} aria-hidden="true" />
            <input
              className="vp-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('portal.search_ph', 'Tìm nhanh app, nghiệp vụ, URL...')}
              aria-label={t('portal.search_aria', 'Tìm kiếm ứng dụng')}
            />
          </div>
        </div>

        <section className="vp-grid">
          {filteredApps.length === 0 ? (
            <div className="vp-empty">
              <Search size={22} strokeWidth={1.85} aria-hidden="true" />
              {t('portal.no_match', 'Không tìm thấy ứng dụng phù hợp.')}
            </div>
          ) : (
            filteredApps.map((a) => {
              const st = stateMap[a.id] || { status: 'idle' }
              const edge = edgeMap[a.id] || {}
              const vercelUrl = edge.vercelUrl || resolveSmartAppUrl(a, a.renderUrl || a.url)
              const renderUrl = edge.renderUrl || resolveSmartRenderFallbackUrl(a, a.renderUrl || a.url)
              const activeTarget = edge.target || (String(a.preferredHost || '').toLowerCase() === 'render' ? 'render' : 'vercel')
              const activeUrl = edge.url || (activeTarget === 'render' && renderUrl ? renderUrl : vercelUrl)
              const validActiveUrl = /^https?:\/\//i.test(String(activeUrl || '').trim()) ? activeUrl.trim() : undefined
              const validRenderUrl = /^https?:\/\//i.test(String(renderUrl || '').trim()) ? renderUrl.trim() : undefined
              const handleCardProbe = () => {
                if (!a.slug || probedIdsRef.current.has(a.id)) return
                probedIdsRef.current.add(a.id)
                probeAndCacheVercelFirst({ ...a, vercelUrl, renderUrl }).then((probe) => {
                  if (!probe?.url) return
                  setEdgeMap((prev) => ({
                    ...prev,
                    [a.id]: {
                      ...(prev[a.id] || {}),
                      target: probe.target,
                      url: probe.url,
                      vercelUrl,
                      renderUrl
                    }
                  }))
                }).catch(() => {})
              }
              let cardPrewarmTimer = null
              return (
                <article
                  key={a.id}
                  className={`vp-card ${a.slug === 'dropshipopsvn' ? 'highlight' : ''}`}
                  data-app={a.slug}
                  data-edge-target={activeTarget}
                  onMouseEnter={() => {
                    handleCardProbe()
                    cardPrewarmTimer = window.setTimeout(() => lazyPrewarmRenderApp({ ...a, renderUrl }), 250)
                  }}
                  onMouseLeave={() => {
                    if (cardPrewarmTimer) window.clearTimeout(cardPrewarmTimer)
                  }}
                >
                  <div className="vp-card-top">
                    <div className="vp-card-head">
                      <span className="vp-card-ico">{React.createElement(CAT_ICON[a.cat] || Boxes, { size: 19, strokeWidth: 1.85, 'aria-hidden': true })}</span>
                      <div className="vp-app-name">
                        <span>{a.name}</span>
                        <span className="vp-cat-tag">{t('portal.cat.' + a.cat, a.catLabel)}</span>
                        {(a.description?.includes('[Sắp triển khai') || a.description?.includes('[Nội bộ / Sẵn sàng GitHub]')) && (
                          <span className="vp-cat-tag warn">
                            {t('portal.badge_internal', 'Sẵn sàng GitHub / Nội bộ')}
                          </span>
                        )}
                      </div>
                    </div>
                    {st.status === 'waking' ? (
                      <span className="vp-status waking"><span className="dot" />{t('portal.st_checking', 'Đang kiểm tra...')}</span>
                    ) : st.status === 'ready' ? (
                      <span className="vp-status ready"><span className="dot" />{t('portal.st_ready', 'Sẵn sàng')} ({st.ms ?? 0}ms)</span>
                    ) : st.status === 'pending' ? (
                      <span className="vp-status waking"><span className="dot" />{t('portal.st_pending', 'Chờ deploy Render')}</span>
                    ) : st.status === 'fail' ? (
                      <span className="vp-status fail"><span className="dot" />{t('portal.st_offline', 'Offline')}</span>
                    ) : (
                      <span className="vp-status idle"><span className="dot" />{t('portal.st_idle', 'Chưa kiểm tra')}</span>
                    )}
                  </div>

                  <div className="vp-desc">{t('portal.app.' + a.slug + '.desc', a.description)}</div>
                  <div className="vp-url-line" title={activeUrl} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ overflowWrap: 'anywhere' }}>{activeUrl}</span>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        padding: '1px 7px',
                        borderRadius: 999,
                        whiteSpace: 'nowrap',
                        background: activeTarget === 'vercel' ? '#ecfdf5' : '#fffbeb',
                        color: activeTarget === 'vercel' ? '#047857' : '#b45309',
                        border: activeTarget === 'vercel' ? '1px solid #a7f3d0' : '1px solid #fde68a'
                      }}
                    >
                      {activeTarget === 'vercel' ? 'Vercel Edge' : 'Dự phòng Render'}
                    </span>
                  </div>
                  {validRenderUrl && validRenderUrl !== validActiveUrl && (
                    <div style={{ fontSize: 11, color: '#64748b', marginTop: 2, overflowWrap: 'anywhere' }}>
                      Dự phòng: <a href={validRenderUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#475569', textDecoration: 'underline' }}>{validRenderUrl}</a>
                    </div>
                  )}
                  <div className="vp-card-actions">
                    <button type="button" className="vp-btn sm" onClick={() => wakeApp(a.id)}><RefreshCw {...IC_SM} />{t('portal.check', 'Kiểm tra')}</button>
                    {authUser?.roles?.some((r) => r === 'Admin' || r === 'SuperAdmin') && (
                      <button
                        type="button"
                        className="vp-btn sm"
                        onClick={async () => {
                          const baseEditableUrl = renderUrl || a.url
                          const nextUrl = window.prompt(`${t('portal.prompt_url', 'Cập nhật URL gốc / dự phòng Render trong DB cho')} ${a.name}:`, baseEditableUrl)
                          if (!nextUrl || nextUrl.trim() === baseEditableUrl) return
                          try {
                            const res = await api.updatePortalApp(a.id, { url: nextUrl.trim() })
                            setApps((prev) => prev.map((x) => (x.id === a.id ? { ...x, ...res.data } : x)))
                            setEdgeMap((prev) => ({
                              ...prev,
                              [a.id]: {
                                target: 'vercel',
                                url: res.data?.vercelUrl || resolveSmartAppUrl(a, res.data?.url || nextUrl.trim()),
                                vercelUrl: res.data?.vercelUrl || prev[a.id]?.vercelUrl,
                                renderUrl: res.data?.renderUrl || nextUrl.trim()
                              }
                            }))
                            try { window.sessionStorage.removeItem('vc_rail_db_urls_v1') } catch (err) { console.warn('sessionStorage clear skipped:', err) }
                            showToast(`${t('portal.url_saved', 'Đã lưu URL mới vào DB cho')} ${a.name}.`)
                          } catch (err) {
                            showToast(err.message || t('portal.url_fail', 'Không thể cập nhật URL.'))
                          }
                        }}
                      >
                        <Pencil {...IC_SM} />{t('portal.edit_url', 'Sửa URL')}
                      </button>
                    )}
                    <a className="vp-btn primary sm open" href={validActiveUrl} aria-disabled={!validActiveUrl} target="_blank" rel="noopener noreferrer">
                      {t('portal.open_app', 'Mở ứng dụng')}<ArrowUpRight {...IC_SM} />
                    </a>
                  </div>
                </article>
              )
            })
          )}
        </section>
      </div>

      {toast && <div className="vp-toast" role="status" aria-live="polite">{toast}</div>}
    </div>
  )
}
