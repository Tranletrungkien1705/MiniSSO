import React, { useEffect, useState } from 'react'
import { api } from '../api'
import { Flash } from '../components/Ui'
import { useVinaI18n } from '../vinacore-ui'

export default function SystemConfigPage() {
  const { t, languages, refreshI18n } = useVinaI18n()
  const [tab, setTab] = useState('i18n')
  const [msg, setMsg] = useState(null)

  // Tab 1: i18n
  const [entries, setEntries] = useState([])
  const [langFilter, setLangFilter] = useState('')
  const [qFilter, setQFilter] = useState('')
  const [newLangCode, setNewLangCode] = useState('')
  const [i18nForm, setI18nForm] = useState({ langCode: 'vi', namespace: 'common', key: '', value: '' })

  // Tab 2: SystemSettings
  const [settings, setSettings] = useState([])
  const [settingForm, setSettingForm] = useState({ groupCode: 'branding', settingKey: '', settingValue: '', description: '', isPublic: true })

  // Tab 3: SystemNotifications
  const [notifs, setNotifs] = useState([])
  const [notifForm, setNotifForm] = useState({ title: '', body: '', level: 'info', href: '/portal', targetApps: '*', isActive: true })

  const loadI18n = async () => {
    try {
      const r = await api.i18nEntries({ lang: langFilter, q: qFilter })
      setEntries(r.data || [])
    } catch (e) { setMsg({ ok: false, text: e.message }) }
  }

  const loadSettings = async () => {
    try {
      const r = await api.systemSettings()
      setSettings(r.data || [])
    } catch (e) { setMsg({ ok: false, text: e.message }) }
  }

  const loadNotifs = async () => {
    try {
      const r = await api.systemNotifications(true)
      setNotifs(r.data || [])
    } catch (e) { setMsg({ ok: false, text: e.message }) }
  }

  useEffect(() => {
    if (tab === 'i18n') loadI18n()
    else if (tab === 'config') loadSettings()
    else if (tab === 'notifs') loadNotifs()
  }, [tab, langFilter])

  const addNewLanguage = async (e) => {
    e.preventDefault()
    const code = newLangCode.trim().toLowerCase()
    if (!/^[a-z]{2,8}(-[a-z]{2,4})?$/.test(code)) {
      setMsg({ ok: false, text: 'Mã ngôn ngữ không hợp lệ (vd: zh, ja, ko, fr, th).' })
      return
    }
    try {
      const merged = Array.from(new Set([...(languages || ['vi', 'en']), code])).join(',')
      await api.upsertSystemSetting({ groupCode: 'i18n', settingKey: 'i18n.supported_langs', settingValue: merged, description: 'Danh sách mã ngôn ngữ đang bật', isPublic: true })
      setNewLangCode('')
      setI18nForm((f) => ({ ...f, langCode: code }))
      setMsg({ ok: true, text: `Đã thêm ngôn ngữ mới [${code.toUpperCase()}] vào hệ thống.` })
      await refreshI18n()
    } catch (err) { setMsg({ ok: false, text: err.message }) }
  }

  const saveI18n = async (e) => {
    e.preventDefault()
    try {
      await api.upsertI18nEntry(i18nForm)
      setMsg({ ok: true, text: `Đã lưu bản dịch [${i18nForm.langCode}] ${i18nForm.key} vào DB.` })
      setI18nForm({ langCode: i18nForm.langCode, namespace: i18nForm.namespace, key: '', value: '' })
      await loadI18n()
      await refreshI18n()
    } catch (err) { setMsg({ ok: false, text: err.message }) }
  }

  const removeI18n = async (id) => {
    if (!window.confirm('Xóa bản dịch này khỏi DB?')) return
    try {
      await api.deleteI18nEntry(id)
      await loadI18n()
      await refreshI18n()
    } catch (err) { setMsg({ ok: false, text: err.message }) }
  }

  const saveSetting = async (e) => {
    e.preventDefault()
    try {
      await api.upsertSystemSetting(settingForm)
      setMsg({ ok: true, text: `Đã lưu cấu hình ${settingForm.settingKey} vào DB.` })
      setSettingForm({ groupCode: 'branding', settingKey: '', settingValue: '', description: '', isPublic: true })
      await loadSettings()
      await refreshI18n()
    } catch (err) { setMsg({ ok: false, text: err.message }) }
  }

  const saveNotif = async (e) => {
    e.preventDefault()
    try {
      await api.createSystemNotification(notifForm)
      setMsg({ ok: true, text: 'Đã phát thông báo toàn hệ thống (39 App).' })
      setNotifForm({ title: '', body: '', level: 'info', href: '/portal', targetApps: '*', isActive: true })
      await loadNotifs()
    } catch (err) { setMsg({ ok: false, text: err.message }) }
  }

  const toggleNotif = async (n) => {
    try {
      await api.updateSystemNotification(n.id, { title: n.title, body: n.body, level: n.level, href: n.href, targetApps: n.targetApps, isActive: !n.isActive })
      await loadNotifs()
    } catch (err) { setMsg({ ok: false, text: err.message }) }
  }

  const removeNotif = async (id) => {
    if (!window.confirm('Xóa thông báo này?')) return
    try {
      await api.deleteSystemNotification(id)
      await loadNotifs()
    } catch (err) { setMsg({ ok: false, text: err.message }) }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="card">
        <h2 style={{ margin: '0 0 6px' }}>{t('settings.title', 'Quản trị Cấu hình Tập trung & Đa ngôn ngữ (DB)')}</h2>
        <p className="muted" style={{ margin: '0 0 14px' }}>
          {t('settings.subtitle', 'Quản lý từ điển VI/EN, thương hiệu, URL hệ thống và thông báo đẩy tới toàn bộ 39 ứng dụng mà không cần sửa code.')}
        </p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className={`btn ${tab === 'i18n' ? '' : 'ghost'}`} onClick={() => setTab('i18n')}>
            🌐 {t('settings.tab_i18n', 'Từ điển Đa ngôn ngữ (VI / EN)')}
          </button>
          <button type="button" className={`btn ${tab === 'config' ? '' : 'ghost'}`} onClick={() => setTab('config')}>
            ⚙️ {t('settings.tab_config', 'Cấu hình Hệ thống & Thương hiệu')}
          </button>
          <button type="button" className={`btn ${tab === 'notifs' ? '' : 'ghost'}`} onClick={() => setTab('notifs')}>
            🔔 {t('settings.tab_notifs', 'Thông báo Toàn Hệ thống (39 App)')}
          </button>
        </div>
      </div>

      {msg && <Flash msg={msg} />}

      {tab === 'i18n' && (
        <div className="card">
          <form onSubmit={addNewLanguage} className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 12, paddingBottom: 12, borderBottom: '1px solid #e2e8f0', alignItems: 'center' }}>
            <strong>Ngôn ngữ đang bật ({(languages || ['vi', 'en']).length}):</strong>
            {(languages || ['vi', 'en']).map((c) => <span key={c} className="pill">{c.toUpperCase()}</span>)}
            <input value={newLangCode} onChange={(e) => setNewLangCode(e.target.value)} placeholder="Thêm mã (vd: zh, ja, ko, fr)" style={{ width: 190 }} />
            <button type="submit" className="btn sm">+ Thêm ngôn ngữ</button>
          </form>

          <form onSubmit={saveI18n} className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            <select value={i18nForm.langCode} onChange={(e) => setI18nForm({ ...i18nForm, langCode: e.target.value })} style={{ width: 95 }}>
              {(languages || ['vi', 'en']).map((c) => <option key={c} value={c}>{c.toUpperCase()}</option>)}
            </select>
            <input value={i18nForm.namespace} onChange={(e) => setI18nForm({ ...i18nForm, namespace: e.target.value })} placeholder="Namespace (menu/common/invoice)" style={{ width: 180 }} />
            <input value={i18nForm.key} onChange={(e) => setI18nForm({ ...i18nForm, key: e.target.value })} placeholder="Key (vd: invoice.title)" style={{ width: 200 }} required />
            <input value={i18nForm.value} onChange={(e) => setI18nForm({ ...i18nForm, value: e.target.value })} placeholder="Nội dung hiển thị..." style={{ flex: 1, minWidth: 220 }} required />
            <button type="submit" className="btn">{t('common.save', 'Lưu thay đổi')}</button>
          </form>

          <div className="row" style={{ gap: 8, marginBottom: 10 }}>
            <select value={langFilter} onChange={(e) => setLangFilter(e.target.value)} style={{ width: 150 }}>
              <option value="">Tất cả ngôn ngữ</option>
              {(languages || ['vi', 'en']).map((c) => <option key={c} value={c}>{c.toUpperCase()}</option>)}
            </select>
            <input value={qFilter} onChange={(e) => setQFilter(e.target.value)} placeholder={t('common.search', 'Tìm kiếm...')} style={{ flex: 1 }} />
            <button type="button" className="btn ghost" onClick={loadI18n}>Lọc</button>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Lang</th>
                  <th>Nhóm</th>
                  <th>Khóa (Key)</th>
                  <th>Giá trị hiển thị</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((row) => (
                  <tr key={row.id}>
                    <td><span className="pill">{row.langCode.toUpperCase()}</span></td>
                    <td>{row.namespace}</td>
                    <td><code>{row.key}</code></td>
                    <td>{row.value}</td>
                    <td>
                      <button type="button" className="btn sm ghost" onClick={() => setI18nForm({ langCode: row.langCode, namespace: row.namespace, key: row.key, value: row.value })}>Sửa</button>{' '}
                      <button type="button" className="btn sm gray" onClick={() => removeI18n(row.id)}>Xóa</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'config' && (
        <div className="card">
          <form onSubmit={saveSetting} className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            <select value={settingForm.groupCode} onChange={(e) => setSettingForm({ ...settingForm, groupCode: e.target.value })} style={{ width: 130 }}>
              <option value="branding">branding</option>
              <option value="urls">urls</option>
              <option value="i18n">i18n</option>
              <option value="consent">consent</option>
              <option value="security">security</option>
            </select>
            <input value={settingForm.settingKey} onChange={(e) => setSettingForm({ ...settingForm, settingKey: e.target.value })} placeholder="Key (vd: branding.company_name)" style={{ width: 220 }} required />
            <input value={settingForm.settingValue} onChange={(e) => setSettingForm({ ...settingForm, settingValue: e.target.value })} placeholder="Giá trị..." style={{ flex: 1, minWidth: 220 }} required />
            <input value={settingForm.description} onChange={(e) => setSettingForm({ ...settingForm, description: e.target.value })} placeholder="Mô tả..." style={{ width: 220 }} />
            <button type="submit" className="btn">{t('common.save', 'Lưu thay đổi')}</button>
          </form>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Nhóm</th>
                  <th>Khóa cấu hình</th>
                  <th>Giá trị hiện tại</th>
                  <th>Mô tả</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {settings.map((s) => (
                  <tr key={s.id}>
                    <td><span className="pill">{s.groupCode}</span></td>
                    <td><code>{s.settingKey}</code></td>
                    <td style={{ maxWidth: 340, wordBreak: 'break-word' }}>{s.settingValue}</td>
                    <td>{s.description}</td>
                    <td>
                      <button type="button" className="btn sm ghost" onClick={() => setSettingForm({ groupCode: s.groupCode, settingKey: s.settingKey, settingValue: s.settingValue, description: s.description || '', isPublic: s.isPublic })}>
                        Sửa
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'notifs' && (
        <div className="card">
          <form onSubmit={saveNotif} className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            <select value={notifForm.level} onChange={(e) => setNotifForm({ ...notifForm, level: e.target.value })} style={{ width: 110 }}>
              <option value="info">Info</option>
              <option value="ok">OK</option>
              <option value="warn">Cảnh báo</option>
              <option value="critical">Khẩn cấp</option>
            </select>
            <input value={notifForm.title} onChange={(e) => setNotifForm({ ...notifForm, title: e.target.value })} placeholder="Tiêu đề thông báo..." style={{ width: 240 }} required />
            <input value={notifForm.body} onChange={(e) => setNotifForm({ ...notifForm, body: e.target.value })} placeholder="Nội dung chi tiết..." style={{ flex: 1, minWidth: 240 }} required />
            <input value={notifForm.href} onChange={(e) => setNotifForm({ ...notifForm, href: e.target.value })} placeholder="Link đích (vd: /portal)" style={{ width: 160 }} />
            <button type="submit" className="btn">Phát thông báo</button>
          </form>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Mức</th>
                  <th>Tiêu đề</th>
                  <th>Nội dung</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {notifs.map((n) => (
                  <tr key={n.id}>
                    <td><span className="pill">{n.level}</span></td>
                    <td><strong>{n.title}</strong></td>
                    <td>{n.body}</td>
                    <td>{n.isActive ? 'Đang bật' : 'Đã tắt'}</td>
                    <td>
                      <button type="button" className="btn sm ghost" onClick={() => toggleNotif(n)}>{n.isActive ? 'Tắt' : 'Bật'}</button>{' '}
                      <button type="button" className="btn sm gray" onClick={() => removeNotif(n.id)}>Xóa</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
