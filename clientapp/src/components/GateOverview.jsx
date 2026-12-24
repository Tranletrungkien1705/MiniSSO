// First view after sign-in: the castle gate (scene/castlegate.js) fills the screen, live sessions and what needs a look sit on the sky beside it.
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, identityApi } from '../api'
import { VinaScene } from '../scene/VinaScene.jsx'

const num = (n) => Number(n || 0).toLocaleString('vi-VN')
const when = (v) => new Date(v).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
const FAMILIES = [['dropship', 'Bán hàng online'], ['auto', 'Ô tô, đại lý'], ['supply', 'Kho vận'], ['finance', 'Hóa đơn & Hợp đồng'], ['crm', 'Chăm sóc khách'], ['infra', 'Hạ tầng'], ['macro', 'Vĩ mô & Cá nhân']]

/** One block loads by itself: undefined = loading, null = failed. */
function useBlock(get) {
  const [data, setData] = useState()
  const load = useCallback(() => get().then((r) => setData(r.data)).catch(() => setData((old) => old ?? null)), []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [load])
  return [data, load]
}
const Wait = () => <div className="cg-wait" role="status" aria-label="Đang tải" />
const Fail = ({ again }) => <p className="cg-fail" role="alert">Không tải được. <button type="button" className="cg-link" onClick={again}>Thử lại</button></p>

export default function GateOverview({ apps, isAdmin, onPickFamily }) {
  const [mine, loadMine] = useBlock(() => identityApi.mySessions({ pageSize: 50 }))
  const [dash, loadDash] = useBlock(() => (isAdmin ? api.dashboard() : Promise.resolve({ data: false })))
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')

  const gates = useMemo(() => (apps || []).length ? FAMILIES.map(([cat, label]) => ({ cat, label, value: apps.filter((a) => a.cat === cat).length })).filter((g) => g.value) : [], [apps])
  const items = useMemo(() => gates.map((g) => ({ label: g.label, note: `${num(g.value)} ứng dụng` })), [gates])
  const live = (mine?.items || []).filter((s) => s.isActive && !s.isExpired)
  const others = live.filter((s) => !s.isCurrent)
  const down = (apps || []).filter((a) => a.lastHealthStatus && !/^(healthy|fallbackrender|ok$|ổn định|chờ deploy)/i.test(String(a.lastHealthStatus).trim())).length
  const count = isAdmin ? dash?.activeSessions : mine && live.length
  const state = isAdmin ? dash : mine

  // Sign-ins of the last seven days. The list holds 50 rows, so days older than its last row are left out instead of shown as zero.
  const week = useMemo(() => {
    const rows = mine?.items || []
    const full = mine && mine.total > rows.length ? Math.min(...rows.map((s) => +new Date(s.createdAt))) : 0
    return Array.from({ length: 7 }, (_, k) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 6 + k); const next = new Date(d); next.setDate(d.getDate() + 1); return { day: d, n: rows.filter((s) => { const t = new Date(s.createdAt); return t >= d && t < next }).length, known: +d >= full } }).filter((x) => x.known)
  }, [mine])
  const top = Math.max(1, ...week.map((x) => x.n))

  const close = async (s) => {
    setBusy(s.id); setErr('')
    try { await identityApi.revokeMySession(s.id); loadMine(); if (isAdmin) loadDash() } catch (e) { setErr(e.message) } finally { setBusy('') }
  }

  return (
    <section className="cg" data-dash="tran-man" aria-label="Tổng quan đăng nhập">
      <div className="cg-stage">
        <VinaScene load={() => import('../scene/castlegate.js')} data={gates} items={items} onPick={(i) => gates[i] && onPickFamily?.(gates[i].cat)} label="Cổng thành, mỗi ấn khóa một nhóm ứng dụng" />
        <div className="cg-lead">
          {state === undefined ? <Wait /> : state === null ? <><h1>phiên đang đăng nhập</h1><Fail again={isAdmin ? loadDash : loadMine} /></> : <h1><strong>{num(count)}</strong>phiên đang đăng nhập{isAdmin ? '' : ' của bạn'}</h1>}
          <ul>
            {isAdmin && dash && <li className={dash.securityAlerts24h ? 'hot' : undefined}><Link to="/security"><b>{num(dash.securityAlerts24h)}</b>cảnh báo an ninh trong 24 giờ</Link></li>}
            {apps?.length > 0 && <li className={down ? 'hot' : undefined}><button type="button" onClick={() => onPickFamily?.('all')}><b>{num(down)}</b>ứng dụng không phản hồi</button></li>}
            {mine && <li><Link to="/identity-hub"><b>{num(others.length)}</b>thiết bị khác của bạn</Link></li>}
          </ul>
        </div>
      </div>

      <div className="cg-row">
        <section>
          <h2>Thiết bị của bạn</h2>
          {err && <p className="cg-fail" role="alert">{err}</p>}
          {mine === undefined ? <Wait /> : mine === null ? <Fail again={loadMine} /> : !live.length ? <p className="cg-note">Chưa có thiết bị nào.</p> : (
            <ul className="cg-dev">{live.slice(0, 5).map((s) => (
              <li key={s.id}><strong>{s.deviceOsBrowser}</strong><span>{s.geoLocation} · {when(s.lastActivityAt)}</span>{s.isCurrent ? <em>Máy này</em> : <button type="button" className="cg-link" disabled={busy === s.id} onClick={() => close(s)}>{busy === s.id ? 'Đang thoát' : 'Thoát máy này'}</button>}</li>
            ))}</ul>
          )}
        </section>
        <section>
          <h2>Bạn đăng nhập gần đây</h2>
          {mine === undefined ? <Wait /> : mine === null ? <Fail again={loadMine} /> : (
            <ol className="cg-week">{week.map((x) => <li key={+x.day}><b>{num(x.n)}</b><i style={{ height: `${Math.max(2, (x.n / top) * 100)}px` }} /><small>{x.day.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })}</small></li>)}</ol>
          )}
        </section>
      </div>
    </section>
  )
}
