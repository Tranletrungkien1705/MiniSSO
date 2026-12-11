import React, { useEffect, useState } from 'react'
import { ShieldCheck, Save, Users, KeyRound, Info } from 'lucide-react'
import { api } from '../api'
import { Flash, RowDetail, dblRow } from '../components/Ui'
import { useVinaI18n } from '../vinacore-ui/index.js'

const BADGE_BOX = { width: 40, height: 40, borderRadius: 10, background: '#e6f4ec', color: '#00703c', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 auto' }
const KPI_GRID = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, margin: '4px 0 16px' }
const KPI_CARD = { background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: '14px 16px', display: 'flex', gap: 12, alignItems: 'center' }

function Kpi({ icon, label, value }) {
  return (
    <div style={KPI_CARD}>
      <span style={{ ...BADGE_BOX, width: 36, height: 36 }}>{icon}</span>
      <div>
        <div className="muted" style={{ fontSize: 12 }}>{label}</div>
        <div style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2 }}>{value}</div>
      </div>
    </div>
  )
}

export default function RbacPage() {
  const { t } = useVinaI18n()
  const [m, setM] = useState(null)
  const [grid, setGrid] = useState({})
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [detail, setDetail] = useState(null)

  const scopeLabel = (s) => ({
    NONE: t('rbac.scope_none', 'Không'),
    SELF: t('rbac.scope_self', 'Chỉ mình'),
    ORG: t('rbac.scope_org', 'Công ty/Tổ chức'),
    NETWORK: t('rbac.scope_network', 'Mạng lưới'),
    ALL: t('rbac.scope_all', 'Toàn hệ thống')
  }[s] || s)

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
      setMsg({ ok: true, text: t('rbac.msg_saved', 'Đã lưu cấu hình phân quyền.') })
    } catch (e) { setMsg({ ok: false, text: e.message }) } finally { setBusy(false) }
  }

  if (!m) return msg ? <Flash msg={msg} /> : <p className="muted">{t('rbac.loading', 'Đang tải…')}</p>
  return (
    <>
      <div className="toolbar" style={{ alignItems: 'center', gap: 12 }}>
        <span style={BADGE_BOX}><ShieldCheck size={22} strokeWidth={2} aria-hidden="true" /></span>
        <div style={{ flex: 1 }}>
          <h1 style={{ margin: 0 }}>{t('rbac.title', 'Cấu hình Phân quyền')}</h1>
          <div className="muted" style={{ fontSize: 13 }}>{t('rbac.subtitle', 'Ma trận vai trò – quyền – phạm vi dữ liệu')}</div>
        </div>
        <button type="button" className="btn sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }} disabled={busy} onClick={save}>
          <Save size={14} aria-hidden="true" />{busy ? t('rbac.saving', 'Đang lưu...') : t('rbac.save', 'Lưu cấu hình')}
        </button>
      </div>
      <Flash msg={msg} />

      <div style={KPI_GRID}>
        <Kpi icon={<Users size={16} aria-hidden="true" />} label={t('rbac.kpi_roles', 'Vai trò')} value={m.roles.length} />
        <Kpi icon={<KeyRound size={16} aria-hidden="true" />} label={t('rbac.kpi_permissions', 'Quyền')} value={m.permissions.length} />
        <Kpi icon={<ShieldCheck size={16} aria-hidden="true" />} label={t('rbac.kpi_scopes', 'Phạm vi dữ liệu')} value={m.scopes.length} />
      </div>

      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: '#f0f9ff', border: '1px solid #bae6fd', color: '#0c4a6e', borderRadius: 10, padding: '10px 14px', marginBottom: 14, fontSize: 13 }}>
        <Info size={16} aria-hidden="true" style={{ flex: '0 0 auto', marginTop: 2 }} />
        <span>
          {t('rbac.help', 'Mỗi ô là phạm vi dữ liệu mà vai trò được thực hiện quyền đó: toàn hệ thống, trong Network, trong công ty/tổ chức hoặc chỉ hồ sơ của mình. Admin hệ thống luôn toàn quyền để tránh tự khóa. Hiện phạm vi áp dụng thực tế cho các quyền «Xem».')}
        </span>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table>
            <thead><tr><th>{t('rbac.col_permission', 'Quyền')}</th>{m.roles.map((r) => <th key={r}>{r}</th>)}</tr></thead>
            <tbody>
              {m.permissions.map((p) => (
                <tr key={p.key} {...dblRow(setDetail, p)}>
                  <td><strong>{p.label}</strong><div className="muted mono" style={{ fontSize: 11 }}>{p.key}</div></td>
                  {m.roles.map((r) => (
                    <td key={r}>
                      <select aria-label={`${r} · ${p.label}`} value={grid[`${r}|${p.key}`] || 'NONE'} onChange={(e) => setGrid({ ...grid, [`${r}|${p.key}`]: e.target.value })}>
                        {m.scopes.map((s) => <option key={s} value={s}>{scopeLabel(s)}</option>)}
                      </select>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <RowDetail title={t('rbac.detail', 'Chi tiết quyền')} item={detail} onClose={() => setDetail(null)} />
    </>
  )
}
