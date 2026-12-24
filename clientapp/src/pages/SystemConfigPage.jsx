import React, { useEffect, useState } from 'react'
import { Bell, Globe, Languages, Loader2, Megaphone, Pencil, Plus, Power, PowerOff, Save, Search, Settings, Trash2 } from 'lucide-react'
import { api } from '../api'
import { Flash, Pagination } from '../components/Ui'
import { useVinaI18n } from '../vinacore-ui'

const ib = { display: 'inline-flex', alignItems: 'center', gap: 6 }
const ICON = { size: 18, strokeWidth: 2, 'aria-hidden': true }
const sectionBox = { marginBottom: 14, padding: 14, border: '1px solid #e2e8f0', borderRadius: 10, background: '#f8fafc' }

export default function SystemConfigPage() {
  const { t: tx, languages, refreshI18n } = useVinaI18n()
  const t = (k, fb, vars) => {
    let s = tx(k, fb)
    if (vars) Object.entries(vars).forEach(([a, b]) => { s = String(s).split(`{${a}}`).join(b) })
    return s
  }
  const [tab, setTab] = useState('i18n')
  const [msg, setMsg] = useState(null)

  // Tab 1: i18n
  const [entries, setEntries] = useState([])
  const [i18nPage, setI18nPage] = useState(1)
  const [i18nSize, setI18nSize] = useState(15)
  const [langFilter, setLangFilter] = useState('')
  const [qFilter, setQFilter] = useState('')
  const [newLangCode, setNewLangCode] = useState('')
  const [autoTargetLang, setAutoTargetLang] = useState('en')
  const [autoTranslating, setAutoTranslating] = useState(false)
  const [autoStats, setAutoStats] = useState(null)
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
      setI18nPage(1)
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
      setMsg({ ok: false, text: t('settings.msg_lang_invalid', 'Mã ngôn ngữ không hợp lệ (vd: zh, ja, ko, fr, th).') })
      return
    }
    try {
      const merged = Array.from(new Set([...(languages || ['vi', 'en']), code])).join(',')
      await api.upsertSystemSetting({ groupCode: 'i18n', settingKey: 'i18n.supported_langs', settingValue: merged, description: 'Danh sách mã ngôn ngữ đang bật', isPublic: true })
      setNewLangCode('')
      setAutoTargetLang(code)
      setI18nForm((f) => ({ ...f, langCode: code }))
      setMsg({ ok: true, text: t('settings.msg_lang_added', 'Đã thêm ngôn ngữ mới [{code}] vào hệ thống.', { code: code.toUpperCase() }) })
      await refreshI18n()
    } catch (err) { setMsg({ ok: false, text: err.message }) }
  }

  const runAutoTranslateDict = async (targetCode) => {
    const code = (targetCode || autoTargetLang || '').trim().toLowerCase()
    if (!code || code === 'vi') {
      setMsg({ ok: false, text: t('settings.msg_auto_select_lang', 'Vui lòng chọn ngôn ngữ đích khác VI để dịch tự động.') })
      return
    }
    setAutoTranslating(true)
    setAutoStats(null)
    setMsg({ ok: true, text: t('settings.msg_auto_running', 'Đang dịch tự động toàn bộ từ điển sang [{code}]...', { code: code.toUpperCase() }) })
    try {
      const r = await api.autoTranslateI18n(code)
      const d = r.data || {}
      setAutoStats({ lang: code, translated: d.translated ?? 0, total: d.total ?? 0, alreadyExisted: d.alreadyExisted ?? 0 })
      setMsg({
        ok: true,
        text: t('settings.msg_auto_done', 'Hoàn tất dịch tự động [{code}]: vừa dịch {translated} khóa mới (tổng từ điển gốc: {total} khóa).', {
          code: code.toUpperCase(),
          translated: d.translated ?? 0,
          total: d.total ?? 0
        })
      })
      setLangFilter(code)
      await loadI18n()
      await refreshI18n()
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    } finally {
      setAutoTranslating(false)
    }
  }

  const saveI18n = async (e) => {
    e.preventDefault()
    try {
      await api.upsertI18nEntry(i18nForm)
      setMsg({ ok: true, text: t('settings.msg_i18n_saved', 'Đã lưu bản dịch [{lang}] {key} vào DB.', { lang: i18nForm.langCode, key: i18nForm.key }) })
      setI18nForm({ langCode: i18nForm.langCode, namespace: i18nForm.namespace, key: '', value: '' })
      await loadI18n()
      await refreshI18n()
    } catch (err) { setMsg({ ok: false, text: err.message }) }
  }

  const removeI18n = async (id) => {
    if (!window.confirm(t('settings.confirm_del_i18n', 'Xóa bản dịch này khỏi DB?'))) return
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
      setMsg({ ok: true, text: t('settings.msg_setting_saved', 'Đã lưu cấu hình {key} vào DB.', { key: settingForm.settingKey }) })
      setSettingForm({ groupCode: 'branding', settingKey: '', settingValue: '', description: '', isPublic: true })
      await loadSettings()
      await refreshI18n()
    } catch (err) { setMsg({ ok: false, text: err.message }) }
  }

  const saveNotif = async (e) => {
    e.preventDefault()
    try {
      await api.createSystemNotification(notifForm)
      setMsg({ ok: true, text: t('settings.msg_notif_sent', 'Đã phát thông báo toàn hệ thống.') })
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
    if (!window.confirm(t('settings.confirm_del_notif', 'Xóa thông báo này?'))) return
    try {
      await api.deleteSystemNotification(id)
      await loadNotifs()
    } catch (err) { setMsg({ ok: false, text: err.message }) }
  }

  const tabs = [
    ['i18n', Globe, 'settings.tab_i18n', 'Từ điển Đa ngôn ngữ (VI / EN)'],
    ['config', Settings, 'settings.tab_config', 'Cấu hình Hệ thống & Thương hiệu'],
    ['notifs', Bell, 'settings.tab_notifs', 'Thông báo Toàn Hệ thống']
  ]
  const langs = languages || ['vi', 'en']
  const translatableLangs = langs.filter((c) => c !== 'vi')
  const effectiveAutoLang = translatableLangs.includes(autoTargetLang) ? autoTargetLang : (translatableLangs[0] || '')
  const levelLbl = (l) => ({ info: t('settings.level_info', 'Thông tin'), ok: t('settings.level_ok', 'Hoàn tất'), warn: t('settings.level_warn', 'Cảnh báo'), critical: t('settings.level_critical', 'Khẩn cấp') }[l] || l)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="card">
        <h2 style={{ margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: 10 }}>
          <Settings size={20} strokeWidth={2} aria-hidden="true" style={{ color: '#04654c' }} />
          {t('settings.title', 'Quản trị Cấu hình Tập trung & Đa ngôn ngữ (DB)')}
        </h2>
        <p className="muted" style={{ margin: '0 0 14px' }}>
          {t('settings.subtitle', 'Quản lý từ điển VI/EN, thương hiệu, URL hệ thống và thông báo đẩy tới toàn bộ ứng dụng mà không cần sửa code.')}
        </p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }} role="tablist">
          {tabs.map(([k, Icon, key, fb]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={`btn ${tab === k ? '' : 'ghost'}`} style={ib} onClick={() => setTab(k)}>
              <Icon {...ICON} />{t(key, fb)}
            </button>
          ))}
        </div>
      </div>

      {msg && <Flash msg={msg} />}

      {tab === 'i18n' && (
        <div className="card">
          <form onSubmit={addNewLanguage} className="row" style={{ ...sectionBox, gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <strong style={ib}><Globe {...ICON} />{t('settings.langs_enabled', 'Ngôn ngữ đang bật')} ({langs.length}):</strong>
            {langs.map((c) => <span key={c} className="pill" data-no-translate="true">{c.toUpperCase()}</span>)}
            <input value={newLangCode} onChange={(e) => setNewLangCode(e.target.value)} placeholder={t('settings.add_lang_ph', 'Thêm mã (vd: zh, ja, ko, fr)')} aria-label={t('settings.lang_code', 'Mã ngôn ngữ')} style={{ width: 190 }} />
            <button type="submit" className="btn sm" style={ib}><Plus {...ICON} />{t('settings.add_lang', 'Thêm ngôn ngữ')}</button>
          </form>

          {translatableLangs.length > 0 && (
            <div className="row" style={{ ...sectionBox, gap: 10, flexWrap: 'wrap', alignItems: 'center', background: '#f0fdf4', borderColor: '#bbf7d0' }}>
              <strong style={ib}><Languages {...ICON} />{t('settings.auto_translate_label', 'Dịch tự động toàn bộ từ điển (AI + Cache DB)')}:</strong>
              <select
                value={effectiveAutoLang}
                onChange={(e) => setAutoTargetLang(e.target.value)}
                aria-label={t('settings.auto_translate_lang', 'Chọn ngôn ngữ dịch tự động')}
                disabled={autoTranslating}
                data-no-translate="true"
                style={{ width: 100 }}
              >
                {translatableLangs.map((c) => <option key={c} value={c}>{c.toUpperCase()}</option>)}
              </select>
              <button
                type="button"
                className="btn sm"
                style={ib}
                disabled={autoTranslating || !effectiveAutoLang}
                onClick={() => runAutoTranslateDict(effectiveAutoLang)}
              >
                {autoTranslating ? <Loader2 {...ICON} className="spin" /> : <Languages {...ICON} />}
                {autoTranslating
                  ? t('settings.auto_translating', 'Đang dịch [{code}]...', { code: effectiveAutoLang.toUpperCase() })
                  : t('settings.auto_translate_btn', 'Dịch tự động toàn bộ từ điển')}
              </button>
              {autoStats && (
                <span className="pill" style={{ background: '#dcfce7', color: '#166534' }}>
                  [{autoStats.lang.toUpperCase()}] +{autoStats.translated} / {autoStats.total}
                </span>
              )}
            </div>
          )}

          <form onSubmit={saveI18n} className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            <select value={i18nForm.langCode} onChange={(e) => setI18nForm({ ...i18nForm, langCode: e.target.value })} aria-label={t('settings.lang_code', 'Mã ngôn ngữ')} style={{ width: 95 }}>
              {langs.map((c) => <option key={c} value={c}>{c.toUpperCase()}</option>)}
            </select>
            <input value={i18nForm.namespace} onChange={(e) => setI18nForm({ ...i18nForm, namespace: e.target.value })} placeholder={t('settings.ns_ph', 'Namespace (menu/common/invoice)')} aria-label={t('settings.namespace', 'Nhóm')} style={{ width: 180 }} />
            <input value={i18nForm.key} onChange={(e) => setI18nForm({ ...i18nForm, key: e.target.value })} placeholder={t('settings.key_ph', 'Key (vd: invoice.title)')} aria-label={t('settings.key', 'Khóa (Key)')} style={{ width: 200 }} required />
            <input value={i18nForm.value} onChange={(e) => setI18nForm({ ...i18nForm, value: e.target.value })} placeholder={t('settings.value_ph', 'Nội dung hiển thị...')} aria-label={t('settings.value', 'Giá trị hiển thị')} style={{ flex: 1, minWidth: 220 }} required />
            <button type="submit" className="btn" style={ib}><Save {...ICON} />{t('common.save', 'Lưu thay đổi')}</button>
          </form>

          <div className="row" style={{ gap: 8, marginBottom: 10 }}>
            <select value={langFilter} onChange={(e) => setLangFilter(e.target.value)} aria-label={t('settings.filter_lang', 'Lọc ngôn ngữ')} style={{ width: 170 }}>
              <option value="">{t('settings.all_langs', 'Tất cả ngôn ngữ')}</option>
              {langs.map((c) => <option key={c} value={c}>{c.toUpperCase()}</option>)}
            </select>
            <input value={qFilter} onChange={(e) => setQFilter(e.target.value)} placeholder={t('common.search', 'Tìm kiếm...')} aria-label={t('common.search', 'Tìm kiếm...')} style={{ flex: 1 }} />
            <button type="button" className="btn ghost" style={ib} onClick={loadI18n}><Search {...ICON} />{t('common.filter', 'Lọc')}</button>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('settings.col_lang', 'Ngôn ngữ')}</th>
                  <th>{t('settings.namespace', 'Nhóm')}</th>
                  <th>{t('settings.key', 'Khóa (Key)')}</th>
                  <th>{t('settings.value', 'Giá trị hiển thị')}</th>
                  <th>{t('common.actions', 'Thao tác')}</th>
                </tr>
              </thead>
              <tbody>
                {entries.slice((i18nPage - 1) * i18nSize, i18nPage * i18nSize).map((row) => (
                  <tr key={row.id}>
                    <td><span className="pill">{row.langCode.toUpperCase()}</span></td>
                    <td>{row.namespace}</td>
                    <td><code>{row.key}</code></td>
                    <td>{row.value}</td>
                    <td>
                      <button type="button" className="btn sm ghost" style={ib} onClick={() => setI18nForm({ langCode: row.langCode, namespace: row.namespace, key: row.key, value: row.value })}><Pencil {...ICON} />{t('common.edit', 'Sửa')}</button>{' '}
                      <button type="button" className="btn sm gray" style={ib} onClick={() => removeI18n(row.id)}><Trash2 {...ICON} />{t('common.delete', 'Xóa')}</button>
                    </td>
                  </tr>
                ))}
                {entries.length === 0 && <tr><td colSpan={5} className="muted">{t('common.no_data', 'Không có dữ liệu.')}</td></tr>}
              </tbody>
            </table>
          </div>
          <Pagination page={i18nPage} pageSize={i18nSize} total={entries.length} onPageChange={setI18nPage} onPageSizeChange={(n) => { setI18nSize(n); setI18nPage(1) }} />
        </div>
      )}

      {tab === 'config' && (
        <div className="card">
          <form onSubmit={saveSetting} className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            <select value={settingForm.groupCode} onChange={(e) => setSettingForm({ ...settingForm, groupCode: e.target.value })} aria-label={t('settings.namespace', 'Nhóm')} style={{ width: 130 }}>
              <option value="branding">branding</option>
              <option value="urls">urls</option>
              <option value="i18n">i18n</option>
              <option value="consent">consent</option>
              <option value="security">security</option>
            </select>
            <input value={settingForm.settingKey} onChange={(e) => setSettingForm({ ...settingForm, settingKey: e.target.value })} placeholder={t('settings.setting_key_ph', 'Key (vd: branding.company_name)')} aria-label={t('settings.setting_key', 'Khóa cấu hình')} style={{ width: 220 }} required />
            <input value={settingForm.settingValue} onChange={(e) => setSettingForm({ ...settingForm, settingValue: e.target.value })} placeholder={t('settings.setting_value_ph', 'Giá trị...')} aria-label={t('settings.setting_value', 'Giá trị hiện tại')} style={{ flex: 1, minWidth: 220 }} required />
            <input value={settingForm.description} onChange={(e) => setSettingForm({ ...settingForm, description: e.target.value })} placeholder={t('settings.description_ph', 'Mô tả...')} aria-label={t('settings.description', 'Mô tả')} style={{ width: 220 }} />
            <button type="submit" className="btn" style={ib}><Save {...ICON} />{t('common.save', 'Lưu thay đổi')}</button>
          </form>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('settings.namespace', 'Nhóm')}</th>
                  <th>{t('settings.setting_key', 'Khóa cấu hình')}</th>
                  <th>{t('settings.setting_value', 'Giá trị hiện tại')}</th>
                  <th>{t('settings.description', 'Mô tả')}</th>
                  <th>{t('common.actions', 'Thao tác')}</th>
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
                      <button type="button" className="btn sm ghost" style={ib} onClick={() => setSettingForm({ groupCode: s.groupCode, settingKey: s.settingKey, settingValue: s.settingValue, description: s.description || '', isPublic: s.isPublic })}>
                        <Pencil {...ICON} />{t('common.edit', 'Sửa')}
                      </button>
                    </td>
                  </tr>
                ))}
                {settings.length === 0 && <tr><td colSpan={5} className="muted">{t('common.no_data', 'Không có dữ liệu.')}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'notifs' && (
        <div className="card">
          <form onSubmit={saveNotif} className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            <select value={notifForm.level} onChange={(e) => setNotifForm({ ...notifForm, level: e.target.value })} aria-label={t('settings.col_level', 'Mức')} style={{ width: 130 }}>
              <option value="info">{levelLbl('info')}</option>
              <option value="ok">{levelLbl('ok')}</option>
              <option value="warn">{levelLbl('warn')}</option>
              <option value="critical">{levelLbl('critical')}</option>
            </select>
            <input value={notifForm.title} onChange={(e) => setNotifForm({ ...notifForm, title: e.target.value })} placeholder={t('settings.notif_title_ph', 'Tiêu đề thông báo...')} aria-label={t('settings.col_title', 'Tiêu đề')} style={{ width: 240 }} required />
            <input value={notifForm.body} onChange={(e) => setNotifForm({ ...notifForm, body: e.target.value })} placeholder={t('settings.notif_body_ph', 'Nội dung chi tiết...')} aria-label={t('settings.col_body', 'Nội dung')} style={{ flex: 1, minWidth: 240 }} required />
            <input value={notifForm.href} onChange={(e) => setNotifForm({ ...notifForm, href: e.target.value })} placeholder={t('settings.notif_href_ph', 'Link đích (vd: /portal)')} aria-label={t('settings.notif_href', 'Link đích')} style={{ width: 160 }} />
            <button type="submit" className="btn" style={ib}><Megaphone {...ICON} />{t('settings.broadcast', 'Phát thông báo')}</button>
          </form>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('settings.col_level', 'Mức')}</th>
                  <th>{t('settings.col_title', 'Tiêu đề')}</th>
                  <th>{t('settings.col_body', 'Nội dung')}</th>
                  <th>{t('settings.col_status', 'Trạng thái')}</th>
                  <th>{t('common.actions', 'Thao tác')}</th>
                </tr>
              </thead>
              <tbody>
                {notifs.map((n) => (
                  <tr key={n.id}>
                    <td><span className="pill">{levelLbl(n.level)}</span></td>
                    <td><strong>{n.title}</strong></td>
                    <td>{n.body}</td>
                    <td>{n.isActive ? t('settings.status_on', 'Đang bật') : t('settings.status_off', 'Đã tắt')}</td>
                    <td>
                      <button type="button" className="btn sm ghost" style={ib} onClick={() => toggleNotif(n)}>
                        {n.isActive ? <PowerOff {...ICON} /> : <Power {...ICON} />}{n.isActive ? t('settings.turn_off', 'Tắt') : t('settings.turn_on', 'Bật')}
                      </button>{' '}
                      <button type="button" className="btn sm gray" style={ib} onClick={() => removeNotif(n.id)}><Trash2 {...ICON} />{t('common.delete', 'Xóa')}</button>
                    </td>
                  </tr>
                ))}
                {notifs.length === 0 && <tr><td colSpan={5} className="muted">{t('common.no_data', 'Không có dữ liệu.')}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
