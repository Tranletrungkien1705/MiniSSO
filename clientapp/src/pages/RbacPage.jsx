import React, { useEffect, useState } from 'react'
import { api } from '../api'
import { Flash, RowDetail, dblRow } from '../components/Ui'

const SCOPE_LABEL = { NONE: 'Không', SELF: 'Chỉ mình', ORG: 'Công ty/Tổ chức', NETWORK: 'Mạng lưới', ALL: 'Toàn hệ thống' }

export default function RbacPage() {
  const [m, setM] = useState(null)
  const [grid, setGrid] = useState({})
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [detail, setDetail] = useState(null)

  useEffect(() => {
    api.rbacMatrix().then(({ data }) => {
      setM(data)
      setGrid(Object.fromEntries(data.grants.map((g) => [`${g.role}|${g.permission}`, g.scope])))
    }).catch((e) => setMsg({ ok: false, text: e.message }))
  }, [])

  const save = async () => {
    setBusy(true)
    try {
      const grants = m.roles.flatMap((role) => m.permissions.map((p) => ({ role, permission: p.key, scope: grid[`${role}|${p.key}`] || 'NONE' })))
      await api.saveRbacMatrix(grants)
      setMsg({ ok: true, text: 'Đã lưu cấu hình phân quyền.' })
    } catch (e) { setMsg({ ok: false, text: e.message }) } finally { setBusy(false) }
  }

  if (!m) return msg ? <Flash msg={msg} /> : <p className="muted">Đang tải…</p>
  return (
    <>
      <div className="toolbar">
        <h1 style={{ margin: 0, flex: 1 }}>Cấu hình Phân quyền</h1>
        <button type="button" className="btn sm" disabled={busy} onClick={save}>{busy ? 'Đang lưu...' : 'Lưu cấu hình'}</button>
      </div>
      <Flash msg={msg} />
      <p className="muted" style={{ fontSize: 13 }}>
        Mỗi ô là phạm vi dữ liệu mà vai trò được thực hiện quyền đó: toàn hệ thống, trong Network, trong công ty/tổ chức hoặc chỉ hồ sơ của mình.
        Admin hệ thống luôn toàn quyền để tránh tự khóa. Hiện phạm vi áp dụng thực tế cho các quyền «Xem».
      </p>
      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Quyền</th>{m.roles.map((r) => <th key={r}>{r}</th>)}</tr></thead>
            <tbody>
              {m.permissions.map((p) => (
                <tr key={p.key} {...dblRow(setDetail, p)}>
                  <td><strong>{p.label}</strong><div className="muted mono" style={{ fontSize: 11 }}>{p.key}</div></td>
                  {m.roles.map((r) => (
                    <td key={r}>
                      <select aria-label={`${r} · ${p.label}`} value={grid[`${r}|${p.key}`] || 'NONE'} onChange={(e) => setGrid({ ...grid, [`${r}|${p.key}`]: e.target.value })}>
                        {m.scopes.map((s) => <option key={s} value={s}>{SCOPE_LABEL[s] || s}</option>)}
                      </select>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <RowDetail title="Chi tiết quyền" item={detail} onClose={() => setDetail(null)} />
    </>
  )
}
