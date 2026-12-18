import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Eye, EyeOff, KeyRound, Loader2, Lock, LogIn, Mail, ShieldCheck, Fingerprint, Scale, X } from 'lucide-react'
import { authApi } from '../api'
import { Flash } from '../components/Ui'
import { VinaLanguageSwitcher, VinaEffectsBackdrop, VinaLedMatrixTicker, useVinaI18n, detectCurrentVinaAppSlug, lazyPrewarmRenderApp } from '../vinacore-ui/index.js'

const SAVED_EMAIL_KEY = 'minisso_remember_email'

export const AUTH_SPLIT_CSS = `
.auth-split{min-height:100vh;display:grid;grid-template-columns:minmax(360px,5fr) 7fr;background:#f8fafc;font-family:inherit}
.auth-split .as-brand{background:linear-gradient(155deg,#00703c 0%,#064e3b 100%);color:#fff;padding:48px 44px;display:flex;flex-direction:column;justify-content:space-between;position:relative;overflow:hidden}
.auth-split .as-brand::after{content:'';position:absolute;right:-120px;bottom:-120px;width:380px;height:380px;border-radius:50%;background:rgba(255,255,255,.06)}
.auth-split .as-logo{display:flex;align-items:center;gap:12px;font-size:24px;font-weight:800;letter-spacing:-.3px}
.auth-split .as-logo-ic{width:44px;height:44px;border-radius:12px;background:rgba(255,255,255,.15);display:grid;place-items:center}
.auth-split .as-tag{font-size:28px;line-height:1.25;font-weight:800;margin:0 0 10px}
.auth-split .as-sub{opacity:.85;font-size:14.5px;margin:0 0 28px;max-width:380px}
.auth-split .as-feat{display:flex;gap:14px;margin-bottom:18px;align-items:flex-start;position:relative;z-index:1}
.auth-split .as-feat-ic{flex:none;width:38px;height:38px;border-radius:10px;background:rgba(255,255,255,.14);display:grid;place-items:center}
.auth-split .as-feat b{display:block;font-size:14.5px}
.auth-split .as-feat span{font-size:13px;opacity:.8}
.auth-split .as-foot{font-size:12px;opacity:.65;position:relative;z-index:1}
.auth-split .as-main{display:flex;flex-direction:column;padding:20px 28px}
.auth-split .as-top{display:flex;justify-content:flex-end}
.auth-split .as-center{flex:1;display:flex;align-items:center;justify-content:center;padding:16px 0}
.auth-split .as-card{width:100%;max-width:440px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:32px;box-shadow:0 10px 30px rgba(15,23,42,.06)}
.auth-split .as-card.wide{max-width:600px}
.auth-split .as-title{margin:0 0 4px;font-size:22px;font-weight:800;color:#0f172a}
.auth-split .as-desc{margin:0 0 18px;font-size:13.5px;color:#64748b}
.auth-split .as-field{margin-bottom:14px}
.auth-split .as-field label{display:block;font-size:13px;font-weight:600;color:#334155;margin-bottom:6px}
.auth-split .as-inp{position:relative}
.auth-split .as-inp>svg.lead{position:absolute;left:12px;top:50%;transform:translateY(-50%);color:#94a3b8;pointer-events:none}
.auth-split .as-inp input{width:100%;box-sizing:border-box;padding:10px 40px 10px 38px;border:1px solid #cbd5e1;border-radius:10px;font-size:14px;background:#fff;margin:0}
.auth-split .as-inp input:focus{outline:none;border-color:#00703c;box-shadow:0 0 0 3px rgba(0,112,60,.15)}
.auth-split .as-inp input.invalid{border-color:#dc2626}
.auth-split .as-icbtn{position:absolute;right:8px;top:50%;transform:translateY(-50%);border:none;background:transparent;color:#64748b;cursor:pointer;padding:4px;display:grid;place-items:center;border-radius:6px}
.auth-split .as-icbtn:hover{color:#00703c;background:#f1f5f9}
.auth-split .as-err{display:flex;gap:6px;align-items:center;font-size:12.5px;color:#dc2626;margin-top:5px}
.auth-split .as-warn{display:flex;gap:6px;align-items:center;font-size:12.5px;color:#b45309;margin-top:5px}
.auth-split .as-submit{width:100%;display:flex;align-items:center;justify-content:center;gap:8px;padding:11px 16px;border:none;border-radius:10px;background:#00703c;color:#fff;font-weight:700;font-size:14.5px;cursor:pointer;transition:background .15s}
.auth-split .as-submit:hover:not(:disabled){background:#005c32}
.auth-split .as-submit:disabled{opacity:.6;cursor:not-allowed}
.auth-split .as-ghost{display:flex;align-items:center;justify-content:center;gap:6px;padding:11px 16px;border:1px solid #cbd5e1;border-radius:10px;background:#fff;color:#334155;font-weight:600;cursor:pointer}
.auth-split .as-spin{animation:as-spin 1s linear infinite}
@keyframes as-spin{to{transform:rotate(360deg)}}
.auth-split .as-tabs{display:flex;gap:6px;background:#f1f5f9;padding:4px;border-radius:10px;margin-bottom:20px}
.auth-split .as-tabs a,.auth-split .as-tabs span{flex:1;text-align:center;padding:8px 10px;border-radius:8px;font-size:13px;font-weight:600;color:#475569;text-decoration:none}
.auth-split .as-tabs .on{background:#fff;color:#0f172a;font-weight:700;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.auth-split .as-links{margin-top:20px;padding-top:14px;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:13px}
.auth-split .as-links a{color:#00703c;font-weight:600;text-decoration:none}
.auth-split .as-grid2{display:grid;grid-template-columns:1fr 1fr;gap:0 14px}
@media(max-width:900px){
 .auth-split{grid-template-columns:1fr}
 .auth-split .as-brand{padding:20px 22px;gap:0}
 .auth-split .as-brand .as-hero,.auth-split .as-foot{display:none}
 .auth-split .as-main{padding:12px 16px}
 .auth-split .as-card{padding:22px 18px}
 .auth-split .as-grid2{grid-template-columns:1fr}
}`

export function AuthBrandPanel() {
  const { t } = useVinaI18n()
  const feats = [
    { Icon: ShieldCheck, k: 'sso', title: t('auth.feat.sso.title', 'SSO Tập trung'), desc: t('auth.feat.sso.desc', 'Một tài khoản duy nhất cho toàn hệ sinh thái VinaCore.') },
    { Icon: Fingerprint, k: 'mfa', title: t('auth.feat.mfa.title', 'Bảo mật 2 lớp'), desc: t('auth.feat.mfa.desc', 'Xác thực đa yếu tố (MFA) bảo vệ mọi phiên đăng nhập.') },
    { Icon: Scale, k: 'law', title: t('auth.feat.law.title', 'Tuân thủ NĐ 13/2023'), desc: t('auth.feat.law.desc', 'Đồng thuận rõ ràng, bảo vệ dữ liệu cá nhân theo quy định.') }
  ]
  return (
    <aside className="as-brand">
      <VinaEffectsBackdrop preset="vanta-net" mode="contained" />
      <div className="as-logo" style={{ position: 'relative', zIndex: 1 }}>
        <span className="as-logo-ic"><ShieldCheck size={26} /></span>
        <span>Mini<span style={{ opacity: .8 }}>SSO</span></span>
      </div>
      <div className="as-hero" style={{ position: 'relative', zIndex: 1 }}>
        <h2 className="as-tag">{t('auth.brand.tagline', 'Đăng nhập một lần, truy cập mọi ứng dụng VinaCore')}</h2>
        <p className="as-sub">{t('auth.brand.sub', 'Nền tảng định danh tập trung cho 39 ứng dụng trong hệ sinh thái.')}</p>
        {feats.map(({ Icon, k, title, desc }) => (
          <div className="as-feat" key={k}>
            <span className="as-feat-ic"><Icon size={20} /></span>
            <div><b>{title}</b><span>{desc}</span></div>
          </div>
        ))}
        <div style={{ marginTop: 14 }}>
          <VinaLedMatrixTicker
            badge="SSO"
            text="MINISSO RS256 OIDC  |  HANDOFF 60S  |  DONG BO 40 APPS  |  TUAN THU ND 13/2023"
          />
        </div>
      </div>
      <div className="as-foot">© VinaCore · {t('auth.brand.footer', 'Bảo mật cấp doanh nghiệp')}</div>
    </aside>
  )
}

export default function LoginPage({ onLoggedIn, authState }) {
  const { t } = useVinaI18n()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const returnUrl = searchParams.get('returnUrl') || '/'
  const checkedEdge = searchParams.get('checked') === '1'
  const [email, setEmail] = useState(() => localStorage.getItem(SAVED_EMAIL_KEY) || '')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [capsLockOn, setCapsLockOn] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)
  const [mfaStep, setMfaStep] = useState(null) // { challengeToken, friendlyName }
  const [mfaCode, setMfaCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const targetPrewarmSlug = React.useMemo(() => {
    const appParam = searchParams.get('app') || ''
    if (appParam) return appParam
    const candidates = [returnUrl, typeof document !== 'undefined' ? document.referrer : '']
    for (const c of candidates) {
      if (!c) continue
      try {
        const u = new URL(c, window.location.origin)
        const slug = detectCurrentVinaAppSlug(u.hostname)
        if (slug && slug !== 'minisso') return slug
        const redirectUri = u.searchParams?.get('redirect_uri') || ''
        if (redirectUri) {
          const rSlug = detectCurrentVinaAppSlug(new URL(redirectUri).hostname)
          if (rSlug && rSlug !== 'minisso') return rSlug
        }
      } catch (err) {
        console.warn('Ignored malformed candidate URL during prewarm detection:', err)
      }
    }
    return ''
  }, [returnUrl, searchParams])

  const triggerTargetPrewarm = () => {
    if (targetPrewarmSlug) lazyPrewarmRenderApp(targetPrewarmSlug)
  }

  // Auto-prewarm ONLY the single destination Render app while user logs in on Vercel (never mass-waking other apps)
  useEffect(() => {
    if (targetPrewarmSlug) lazyPrewarmRenderApp(targetPrewarmSlug)
  }, [targetPrewarmSlug])

  useEffect(() => {
    document.title = `${t('auth.login.docTitle', 'Đăng nhập')} — MiniSSO`
  }, [t])

  // Bidirectional 0-click SSO: if user already logged in on ANY of the 39 child apps, Edge Broker auto-signs them into MiniSSO too
  useEffect(() => {
    if (checkedEdge || !authState || authState.loading || authState.user) return
    if (returnUrl.startsWith('/oauth/')) return
    const broker = authState.edgeBrokerUrl
    if (!broker) return
    try {
      const lastCheck = Number(sessionStorage.getItem('vc_sso_check_ts') || '0')
      if (Date.now() - lastCheck < 20000) return
      sessionStorage.setItem('vc_sso_check_ts', String(Date.now()))
    } catch (err) {
      console.warn('sessionStorage check guard skipped:', err)
    }
    const dest = returnUrl.startsWith('/') && !returnUrl.startsWith('//') ? returnUrl : '/'
    const checkUrl =
      `${broker}/edge/sso/check` +
      `?target=${encodeURIComponent(window.location.origin)}` +
      `&returnTo=${encodeURIComponent(dest)}`
    window.location.assign(checkUrl)
  }, [checkedEdge, authState?.loading, authState?.user, authState?.edgeBrokerUrl, returnUrl])

  const finishAuth = (resData) => {
    if (rememberMe && email) localStorage.setItem(SAVED_EMAIL_KEY, email.trim())
    else localStorage.removeItem(SAVED_EMAIL_KEY)

    // Pre-mark edge sync and navigate immediately when edgeTicket is issued to avoid duplicate /edge/sso/establish calls
    if (resData.edgeTicket && resData.edgeBrokerUrl) {
      try {
        sessionStorage.removeItem('vc_sso_check_ts')
        sessionStorage.setItem('vc_edge_synced_sid', String(resData.user?.sessionId || '1'))
      } catch (err) {
        console.warn('sessionStorage update skipped:', err)
      }
      if (onLoggedIn) onLoggedIn(resData.user)
      if (returnUrl.startsWith('/oauth/')) {
        window.location.assign(returnUrl)
        return
      }
      const isAdmin = resData.user?.roles?.some((r) => r === 'Admin' || r === 'SuperAdmin')
      const destPath = isAdmin
        ? (returnUrl.startsWith('/') ? returnUrl : '/')
        : (returnUrl.startsWith('/privacy-consent') || returnUrl.startsWith('/identity-hub') || returnUrl.startsWith('/portal') ? returnUrl : '/privacy-consent')
      const fullReturn = `${window.location.origin}${destPath}`
      const establishUrl =
        `${resData.edgeBrokerUrl}/edge/sso/establish` +
        `?ticket=${encodeURIComponent(resData.edgeTicket)}` +
        `&returnTo=${encodeURIComponent(fullReturn)}`
      window.location.assign(establishUrl)
      return
    }

    if (onLoggedIn) onLoggedIn(resData.user)
    if (returnUrl.startsWith('/oauth/')) {
      window.location.assign(returnUrl)
      return
    }
    const isAdmin = resData.user?.roles?.some((r) => r === 'Admin' || r === 'SuperAdmin')
    const destPath = isAdmin
      ? (returnUrl.startsWith('/') ? returnUrl : '/')
      : (returnUrl.startsWith('/privacy-consent') || returnUrl.startsWith('/identity-hub') || returnUrl.startsWith('/portal') ? returnUrl : '/privacy-consent')
    navigate(destPath, { replace: true })
  }

  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    setErr('')
    setBusy(true)
    try {
      const res = await authApi.login({ email, password, rememberMe })
      if (res.data?.mfaRequired) {
        setMfaStep({ challengeToken: res.data.challengeToken, friendlyName: res.data.friendlyName || 'Authenticator' })
        setBusy(false)
        return
      }
      finishAuth(res.data)
    } catch (ex) {
      setErr(ex.message || t('auth.login.failed', 'Đăng nhập thất bại.'))
    } finally {
      setBusy(false)
    }
  }

  const submitMfa = async (e) => {
    e.preventDefault()
    if (busy || !mfaStep) return
    setErr('')
    setBusy(true)
    try {
      const res = await authApi.mfaVerify({ challengeToken: mfaStep.challengeToken, code: mfaCode })
      finishAuth(res.data)
    } catch (ex) {
      setErr(ex.message || t('auth.mfa.invalid', 'Mã MFA không hợp lệ.'))
    } finally {
      setBusy(false)
    }
  }

  const registerTo = `/register${returnUrl !== '/' ? `?returnUrl=${encodeURIComponent(returnUrl)}` : ''}`
  const showLabel = showPassword ? t('auth.password.hide', 'Ẩn mật khẩu') : t('auth.password.show', 'Hiện mật khẩu')

  return (
    <div className="auth-split">
      <style>{AUTH_SPLIT_CSS}</style>
      <AuthBrandPanel />
      <main className="as-main">
        <div className="as-top"><VinaLanguageSwitcher /></div>
        <div className="as-center">
          <div className="as-card">
            <h1 className="as-title">{mfaStep ? t('auth.mfa.title', 'Xác minh bảo mật 2 lớp') : t('auth.login.title', 'Chào mừng trở lại')}</h1>
            <p className="as-desc">{mfaStep ? t('auth.mfa.desc', 'Hoàn tất bước cuối để đăng nhập an toàn.') : t('auth.login.desc', 'Đăng nhập một lần cho toàn hệ sinh thái VinaCore (39 ứng dụng)')}</p>

            {!mfaStep && (
              <div className="as-tabs">
                <span className="on">{t('auth.tab.login', 'Đăng nhập')}</span>
                <Link to={registerTo}>{t('auth.tab.register', 'Đăng ký mới')}</Link>
              </div>
            )}

            {err && <Flash msg={{ ok: false, text: err }} />}

            {!mfaStep ? (
              <form onSubmit={submit} onFocus={triggerTargetPrewarm}>
                <div className="as-field">
                  <label htmlFor="login-email">{t('auth.email', 'Email')}</label>
                  <div className="as-inp">
                    <Mail size={17} className="lead" />
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="username"
                      required
                      autoFocus={!email}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t('auth.email.placeholder', 'name@company.vn')}
                    />
                    {email && (
                      <button type="button" className="as-icbtn" onClick={() => setEmail('')} title={t('auth.email.clear', 'Xóa email')} aria-label={t('auth.email.clear', 'Xóa email')}>
                        <X size={16} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="as-field">
                  <label htmlFor="login-password">{t('auth.password', 'Mật khẩu')}</label>
                  <div className="as-inp">
                    <Lock size={17} className="lead" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      autoFocus={Boolean(email)}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onKeyUp={(e) => setCapsLockOn(Boolean(e.getModifierState && e.getModifierState('CapsLock')))}
                      placeholder={t('auth.password.placeholder', 'Nhập mật khẩu')}
                    />
                    <button type="button" className="as-icbtn" onClick={() => setShowPassword((v) => !v)} title={showLabel} aria-label={showLabel}>
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                  {capsLockOn && (
                    <div className="as-warn"><AlertTriangle size={14} />{t('auth.capslock', 'Đang bật Caps Lock')}</div>
                  )}
                </div>

                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: '#334155', fontWeight: 500, margin: '4px 0 18px', cursor: 'pointer' }}>
                  <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} style={{ accentColor: '#00703c' }} />
                  <span>{t('auth.remember', 'Ghi nhớ phiên (30 ngày, không mất khi khởi động lại)')}</span>
                </label>

                <button type="submit" className="as-submit" disabled={busy}>
                  {busy ? <Loader2 size={18} className="as-spin" /> : <LogIn size={18} />}
                  {busy ? t('auth.login.busy', 'Đang xác thực...') : t('auth.login.submit', 'Đăng nhập')}
                </button>
              </form>
            ) : (
              <form onSubmit={submitMfa}>
                <div className="flash ok" style={{ fontSize: 13 }}>
                  {t('auth.mfa.enabled', 'Tài khoản đã bật bảo mật 2 lớp')} (<strong>{mfaStep.friendlyName}</strong>). {t('auth.mfa.hint', 'Nhập mã 6 số hoặc mã khôi phục.')}
                </div>
                <div className="as-field">
                  <label htmlFor="login-mfa">{t('auth.mfa.label', 'Mã bảo mật 2 lớp / Mã khôi phục')}</label>
                  <div className="as-inp">
                    <KeyRound size={17} className="lead" />
                    <input id="login-mfa" type="text" required autoFocus value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} placeholder={t('auth.mfa.placeholder', '123456 hoặc XXXX-XXXX')} />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
                  <button type="button" className="as-ghost" onClick={() => { setMfaStep(null); setMfaCode(''); setErr('') }}>
                    <ArrowLeft size={16} />{t('auth.back', 'Quay lại')}
                  </button>
                  <button type="submit" className="as-submit" disabled={busy}>
                    {busy ? <Loader2 size={18} className="as-spin" /> : <ShieldCheck size={18} />}
                    {busy ? t('auth.mfa.busy', 'Đang kiểm tra...') : t('auth.mfa.submit', 'Xác minh bảo mật 2 lớp')}
                  </button>
                </div>
              </form>
            )}

            {!mfaStep && (
              <div style={{ marginTop: 18, textAlign: 'center', fontSize: 13.5, color: '#475569' }}>
                {t('auth.noAccount', 'Chưa có tài khoản?')}{' '}
                <Link to="/register" style={{ fontWeight: 700, color: '#00703c' }}>{t('auth.registerLink', 'Đăng ký tài khoản mới (NĐ 13/2023)')}</Link>
              </div>
            )}

            <div className="as-links">
              <Link to="/portal">{t('auth.portal', 'Cổng Ứng dụng (Portal)')}</Link>
              <Link to="/customer">{t('auth.customerPortal', 'Cổng Khách hàng')}</Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
