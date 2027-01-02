import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { PortalAppGlyph } from './PortalAppGlyph.jsx'
import './portalDirectory.css'
import { api, downloadExportFile } from '../api'
import {
  Network, Handshake, Activity, ShieldCheck, FileSpreadsheet, FileText, LogIn, ArrowUpRight, RefreshCw, Pencil, Search, X, Layers,
  LayoutGrid, ShoppingCart, Car, Warehouse, ReceiptText, HeartHandshake, ServerCog, Globe2, Boxes
} from 'lucide-react'
import {
  VinaCountUp,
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

// Native persisted health labels from PingPortalApp. Unknown/HTTP 0 and transients are not failures.
function nativeHealthStatus(status) {
  if (typeof status !== 'string') return 'unknown'
  const value = status.trim().toLowerCase()
  if (value === 'healthy (vercel edge)') return 'healthy'
  if (value === 'healthy (vercel edge · render waking)') return 'edge-only'
  if (value === 'fallbackrender') return 'fallback'
  if (value === 'đang ngủ (render free)') return 'sleeping'
  if (value === 'chờ deploy render') return 'pending'
  return /^http [45][0-9]{2}$/.test(value) ? 'failed' : 'unknown'
}
function classifyRecordedHealth(app) {
  return typeof app?.lastCheckedAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(app.lastCheckedAt) && Number.isFinite(Date.parse(app.lastCheckedAt)) ? nativeHealthStatus(app.lastHealthStatus) : 'unknown'
}


// Native AuthController.Me identity scope. A changed actor/tenant/session/role set must not reuse an earlier overview's local state.
function overviewScopeKey(user) {
  const guid = (v) => typeof v === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v)
  if (!guid(user?.id) || (user.sessionId != null && !guid(user.sessionId))) return null
  const roles = Array.isArray(user.roles) ? [...new Set(user.roles.filter((v) => typeof v === 'string').map((v) => v.trim()).filter(Boolean))].sort() : []
  return JSON.stringify([user.id.toLowerCase(), user.tenant ?? null, user.sessionId?.toLowerCase() ?? null, roles, Array.isArray(user.roles) && user.roles.some((r) => r === 'Admin' || r === 'SuperAdmin')])
}

// Loaded after sign-in only: the login screen never waits for the 3D code.
const GateOverview = lazy(() => import('../components/GateOverview.jsx'))

function portalMotionAllowed() {
  const root = document.documentElement
  return !document.hidden && root.dataset.vm !== 'off' && root.dataset.vcMicro !== 'off' && !root.hasAttribute('data-vm-lite') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// Directory matching is a local presentation of the already returned public catalog.
const foldPortalText = (value) => typeof value === 'string'
  ? value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim()
  : ''
const portalSearchTerms = (query) => foldPortalText(query).split(/\s+/).filter(Boolean)
function portalCatalogMatches(app, terms) {
  const haystack = [app.name, app.description, app.url, app.catLabel, app.slug, app.cat, app.vercelUrl, app.renderUrl].map(foldPortalText).join(' ')
  return terms.every((term) => haystack.includes(term))
}

export default function PortalPage({ authUser = null }) {
  const { t, lang } = useVinaI18n()
  const localText = (vi, en) => String(lang).toLowerCase().startsWith('vi') ? vi : en
  const [apps, setApps] = useState([])
  const [catalogState, setCatalogState] = useState('loading')
  const [catalogAttempt, retryCatalog] = useState(0)
  const pointerFrame = useRef(null)
  const [activeCat, setActiveCat] = useState('all')
  const [query, setQuery] = useState('')
  const [stateMap, setStateMap] = useState({})
  const [edgeMap, setEdgeMap] = useState({})
  const probedIdsRef = useRef(new Set())
  const [ssoState, setSsoState] = useState({ key: 'idle', detail: '' })
  const ssoView = {
    idle: { text: t('portal.sso_idle', 'Chưa kiểm tra'), color: '#64748b', sub: t('portal.sso_idle_sub', 'Chữ ký số & kết nối an toàn') },
    checking: { text: t('portal.sso_checking', 'Đang kiểm tra...'), color: '#d97706', sub: t('portal.sso_checking_sub', 'Đang gọi /.well-known/openid-configuration') },
    ok: { text: t('portal.sso_ok', 'Kết nối an toàn'), color: '#04654c', sub: `${t('portal.sso_issuer', 'Địa chỉ')}: ${ssoState.detail}` },
    fail: { text: t('portal.sso_fail', 'Lỗi kết nối'), color: '#dc2626', sub: ssoState.detail }
  }[ssoState.key]
  const [toast, setToast] = useState('')
  const [exporting, setExporting] = useState('')
  const toastTimerRef = useRef(null)
  const listRef = useRef(null)
  const searchRef = useRef(null)
  const resultsRef = useRef(null)
  const overviewKey = overviewScopeKey(authUser)

  // The authenticated toolbar wraps on tablets/phones; hash and programmatic jumps share the real height.
  useEffect(() => {
    const directory = listRef.current
    const chrome = directory?.closest('.minisso-shell')?.querySelector(':scope > .vsky-topbar')
    if (!chrome || !directory) return
    const measure = () => directory.style.setProperty('--vp-chrome-height', Math.ceil(chrome.getBoundingClientRect().height + 12) + 'px')
    measure()
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure)
      observer.observe(chrome)
      return () => observer.disconnect()
    }
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  const showToast = (msg) => {
    setToast(msg)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(''), 3400)
  }

  useEffect(() => {
    let current = true
    setCatalogState('loading')
    document.title = t('portal.doc_title', 'VinaCore Cloud — Cổng Dịch vụ Doanh nghiệp Tập trung')
    api.portalApps()
      .then((r) => {
        if (!current) return
        if (!Array.isArray(r.data)) throw new Error('Invalid catalog')
        const list = r.data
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
            const key = classifyRecordedHealth(a)
            initial[a.id] = {
              status: key === 'healthy' || key === 'fallback' ? 'ready' : key === 'failed' ? 'fail' : key,
              ms: (key === 'healthy' || key === 'fallback' || key === 'edge-only' || key === 'failed') ? a.lastLatencyMs : undefined,
              note: a.lastHealthStatus,
              activeTarget: target,
              recorded: true
            }
          }
        })
        setEdgeMap(initialEdge)
        setStateMap(initial)
        setCatalogState('ready')
      })
      .catch(() => { if (current) setCatalogState('error') })
    return () => {
      current = false
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
      if (pointerFrame.current !== null) window.cancelAnimationFrame(pointerFrame.current)
    }
  }, [catalogAttempt])

  const categories = useMemo(
    () =>
      CATEGORY_DEFS.map((c) => {
        const count = c.id === 'all' ? apps.length : apps.filter((a) => a.cat === c.id).length
        const title = t('portal.cat.' + c.id, c.title)
        return { ...c, label: catalogState === 'ready' ? title + ' (' + count + ')' : title }
      }),
    [apps, catalogState, t]
  )

  const filteredApps = useMemo(() => {
    const terms = portalSearchTerms(query)
    return apps.filter((a) => (activeCat === 'all' || a.cat === activeCat) && portalCatalogMatches(a, terms))
  }, [apps, activeCat, query])

  const keepSearchControlVisible = (target) => {
    requestAnimationFrame(() => {
      if (!target.isConnected || document.activeElement !== target) return
      // Cancel a pending smooth result scroll before placing native focus below the taskbar.
      target.scrollIntoView({ behavior: 'instant', block: 'nearest', inline: 'nearest' })
      const chrome = target.closest('.minisso-shell')?.querySelector(':scope > .vsky-topbar')
      const top = Math.max(0, chrome?.getBoundingClientRect().bottom ?? 0) + 8
      const bottom = window.visualViewport?.height ?? window.innerHeight
      const rect = target.getBoundingClientRect()
      if (rect.top < top || rect.bottom > bottom - 8) {
        target.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' })
      }
    })
  }
  const clearQuery = () => {
    setQuery('')
    const target = searchRef.current
    if (!target) return
    const alreadyFocused = document.activeElement === target
    target.focus({ preventScroll: true })
    if (alreadyFocused) keepSearchControlVisible(target)
  }
  const clearFilters = () => {
    setActiveCat('all')
    clearQuery()
  }
  const focusResults = () => {
    const region = resultsRef.current
    if (!region) return
    const target = catalogState === 'ready'
      ? region.querySelector('.vp-card .open[href]:not([aria-disabled="true"])') || region
      : region
    target.focus({ preventScroll: true })
    target.scrollIntoView({ behavior: portalMotionAllowed() ? 'smooth' : 'auto', block: target === region ? 'start' : 'center', inline: 'nearest' })
  }
  const handleSearchKey = (event) => {
    if (event.nativeEvent?.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape' && query) {
      event.preventDefault()
      clearQuery()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      focusResults()
    }
  }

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
    } catch (err) {
      setStateMap((prev) => ({ ...prev, [id]: { status: 'fail', note: err?.message || t('portal.note_retry_fail', 'Không phản hồi') } }))
      return { ok: false, waking: false }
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
      if (type === 'xlsx') await downloadExportFile('portal.xlsx', 'vinacore-portal.xlsx')
      else await downloadExportFile('portal.pdf', 'vinacore-portal.pdf')
    } catch (err) {
      showToast(err?.message || t('portal.export_fail', 'Không thể xuất báo cáo.'))
    } finally {
      setExporting('')
    }
  }

  const showFamily = (cat) => {
    setActiveCat(cat)
    const reduced = !portalMotionAllowed()
    listRef.current?.focus({ preventScroll: true })
    listRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  }

  const followPointer = (event) => {
    if (event.pointerType !== 'mouse' || !portalMotionAllowed()) return
    const { currentTarget: row, clientX, clientY } = event
    if (pointerFrame.current !== null) window.cancelAnimationFrame(pointerFrame.current)
    pointerFrame.current = window.requestAnimationFrame(() => {
      pointerFrame.current = null
      if (!row.isConnected || !portalMotionAllowed()) return
      const rect = row.getBoundingClientRect()
      row.style.setProperty('--vp-x', (clientX - rect.left) + 'px')
      row.style.setProperty('--vp-y', (clientY - rect.top) + 'px')
    })
  }

  return (
    <>
    {authUser && (
      <div className="vp-overview">
      <a href="#vp-directory" className="vp-skip">{t('portal.skip_directory', 'Đến danh mục ứng dụng')}</a>
      {overviewKey ? <Suspense fallback={<div className="vp-wait" role="status">{t('portal.overview_loading', 'Đang tải tổng quan phiên đăng nhập…')}</div>}>
        <GateOverview key={overviewKey} apps={apps} catalogState={catalogState} classifyRecordedHealth={classifyRecordedHealth} isAdmin={authUser.roles?.some((r) => r === 'Admin' || r === 'SuperAdmin')} onPickFamily={showFamily} />
      </Suspense> : <p className="vp-overview-unavailable" role="alert">{t('portal.overview_identity_unknown', 'Không xác định được tài khoản để tải tổng quan phiên đăng nhập.')}</p>}
      </div>
    )}
    <div className="vp-shell" id="vp-directory" tabIndex={-1} ref={listRef}>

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
        {!authUser && <section className="vp-summary">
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
        </section>}

        <div className="vp-toolbar">
          <div className="vp-tabs" role="group" aria-label={t('portal.groups_aria', 'Nhóm ứng dụng')}>
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={c.id === activeCat}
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
              ref={searchRef}
              value={query}
              aria-controls="vp-results"
              aria-describedby="vp-result-status"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleSearchKey}
              onFocus={(event) => keepSearchControlVisible(event.currentTarget)}
              placeholder={t('portal.search_ph', 'Tìm nhanh app, nghiệp vụ, URL...')}
              aria-label={t('portal.search_aria', 'Tìm kiếm ứng dụng')}
            />
            {query && <button type="button" className="vp-clear-query" aria-label={localText('Xóa từ khóa', 'Clear search')} onFocus={(event) => keepSearchControlVisible(event.currentTarget)} onClick={clearQuery}><X size={18} aria-hidden="true" /></button>}
          </div>
        </div>
        <div className="vp-result-bar">
          <p id="vp-result-status" role="status" aria-live="polite" aria-atomic="true">
            {catalogState === 'ready'
              ? localText(`${filteredApps.length} trong ${apps.length} ứng dụng`, `${filteredApps.length} of ${apps.length} apps`)
              : catalogState === 'loading'
                ? localText('Chưa có số lượng xác minh', 'Waiting for verified catalog')
                : localText('Chưa xác minh được danh mục', 'Catalog not verified')}
          </p>
          <div className="vp-result-actions">
            {catalogState === 'ready' && (query || activeCat !== 'all') && <button type="button" className="vp-btn vp-clear-filters" onClick={clearFilters}><X {...IC_SM} />{localText('Xóa bộ lọc', 'Clear filters')}</button>}
            {catalogState === 'ready' && filteredApps.length > 0 && <button type="button" className="vp-btn vp-focus-results" onClick={focusResults}><ArrowUpRight {...IC_SM} />{localText('Đến kết quả', 'Go to results')}</button>}
          </div>
        </div>
        <section className="vp-grid" id="vp-results" ref={resultsRef} tabIndex={-1} aria-labelledby="vp-result-status" aria-busy={catalogState === 'loading'}>
          {catalogState === 'loading' ? (
            <div className="vp-wait" role="status">{t('portal.catalog_loading', 'Đang tải danh mục ứng dụng…')}</div>
          ) : catalogState === 'error' ? (
            <div className="vp-empty" role="alert">
              {t('portal.load_fail', 'Không thể tải danh sách ứng dụng.')}
              <button type="button" className="vp-btn" onClick={() => retryCatalog((n) => n + 1)}><RefreshCw {...IC_SM} />{t('portal.catalog_retry', 'Thử lại')}</button>
            </div>
          ) : filteredApps.length === 0 ? (
            <div className="vp-empty">
              <Search size={22} strokeWidth={1.85} aria-hidden="true" />
              {apps.length === 0 ? t('portal.catalog_empty', localText('Danh mục chưa có ứng dụng.', 'The catalog is empty.')) : t('portal.no_match', 'Không tìm thấy ứng dụng phù hợp.')}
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
                  data-family={a.cat}
                  onPointerMove={followPointer}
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
                      <PortalAppGlyph slug={a.slug} fallback={Object.hasOwn(CAT_ICON, a.cat) ? CAT_ICON[a.cat] : Boxes} />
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
                    ) : st.status === 'edge-only' || (st.status === 'ready' && nativeHealthStatus(st.note) === 'edge-only') ? (
                      <span className="vp-status partial"><span className="dot" />{st.recorded ? t('portal.st_edge_partial_last', 'Lần trước: Vercel phản hồi · Render đang khởi động') : t('portal.st_edge_partial', 'Vercel phản hồi · Render đang khởi động')}</span>
                    ) : st.status === 'ready' ? (
                      <span className="vp-status ready"><span className="dot" />{st.recorded ? (nativeHealthStatus(st.note) === 'fallback' ? t('portal.st_render_last', 'Lần trước: Render phản hồi') : t('portal.st_vercel_last', 'Lần trước: Vercel phản hồi')) : t('portal.st_ready', 'Sẵn sàng')} {Number.isFinite(st.ms) && st.ms >= 0 ? '(' + st.ms + 'ms)' : ''}</span>
                    ) : st.status === 'sleeping' ? (
                      <span className="vp-status partial"><span className="dot" />{t('portal.st_sleeping_last', 'Lần trước: Render đang ngủ')}</span>
                    ) : st.status === 'pending' ? (
                      <span className={st.recorded ? 'vp-status partial' : 'vp-status waking'}><span className="dot" />{t('portal.st_pending', 'Chờ deploy Render')}</span>
                    ) : st.status === 'fail' ? (
                      <span className="vp-status fail"><span className="dot" />{st.recorded ? t('portal.st_http_last', 'Lần trước: lỗi') + ' ' + st.note : t('portal.st_offline', 'Offline')}</span>
                    ) : st.status === 'unknown' ? (
                      <span className="vp-status idle"><span className="dot" />{t('portal.st_unknown_last', 'Chưa rõ kết quả kiểm tra')}</span>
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
                    <a className="vp-btn primary sm open" href={validActiveUrl} aria-disabled={!validActiveUrl} onClick={() => { if (validActiveUrl) showToast(t('portal.launch_requested', 'Yêu cầu mở ứng dụng:') + ' ' + a.name) }} target="_blank" rel="noopener noreferrer">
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
    </>
  )
}
