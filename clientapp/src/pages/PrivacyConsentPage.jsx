import React, { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle, Ban, Check, Copy, Download, FileCheck2, KeyRound, LogOut, MonitorSmartphone,
  Plus, ShieldAlert, ShieldCheck, ShieldOff, Smartphone, Trash2, RefreshCw
} from 'lucide-react'
import { consentApi, identityApi } from '../api'
import { TwoTierConsentBox } from '../components/ConsentBox'
import { Badge, Field, Flash, Modal, Pagination, fmtDateTime, RowDetail, dblRow } from '../components/Ui'
import { useVinaI18n } from '../vinacore-ui/i18n/VinaI18nProvider.jsx'

const BRAND = '#04654c'

const alertStyle = (kind) => {
  const map = {
    warning: { bg: '#fffbeb', bd: '#fcd34d', fg: '#92400e' },
    danger: { bg: '#fef2f2', bd: '#fca5a5', fg: '#991b1b' },
    info: { bg: '#eff6ff', bd: '#93c5fd', fg: '#1e40af' },
    success: { bg: '#f0fdf4', bd: '#86efac', fg: '#166534' }
  }[kind]
  return {
    display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 10,
    background: map.bg, border: `1px solid ${map.bd}`, color: map.fg, fontSize: 13, lineHeight: 1.45, marginBottom: 12
  }
}

const iconRow = { display: 'inline-flex', alignItems: 'center', gap: 6 }

export default function PrivacyConsentPage({ authUser, initialTab = 'consent', onConsentUpdated }) {
  const { t, lang } = useVinaI18n()
  // tr(key, vi, en): server-provided message wins; otherwise built-in VI/EN fallback
  const tr = useCallback((key, vi, en) => t(key, lang === 'en' ? en : vi), [t, lang])

  const [detail, setDetail] = useState(null)
  const [tab, setTab] = useState(initialTab)
  const [msg, setMsg] = useState(null)
  const [copied, setCopied] = useState('')

  // Privacy Consent State
  const [consentData, setConsentData] = useState(null)
  const [tier1, setTier1] = useState(true)
  const [tier2, setTier2] = useState(false)

  // MFA State
  const [mfa, setMfa] = useState(null)
  const [setupInfo, setSetupInfo] = useState(null)
  const [otpCode, setOtpCode] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState(null)
  const [disablePwd, setDisablePwd] = useState('')

  // My Sessions State
  const [mySessions, setMySessions] = useState([])
  const [sesPage, setSesPage] = useState(1)
  const [sesPageSize, setSesPageSize] = useState(15)
  const [sesTotal, setSesTotal] = useState(0)

  // Personal API Tokens State
  const [tokens, setTokens] = useState([])
  const [tokTotal, setTokTotal] = useState(0)
  const [tokPage, setTokPage] = useState(1)
  const [tokPageSize, setTokPageSize] = useState(15)
  const [tokQ, setTokQ] = useState('')
  const [showCreateToken, setShowCreateToken] = useState(false)
  const [newTokenForm, setNewTokenForm] = useState({ tokenName: '', scopes: 'openid profile email', expiresDays: 90 })
  const [createdPlainToken, setCreatedPlainToken] = useState('')

  useEffect(() => {
    setTab(initialTab)
  }, [initialTab])

  const copyText = (key, value) => {
    try { navigator.clipboard?.writeText(value) } catch { /* ignore */ }
    setCopied(key)
    setTimeout(() => setCopied((c) => (c === key ? '' : c)), 1800)
  }

  const CopyBtn = ({ id, value, label }) => (
    <button type="button" className="btn gray sm" onClick={() => copyText(id, value)} style={iconRow}>
      {copied === id ? <Check size={14} /> : <Copy size={14} />}
      {copied === id ? tr('priv.copied', 'Đã sao chép', 'Copied') : (label || tr('priv.copy', 'Sao chép', 'Copy'))}
    </button>
  )

  const loadConsent = useCallback(() => {
    consentApi.me()
      .then((r) => {
        setConsentData(r.data)
        setTier1(Boolean(r.data.hasAcceptedTier1))
        setTier2(Boolean(r.data.hasAcceptedTier2))
      })
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [authUser?.needsConsentConfirmation]) // eslint-disable-line react-hooks/exhaustive-deps -- confirmed from the banner above: read it again

  const loadMfa = useCallback(() => {
    identityApi.mfaStatus()
      .then((r) => setMfa(r.data))
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [])

  const loadSessions = useCallback(() => {
    identityApi.mySessions({ page: sesPage, pageSize: sesPageSize })
      .then((r) => {
        setMySessions(r.data.items || [])
        setSesTotal(r.data.total || 0)
      })
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [sesPage, sesPageSize])

  const loadTokens = useCallback(() => {
    identityApi.tokens({ q: tokQ, page: tokPage, pageSize: tokPageSize })
      .then((r) => {
        setTokens(r.data.items || [])
        setTokTotal(r.data.total || 0)
      })
      .catch((e) => setMsg({ ok: false, text: e.message }))
  }, [tokQ, tokPage, tokPageSize])

  useEffect(() => {
    document.title = `${tr('priv.docTitle', 'Trung tâm Quyền riêng tư & Định danh Cá nhân', 'Privacy & Personal Identity Center')} — MiniSSO`
    if (tab === 'consent') loadConsent()
    else if (tab === 'mfa') loadMfa()
    else if (tab === 'sessions') loadSessions()
    else if (tab === 'tokens') loadTokens()
  }, [tab, loadConsent, loadMfa, loadSessions, loadTokens, tr])

  const saveConsent = async () => {
    try {
      await consentApi.accept({
        consentProfileAndLogin: tier1,
        consentPreferencesAndAiHistory: tier2,
        policyVersion: '2026.1'
      })
      setMsg({ ok: true, text: tr('priv.msg.consentSaved', 'Đã lưu cập nhật đồng thuận NĐ 13/2023 v2026.1.', 'Consent preferences (Decree 13/2023, v2026.1) saved.') })
      loadConsent()
      onConsentUpdated?.()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const revokeConsent = async (tier2Only) => {
    const confirmText = tier2Only
      ? tr('priv.confirm.revokeTier2', 'Tắt đồng thuận Mức 2 (không ghi nhớ tùy chỉnh giao diện & lịch sử AI Chatbot)?', 'Turn off Tier 2 consent (no UI preference or AI chatbot history retention)?')
      : tr('priv.confirm.revokeAll', 'Rút lại toàn bộ đồng thuận NĐ 13/2023? Hệ thống sẽ đánh dấu bản ghi đồng thuận là Đã thu hồi.', 'Withdraw all Decree 13/2023 consent? The consent record will be marked as Revoked.')
    if (!window.confirm(confirmText)) return
    try {
      await consentApi.revoke({ revokeTier2Only: tier2Only })
      setMsg({
        ok: true,
        text: tier2Only
          ? tr('priv.msg.tier2Off', 'Đã tắt đồng thuận Mức 2.', 'Tier 2 consent turned off.')
          : tr('priv.msg.allRevoked', 'Đã rút lại toàn bộ đồng thuận.', 'All consent withdrawn.')
      })
      loadConsent()
      onConsentUpdated?.()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const startMfaSetup = async () => {
    try {
      const r = await identityApi.mfaSetup({ friendlyName: 'Authenticator App' })
      setSetupInfo(r.data)
      setMsg({ ok: true, text: tr('priv.msg.totpCreated', 'Đã tạo mã bí mật TOTP. Hãy nhập vào Authenticator và xác minh mã 6 số.', 'TOTP secret created. Add it to your Authenticator app and verify the 6-digit code.') })
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const verifyEnableMfa = async (e) => {
    e.preventDefault()
    try {
      const r = await identityApi.mfaVerifyEnable(otpCode)
      setRecoveryCodes(r.data.recoveryCodes || [])
      setSetupInfo(null)
      setOtpCode('')
      setMsg({ ok: true, text: tr('priv.msg.mfaEnabled', 'Đã kích hoạt MFA TOTP thành công! Hãy lưu 8 mã khôi phục bên dưới.', 'TOTP MFA enabled successfully. Save the 8 recovery codes below.') })
      loadMfa()
    } catch (e2) {
      setMsg({ ok: false, text: e2.message })
    }
  }

  const regenCodes = async () => {
    try {
      const r = await identityApi.mfaRegenerateCodes()
      setRecoveryCodes(r.data.recoveryCodes || [])
      setMsg({ ok: true, text: tr('priv.msg.codesRegenerated', 'Đã tạo bộ 8 mã khôi phục mới (bộ cũ đã vô hiệu).', 'A new set of 8 recovery codes was generated (the old set is invalidated).') })
      loadMfa()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const disableMfa = async () => {
    if (!window.confirm(tr('priv.confirm.disableMfa', 'Tắt bảo mật 2 lớp trên tài khoản?', 'Disable two-factor authentication on this account?'))) return
    try {
      await identityApi.mfaDisable(disablePwd)
      setDisablePwd('')
      setRecoveryCodes(null)
      setMsg({ ok: true, text: tr('priv.msg.mfaDisabled', 'Đã tắt MFA TOTP.', 'TOTP MFA disabled.') })
      loadMfa()
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  const createToken = async (e) => {
    e.preventDefault()
    try {
      const r = await identityApi.createToken({
        tokenName: newTokenForm.tokenName,
        scopes: newTokenForm.scopes,
        expiresDays: Number(newTokenForm.expiresDays) || 90
      })
      setShowCreateToken(false)
      setNewTokenForm({ tokenName: '', scopes: 'openid profile email', expiresDays: 90 })
      setCreatedPlainToken(r.data.plainTextToken)
      setMsg({ ok: true, text: tr('priv.msg.tokenCreated', 'Đã tạo Personal API Token mới.', 'New Personal API Token created.') })
      loadTokens()
    } catch (e2) {
      setMsg({ ok: false, text: e2.message })
    }
  }

  if (!authUser) {
    return (
      <div className="card" style={{ maxWidth: 520, margin: '36px auto', textAlign: 'center' }}>
        <ShieldAlert size={40} color={BRAND} style={{ margin: '0 auto 8px' }} />
        <h2>{tr('priv.loginRequired.title', 'Yêu cầu Đăng nhập', 'Sign-in required')}</h2>
        <p className="muted">
          {tr('priv.loginRequired.desc', 'Vui lòng đăng nhập để quản lý đồng thuận NĐ 13/2023, bảo mật 2 lớp, phiên thiết bị và khóa truy cập cá nhân.', 'Please sign in to manage Decree 13/2023 consent, two-factor authentication, device sessions and personal access tokens.')}
        </p>
        <Link className="btn" to="/login?returnUrl=/privacy-consent">{tr('priv.loginRequired.cta', 'Đăng nhập ngay', 'Sign in now')}</Link>
      </div>
    )
  }

  const tabs = [
    { id: 'consent', icon: FileCheck2, label: tr('priv.tab.consent', 'Đồng thuận NĐ 13/2023', 'Consent (Decree 13/2023)') },
    { id: 'mfa', icon: ShieldCheck, label: tr('priv.tab.mfa', 'Bảo mật 2 lớp & Mã khôi phục', 'Two-factor & Recovery codes') },
    { id: 'sessions', icon: MonitorSmartphone, label: tr('priv.tab.sessions', 'Phiên & Thiết bị của tôi', 'My sessions & devices') },
    { id: 'tokens', icon: KeyRound, label: tr('priv.tab.tokens', 'Kho khóa truy cập cá nhân', 'Personal API Token Vault') }
  ]

  const tier1Label = consentData?.hasAcceptedTier1
    ? tr('priv.status.accepted', 'Đã đồng ý', 'Accepted')
    : consentData?.isRevoked
      ? tr('priv.status.revoked', 'Đã thu hồi', 'Revoked')
      : tr('priv.status.unconfirmed', 'Chưa xác nhận', 'Not confirmed')

  return (
    <>
      <div className="toolbar">
        <div style={{ flex: 1 }}>
          <h1 style={{ margin: 0 }}>{tr('priv.title', 'Trung tâm Quyền riêng tư & Bảo mật Cá nhân', 'Privacy & Personal Security Center')}</h1>
          <div className="muted" style={{ fontSize: 13 }}>
            {tr('priv.account', 'Tài khoản', 'Account')}: <span className="mono">{authUser.email}</span> · {tr('priv.legal', 'Quy định NĐ 13/2023/NĐ-CP & Luật BVDLCN', 'Decree 13/2023/ND-CP & Personal Data Protection Law')}
          </div>
        </div>
        <a className="btn sm teal" href="/api/v1/consent/export?download=1" style={iconRow}>
          <Download size={15} /> {tr('priv.exportJson', 'Tải Dữ liệu Cá nhân (JSON)', 'Download personal data (JSON)')}
        </a>
      </div>

      <Flash msg={msg} />

      <div className="tabs" role="tablist" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', borderBottom: '1px solid #e2e8f0', paddingBottom: 8, marginBottom: 16 }}>
        {tabs.map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`tab-btn ${tab === id ? 'active' : ''}`}
            onClick={() => setTab(id)}
            style={{
              ...iconRow, padding: '8px 14px', borderRadius: 999, fontWeight: 600, fontSize: 13.5, cursor: 'pointer',
              border: `1px solid ${tab === id ? BRAND : '#e2e8f0'}`,
              background: tab === id ? BRAND : '#fff',
              color: tab === id ? '#fff' : '#334155'
            }}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {tab === 'consent' && (
        <>
          <div className="grid kpis" style={{ marginBottom: 16 }}>
            <div className="kpi">
              <div className="v" style={{ color: consentData?.hasAcceptedTier1 ? '#16a34a' : '#dc2626', fontSize: 20 }}>{tier1Label}</div>
              <div className="l">{tr('priv.kpi.tier1', 'Mức 1 (Bắt buộc SSO)', 'Tier 1 (SSO required)')}</div>
              <div className="s">{tr('priv.kpi.version', 'Phiên bản', 'Version')} v{consentData?.policyVersion || '2026.1'}</div>
            </div>
            <div className="kpi">
              <div className="v" style={{ color: consentData?.hasAcceptedTier2 ? '#2563eb' : '#64748b', fontSize: 20 }}>
                {consentData?.hasAcceptedTier2 ? tr('priv.status.on', 'Đang bật', 'On') : tr('priv.status.off', 'Đã tắt', 'Off')}
              </div>
              <div className="l">{tr('priv.kpi.tier2', 'Mức 2 (Giao diện & AI Chatbot)', 'Tier 2 (UI & AI Chatbot)')}</div>
              <div className="s">{tr('priv.kpi.tier2Hint', 'Có thể bật/tắt bất cứ lúc nào', 'Can be toggled at any time')}</div>
            </div>
            <div className="kpi">
              <div className="v" style={{ fontSize: 20 }}>{(consentData?.history || []).length}</div>
              <div className="l">{tr('priv.kpi.history', 'Lịch sử Ghi nhận Bất biến', 'Immutable consent history')}</div>
              <div className="s">{tr('priv.kpi.historyHint', 'Lưu IP, User-Agent & UTC', 'Stores IP, User-Agent & UTC')}</div>
            </div>
          </div>

          <div className="card">
            <h2 style={iconRow}><FileCheck2 size={20} color={BRAND} /> {tr('priv.consent.heading', 'Cập nhật Tùy chọn Đồng thuận NĐ 13/2023/NĐ-CP', 'Update consent preferences (Decree 13/2023/ND-CP)')}</h2>
            <TwoTierConsentBox
              tier1={tier1}
              tier2={tier2}
              onChangeTier1={setTier1}
              onChangeTier2={setTier2}
            />
            <div className="row" style={{ marginTop: 14 }}>
              <button type="button" className="btn" disabled={!tier1} onClick={saveConsent} style={iconRow}>
                <Check size={15} /> {tr('priv.consent.save', 'Lưu Xác nhận Đồng thuận v2026.1', 'Save consent v2026.1')}
              </button>
              <button type="button" className="btn gray" onClick={() => revokeConsent(true)} style={iconRow}>
                <ShieldOff size={15} /> {tr('priv.consent.revokeTier2', 'Rút lại Mức 2 (Chỉ giữ Mức 1)', 'Withdraw Tier 2 (keep Tier 1 only)')}
              </button>
              <button type="button" className="btn danger" onClick={() => revokeConsent(false)} style={iconRow}>
                <Ban size={15} /> {tr('priv.consent.revokeAll', 'Rút lại Toàn bộ Đồng thuận', 'Withdraw all consent')}
              </button>
            </div>
          </div>

          <div className="card" style={{ padding: 0 }}>
            <div style={{ padding: '14px 16px 8px' }}>
              <h2 style={{ margin: 0 }}>{tr('priv.history.heading', 'Lịch sử Đồng thuận Cá nhân', 'Personal consent history')}</h2>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{tr('priv.col.timeUtc', 'Thời điểm (UTC)', 'Time (UTC)')}</th>
                    <th>{tr('priv.col.version', 'Phiên bản', 'Version')}</th>
                    <th>{tr('priv.col.tier1', 'Mức 1', 'Tier 1')}</th>
                    <th>{tr('priv.col.tier2', 'Mức 2 (AI/UI)', 'Tier 2 (AI/UI)')}</th>
                    <th>{tr('priv.col.ipUa', 'IP / Trình duyệt', 'IP / Browser')}</th>
                    <th>{tr('priv.col.status', 'Trạng thái', 'Status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(consentData?.history || []).map((c) => (
                    <tr key={c.id} {...dblRow(setDetail, c)}>
                      <td className="mono">{fmtDateTime(c.acceptedAtUtc)}</td>
                      <td><span className="pill">v{c.policyVersion}</span></td>
                      <td>{c.consentProfileAndLogin ? <Badge text={tr('priv.badge.agree', 'Đồng ý', 'Agreed')} css="success" /> : <Badge text={tr('priv.badge.no', 'Không', 'No')} css="danger" />}</td>
                      <td>{c.consentPreferencesAndAiHistory ? <Badge text={tr('priv.badge.on', 'Bật', 'On')} css="info" /> : <Badge text={tr('priv.badge.off', 'Tắt', 'Off')} css="secondary" />}</td>
                      <td className="muted" style={{ fontSize: 12 }}>{c.ipAddress || '—'} · {c.userAgent || '—'}</td>
                      <td>
                        {c.revokedAtUtc
                          ? <Badge text={`${tr('priv.badge.revokedAt', 'Thu hồi', 'Revoked')} ${fmtDateTime(c.revokedAtUtc)}`} css="dark" />
                          : <Badge text={tr('priv.badge.effective', 'Đang hiệu lực', 'In effect')} css="success" />}
                      </td>
                    </tr>
                  ))}
                  {(consentData?.history || []).length === 0 && (
                    <tr><td colSpan={6} className="muted" style={{ padding: 24, textAlign: 'center' }}>{tr('priv.history.empty', 'Chưa có lịch sử đồng thuận.', 'No consent history yet.')}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'mfa' && (
        <div className="card">
          <h2 style={iconRow}><ShieldCheck size={20} color={BRAND} /> {tr('priv.mfa.heading', 'Bảo mật 2 lớp & Mã Khôi phục', 'Two-factor authentication & Recovery codes')}</h2>
          <div style={{ marginBottom: 14 }}>
            {tr('priv.mfa.currentStatus', 'Trạng thái hiện tại', 'Current status')}:{' '}
            {mfa?.isEnabled
              ? <Badge text={`${tr('priv.mfa.enabled', 'Đang bật', 'Enabled')} (${mfa.friendlyName})`} css="success" />
              : <Badge text={tr('priv.mfa.notEnabled', 'Chưa kích hoạt', 'Not enabled')} css="warning" />}
            {mfa?.isEnabled && (
              <span className="muted" style={{ marginLeft: 10, fontSize: 13 }}>
                {tr('priv.mfa.remainPrefix', 'Còn', 'Remaining:')} <strong>{mfa.unusedRecoveryCodesCount}</strong> {tr('priv.mfa.remainSuffix', 'mã khôi phục chưa sử dụng.', 'unused recovery codes.')}
              </span>
            )}
          </div>

          {!mfa?.isEnabled && !setupInfo && (
            <>
              <div style={alertStyle('warning')}>
                <AlertTriangle size={18} style={{ flex: 'none', marginTop: 1 }} />
                <div>{tr('priv.mfa.recommend', 'Tài khoản chưa bật xác thực 2 lớp. Nên kích hoạt TOTP để bảo vệ tài khoản khỏi bị chiếm đoạt mật khẩu.', 'Two-factor authentication is not enabled. Enable TOTP to protect your account against password compromise.')}</div>
              </div>
              <button type="button" className="btn" onClick={startMfaSetup} style={iconRow}>
                <Smartphone size={15} /> {tr('priv.mfa.setup', 'Thiết lập ứng dụng xác thực', 'Set up authenticator app')}
              </button>
            </>
          )}

          {setupInfo && (
            <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 12, padding: 16, marginBottom: 14 }}>
              <div style={{ fontWeight: 700, marginBottom: 8 }}>
                {tr('priv.mfa.step1', 'Bước 1: Nhập khóa bí mật vào Google Authenticator / Microsoft Authenticator', 'Step 1: Enter the secret key into Google Authenticator / Microsoft Authenticator')}
              </div>
              <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>{tr('priv.mfa.secretLabel', 'Khóa bí mật (Base32)', 'Secret key (Base32)')}</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'stretch', marginBottom: 10 }}>
                <div className="secret-box" style={{ flex: 1, margin: 0, wordBreak: 'break-all' }}>{setupInfo.secretBase32}</div>
                <CopyBtn id="secret" value={setupInfo.secretBase32} />
              </div>
              <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>{tr('priv.mfa.uriLabel', 'Đường dẫn otpauth (dùng cho mã QR)', 'otpauth URI (for QR code)')}</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 14 }}>
                <div className="mono" style={{ flex: 1, fontSize: 11.5, wordBreak: 'break-all', color: '#475569', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '6px 10px' }}>
                  {setupInfo.otpAuthUri}
                </div>
                <CopyBtn id="uri" value={setupInfo.otpAuthUri} />
              </div>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>{tr('priv.mfa.step2', 'Bước 2: Xác minh mã 6 số', 'Step 2: Verify the 6-digit code')}</div>
              <form onSubmit={verifyEnableMfa} className="row">
                <input
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder={tr('priv.mfa.otpPlaceholder', 'Nhập mã OTP 6 chữ số để kích hoạt...', 'Enter the 6-digit OTP to activate...')}
                />
                <button type="submit" className="btn" style={{ flex: 'none', ...iconRow }}>
                  <ShieldCheck size={15} /> {tr('priv.mfa.verifyEnable', 'Xác minh & Bật bảo mật 2 lớp', 'Verify & enable 2FA')}
                </button>
              </form>
            </div>
          )}

          {mfa?.isEnabled && (
            <div className="row" style={{ marginTop: 10 }}>
              <button type="button" className="btn sky" onClick={regenCodes} style={iconRow}>
                <RefreshCw size={15} /> {tr('priv.mfa.regen', 'Tạo lại 8 Mã Khôi phục', 'Regenerate 8 recovery codes')}
              </button>
              <input
                type="password"
                style={{ maxWidth: 220 }}
                value={disablePwd}
                onChange={(e) => setDisablePwd(e.target.value)}
                placeholder={tr('priv.mfa.pwdPlaceholder', 'Mật khẩu hiện tại (tùy chọn)', 'Current password (optional)')}
              />
              <button type="button" className="btn danger" onClick={disableMfa} style={iconRow}>
                <ShieldOff size={15} /> {tr('priv.mfa.disable', 'Tắt bảo mật 2 lớp', 'Disable 2FA')}
              </button>
            </div>
          )}

          {recoveryCodes && (
            <div style={{ marginTop: 16 }}>
              <div style={alertStyle('danger')}>
                <AlertTriangle size={18} style={{ flex: 'none', marginTop: 1 }} />
                <div>{tr('priv.mfa.codesWarning', 'Lưu lại 8 Mã Khôi phục (chỉ hiển thị duy nhất 1 lần). Mỗi mã chỉ dùng được một lần.', 'Save these 8 recovery codes (shown only once). Each code can be used a single time.')}</div>
              </div>
              <div style={{ padding: 14, borderRadius: 12, background: '#0f172a', color: '#f8fafc' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8, marginBottom: 12 }}>
                  {recoveryCodes.map((c) => (
                    <div key={c} className="mono" style={{ padding: '6px 10px', background: '#1e293b', borderRadius: 6, textAlign: 'center' }}>{c}</div>
                  ))}
                </div>
                <CopyBtn id="codes" value={recoveryCodes.join('\n')} label={tr('priv.mfa.copyAll', 'Sao chép tất cả mã', 'Copy all codes')} />
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'sessions' && (
        <div className="card" style={{ padding: 0 }}>
          <div className="toolbar" style={{ padding: '14px 16px 0' }}>
            <h2 style={{ margin: 0, flex: 1 }}>{tr('priv.sessions.heading', 'Thiết bị & Vị trí Đăng nhập của Tôi', 'My devices & sign-in locations')}</h2>
            <button
              type="button"
              className="btn danger sm"
              style={iconRow}
              onClick={async () => {
                try {
                  const r = await identityApi.revokeOtherSessions()
                  setMsg({ ok: true, text: `${tr('priv.msg.revokedOthers', 'Đã thu hồi thiết bị khác:', 'Other devices signed out:')} ${r.data.revokedCount}` })
                  loadSessions()
                } catch (e) {
                  setMsg({ ok: false, text: e.message })
                }
              }}
            >
              <LogOut size={14} /> {tr('priv.sessions.revokeOthers', 'Đăng xuất mọi thiết bị khác', 'Sign out all other devices')}
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{tr('priv.col.device', 'Thiết bị / Trình duyệt', 'Device / Browser')}</th>
                  <th>{tr('priv.col.location', 'Vị trí / IP', 'Location / IP')}</th>
                  <th>{tr('priv.col.auth', 'Xác thực', 'Authentication')}</th>
                  <th>{tr('priv.col.lastActivity', 'Hoạt động cuối', 'Last activity')}</th>
                  <th>{tr('priv.col.status', 'Trạng thái', 'Status')}</th>
                  <th className="right">{tr('priv.col.revoke', 'Thu hồi', 'Revoke')}</th>
                </tr>
              </thead>
              <tbody>
                {mySessions.map((s) => (
                  <tr key={s.id} {...dblRow(setDetail, s)}>
                    <td>
                      <strong>{s.deviceOsBrowser}</strong>
                      {s.isCurrent && <span className="pill" style={{ marginLeft: 6 }}>{tr('priv.sessions.current', 'Phiên hiện tại', 'Current session')}</span>}
                      <div className="muted" style={{ fontSize: 11.5 }}>{s.userAgent}</div>
                    </td>
                    <td>
                      <div>{s.geoLocation}</div>
                      <div className="mono muted" style={{ fontSize: 11.5 }}>{s.ipAddress || '—'}</div>
                    </td>
                    <td>{s.mfaVerified ? <Badge text={tr('priv.sessions.mfaVerified', 'Đã xác minh 2 lớp', '2FA verified')} css="success" /> : <Badge text={tr('priv.sessions.password', 'Mật khẩu', 'Password')} css="info" />}</td>
                    <td className="mono" style={{ fontSize: 12 }}>{fmtDateTime(s.lastActivityAt)}</td>
                    <td>
                      {s.isActive && !s.isExpired
                        ? <Badge text={tr('priv.sessions.active', 'Đang hoạt động', 'Active')} css="success" />
                        : <Badge text={s.revokedReason || tr('priv.sessions.expired', 'Hết hạn', 'Expired')} css="dark" />}
                    </td>
                    <td className="right">
                      {s.isActive && !s.isExpired && (
                        <button
                          type="button"
                          className="btn danger sm"
                          style={iconRow}
                          onClick={async () => {
                            try {
                              await identityApi.revokeMySession(s.id)
                              setMsg({ ok: true, text: tr('priv.msg.deviceRevoked', 'Đã thu hồi thiết bị.', 'Device signed out.') })
                              loadSessions()
                            } catch (e) {
                              setMsg({ ok: false, text: e.message })
                            }
                          }}
                        >
                          <LogOut size={13} /> {tr('priv.sessions.signOutDevice', 'Đăng xuất thiết bị', 'Sign out device')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {mySessions.length === 0 && (
                  <tr><td colSpan={6} className="muted" style={{ padding: 24, textAlign: 'center' }}>{tr('priv.sessions.empty', 'Không có phiên nào.', 'No sessions found.')}</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            page={sesPage}
            pageSize={sesPageSize}
            total={sesTotal}
            onPageChange={setSesPage}
            onPageSizeChange={(ps) => { setSesPageSize(ps); setSesPage(1) }}
          />
        </div>
      )}

      {tab === 'tokens' && (
        <>
          <div className="filter-bar">
            <input placeholder={tr('priv.tokens.search', 'Tìm tên token hoặc scope...', 'Search token name or scope...')} value={tokQ} onChange={(e) => { setTokQ(e.target.value); setTokPage(1) }} />
            <button type="button" className="btn sm" style={iconRow} onClick={() => setShowCreateToken(true)}>
              <Plus size={14} /> {tr('priv.tokens.create', 'Tạo Personal API Token', 'Create Personal API Token')}
            </button>
          </div>
          <div className="card" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{tr('priv.col.tokenName', 'Tên gợi nhớ', 'Name')}</th>
                    <th>{tr('priv.col.tokenMasked', 'Mã khóa (Đã che)', 'Token (masked)')}</th>
                    <th>Scopes</th>
                    <th>{tr('priv.col.expires', 'Hết hạn', 'Expires')}</th>
                    <th>{tr('priv.col.status', 'Trạng thái', 'Status')}</th>
                    <th className="right">{tr('priv.col.actions', 'Thao tác', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {tokens.map((tk) => (
                    <tr key={tk.id} {...dblRow(setDetail, tk)}>
                      <td><strong>{tk.tokenName}</strong></td>
                      <td className="mono">{tk.tokenMasked}</td>
                      <td className="muted">{tk.scopes}</td>
                      <td className="mono" style={{ fontSize: 12 }}>{fmtDateTime(tk.expiresAtUtc)}</td>
                      <td>
                        {tk.isActive && !tk.isExpired
                          ? <Badge text={tr('priv.tokens.valid', 'Hiệu lực', 'Valid')} css="success" />
                          : <Badge text={tr('priv.status.revoked', 'Đã thu hồi', 'Revoked')} css="dark" />}
                      </td>
                      <td className="right">
                        <div className="actions-cell">
                          {tk.isActive && (
                            <button
                              type="button"
                              className="btn gray sm"
                              style={iconRow}
                              onClick={async () => {
                                try {
                                  await identityApi.revokeToken(tk.id)
                                  setMsg({ ok: true, text: tr('priv.msg.tokenRevoked', 'Đã thu hồi token.', 'Token revoked.') })
                                  loadTokens()
                                } catch (e) {
                                  setMsg({ ok: false, text: e.message })
                                }
                              }}
                            >
                              <Ban size={13} /> {tr('priv.tokens.revoke', 'Thu hồi', 'Revoke')}
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn danger sm"
                            style={iconRow}
                            onClick={async () => {
                              try {
                                await identityApi.deleteToken(tk.id)
                                setMsg({ ok: true, text: tr('priv.msg.tokenDeleted', 'Đã xóa token.', 'Token deleted.') })
                                loadTokens()
                              } catch (e) {
                                setMsg({ ok: false, text: e.message })
                              }
                            }}
                          >
                            <Trash2 size={13} /> {tr('priv.tokens.delete', 'Xóa', 'Delete')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {tokens.length === 0 && (
                    <tr><td colSpan={6} className="muted" style={{ padding: 24, textAlign: 'center' }}>{tr('priv.tokens.empty', 'Chưa có khóa truy cập cá nhân nào.', 'No personal access tokens yet.')}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={tokPage}
              pageSize={tokPageSize}
              total={tokTotal}
              onPageChange={setTokPage}
              onPageSizeChange={(ps) => { setTokPageSize(ps); setTokPage(1) }}
            />
          </div>

          {showCreateToken && (
            <Modal title={tr('priv.tokens.createTitle', 'Tạo Personal API Token Mới', 'Create new Personal API Token')} onClose={() => setShowCreateToken(false)}>
              <form onSubmit={createToken}>
                <Field label={`${tr('priv.tokens.fieldName', 'Tên gợi nhớ', 'Name')} *`}>
                  <input required value={newTokenForm.tokenName} onChange={(e) => setNewTokenForm({ ...newTokenForm, tokenName: e.target.value })} placeholder="CI/CD Sync Script" />
                </Field>
                <div className="row">
                  <Field label="Scopes">
                    <input value={newTokenForm.scopes} onChange={(e) => setNewTokenForm({ ...newTokenForm, scopes: e.target.value })} />
                  </Field>
                  <Field label={tr('priv.tokens.fieldDays', 'Thời hạn (ngày)', 'Lifetime (days)')}>
                    <input type="number" min={1} max={365} value={newTokenForm.expiresDays} onChange={(e) => setNewTokenForm({ ...newTokenForm, expiresDays: e.target.value })} />
                  </Field>
                </div>
                <div className="row" style={{ marginTop: 16 }}>
                  <button type="button" className="btn gray" onClick={() => setShowCreateToken(false)}>{tr('priv.cancel', 'Hủy', 'Cancel')}</button>
                  <button type="submit" className="btn" style={iconRow}><KeyRound size={15} /> {tr('priv.tokens.submit', 'Tạo khóa', 'Create token')}</button>
                </div>
              </form>
            </Modal>
          )}

          {createdPlainToken && (
            <Modal title={tr('priv.tokens.onceTitle', 'Personal API Token (Chỉ hiện 1 lần)', 'Personal API Token (shown once)')} onClose={() => setCreatedPlainToken('')}>
              <div style={alertStyle('warning')}>
                <AlertTriangle size={18} style={{ flex: 'none', marginTop: 1 }} />
                <div>{tr('priv.tokens.onceWarning', 'Sao chép ngay giá trị khóa này — hệ thống chỉ lưu bản mã hóa một chiều và không thể xem lại.', 'Copy this token now — only a one-way hash is stored and it cannot be viewed again.')}</div>
              </div>
              <div className="secret-box" style={{ wordBreak: 'break-all' }}>{createdPlainToken}</div>
              <div className="row" style={{ marginTop: 12 }}>
                <CopyBtn id="token" value={createdPlainToken} />
                <button type="button" className="btn gray" onClick={() => setCreatedPlainToken('')}>{tr('priv.close', 'Đóng', 'Close')}</button>
              </div>
            </Modal>
          )}
        </>
      )}
      <RowDetail title={tr('priv.detail', 'Chi tiết', 'Details')} item={detail} onClose={() => setDetail(null)} />
    </>
  )
}
