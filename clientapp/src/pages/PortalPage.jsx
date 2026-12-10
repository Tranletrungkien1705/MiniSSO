import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, downloadExportFile } from '../api'
import { VinaWorkflowMap } from '../vinacore-ui'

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
  background: #ffffff;
  color: #0f172a;
  border-radius: 14px;
  border: 1px solid #e2e8f0;
  overflow: hidden;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
}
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
  .vp-search { width: 100%; font-size: 16px; }
  .vp-tabs { max-width: 100%; overflow-x: auto; flex-wrap: nowrap; padding-bottom: 4px; }
  .vp-tab { flex: 0 0 auto; }
  .vp-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
}
@media (max-width: 480px) {
  .vp-summary { grid-template-columns: 1fr; }
}
.vp-card {
  background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px;
  display: flex; flex-direction: column; gap: 10px; transition: border-color .15s, box-shadow .15s;
}
.vp-card:hover { border-color: #00703c; box-shadow: 0 6px 18px rgba(0, 112, 60, 0.08); }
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
  const navigate = useNavigate()
  const [apps, setApps] = useState([])
  const [activeCat, setActiveCat] = useState('all')
  const [query, setQuery] = useState('')
  const [stateMap, setStateMap] = useState({})
  const [ssoStatus, setSsoStatus] = useState({
    text: 'Chưa kiểm tra',
    color: '#f8fafc',
    sub: 'Chữ ký số & kết nối an toàn'
  })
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
    document.title = 'VinaCore Cloud — Cổng Dịch vụ Doanh nghiệp Tập trung'
    api.portalApps()
      .then((r) => {
        const list = r.data || []
        setApps(list)
        const initial = {}
        list.forEach((a) => {
          if (a.lastHealthStatus) {
            const isPending = a.lastHealthStatus === 'Chờ deploy Render' || a.slug === 'miniveloca' || a.slug === 'minihcc' || a.slug === 'minidevhub'
            initial[a.id] = {
              status: a.lastHealthStatus === 'ổn định' ? 'ready' : (isPending ? 'pending' : 'fail'),
              ms: a.lastLatencyMs,
              note: isPending ? 'Chờ deploy Render' : a.lastHealthStatus
            }
          }
        })
        setStateMap(initial)
      })
      .catch((e) => showToast(e.message || 'Không thể tải danh sách ứng dụng.'))
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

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
    setStateMap((prev) => ({ ...prev, [id]: { status: 'waking', note: 'Đang ping qua Cloudflare Edge...' } }))
    try {
      const r = await api.pingPortalApp(id)
      const ok = Boolean(r.data?.ok)
      const pending = r.data?.pendingDeploy || r.data?.status === 'Chờ deploy Render'
      const waking = !ok && !pending && (r.data?.waking || r.data?.sleeping || String(r.data?.status || '').includes('Đang'))
      setStateMap((prev) => ({
        ...prev,
        [id]: {
          status: ok ? 'ready' : (waking ? 'waking' : (pending ? 'pending' : 'fail')),
          ms: r.data?.ms,
          note: r.data?.status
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
                note: ok2 ? 'ổn định' : (stillWaking ? 'Đang khởi động (bấm Kiểm tra lại)' : r2.data?.status)
              }
            }))
          } catch {}
        }, 14000)
      }
      return { ok, waking }
    } catch {
      setStateMap((prev) => ({ ...prev, [id]: { status: 'pending', note: 'Đang đánh thức qua Cloudflare...' } }))
      return { ok: false, waking: true }
    }
  }

  const wakeAll = async () => {
    if (!apps.length) return
    const pendingSlugs = new Set(['miniveloca', 'minihcc', 'minidevhub'])
    // Immediately clear stale status badges before probing
    const resetMap = {}
    apps.forEach((a) => {
      resetMap[a.id] = pendingSlugs.has(a.slug)
        ? { status: 'pending', note: 'Chờ deploy Render' }
        : { status: 'idle', note: 'Đang chờ Cloudflare Edge ping...' }
    })
    setStateMap(resetMap)

    const liveApps = apps.filter((a) => !pendingSlugs.has(a.slug))
    showToast(`MiniSSO → Cloudflare Edge → kiểm tra & đánh thức ${liveApps.length} container Render...`)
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
      showToast(`Đợt 1: ${okCount}/${liveApps.length} sẵn sàng · Cloudflare đang đánh thức ${wakingIds.length} container ngủ, tự kiểm tra lại sau 15s...`)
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
              [id]: { status: 'pending', ms: prev[id]?.ms, note: 'Đang khởi động (Render Free)' }
            }))
          }
          await new Promise((r) => setTimeout(r, 150))
        }
      })
      await Promise.all(recheckWorkers)
    }

    showToast(`Hoàn tất kiểm tra qua Cloudflare Edge: ${okCount}/${liveApps.length} dịch vụ live phản hồi Healthy (3 app mới chờ deploy Render).`)
  }

  const checkSso = async () => {
    setSsoStatus({ text: 'Đang kiểm tra...', color: '#f59e0b', sub: 'Đang gọi /.well-known/openid-configuration' })
    try {
      const res = await fetch('/.well-known/openid-configuration', { cache: 'no-store' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const doc = await res.json()
      setSsoStatus({
        text: 'Kết nối an toàn',
        color: '#10b981',
        sub: `Địa chỉ: ${doc.issuer}`
      })
      showToast('MiniSSO hoạt động tốt!')
    } catch (e) {
      setSsoStatus({ text: 'Lỗi kết nối', color: '#ef4444', sub: String(e?.message || e) })
    }
  }

  const handleExport = async (type) => {
    if (exporting) return
    setExporting(type)
    try {
      if (type === 'xlsx') await downloadExportFile('portal.xlsx', 'vinacore-portal-39-apps.xlsx')
      else await downloadExportFile('portal.pdf', 'vinacore-portal-39-apps.pdf')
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
          <Link className="vp-btn ok" to="/org-chart">🗂️ Sơ đồ Tổ chức</Link>
          <Link className="vp-btn ok" to="/customer">Trung tâm Khách hàng ↗</Link>
          <button type="button" className="vp-btn primary" onClick={wakeAll}>Kiểm tra toàn hệ thống</button>
          <button type="button" className="vp-btn" onClick={checkSso}>Kiểm tra MiniSSO</button>
          <button type="button" className="vp-btn teal" disabled={!!exporting} onClick={() => handleExport('xlsx')}>
            {exporting === 'xlsx' ? 'Đang xuất...' : 'Xuất Excel (.xlsx)'}
          </button>
          <button type="button" className="vp-btn sky" disabled={!!exporting} onClick={() => handleExport('pdf')}>
            {exporting === 'pdf' ? 'Đang tạo...' : 'In / Tải PDF'}
          </button>
          {!authUser && <Link className="vp-btn" to="/login">Đăng nhập</Link>}
        </div>
      </header>

      <div className="vp-body">
        <section className="vp-summary">
          <div className="vp-kpi">
            <div className="label">Tổng số dịch vụ</div>
            <div className="val">{apps.length}</div>
            <div className="sub">100% React SPA + MiniSSO</div>
          </div>
          <div className="vp-kpi">
            <div className="label">Đang sẵn sàng</div>
            <div className="val" style={{ color: '#10b981' }}>{readyCount}</div>
            <div className="sub">HTTP 2xx từ backend health check</div>
          </div>
          <div className="vp-kpi">
            <div className="label">Đang kiểm tra</div>
            <div className="val" style={{ color: '#f59e0b' }}>{wakingCount}</div>
            <div className="sub">Đồng bộ trạng thái dịch vụ</div>
          </div>
          <div className="vp-kpi">
            <div className="label">Đăng nhập tập trung</div>
            <div className="val" style={{ fontSize: 16, marginTop: 8, color: ssoStatus.color }}>{ssoStatus.text}</div>
            <div className="sub">{ssoStatus.sub}</div>
          </div>
        </section>

        <div className="vp-tip">
          <strong>Hướng dẫn vận hành:</strong> Cổng <strong>DropshipOpsVN (Public)</strong> (<code>https://dropshipopsvn.onrender.com</code>) mở một chiều cho nghiệp vụ Dropshipping TQ → VN và <strong>không trỏ ngược</strong> về Portal nội bộ. Thông tin đăng nhập nhạy cảm đã được gỡ bỏ khỏi giao diện công khai để đảm bảo an toàn hệ thống.
        </div>

        <VinaWorkflowMap
          compact
          title="Luồng Định danh Doanh nghiệp & Cổng 39 Ứng dụng VinaCore (8 Bước)"
          subtitle="Theo dõi luồng từ Sơ đồ Tổ chức → Mạng lưới & Công ty → Người dùng → Bảo mật 2 lớp → Cổng 39 Ứng dụng → Bảo mật Phiên → Bản quyền → Giám sát kết nối."
          activeStepId={activeWfStep}
          steps={[
            { id: 'sso-b0-org', stepNo: 1, phase: 'input', title: 'Sơ đồ Tổ chức & Đa Mạng lưới', subtitle: 'Dựng cây tổ chức & phân quyền', role: 'Quản trị', countLabel: 'đơn vị', route: '/org-chart' },
            { id: 'sso-b1-clients', stepNo: 2, phase: 'input', title: 'Mạng lưới & Công ty', subtitle: 'Ứng dụng kết nối', role: 'Quản trị', countLabel: 'ứng dụng', route: '/clients' },
            { id: 'sso-b2-users', stepNo: 3, phase: 'input', title: 'Người dùng & Đồng thuận NĐ 13/2023', subtitle: 'Quản lý danh bạ & đồng thuận 2 mức v2026.1', role: 'HR/Admin', countLabel: 'NĐ 13', route: '/users' },
            { id: 'sso-b3-mfa', stepNo: 4, phase: 'process', title: 'Xác thực SSO, Bảo mật 2 lớp & Khóa truy cập', subtitle: 'Bảo vệ tài khoản bằng mã xác thực & khóa truy cập', role: 'Người dùng', countLabel: '2 lớp', route: '/identity-hub' },
            { id: 'sso-b4-portal', stepNo: 5, phase: 'process', title: 'Cổng Truy cập 39 Ứng dụng VinaCore', subtitle: 'Điều hướng một cửa toàn bộ hệ sinh thái', role: 'Tất cả', count: apps.length || 39, countLabel: 'ứng dụng', status: 'ok', route: '/portal' },
            { id: 'sso-b5-security', stepNo: 6, phase: 'approve', title: 'Giám sát Phiên, Thu hồi quyền & Bảo mật', subtitle: 'Theo dõi phiên sống & thu hồi quyền tức thì', role: 'Bảo mật', countLabel: 'Nhật ký', route: '/security' },
            { id: 'sso-b6-licenses', stepNo: 7, phase: 'finance', phaseLabel: '4. Bản quyền sử dụng', title: 'Quản lý Bản quyền sử dụng & Hạn mức người dùng', subtitle: 'Kiểm soát bản quyền & vượt hạn mức người dùng', role: 'Kinh doanh', countLabel: 'bản quyền', route: '/licenses' },
            { id: 'sso-b7-oidc', stepNo: 8, phase: 'done', title: 'Báo cáo & Giám sát kết nối', subtitle: 'Kiểm tra kết nối ứng dụng & xuất báo cáo kiểm toán', role: 'Quản lý', count: readyCount, countLabel: 'ổn định', status: 'ok', route: '/oidc' }
          ]}
          onSelectStep={(step) => {
            setActiveWfStep(step.id)
            if (step?.route && step.route !== '/portal') navigate(step.route)
          }}
        />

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
                  className={`vp-card ${a.slug === 'dropshipopsvn' ? 'highlight' : ''}`}
                  data-app={a.slug}
                >
                  <div className="vp-card-top">
                    <div className="vp-app-name">
                      <span>{a.name}</span>
                      <span className="vp-cat-tag">{a.catLabel}</span>
                      {(a.description?.includes('[Sắp triển khai') || a.description?.includes('[Nội bộ / Sẵn sàng GitHub]')) && (
                        <span className="vp-cat-tag" style={{ background: 'rgba(245, 158, 11, 0.2)', color: '#fcd34d' }}>
                          Sẵn sàng GitHub / Nội bộ
                        </span>
                      )}
                    </div>
                    {st.status === 'waking' ? (
                      <span className="vp-status waking"><span className="dot" />Đang kiểm tra...</span>
                    ) : st.status === 'ready' ? (
                      <span className="vp-status ready"><span className="dot" />Sẵn sàng ({st.ms ?? 0}ms)</span>
                    ) : st.status === 'pending' ? (
                      <span className="vp-status waking"><span className="dot" />{st.note || 'Chờ deploy Render'}</span>
                    ) : st.status === 'fail' ? (
                      <span className="vp-status fail"><span className="dot" />{st.note || 'Offline'}</span>
                    ) : (
                      <span className="vp-status idle"><span className="dot" />Chưa kiểm tra</span>
                    )}
                  </div>

                  <div className="vp-desc">{a.description}</div>
                  <div className="vp-url-line" title={a.url}>{a.url}</div>
                  <div className="vp-card-actions">
                    <button type="button" className="vp-btn sm" onClick={() => wakeApp(a.id)}>Kiểm tra</button>
                    {authUser?.roles?.includes('Admin') && (
                      <button
                        type="button"
                        className="vp-btn sm"
                        onClick={async () => {
                          const nextUrl = window.prompt(`Cập nhật URL mới trong DB cho ${a.name}:`, a.url)
                          if (!nextUrl || nextUrl.trim() === a.url) return
                          try {
                            const res = await api.updatePortalApp(a.id, { url: nextUrl.trim() })
                            setApps((prev) => prev.map((x) => (x.id === a.id ? { ...x, url: res.data.url } : x)))
                            try { window.sessionStorage.removeItem('vc_rail_db_urls_v1') } catch {}
                            showToast(`Đã lưu URL mới vào DB cho ${a.name}.`)
                          } catch (err) {
                            showToast(err.message || 'Không thể cập nhật URL.')
                          }
                        }}
                      >
                        Sửa URL
                      </button>
                    )}
                    <a className="vp-btn primary sm open" href={/^https:\/\//i.test(String(a.url || '').trim()) ? a.url.trim() : undefined} aria-disabled={!/^https:\/\//i.test(String(a.url || '').trim())} target="_blank" rel="noopener noreferrer">
                      Mở ứng dụng ↗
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
