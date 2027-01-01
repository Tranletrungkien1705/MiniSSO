// Authenticated overview: compact session and directory controls on touch screens, with an optional desktop scene.
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, identityApi } from '../api'
import { VinaScene } from '../scene/VinaScene.jsx'

const num = (n) => Number(n).toLocaleString('vi-VN')
const when = (v) => new Date(v).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
const FAMILIES = [['dropship', 'Bán hàng online'], ['auto', 'Ô tô, đại lý'], ['supply', 'Kho vận'], ['finance', 'Hóa đơn & Hợp đồng'], ['crm', 'Chăm sóc khách'], ['infra', 'Hạ tầng'], ['macro', 'Vĩ mô & Cá nhân']]
const validCount = (n) => Number.isSafeInteger(n) && n >= 0
const validDate = (v) => typeof v === 'string' && Number.isFinite(Date.parse(v))
const validMine = (v) => v?.page === 1 && v.pageSize === 50 && Array.isArray(v.items) && v.items.length <= 50 && validCount(v.total) && v.total >= v.items.length &&
  v.items.every((s) => s && typeof s.id === 'string' && s.id.trim() && [s.isActive, s.isExpired, s.isCurrent].every((b) => typeof b === 'boolean') && validDate(s.createdAt) && validDate(s.lastActivityAt)) &&
  new Set(v.items.map((s) => s.id.trim().toLowerCase())).size === v.items.length
const validDash = (v) => validCount(v?.activeSessions) && validCount(v?.securityAlerts24h)

/** One block loads by itself: undefined = loading, null = failed; retries must not disguise a failure as old data. */
function useBlock(get, valid) {
  const [data, setData] = useState()
  const load = useCallback(() => {
    setData(undefined)
    return get().then((r) => setData(valid(r.data) ? r.data : null)).catch(() => setData(null))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [load])
  return [data, load]
}

function useOverviewScene() {
  const read = () => {
    const root = document.documentElement
    const wide = window.matchMedia('(min-width: 961px)').matches
    const motion = wide && !document.hidden && typeof window.WebGL2RenderingContext !== 'undefined' &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
      root.dataset.vm !== 'off' && root.dataset.vcMicro !== 'off' && !root.hasAttribute('data-vm-lite')
    return { wide, motion }
  }
  const [mode, setMode] = useState(read)
  useEffect(() => {
    const viewport = window.matchMedia('(min-width: 961px)')
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setMode((old) => {
      const next = read()
      return old.wide === next.wide && old.motion === next.motion ? old : next
    })
    const observer = new MutationObserver(update)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-vm', 'data-vc-micro', 'data-vm-lite'] })
    viewport.addEventListener('change', update)
    reduced.addEventListener('change', update)
    document.addEventListener('visibilitychange', update)
    return () => { observer.disconnect(); viewport.removeEventListener('change', update); reduced.removeEventListener('change', update); document.removeEventListener('visibilitychange', update) }
  }, [])
  return mode
}

const Wait = ({ label }) => <p className="cg-wait" role="status" aria-live="polite">{label}</p>
const Fail = ({ again, label = 'Không tải được.' }) => <p className="cg-fail" role="alert">{label} <button type="button" className="cg-link" onClick={again}>Thử lại</button></p>

export default function GateOverview({ apps, catalogState, classifyRecordedHealth, isAdmin, onPickFamily }) {
  const [mine, loadMine] = useBlock(() => identityApi.mySessions({ pageSize: 50 }), validMine)
  const [dash, loadDash] = useBlock(() => (isAdmin ? api.dashboard() : Promise.resolve({ data: false })), (v) => isAdmin ? validDash(v) : v === false)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const scene = useOverviewScene()

  const gates = useMemo(() => catalogState === 'ready' ? FAMILIES.map(([cat, label]) => ({ cat, label, value: apps.filter((a) => a.cat === cat).length })).filter((g) => g.value > 0) : [], [apps, catalogState])
  const items = useMemo(() => gates.map((g) => ({ label: g.label, note: num(g.value) + ' ứng dụng' })), [gates])
  const wideCatalog = scene.wide && gates.length > 0
  const showScene = wideCatalog && scene.motion
  const live = (mine?.items || []).filter((s) => s.isActive && !s.isExpired)
  const others = live.filter((s) => !s.isCurrent)
  const partial = !!mine && mine.total > mine.items.length
  const health = { healthy: 0, edgeOnly: 0, failed: 0, unknown: 0 }
  if (catalogState === 'ready') apps.forEach((app) => {
    const key = classifyRecordedHealth(app)
    if (key === 'healthy' || key === 'fallback') health.healthy++
    else if (key === 'edge-only') health.edgeOnly++
    else if (key === 'failed') health.failed++
    else health.unknown++
  })
  const measured = health.healthy + health.edgeOnly + health.failed
  const count = isAdmin ? dash?.activeSessions : mine ? live.length : undefined
  const state = isAdmin ? dash : mine

  // The server pages by last activity, not by created date. When the page is partial, show observed days only.
  const week = useMemo(() => {
    const rows = mine?.items || []
    return Array.from({ length: 7 }, (_, k) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 6 + k); const next = new Date(d); next.setDate(d.getDate() + 1); return { day: d, n: rows.filter((s) => { const t = new Date(s.createdAt); return t >= d && t < next }).length } }).filter((x) => !partial || x.n > 0)
  }, [mine, partial])
  const top = Math.max(1, ...week.map((x) => x.n))

  const close = async (s) => {
    setBusy(s.id); setErr('')
    try { await identityApi.revokeMySession(s.id); loadMine(); if (isAdmin) loadDash() } catch (e) { setErr(e.message) } finally { setBusy('') }
  }

  return (
    <section className="cg" data-dash="tran-man" aria-label="Tổng quan đăng nhập">
      <div className="cg-stage" data-wide-catalog={wideCatalog} data-scene={showScene ? 'on' : 'off'}>
        <div className="cg-lead" data-session-state={state === undefined ? 'loading' : state === null ? 'error' : 'ready'}>
          <h2>{isAdmin ? 'Phiên đang đăng nhập toàn hệ thống' : 'Phiên đang đăng nhập của bạn'}</h2>
          {state === undefined ? <Wait label="Đang tải phiên đăng nhập…" /> : state === null ? <Fail again={isAdmin ? loadDash : loadMine} label="Không tải được phiên đăng nhập." /> : <>
            <div className="cg-count"><strong>{num(count)}</strong><span>phiên đang hoạt động</span></div>
            {!isAdmin && partial && <p className="cg-note">Trong {num(mine.items.length)} phiên đã tải, tổng {num(mine.total)} bản ghi.</p>}
          </>}
          <ul className="cg-metrics">
            {isAdmin && dash && <li className={dash.securityAlerts24h ? 'hot' : undefined}><Link to="/security"><b>{num(dash.securityAlerts24h)}</b>Cảnh báo an ninh 24 giờ</Link></li>}
            {catalogState === 'ready' && apps.length > 0 && <li className={health.failed ? 'cg-health hot' : 'cg-health'}><button type="button" onClick={() => onPickFamily?.('all')}>{measured ? <><b>{num(health.failed)}</b><span>Lỗi HTTP ở lần kiểm tra đã ghi<small>Kết quả xác định: {num(measured)}/{num(apps.length)}{health.unknown > 0 && ' · Chưa rõ: ' + num(health.unknown)}</small>{health.edgeOnly > 0 && <small>Vercel phản hồi, Render đang khởi động: {num(health.edgeOnly)}</small>}</span></> : <span>Chưa có kết quả kiểm tra xác định<small>Chưa rõ: {num(health.unknown)}/{num(apps.length)}</small></span>}</button></li>}
            {mine && <li><Link to="/identity-hub"><b>{num(others.length)}</b><span>Phiên trên thiết bị khác{partial && <small>Trong các bản ghi đã tải</small>}</span></Link></li>}
          </ul>
        </div>

        <div className="cg-families" data-catalog-state={catalogState}>
          <h2>Nhóm ứng dụng</h2>
          {catalogState === 'loading' ? <Wait label="Đang tải nhóm ứng dụng…" /> : catalogState === 'error' ? <p className="cg-fail" role="alert">Không tải được danh mục. <a className="cg-link" href="#vp-directory">Đến danh mục để thử lại</a></p> : !gates.length ? <p className="cg-note">{apps.length ? 'Xem các ứng dụng trong danh mục.' : 'Chưa có ứng dụng trong danh mục.'}</p> : (
            <ul className="cg-family-list">{gates.map((g) => <li key={g.cat}><button type="button" onClick={() => onPickFamily?.(g.cat)}><span>{g.label}</span><b>{num(g.value)}</b></button></li>)}</ul>
          )}
        </div>
        {showScene && <div className="cg-scene-slot">
          <VinaScene load={() => import('../scene/castlegate.js')} data={gates} items={items} onPick={(i) => gates[i] && onPickFamily?.(gates[i].cat)} label="Cổng thành, mỗi ấn khóa một nhóm ứng dụng" />
          <p className="cg-scene-note">Mở nhóm ứng dụng ở danh mục bên cạnh.</p>
        </div>}
      </div>

      <div className="cg-row">
        <section>
          <h2>Thiết bị của bạn</h2>
          {err && <p className="cg-fail" role="alert">{err}</p>}
          {mine === undefined ? <Wait label="Đang tải thiết bị…" /> : mine === null ? <Fail again={loadMine} label="Không tải được thiết bị." /> : !live.length ? <p className="cg-note">{partial ? 'Chưa thấy phiên hoạt động trong các bản ghi đã tải.' : 'Chưa có phiên thiết bị đang hoạt động.'}</p> : (
            <ul className="cg-dev">{live.slice(0, 5).map((s) => (
              <li key={s.id}><strong>{s.deviceOsBrowser || 'Thiết bị chưa xác định'}</strong><span>{s.geoLocation || 'Vị trí chưa xác định'} · {when(s.lastActivityAt)}</span>{s.isCurrent ? <em>Máy này</em> : <button type="button" className="cg-link" disabled={busy === s.id} onClick={() => close(s)}>{busy === s.id ? 'Đang thoát' : 'Thoát máy này'}</button>}</li>
            ))}</ul>
          )}
          {mine && (partial || live.length > 5) && <p className="cg-note">Danh sách hiển thị tối đa 5 phiên hoạt động trong các bản ghi đã tải. <Link className="cg-link" to="/identity-hub">Xem phiên đăng nhập</Link></p>}
        </section>
        <section>
          <h2>Bạn đăng nhập gần đây</h2>
          {mine === undefined ? <Wait label="Đang tải lịch sử…" /> : mine === null ? <Fail again={loadMine} label="Không tải được lịch sử." /> : <>
            {partial && <p className="cg-note">Chỉ thống kê lượt trong các bản ghi đã tải, không phải toàn bộ lịch sử.</p>}
            {week.some((x) => x.n > 0) ? <ol className="cg-week" aria-label="Lượt đăng nhập trong 7 ngày">{week.map((x) => <li key={+x.day}><b>{num(x.n)}</b><i aria-hidden="true" style={{ height: Math.max(2, (x.n / top) * 68) + 'px' }} /><small>{x.day.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })}</small></li>)}</ol> : <p className="cg-note">{partial ? 'Chưa thấy lượt đăng nhập 7 ngày qua trong các bản ghi đã tải.' : 'Không có lượt đăng nhập trong 7 ngày qua.'}</p>}
          </>}
        </section>
      </div>
    </section>
  )
}
